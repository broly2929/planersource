// Lot mdp-libre (D-322) : MDL-1 à MDL-5. Valeurs attendues recopiées de SPEC §8, cas SC2-18 :
// mot de passe d'un caractère accepté partout (201, 200, 204, créé) ; mot de passe vide refusé (400), base inchangée.
import { describe, expect, it } from 'vitest';
import { createAdmin } from '../src/auth/create-admin.js';
import { creerAdminInitial } from '../src/auth/dev-admin.js';
import { MOT_DE_PASSE, login, releve, seedUser, useTestApp } from './helpers.js';
import { creerActeur, type Acteur } from './lot1-helpers.js';
import { JOUR, refusSansEffet, requete } from './droits-helpers.js';

const journal = { warn: () => undefined };

describe('Mot de passe libre (D-322, SC2-18)', () => {
  const ctx = useTestApp(() => JOUR);
  const admin = () => creerActeur(ctx, 'admin@mdl.test', 'administrateur');

  it('MDL-1 : POST /api/utilisateurs, un caractère → 201 et connexion ; vide → 400, base inchangée', async () => {
    const a = await admin();
    const res = await requete(ctx, a, 'POST', '/api/utilisateurs', {
      nom: 'Un',
      email: 'un@mdl.test',
      mot_de_passe: 'a',
      role: 'ressource',
    });
    expect(res.statusCode, res.body).toBe(201);
    expect((await login(ctx.app, 'un@mdl.test', 'a')).status).toBe(200);
    await refusSansEffet(
      ctx,
      400,
      () =>
        requete(ctx, a, 'POST', '/api/utilisateurs', {
          nom: 'Vide',
          email: 'vide@mdl.test',
          mot_de_passe: '',
          role: 'ressource',
        }),
      undefined,
      'mot de passe vide',
    );
  });

  it('MDL-2 : PATCH /api/utilisateurs/:id, un caractère → 200 et connexion ; vide → 400, hash et sessions inchangés', async () => {
    const a = await admin();
    const id = await seedUser(ctx.pool, { email: 'cible@mdl.test' });
    const session = await login(ctx.app, 'cible@mdl.test');
    expect(session.status).toBe(200);
    await refusSansEffet(
      ctx,
      400,
      () => requete(ctx, a, 'PATCH', `/api/utilisateurs/${id}`, { mot_de_passe: '' }),
      undefined,
      'mot de passe vide',
    );
    const res = await requete(ctx, a, 'PATCH', `/api/utilisateurs/${id}`, { mot_de_passe: 'b' });
    expect(res.statusCode, res.body).toBe(200);
    expect((await login(ctx.app, 'cible@mdl.test', 'b')).status).toBe(200);
  });

  it('MDL-3 : POST /api/auth/mot-de-passe, un caractère → 204 et connexion ; vide → 400, hash inchangé', async () => {
    const id = await seedUser(ctx.pool, { email: 'moi@mdl.test' });
    const { cookie } = await login(ctx.app, 'moi@mdl.test');
    const u: Acteur = { id, email: 'moi@mdl.test', cookie: cookie ?? '' };
    await refusSansEffet(
      ctx,
      400,
      () =>
        requete(ctx, u, 'POST', '/api/auth/mot-de-passe', { actuel: MOT_DE_PASSE, nouveau: '' }),
      undefined,
      'nouveau vide',
    );
    const res = await requete(ctx, u, 'POST', '/api/auth/mot-de-passe', {
      actuel: MOT_DE_PASSE,
      nouveau: 'c',
    });
    expect(res.statusCode, res.body).toBe(204);
    expect((await login(ctx.app, 'moi@mdl.test', 'c')).status).toBe(200);
  });

  it('MDL-4 : create-admin, un caractère → créé ; vide → refus, aucune ligne', async () => {
    await expect(
      createAdmin(ctx.pool, { login: 'boss', nom: 'Boss', motDePasse: '' }),
    ).rejects.toThrow();
    expect(await releve(ctx, 'utilisateur')).toEqual([]);
    const r = await createAdmin(ctx.pool, { login: 'boss', nom: 'Boss', motDePasse: 'a' });
    expect(r.created).toBe(true);
  });

  it('MDL-5 : compte initial admin/admin, changement imposé vers un caractère → 204, drapeau à faux', async () => {
    const r = await creerAdminInitial(ctx.pool, { nodeEnv: 'production' }, journal);
    expect(r.created).toBe(true);
    const connexion = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifiant: 'admin', mot_de_passe: 'admin' },
    });
    expect(connexion.statusCode).toBe(200);
    const c = connexion.cookies.find((x) => x.name === 'session')!;
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/mot-de-passe',
      headers: { cookie: `${c.name}=${c.value}` },
      payload: { actuel: 'admin', nouveau: 'z' },
    });
    expect(res.statusCode, res.body).toBe(204);
    const { rows } = await ctx.pool.query<{ d: boolean }>(
      "SELECT doit_changer_mot_de_passe AS d FROM utilisateur WHERE login = 'admin'",
    );
    expect(rows.map((x) => x.d)).toEqual([false]);
    const relog = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifiant: 'admin', mot_de_passe: 'z' },
    });
    expect(relog.statusCode).toBe(200);
  });
});

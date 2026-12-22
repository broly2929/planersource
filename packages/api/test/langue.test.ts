// Lot langue-1 (D-470 ; SPEC §8 « Paramètres (param, D-374) » point 12) : langue de l'instance et langue du compte,
// LNG-1 à LNG-5, LNG-14 et LNG-15 (langue-3, D-472). Tout refus vérifie la base inchangée.
import { describe, expect, it } from 'vitest';
import { MOT_DE_PASSE, useTestApp } from './helpers.js';
import { creerActeur, type Acteur } from './lot1-helpers.js';
import { LEADER } from './mesures-helpers.js';
import {
  creerActeurs,
  lecturesParametres,
  lire,
  patcher,
  publique,
  refusParametres,
} from './parametres-helpers.js';

const CONTROLEUR = 'controleur_gestion' as unknown as 'ressource';

describe('Langue de l’instance et du compte (SPEC §8 point 12)', () => {
  const ctx = useTestApp(() => '2026-12-22');

  const moi = async (qui: Acteur) =>
    (
      await ctx.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: qui.cookie },
      })
    ).json() as { langue: string | null };
  const choisir = (qui: Acteur | undefined, corps: unknown) =>
    ctx.app.inject({
      method: 'PATCH',
      url: '/api/auth/langue',
      headers: qui ? { cookie: qui.cookie } : {},
      payload: corps as object,
    });
  const langues = async () =>
    (await ctx.pool.query('SELECT id, langue FROM utilisateur ORDER BY id')).rows;

  it('LNG-1 : langue par défaut `fr` ; PATCH `en` → 200, lue partout, base et historique', async () => {
    const { adm } = await creerActeurs(ctx);
    expect((await publique(ctx)).json().langue).toBe('fr');
    expect((await lire(ctx, adm)).json().langue).toBe('fr');
    const r = await patcher(ctx, adm, { langue: 'en' });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().langue).toBe('en');
    expect((await publique(ctx)).json().langue).toBe('en');
    expect((await ctx.pool.query('SELECT langue FROM parametres')).rows).toEqual([
      { langue: 'en' },
    ]);
    const h = await ctx.app.inject({
      method: 'GET',
      url: '/api/historique?entite=parametres',
      headers: { cookie: adm.cookie },
    });
    expect(h.json()).toMatchObject([
      { champ: 'langue', ancienne_valeur: 'fr', nouvelle_valeur: 'en' },
    ]);
  });

  it('LNG-2 : réglage de l’instance refusé : 401, 403, 400, rien n’est écrit', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    expect(
      (await refusParametres(ctx, 401, () => patcher(ctx, undefined, { langue: 'en' }))).json(),
    ).toEqual({ erreur: 'Non authentifié' });
    for (const qui of [chef, res]) {
      expect(
        (await refusParametres(ctx, 403, () => patcher(ctx, qui, { langue: 'en' }))).json(),
      ).toEqual({ erreur: 'Interdit' });
    }
    for (const v of ['de', 'EN', '', null, 1]) {
      expect(
        (await refusParametres(ctx, 400, () => patcher(ctx, adm, { langue: v }))).json(),
      ).toEqual({ erreur: 'Données invalides' });
    }
  });

  it('LNG-3 : langue du compte : null au départ ; chaque rôle choisit la sienne, null la retire', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    const leader = await creerActeur(ctx, 'leader@langue.test', LEADER);
    const controle = await creerActeur(ctx, 'controle@langue.test', CONTROLEUR);
    expect((await moi(res)).langue).toBeNull();
    for (const qui of [adm, chef, res, leader, controle]) {
      const r = await choisir(qui, { langue: 'en' });
      expect(r.statusCode, r.body).toBe(204);
      expect((await moi(qui)).langue).toBe('en');
    }
    expect((await choisir(res, { langue: null })).statusCode).toBe(204);
    expect((await moi(res)).langue).toBeNull();
    // Les autres comptes gardent la leur.
    expect((await moi(chef)).langue).toBe('en');
  });

  it('LNG-4 : langue du compte refusée : 401, 400, rien n’est écrit', async () => {
    const { chef } = await creerActeurs(ctx);
    const avant = await langues();
    const anonyme = await choisir(undefined, { langue: 'en' });
    expect(anonyme.statusCode).toBe(401);
    expect(anonyme.json()).toEqual({ erreur: 'Non authentifié' });
    for (const corps of [{}, { langue: 'de' }, { langue: 1 }, { langue: 'en', id: 1 }]) {
      const r = await choisir(chef, corps);
      expect(r.statusCode, JSON.stringify(corps)).toBe(400);
      expect(r.json()).toEqual({ erreur: 'Données invalides' });
    }
    expect(await langues()).toEqual(avant);
  });

  it('LNG-5 : la connexion rend la langue du compte ; la liste des utilisateurs ne la rend pas ; aucune lecture des paramètres de plus', async () => {
    const { adm, chef } = await creerActeurs(ctx);
    await publique(ctx);
    expect(
      await lecturesParametres(async () => {
        await choisir(chef, { langue: 'en' });
        await moi(chef);
      }),
    ).toBe(0);
    for (const [email, langue] of [
      ['chef@param.fr', 'en'],
      ['adm@param.fr', null],
    ]) {
      const r = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { email, mot_de_passe: MOT_DE_PASSE },
      });
      expect(r.statusCode, r.body).toBe(200);
      expect(r.json().langue).toBe(langue);
    }
    const liste = await ctx.app.inject({
      method: 'GET',
      url: '/api/utilisateurs',
      headers: { cookie: adm.cookie },
    });
    for (const u of liste.json() as object[]) expect(u).not.toHaveProperty('langue');
  });

  it('LNG-14 : langue du compte refusée : changement de mot de passe exigé, origine étrangère ; rien n’est écrit', async () => {
    const { chef, res } = await creerActeurs(ctx);
    await ctx.pool.query('UPDATE utilisateur SET doit_changer_mot_de_passe = true WHERE id = $1', [
      chef.id,
    ]);
    const avant = await langues();
    const exige = await choisir(chef, { langue: 'en' });
    expect(exige.statusCode).toBe(403);
    expect(exige.json()).toEqual({ erreur: 'Changement de mot de passe requis' });
    const etrangere = await ctx.app.inject({
      method: 'PATCH',
      url: '/api/auth/langue',
      headers: { cookie: res.cookie, origin: 'https://ailleurs.test' },
      payload: { langue: 'en' },
    });
    expect(etrangere.statusCode).toBe(403);
    expect(etrangere.json()).toEqual({ erreur: 'Origine refusée' });
    expect(await langues()).toEqual(avant);
  });

  it('LNG-15 : un compte supprimé ne garde pas sa langue', async () => {
    const { adm, res } = await creerActeurs(ctx);
    await choisir(res, { langue: 'en' });
    const r = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/utilisateurs/${res.id}`,
      headers: { cookie: adm.cookie },
    });
    expect(r.statusCode, r.body).toBe(204);
    expect(
      (await ctx.pool.query('SELECT langue FROM utilisateur WHERE id = $1', [res.id])).rows,
    ).toEqual([{ langue: null }]);
  });
});

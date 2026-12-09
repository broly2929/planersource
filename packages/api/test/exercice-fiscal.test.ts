// Lot exercice-fiscal (D-416) : début de l'exercice dans les paramètres et période des vues enregistrées (SPEC §8
// « Paramètres (param, D-374) » point 11, §12.7 point 48), EXA-1 à EXA-5. Tout refus vérifie la base inchangée.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, creerActeur } from './lot1-helpers.js';
import { LEADER } from './droits-helpers.js';
import {
  comptes,
  complet,
  contenu,
  creer,
  INVALIDE,
  refus,
  type Modele,
} from './modeles-vue-helpers.js';
import {
  creerActeurs,
  lire,
  patcher,
  publique,
  refusParametres,
  retirer,
} from './parametres-helpers.js';

describe('Exercice fiscal : paramètre `exercice_debut` (SPEC §8 point 11)', () => {
  const ctx = useTestApp(() => '2026-12-15');

  it('EXA-1 : 1 par défaut ; PATCH 4 → 200, lu partout, base et historique', async () => {
    const { adm } = await creerActeurs(ctx);
    expect((await publique(ctx)).json().exercice_debut).toBe(1);
    expect((await lire(ctx, adm)).json().exercice_debut).toBe(1);

    const r = await patcher(ctx, adm, { exercice_debut: 4 });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json().exercice_debut).toBe(4);
    expect((await lire(ctx, adm)).json().exercice_debut).toBe(4);
    expect((await publique(ctx)).json().exercice_debut).toBe(4);
    const { rows } = await ctx.pool.query('SELECT exercice_debut FROM parametres WHERE id = 1');
    expect(rows).toEqual([{ exercice_debut: 4 }]);

    const h = await ctx.app.inject({
      method: 'GET',
      url: '/api/historique?entite=parametres',
      headers: { cookie: adm.cookie },
    });
    const entrees = h.json() as {
      champ: string;
      ancienne_valeur: unknown;
      nouvelle_valeur: unknown;
    }[];
    expect(entrees).toHaveLength(1);
    expect(entrees[0]).toMatchObject({
      champ: 'exercice_debut',
      ancienne_valeur: 1,
      nouvelle_valeur: 4,
    });
  });

  it('EXA-2 : refus 401, 403, 400 : base, historique et cache inchangés', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    const leader = await creerActeur(ctx, 'leader@param.fr', LEADER, true);
    await refusParametres(
      ctx,
      401,
      () => patcher(ctx, undefined, { exercice_debut: 4 }),
      'anonyme',
    );
    for (const [qui, nom] of [
      [chef, 'chef'],
      [leader, 'leader'],
      [res, 'ressource'],
    ] as const) {
      const r = await refusParametres(
        ctx,
        403,
        () => patcher(ctx, qui, { exercice_debut: 4 }),
        nom,
      );
      expect(r.json()).toEqual({ erreur: 'Interdit' });
    }
    for (const v of [0, 13, 4.5, '4', null, -1]) {
      const r = await refusParametres(
        ctx,
        400,
        () => patcher(ctx, adm, { exercice_debut: v }),
        JSON.stringify(v),
      );
      expect(r.json()).toEqual({ erreur: 'Données invalides' });
    }
    expect((await lire(ctx, adm)).json().exercice_debut).toBe(1);
  });

  it('EXA-3 : « Rétablir l’organisation par défaut » et un autre champ ne changent pas le début d’exercice', async () => {
    const { adm } = await creerActeurs(ctx);
    expect(
      (await patcher(ctx, adm, { exercice_debut: 4, nom_organisation: 'Acme' })).statusCode,
    ).toBe(200);
    expect((await retirer(ctx, adm, '/api/parametres/logo')).statusCode).toBe(200);
    expect((await patcher(ctx, adm, { nom_organisation: null })).json().exercice_debut).toBe(4);
    expect((await patcher(ctx, adm, { monnaie: 'USD' })).json().exercice_debut).toBe(4);
    expect((await publique(ctx)).json().exercice_debut).toBe(4);
  });
});

describe('Exercice fiscal : période des vues enregistrées (SPEC §12.7 point 48)', () => {
  const ctx = useTestApp(() => '2026-12-15');
  const periodeEnBase = async (id: number) =>
    (await ctx.pool.query('SELECT periode FROM modele_vue WHERE id = $1', [id])).rows[0].periode;

  it('EXA-4 : POST, GET, PATCH : periode exercice ou null ; PATCH { nom } la garde', async () => {
    const { admin } = await comptes(ctx);
    const m = await creer(ctx, admin, 'Exercice', { periode: 'exercice' });
    expect(m).toMatchObject({ nom: 'Exercice', periode: 'exercice' });
    expect(await periodeEnBase(m.id)).toBe('exercice');
    const sans = await creer(ctx, admin, 'Sans');
    expect((sans as Modele & { periode: unknown }).periode).toBeNull();
    expect(await periodeEnBase(sans.id)).toBeNull();
    const nul = await creer(ctx, admin, 'Nul', { periode: null });
    expect((nul as Modele & { periode: unknown }).periode).toBeNull();

    const l = (await appel(ctx, admin).get('/api/modeles-vue')).json() as (Modele & {
      periode: unknown;
    })[];
    expect(l.map((x) => [x.nom, x.periode])).toEqual([
      ['Exercice', 'exercice'],
      ['Nul', null],
      ['Sans', null],
    ]);

    const p1 = await appel(ctx, admin).patch(
      `/api/modeles-vue/${sans.id}`,
      contenu({ periode: 'exercice' }),
    );
    expect(p1.statusCode, p1.body).toBe(200);
    expect(p1.json().periode).toBe('exercice');
    const p2 = await appel(ctx, admin).patch(`/api/modeles-vue/${sans.id}`, contenu());
    expect(p2.json().periode).toBeNull();
    expect(await periodeEnBase(sans.id)).toBeNull();
    const p3 = await appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, { nom: 'Renommée' });
    expect(p3.statusCode, p3.body).toBe(200);
    expect(p3.json()).toMatchObject({ nom: 'Renommée', periode: 'exercice' });
    expect(await periodeEnBase(m.id)).toBe('exercice');
  });

  it('EXA-5 : periode hors valeurs → 400 au POST et au PATCH, mélange → 400, base inchangée', async () => {
    const { admin } = await comptes(ctx);
    const m = await creer(ctx, admin, 'Cible');
    for (const v of ['autre', '', 12]) {
      await refus(
        ctx,
        () => appel(ctx, admin).post('/api/modeles-vue', complet(`x-${String(v)}`, { periode: v })),
        400,
        INVALIDE,
        `POST ${JSON.stringify(v)}`,
      );
      await refus(
        ctx,
        () => appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, contenu({ periode: v })),
        400,
        INVALIDE,
        `PATCH ${JSON.stringify(v)}`,
      );
    }
    await refus(
      ctx,
      () =>
        appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, { nom: 'Autre', periode: 'exercice' }),
      400,
      INVALIDE,
      'mélange',
    );
  });
});

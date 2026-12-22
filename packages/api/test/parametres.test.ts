// Révisions -r4 (D-271, D-470) : PRM-1, PRM-3, PRM-4 : clé `langue` (`fr` par défaut) dans les corps exacts.
// Révisions -r3 (D-271, D-416) : PRM-1, PRM-3, PRM-4 : clé `exercice_debut` (1 par défaut) dans les corps exacts.
// Lot param-1 (D-376) : API des paramètres, route publique, cache, historique, migration (SPEC §8
// « Paramètres (param, D-374) » points 0, 2, 3 et 4), PRM-1 à PRM-10.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import {
  creerActeurs,
  lecturesParametres,
  lire,
  patcher,
  publique,
  refusParametres,
} from './parametres-helpers.js';

describe('Paramètres : API, cache, historique (SPEC §8 points 0, 2, 3)', () => {
  const ctx = useTestApp(() => '2027-02-15');

  it('PRM-1-r4 : route publique sans session : clés exactes (défauts), en-têtes, n’écrit rien', async () => {
    const avant = await ctx.pool.query('SELECT count(*)::int AS n FROM historique');
    const r = await publique(ctx);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({
      nom_organisation: null,
      monnaie: 'EUR',
      bandeau: null,
      logo: { clair: null, sombre: null },
      couleurs: null,
      libelles: {
        realise: 'Réalisé',
        reste: 'Reste',
        code_imputation: "Code d'imputation",
        terminaison: 'Terminaison',
      },
      exercice_debut: 1,
      langue: 'fr',
    });
    expect(r.headers['cache-control']).toBe('no-cache');
    expect(r.headers['etag']).toMatch(/^("|W\/").+/);
    const apres = await ctx.pool.query('SELECT count(*)::int AS n FROM historique');
    expect(apres.rows).toEqual(avant.rows);
  });

  it('PRM-2 : If-None-Match identique → 304 ; l’ETag change après un PATCH', async () => {
    const { adm } = await creerActeurs(ctx);
    const r1 = await publique(ctx);
    const etag = String(r1.headers['etag']);
    const r2 = await publique(ctx, { 'if-none-match': etag });
    expect(r2.statusCode).toBe(304);
    expect(r2.body).toBe('');
    expect((await patcher(ctx, adm, { nom_organisation: 'Acme' })).statusCode).toBe(200);
    const r3 = await publique(ctx, { 'if-none-match': etag });
    expect(r3.statusCode).toBe(200);
    expect(r3.headers['etag']).not.toBe(etag);
  });

  it('PRM-3-r4 : GET /api/parametres : 401, 403, clés exactes de l’administrateur', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    expect((await lire(ctx)).statusCode).toBe(401);
    for (const qui of [chef, res]) {
      const r = await lire(ctx, qui);
      expect(r.statusCode).toBe(403);
      expect(r.json()).toEqual({ erreur: 'Interdit' });
    }
    const r = await lire(ctx, adm);
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({
      nom_organisation: null,
      monnaie: 'EUR',
      bandeau_texte: null,
      bandeau_fin: null,
      logo: { clair: null, sombre: null },
      couleurs: null,
      libelles: {
        realise: 'Réalisé',
        reste: 'Reste',
        code_imputation: "Code d'imputation",
        terminaison: 'Terminaison',
      },
      exercice_debut: 1,
      langue: 'fr',
    });
  });

  it('PRM-4-r4 : PATCH d’un sous-ensemble : réponse de la forme du GET, public à jour', async () => {
    const { adm } = await creerActeurs(ctx);
    const r = await patcher(ctx, adm, { nom_organisation: 'Acme', monnaie: 'USD' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toEqual({
      nom_organisation: 'Acme',
      monnaie: 'USD',
      bandeau_texte: null,
      bandeau_fin: null,
      logo: { clair: null, sombre: null },
      couleurs: null,
      libelles: {
        realise: 'Réalisé',
        reste: 'Reste',
        code_imputation: "Code d'imputation",
        terminaison: 'Terminaison',
      },
      exercice_debut: 1,
      langue: 'fr',
    });
    expect((await lire(ctx, adm)).json()).toEqual(r.json());
    expect((await publique(ctx)).json()).toMatchObject({
      nom_organisation: 'Acme',
      monnaie: 'USD',
    });
    // Les champs absents du corps ne changent pas.
    const r2 = await patcher(ctx, adm, { monnaie: 'GBP' });
    expect(r2.json()).toMatchObject({ nom_organisation: 'Acme', monnaie: 'GBP' });
  });

  it('PRM-5-r1 : refus (401, 403, 400) : base, historique et cache inchangés', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    const refus = async (
      statut: number,
      qui: typeof adm | undefined,
      corps: unknown,
      l: string,
    ) => {
      await refusParametres(ctx, statut, () => patcher(ctx, qui, corps), l);
    };
    await refus(401, undefined, { monnaie: 'USD' }, '401');
    await refus(403, chef, { monnaie: 'USD' }, '403 chef');
    await refus(403, res, { monnaie: 'USD' }, '403 ressource');
    await refus(403, chef, {}, '403 avant 400');
    await refus(400, adm, {}, 'corps vide');
    await refus(400, adm, { inconnue: 1 }, 'clé inconnue');
    await refus(400, adm, { monnaie: 'USD', inconnue: 1 }, 'clé inconnue avec valide');
    await refus(400, adm, { nom_organisation: 5 }, 'type faux');
    await refus(400, adm, { monnaie: 'JPY' }, 'monnaie hors liste');
    await refus(400, adm, { monnaie: 'eur' }, 'monnaie en minuscules');
    await refus(400, adm, { bandeau_texte: 'a\nb' }, 'saut de ligne');
    await refus(400, adm, { couleurs: 5 }, 'couleurs : type faux');
    const r = await patcher(ctx, adm, {});
    expect(r.json()).toEqual({ erreur: 'Données invalides' });
  });

  it('PRM-6 : nom : espaces retirés, 80 points de code, 81 refusé, vide refusé, null efface', async () => {
    const { adm } = await creerActeurs(ctx);
    expect((await patcher(ctx, adm, { nom_organisation: '  Acme  ' })).json()).toMatchObject({
      nom_organisation: 'Acme',
    });
    const quatreVingt = '😀'.repeat(80); // 80 points de code, 160 unités UTF-16
    expect((await patcher(ctx, adm, { nom_organisation: quatreVingt })).statusCode).toBe(200);
    await refusParametres(
      ctx,
      400,
      () => patcher(ctx, adm, { nom_organisation: `${quatreVingt}x` }),
      '81 points de code',
    );
    await refusParametres(ctx, 400, () => patcher(ctx, adm, { nom_organisation: '   ' }), 'vide');
    await refusParametres(
      ctx,
      400,
      () => patcher(ctx, adm, { nom_organisation: '' }),
      'chaîne vide',
    );
    expect((await patcher(ctx, adm, { nom_organisation: null })).json()).toMatchObject({
      nom_organisation: null,
    });
  });

  it('PRM-11 : nom d’organisation avec CR ou LF : 400, rien d’écrit (base, historique, cache)', async () => {
    const { adm } = await creerActeurs(ctx);
    for (const nom of ['Acme\nSud', 'Acme\rSud', 'Acme\r\nSud', '\nAcme', 'Acme\n']) {
      await refusParametres(
        ctx,
        400,
        () => patcher(ctx, adm, { nom_organisation: nom }),
        JSON.stringify(nom),
      );
    }
  });

  it('PRM-12 : GET /api/historique : date décroissante, puis id décroissant à date égale', async () => {
    const { adm } = await creerActeurs(ctx);
    await patcher(ctx, adm, { nom_organisation: 'Acme' });
    await patcher(ctx, adm, { monnaie: 'USD' });
    await patcher(ctx, adm, { bandeau_texte: 'Info' });
    // Égalité de date forcée entre les deux premières entrées (les dates réelles diffèrent à la microseconde).
    await ctx.pool.query(
      `UPDATE historique SET quand = (SELECT min(quand) FROM historique WHERE entite = 'parametres')
        WHERE entite = 'parametres' AND champ IN ('nom_organisation', 'monnaie')`,
    );
    const { rows } = await ctx.pool.query(
      `SELECT champ, id, quand FROM historique WHERE entite = 'parametres' ORDER BY id`,
    );
    expect(rows.map((r) => r.champ)).toEqual(['nom_organisation', 'monnaie', 'bandeau_texte']);
    expect(rows[0].quand.getTime()).toBe(rows[1].quand.getTime());
    expect(rows[2].quand.getTime()).toBeGreaterThan(rows[1].quand.getTime());
    const h = await ctx.app.inject({
      method: 'GET',
      url: '/api/historique?entite=parametres',
      headers: { cookie: adm.cookie },
    });
    const champs = (h.json() as { champ: string }[]).map((e) => e.champ);
    // Plus récent d'abord ; à date égale, id décroissant : monnaie (id le plus haut) avant nom_organisation.
    expect(champs).toEqual(['bandeau_texte', 'monnaie', 'nom_organisation']);
  });

  it('PRM-7 : historique : entité parametres, sans projet, une entrée par champ, inchangé non historisé, administrateur seul', async () => {
    const { adm, chef } = await creerActeurs(ctx);
    await patcher(ctx, adm, { nom_organisation: 'Acme', monnaie: 'USD' });
    const h = await ctx.app.inject({
      method: 'GET',
      url: '/api/historique?entite=parametres',
      headers: { cookie: adm.cookie },
    });
    expect(h.statusCode).toBe(200);
    const entrees = h.json() as {
      champ: string;
      operation: string;
      entite: string;
      entite_id: number;
      ancienne_valeur: unknown;
      nouvelle_valeur: unknown;
      utilisateur_id: number;
    }[];
    expect(entrees).toHaveLength(2);
    const parChamp = Object.fromEntries(entrees.map((e) => [e.champ, e]));
    expect(parChamp['monnaie']).toMatchObject({
      entite: 'parametres',
      entite_id: 1,
      operation: 'modification',
      ancienne_valeur: 'EUR',
      nouvelle_valeur: 'USD',
      utilisateur_id: adm.id,
    });
    expect(parChamp['nom_organisation']).toMatchObject({
      ancienne_valeur: null,
      nouvelle_valeur: 'Acme',
    });
    const { rows } = await ctx.pool.query(
      `SELECT projet_id FROM historique WHERE entite = 'parametres'`,
    );
    expect(rows.every((l) => l.projet_id === null)).toBe(true);
    // Valeur inchangée : aucune entrée de plus.
    await patcher(ctx, adm, { monnaie: 'USD', nom_organisation: 'Acme' });
    const h2 = await ctx.app.inject({
      method: 'GET',
      url: '/api/historique?entite=parametres',
      headers: { cookie: adm.cookie },
    });
    expect(h2.json()).toHaveLength(2);
    const interdit = await ctx.app.inject({
      method: 'GET',
      url: '/api/historique?entite=parametres',
      headers: { cookie: chef.cookie },
    });
    expect(interdit.statusCode).toBe(403);
  });

  it('PRM-8 : après la première lecture, ni la route publique ni les autres routes ne lisent `parametres`', async () => {
    const { adm, chef } = await creerActeurs(ctx);
    expect((await publique(ctx)).statusCode).toBe(200); // première lecture
    const lectures = await lecturesParametres(async () => {
      for (let i = 0; i < 3; i++) expect((await publique(ctx)).statusCode).toBe(200);
      await ctx.app.inject({ method: 'GET', url: '/api/version' });
      for (const qui of [adm, chef]) {
        for (const url of ['/api/auth/me', '/api/projets', '/api/arretes', '/api/utilisateurs']) {
          await ctx.app.inject({ method: 'GET', url, headers: { cookie: qui.cookie } });
        }
      }
      expect((await lire(ctx, adm)).statusCode).toBe(200);
    });
    expect(lectures).toBe(0);
  });

  it('PRM-9 : le cache n’est invalidé que par une écriture réussie ; un refus ne l’invalide pas', async () => {
    const { adm } = await creerActeurs(ctx);
    await publique(ctx);
    await refusParametres(ctx, 400, () => patcher(ctx, adm, { monnaie: 'JPY' }), 'refus');
    expect(await lecturesParametres(() => publique(ctx))).toBe(0);
    expect((await patcher(ctx, adm, { nom_organisation: 'Acme' })).statusCode).toBe(200);
    // Écriture réussie : une seule relecture, puis plus rien.
    let corps: unknown;
    expect(
      await lecturesParametres(async () => {
        corps = (await publique(ctx)).json();
      }),
    ).toBe(1);
    expect(corps).toMatchObject({ nom_organisation: 'Acme' });
    expect(await lecturesParametres(() => publique(ctx))).toBe(0);
  });

  it('PRM-10 : migration : ligne unique id = 1 par défaut, id = 2 refusé ; arrete.monnaie EUR non nulle', async () => {
    const { rows } = await ctx.pool.query(
      `SELECT id, nom_organisation, monnaie, bandeau_texte, bandeau_fin, logo_clair, logo_sombre FROM parametres`,
    );
    expect(rows).toEqual([
      {
        id: 1,
        nom_organisation: null,
        monnaie: 'EUR',
        bandeau_texte: null,
        bandeau_fin: null,
        logo_clair: null,
        logo_sombre: null,
      },
    ]);
    await expect(ctx.pool.query('INSERT INTO parametres (id) VALUES (2)')).rejects.toThrow();
    const col = await ctx.pool.query(
      `SELECT is_nullable, character_maximum_length AS n, column_default
         FROM information_schema.columns WHERE table_name = 'arrete' AND column_name = 'monnaie'`,
    );
    expect(col.rows).toHaveLength(1);
    expect(col.rows[0]).toMatchObject({ is_nullable: 'NO', n: 3 });
    expect(String(col.rows[0].column_default)).toContain('EUR');
  });
});

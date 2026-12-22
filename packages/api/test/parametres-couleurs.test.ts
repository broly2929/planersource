// Révision CLR-2-r3 (D-271, D-470) : clé `langue` de la route publique.
// Révision CLR-2-r2 (D-271, D-416) : clé `exercice_debut` de la route publique.
// Lot param-2 (D-378) : couleurs par zone (SPEC §8 « Paramètres (param, D-374) » points 2 et 6), CLR-1 à CLR-10.
// Valeurs des thèmes recopiées de D-374 (4) ; cas d'échec : mêmes valeurs que CTR-4 (packages/engine).
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import {
  creerActeurs,
  lire,
  lecturesParametres,
  patcher,
  publique,
  refusParametres,
} from './parametres-helpers.js';

const PLANERSOURCE = {
  barre_laterale: '#FFFFFF',
  barre_active: '#E5E7EB',
  bandeau_titre: '#FFFFFF',
  accent: '#1D4ED8',
  barres_gantt: '#1D4ED8',
  lignes_groupe: '#FFFFFF',
};
const BLEU_NUIT = {
  barre_laterale: '#1E293B',
  barre_active: '#334155',
  bandeau_titre: '#1E293B',
  accent: '#1D4ED8',
  barres_gantt: '#1E40AF',
  lignes_groupe: '#EFF6FF',
};
const VERT = {
  barre_laterale: '#14532D',
  barre_active: '#166534',
  bandeau_titre: '#14532D',
  accent: '#15803D',
  barres_gantt: '#166534',
  lignes_groupe: '#F0FDF4',
};

describe('Couleurs (SPEC §8 point 6)', () => {
  const ctx = useTestApp(() => '2027-02-15');
  const historique = async (qui: { cookie: string }) =>
    (
      await ctx.app.inject({
        method: 'GET',
        url: '/api/historique?entite=parametres',
        headers: { cookie: qui.cookie },
      })
    ).json() as { champ: string; ancienne_valeur: unknown; nouvelle_valeur: unknown }[];
  // `GET /api/historique` rend les entrées de la plus récente à la plus ancienne : ordre chronologique ici.
  const couleursHistorisees = async (qui: { cookie: string }) =>
    (await historique(qui)).filter((e) => e.champ === 'couleurs').reverse();

  it('CLR-1 : format #RRGGBB seulement, six clés requises, clé inconnue, type faux : 400, base inchangée', async () => {
    const { adm } = await creerActeurs(ctx);
    const faux: [string, unknown][] = [
      ['trois chiffres', { ...BLEU_NUIT, accent: '#FFF' }],
      ['sans dièse', { ...BLEU_NUIT, accent: '1D4ED8' }],
      ['nom de couleur', { ...BLEU_NUIT, accent: 'red' }],
      ['rgb()', { ...BLEU_NUIT, accent: 'rgb(0,0,0)' }],
      ['non hexadécimal', { ...BLEU_NUIT, accent: '#GGGGGG' }],
      ['huit chiffres', { ...BLEU_NUIT, accent: '#1D4ED8FF' }],
      ['espace de bord', { ...BLEU_NUIT, accent: ' #1D4ED8' }],
      ['nombre', { ...BLEU_NUIT, accent: 123456 }],
      ['null dans une zone', { ...BLEU_NUIT, accent: null }],
      ['clé manquante', (({ accent: _a, ...reste }) => reste)(BLEU_NUIT)],
      ['clé inconnue', { ...BLEU_NUIT, texte: '#000000' }],
      ['objet vide', {}],
      ['tableau', ['#FFFFFF']],
      ['chaîne', '#FFFFFF'],
    ];
    for (const [libelle, couleurs] of faux) {
      await refusParametres(ctx, 400, () => patcher(ctx, adm, { couleurs }), libelle);
    }
    // Le refus vient du format, pas de la clé : la même forme, bien formée, est acceptée.
    expect((await patcher(ctx, adm, { couleurs: BLEU_NUIT })).statusCode).toBe(200);
  });

  it('CLR-2-r3 : thème valide enregistré en majuscules ; GET, public et historique', async () => {
    const { adm } = await creerActeurs(ctx);
    const minuscules = Object.fromEntries(
      Object.entries(BLEU_NUIT).map(([k, v]) => [k, v.toLowerCase()]),
    );
    const r = await patcher(ctx, adm, { couleurs: minuscules });
    expect(r.statusCode).toBe(200);
    expect(r.json().couleurs).toEqual(BLEU_NUIT);
    expect((await lire(ctx, adm)).json().couleurs).toEqual(BLEU_NUIT);
    const pub = (await publique(ctx)).json();
    expect(pub.couleurs).toEqual(BLEU_NUIT);
    expect(Object.keys(pub).sort()).toEqual(
      [
        'bandeau',
        'couleurs',
        'exercice_debut',
        'langue',
        'libelles',
        'logo',
        'monnaie',
        'nom_organisation',
      ].sort(),
    );
    // Les trois thèmes sont acceptés.
    expect((await patcher(ctx, adm, { couleurs: VERT })).json().couleurs).toEqual(VERT);
    // Historique : entité parametres, champ couleurs, ancienne et nouvelle valeur ; inchangé non historisé.
    const h = await couleursHistorisees(adm);
    expect(h).toHaveLength(2);
    expect(h[0]).toMatchObject({ ancienne_valeur: null, nouvelle_valeur: BLEU_NUIT });
    expect(h[1]).toMatchObject({ ancienne_valeur: BLEU_NUIT, nouvelle_valeur: VERT });
    await patcher(ctx, adm, { couleurs: VERT });
    expect(await couleursHistorisees(adm)).toHaveLength(2);
  });

  it('CLR-3 : « PlanerSource » (valeurs du défaut, casse libre) est enregistré comme null', async () => {
    const { adm } = await creerActeurs(ctx);
    await patcher(ctx, adm, { couleurs: BLEU_NUIT });
    const minuscules = Object.fromEntries(
      Object.entries(PLANERSOURCE).map(([k, v]) => [k, v.toLowerCase()]),
    );
    const r = await patcher(ctx, adm, { couleurs: minuscules });
    expect(r.statusCode).toBe(200);
    expect(r.json().couleurs).toBeNull();
    expect((await publique(ctx)).json().couleurs).toBeNull();
    const { rows } = await ctx.pool.query('SELECT couleurs FROM parametres');
    expect(rows[0].couleurs).toBeNull();
    const h = await couleursHistorisees(adm);
    expect(h.at(-1)).toMatchObject({ ancienne_valeur: BLEU_NUIT, nouvelle_valeur: null });
    // Sur une base déjà au défaut : ni écriture ni historique de plus.
    await patcher(ctx, adm, { couleurs: PLANERSOURCE });
    expect(await couleursHistorisees(adm)).toHaveLength(2);
  });

  it('CLR-4 : contraste_texte, zone en faute, base, historique et cache inchangés', async () => {
    const { adm } = await creerActeurs(ctx);
    await patcher(ctx, adm, { couleurs: BLEU_NUIT });
    const cas: [string, string][] = [
      ['barre_laterale', 'barre_laterale'],
      ['barre_active', 'barre_active'],
      ['bandeau_titre', 'bandeau_titre'],
      ['accent', 'accent'],
    ];
    for (const [cle, zone] of cas) {
      const r = await refusParametres(
        ctx,
        422,
        () => patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, [cle]: '#7B7B7B' } }),
        cle,
      );
      expect(r.json()).toEqual({
        erreur: 'Contraste insuffisant',
        code: 'contraste_texte',
        zone,
      });
    }
    expect((await lire(ctx, adm)).json().couleurs).toEqual(BLEU_NUIT);
  });

  it('CLR-5 : contraste_accent (d sur blanc, d sur f), zone accent, rien d’écrit', async () => {
    const { adm } = await creerActeurs(ctx);
    const sur_blanc = await refusParametres(
      ctx,
      422,
      () => patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, accent: '#9CA3AF' } }),
      'd sur blanc',
    );
    expect(sur_blanc.json()).toEqual({
      erreur: 'Contraste insuffisant',
      code: 'contraste_accent',
      zone: 'accent',
    });
    const sur_f = await refusParametres(
      ctx,
      422,
      () => patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, lignes_groupe: '#1E293B' } }),
      'd sur f',
    );
    expect(sur_f.json()).toEqual({
      erreur: 'Contraste insuffisant',
      code: 'contraste_accent',
      zone: 'accent',
    });
  });

  it('CLR-6 : contraste_barres (e sur blanc, e sur f), zone barres_gantt, rien d’écrit', async () => {
    const { adm } = await creerActeurs(ctx);
    const attendu = {
      erreur: 'Contraste insuffisant',
      code: 'contraste_barres',
      zone: 'barres_gantt',
    };
    const sur_blanc = await refusParametres(
      ctx,
      422,
      () => patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, barres_gantt: '#D1D5DB' } }),
      'e sur blanc',
    );
    expect(sur_blanc.json()).toEqual(attendu);
    const sur_f = await refusParametres(
      ctx,
      422,
      () =>
        patcher(ctx, adm, {
          couleurs: {
            ...PLANERSOURCE,
            accent: '#000000',
            barres_gantt: '#4B5563',
            lignes_groupe: '#808080',
          },
        }),
      'e sur f',
    );
    expect(sur_f.json()).toEqual(attendu);
  });

  it('CLR-7 : plusieurs règles violées : la première dans l’ordre texte, accent, barres', async () => {
    const { adm } = await creerActeurs(ctx);
    const toutes = {
      ...PLANERSOURCE,
      barre_laterale: '#7B7B7B',
      accent: '#9CA3AF',
      barres_gantt: '#D1D5DB',
    };
    const code = async (couleurs: unknown) =>
      (await refusParametres(ctx, 422, () => patcher(ctx, adm, { couleurs }))).json().code;
    expect(await code(toutes)).toBe('contraste_texte');
    expect(await code({ ...toutes, barre_laterale: '#FFFFFF' })).toBe('contraste_accent');
    expect(await code({ ...toutes, barre_laterale: '#FFFFFF', accent: '#1D4ED8' })).toBe(
      'contraste_barres',
    );
  });

  it('CLR-8 : couleurs null rétablit le défaut ; public et GET à null ; historisé', async () => {
    const { adm } = await creerActeurs(ctx);
    await patcher(ctx, adm, { couleurs: VERT });
    const r = await patcher(ctx, adm, { couleurs: null });
    expect(r.statusCode).toBe(200);
    expect(r.json().couleurs).toBeNull();
    expect((await publique(ctx)).json().couleurs).toBeNull();
    expect((await lire(ctx, adm)).json().couleurs).toBeNull();
    const h = await couleursHistorisees(adm);
    expect(h.at(-1)).toMatchObject({ ancienne_valeur: VERT, nouvelle_valeur: null });
    // Couleurs avec un autre champ dans le même PATCH : un seul enregistrement, tout ou rien.
    const mixte = await patcher(ctx, adm, { couleurs: BLEU_NUIT, nom_organisation: 'Acme' });
    expect(mixte.json()).toMatchObject({ couleurs: BLEU_NUIT, nom_organisation: 'Acme' });
    await refusParametres(
      ctx,
      422,
      () =>
        patcher(ctx, adm, {
          nom_organisation: 'Autre',
          couleurs: { ...PLANERSOURCE, accent: '#9CA3AF' },
        }),
      'tout ou rien',
    );
    expect((await lire(ctx, adm)).json().nom_organisation).toBe('Acme');
  });

  it('CLR-9 : 401 puis 403 avant tout examen de couleurs ; base inchangée', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    await patcher(ctx, adm, { couleurs: VERT });
    for (const corps of [
      BLEU_NUIT,
      { accent: 'pas une couleur' },
      { ...PLANERSOURCE, accent: '#9CA3AF' },
    ]) {
      await refusParametres(ctx, 401, () => patcher(ctx, undefined, { couleurs: corps }), '401');
      await refusParametres(ctx, 403, () => patcher(ctx, chef, { couleurs: corps }), 'chef');
      await refusParametres(ctx, 403, () => patcher(ctx, res, { couleurs: corps }), 'ressource');
    }
    expect((await lire(ctx, adm)).json().couleurs).toEqual(VERT);
  });

  it('CLR-10 : migration non destructive : colonne couleurs nulle par défaut ; ligne, logo et réglages gardés ; cache', async () => {
    const col = await ctx.pool.query(
      `SELECT is_nullable FROM information_schema.columns
        WHERE table_name = 'parametres' AND column_name = 'couleurs'`,
    );
    expect(col.rows).toEqual([{ is_nullable: 'YES' }]);
    const { rows } = await ctx.pool.query('SELECT id, couleurs, monnaie FROM parametres');
    expect(rows).toEqual([{ id: 1, couleurs: null, monnaie: 'EUR' }]);
    // Écrire les couleurs ne touche aucun autre réglage.
    const { adm } = await creerActeurs(ctx);
    await patcher(ctx, adm, { nom_organisation: 'Acme', monnaie: 'USD', bandeau_texte: 'Info' });
    await patcher(ctx, adm, { couleurs: BLEU_NUIT });
    expect((await lire(ctx, adm)).json()).toMatchObject({
      nom_organisation: 'Acme',
      monnaie: 'USD',
      bandeau_texte: 'Info',
      couleurs: BLEU_NUIT,
    });
    // Lecture publique après la première : aucune requête sur `parametres` (cache, SPEC §8 point 0).
    await publique(ctx);
    expect(await lecturesParametres(() => publique(ctx))).toBe(0);
  });

  it('CLR-18 : accent trop proche du fond de survol (#767676) : 422 contraste_accent, zone accent, rien d’écrit', async () => {
    const { adm } = await creerActeurs(ctx);
    const r = await refusParametres(
      ctx,
      422,
      () => patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, accent: '#767676' } }),
      '#767676',
    );
    expect(r.json()).toEqual({
      erreur: 'Contraste insuffisant',
      code: 'contraste_accent',
      zone: 'accent',
    });
    // « Vert » (4,62 sur le fond de survol) reste accepté.
    expect((await patcher(ctx, adm, { couleurs: VERT })).statusCode).toBe(200);
  });

  // Lot param-4 (D-388) : teinte du centre, CLR-20 à CLR-25. Valeurs de D-387 (3) et D-388 (1).
  const TEINTE_BLEU = '#DBEAFE';
  const TEINTE_VERT = '#D5F5E0';

  it('CLR-20 : teinte enregistrée en majuscules ; GET, public et historique', async () => {
    const { adm } = await creerActeurs(ctx);
    const r = await patcher(ctx, adm, {
      couleurs: { ...BLEU_NUIT, teinte_centre: TEINTE_BLEU.toLowerCase() },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().couleurs).toEqual({ ...BLEU_NUIT, teinte_centre: TEINTE_BLEU });
    expect((await lire(ctx, adm)).json().couleurs).toEqual({
      ...BLEU_NUIT,
      teinte_centre: TEINTE_BLEU,
    });
    expect((await publique(ctx)).json().couleurs).toEqual({
      ...BLEU_NUIT,
      teinte_centre: TEINTE_BLEU,
    });
    const h = await couleursHistorisees(adm);
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({
      ancienne_valeur: null,
      nouvelle_valeur: { ...BLEU_NUIT, teinte_centre: TEINTE_BLEU },
    });
    // « Vert » avec sa teinte : acceptée.
    const v = await patcher(ctx, adm, { couleurs: { ...VERT, teinte_centre: TEINTE_VERT } });
    expect(v.statusCode).toBe(200);
    expect(v.json().couleurs).toEqual({ ...VERT, teinte_centre: TEINTE_VERT });
  });

  it('CLR-21 : teinte null ou absente : réponse sans la clé ; « PlanerSource » sans teinte = null, avec teinte = tel quel', async () => {
    const { adm } = await creerActeurs(ctx);
    await patcher(ctx, adm, { couleurs: { ...BLEU_NUIT, teinte_centre: TEINTE_BLEU } });
    const sansTeinte = await patcher(ctx, adm, { couleurs: { ...BLEU_NUIT, teinte_centre: null } });
    expect(sansTeinte.statusCode).toBe(200);
    expect(sansTeinte.json().couleurs).toEqual(BLEU_NUIT);
    expect(Object.keys(sansTeinte.json().couleurs)).not.toContain('teinte_centre');
    const { rows } = await ctx.pool.query('SELECT couleurs FROM parametres');
    expect(Object.keys(rows[0].couleurs).sort()).toEqual(Object.keys(BLEU_NUIT).sort());
    // « PlanerSource » avec une teinte : enregistré tel quel (pas null).
    const ps = await patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, teinte_centre: '#DADADA' } });
    expect(ps.json().couleurs).toEqual({ ...PLANERSOURCE, teinte_centre: '#DADADA' });
    // « PlanerSource » sans teinte (clé absente ou null) : null.
    expect((await patcher(ctx, adm, { couleurs: PLANERSOURCE })).json().couleurs).toBeNull();
    await patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, teinte_centre: '#DADADA' } });
    const nul = await patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, teinte_centre: null } });
    expect(nul.json().couleurs).toBeNull();
    expect((await publique(ctx)).json().couleurs).toBeNull();
  });

  it('CLR-22 : teinte hors #RRGGBB ou clé inconnue : 400, base, historique et cache inchangés', async () => {
    const { adm } = await creerActeurs(ctx);
    const faux: [string, unknown][] = [
      ['trois chiffres', { ...BLEU_NUIT, teinte_centre: '#DBE' }],
      ['sans dièse', { ...BLEU_NUIT, teinte_centre: 'DBEAFE' }],
      ['nom de couleur', { ...BLEU_NUIT, teinte_centre: 'blue' }],
      ['non hexadécimal', { ...BLEU_NUIT, teinte_centre: '#GGGGGG' }],
      ['huit chiffres', { ...BLEU_NUIT, teinte_centre: '#DBEAFEFF' }],
      ['chaîne vide', { ...BLEU_NUIT, teinte_centre: '' }],
      ['nombre', { ...BLEU_NUIT, teinte_centre: 123456 }],
      ['septième clé inconnue', { ...BLEU_NUIT, teinte: '#DBEAFE' }],
      ['teinte seule', { teinte_centre: '#DBEAFE' }],
    ];
    for (const [libelle, couleurs] of faux) {
      await refusParametres(ctx, 400, () => patcher(ctx, adm, { couleurs }), libelle);
    }
  });

  it('CLR-23 : #D9D9D9 : 422 contraste_centre, zone teinte_centre, sur surface-entete, sans rôle ; rien d’écrit ; #DADADA accepté', async () => {
    const { adm } = await creerActeurs(ctx);
    const r = await refusParametres(
      ctx,
      422,
      () => patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, teinte_centre: '#D9D9D9' } }),
      '#D9D9D9',
    );
    expect(r.json()).toEqual({
      erreur: 'Contraste insuffisant',
      code: 'contraste_centre',
      zone: 'teinte_centre',
      sur: 'surface-entete',
    });
    // Un gris plus foncé échoue plus tôt : sur `fond`.
    const fond = await refusParametres(
      ctx,
      422,
      () => patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, teinte_centre: '#808080' } }),
      '#808080',
    );
    expect(fond.json()).toMatchObject({ code: 'contraste_centre', sur: 'fond' });
    expect(
      (await patcher(ctx, adm, { couleurs: { ...PLANERSOURCE, teinte_centre: '#DADADA' } }))
        .statusCode,
    ).toBe(200);
  });

  it('CLR-24 : règle en dernière place : un accent trop clair garde son code ; 401 puis 403 avant la règle', async () => {
    const { adm, chef } = await creerActeurs(ctx);
    const r = await refusParametres(
      ctx,
      422,
      () =>
        patcher(ctx, adm, {
          couleurs: { ...PLANERSOURCE, accent: '#9CA3AF', teinte_centre: '#D9D9D9' },
        }),
      'accent clair + teinte',
    );
    expect(r.json()).toMatchObject({ code: 'contraste_accent', zone: 'accent' });
    const corps = { couleurs: { ...PLANERSOURCE, teinte_centre: '#D9D9D9' } };
    await refusParametres(ctx, 401, () => patcher(ctx, undefined, corps), 'sans session');
    await refusParametres(ctx, 403, () => patcher(ctx, chef, corps), 'chef');
  });

  it('CLR-25 : migration 034 : la contrainte accepte `teinte_centre` et refuse toute autre clé ; données existantes inchangées', async () => {
    const contrainte = await ctx.pool.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'parametres_couleurs_forme'`,
    );
    expect(contrainte.rows[0].def).toContain('teinte_centre');
    const six = JSON.stringify(BLEU_NUIT);
    await ctx.pool.query('UPDATE parametres SET couleurs = $1::jsonb', [six]);
    await ctx.pool.query('UPDATE parametres SET couleurs = $1::jsonb', [
      JSON.stringify({ ...BLEU_NUIT, teinte_centre: TEINTE_BLEU }),
    ]);
    await expect(
      ctx.pool.query('UPDATE parametres SET couleurs = $1::jsonb', [
        JSON.stringify({ ...BLEU_NUIT, teinte: TEINTE_BLEU }),
      ]),
    ).rejects.toThrow(/parametres_couleurs_forme/);
    await expect(
      ctx.pool.query('UPDATE parametres SET couleurs = $1::jsonb', [
        JSON.stringify({ ...BLEU_NUIT, teinte_centre: TEINTE_BLEU, autre: '#000000' }),
      ]),
    ).rejects.toThrow(/parametres_couleurs_forme/);
    // Six clés sans teinte : toujours valide (enregistrements existants).
    await ctx.pool.query('UPDATE parametres SET couleurs = $1::jsonb', [six]);
    const { rows } = await ctx.pool.query('SELECT couleurs FROM parametres');
    expect(rows[0].couleurs).toEqual(BLEU_NUIT);
  });

  // Lot selection-teinte (D-409) : la validation ne change pas ; non-régression, aucun rouge possible.
  it('CLR-34 : thèmes avec teinte, « PlanerSource » avec #DADADA et couleurs de la démo (null) : toujours acceptés', async () => {
    const { adm } = await creerActeurs(ctx);
    const jeux = [
      { ...BLEU_NUIT, teinte_centre: TEINTE_BLEU },
      { ...VERT, teinte_centre: TEINTE_VERT },
      { ...PLANERSOURCE, teinte_centre: '#DADADA' },
      BLEU_NUIT,
      VERT,
    ];
    for (const couleurs of jeux) {
      const r = await patcher(ctx, adm, { couleurs });
      expect(r.statusCode, JSON.stringify(couleurs)).toBe(200);
      expect((await lire(ctx, adm)).json().couleurs).toEqual(couleurs);
    }
    // Jeu de démonstration : aucune couleur choisie (null).
    const n = await patcher(ctx, adm, { couleurs: null });
    expect(n.statusCode).toBe(200);
    expect((await lire(ctx, adm)).json().couleurs).toBeNull();
  });
});

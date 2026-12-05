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

  it('CLR-2 : thème valide enregistré en majuscules ; GET, public et historique', async () => {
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
      ['bandeau', 'couleurs', 'logo', 'monnaie', 'nom_organisation'].sort(),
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
});

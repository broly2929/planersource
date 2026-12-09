// Lot vues-1 (D-354) : routes /api/modeles-vue, MDV-3 à MDV-11. Valeurs recopiées de SPEC §12.7 points 18 à 21.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, type Corps } from './lot1-helpers.js';
import {
  CLES_MODELE,
  INTERDIT,
  INVALIDE,
  NON_AUTH,
  comptes,
  complet,
  contenu,
  creer,
  refus,
  type Modele,
} from './modeles-vue-helpers.js';

describe('Lot vues-1 : routes /api/modeles-vue (D-354)', () => {
  const ctx = useTestApp();

  it('MDV-3-r1 : GET → 200, [] sans modèle, clés exactes, tri lower(nom) puis id', async () => {
    const { admin } = await comptes(ctx);
    const vide = await appel(ctx, admin).get('/api/modeles-vue');
    expect(vide.statusCode).toBe(200);
    expect(vide.json()).toEqual([]);

    await creer(ctx, admin, 'beta');
    await creer(ctx, admin, 'Alpha');
    await creer(ctx, admin, 'Zèbre');
    await creer(ctx, admin, 'alpine');
    const r = await appel(ctx, admin).get('/api/modeles-vue');
    expect(r.statusCode).toBe(200);
    const l = r.json() as Modele[];
    expect(l.map((m) => m.nom)).toEqual(['Alpha', 'alpine', 'beta', 'Zèbre']);
    for (const m of l) expect(Object.keys(m).sort()).toEqual(CLES_MODELE);
  });

  it('MDV-4-r1 : POST → 201, clés exactes, nom rogné, equipe null / aucune / nombre, colonnes ordonnées', async () => {
    const { admin } = await comptes(ctx);
    const r = await appel(ctx, admin).post('/api/modeles-vue', {
      nom: '  Ma vue  ',
      affichage: 'cout',
      regroupement: 'projet',
      colonnes: ['mesure.total', 'projet.code', 'ressource.equipe'],
    });
    expect(r.statusCode, r.body).toBe(201);
    const m = r.json() as Modele;
    expect(Object.keys(m).sort()).toEqual(CLES_MODELE);
    expect(m).toMatchObject({
      nom: 'Ma vue',
      affichage: 'cout',
      regroupement: 'projet',
      colonnes: ['mesure.total', 'projet.code', 'ressource.equipe'],
      equipe: null,
    });
    expect(typeof m.id).toBe('number');
    expect(Number.isNaN(Date.parse(m.cree_le))).toBe(false);
    expect(Number.isNaN(Date.parse(m.modifie_le))).toBe(false);

    expect((await creer(ctx, admin, 'e-null', { equipe: null })).equipe).toBeNull();
    expect((await creer(ctx, admin, 'e-aucune', { equipe: 'aucune' })).equipe).toBe('aucune');
    expect((await creer(ctx, admin, 'e-12', { equipe: 12 })).equipe).toBe(12);
    expect((await creer(ctx, admin, 'vide', { colonnes: [] })).colonnes).toEqual([]);
    expect((await creer(ctx, admin, 'x'.repeat(80))).nom).toHaveLength(80);
    expect((await creer(ctx, admin, `  ${'y'.repeat(80)}  `)).nom).toBe('y'.repeat(80));

    const { rows } = await ctx.pool.query(
      `SELECT nom, equipe FROM modele_vue WHERE compte = $1 AND nom IN ('Ma vue', 'e-12', 'e-aucune', 'e-null')
        ORDER BY id`,
      [admin.id],
    );
    expect(rows).toEqual([
      { nom: 'Ma vue', equipe: null },
      { nom: 'e-null', equipe: null },
      { nom: 'e-aucune', equipe: 'aucune' },
      { nom: 'e-12', equipe: '12' },
    ]);
  });

  it('MDV-5-r1 : PATCH { nom } → 200, contenu et cree_le inchangés, modifie_le avancé', async () => {
    const { admin } = await comptes(ctx);
    const m = await creer(ctx, admin, 'Avant', {
      affichage: 'cout',
      regroupement: 'projet',
      colonnes: ['projet.code'],
      equipe: 7,
    });
    await ctx.pool.query(`UPDATE modele_vue SET modifie_le = modifie_le - interval '1 hour'`);
    const avant = (await appel(ctx, admin).get('/api/modeles-vue')).json() as Modele[];
    const r = await appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, { nom: ' Après ' });
    expect(r.statusCode, r.body).toBe(200);
    const n = r.json() as Modele;
    expect(Object.keys(n).sort()).toEqual(CLES_MODELE);
    expect(n).toMatchObject({
      id: m.id,
      nom: 'Après',
      affichage: 'cout',
      regroupement: 'projet',
      colonnes: ['projet.code'],
      equipe: 7,
      cree_le: avant[0]!.cree_le,
    });
    expect(Date.parse(n.modifie_le)).toBeGreaterThan(Date.parse(avant[0]!.modifie_le));
  });

  it('MDV-6 : PATCH forme contenu → 200, contenu remplacé, nom gardé, equipe absente ou null → null', async () => {
    const { admin } = await comptes(ctx);
    const m = await creer(ctx, admin, 'Vue', { equipe: 'aucune', colonnes: ['projet.code'] });
    await ctx.pool.query(`UPDATE modele_vue SET modifie_le = modifie_le - interval '1 hour'`);
    const avant = (await appel(ctx, admin).get('/api/modeles-vue')).json() as Modele[];
    const r = await appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, {
      affichage: 'cout',
      regroupement: 'projet',
      colonnes: ['mesure.reste', 'mesure.total'],
      equipe: 3,
    });
    expect(r.statusCode, r.body).toBe(200);
    const n = r.json() as Modele;
    expect(n).toMatchObject({
      nom: 'Vue',
      affichage: 'cout',
      regroupement: 'projet',
      colonnes: ['mesure.reste', 'mesure.total'],
      equipe: 3,
      cree_le: avant[0]!.cree_le,
    });
    expect(Date.parse(n.modifie_le)).toBeGreaterThan(Date.parse(avant[0]!.modifie_le));
    const sans = await appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, contenu());
    expect((sans.json() as Modele).equipe).toBeNull();
    await appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, contenu({ equipe: 4 }));
    const nul = await appel(ctx, admin).patch(
      `/api/modeles-vue/${m.id}`,
      contenu({ equipe: null }),
    );
    expect((nul.json() as Modele).equipe).toBeNull();
  });

  it('MDV-7 : DELETE → 204 sans corps, ligne supprimée, les autres modèles intacts', async () => {
    const { admin } = await comptes(ctx);
    const a = await creer(ctx, admin, 'A');
    const b = await creer(ctx, admin, 'B');
    const r = await appel(ctx, admin).delete(`/api/modeles-vue/${a.id}`);
    expect(r.statusCode).toBe(204);
    expect(r.body).toBe('');
    const l = (await appel(ctx, admin).get('/api/modeles-vue')).json() as Modele[];
    expect(l).toEqual([b]);
    expect((await appel(ctx, admin).delete(`/api/modeles-vue/${a.id}`)).statusCode).toBe(404);
  });

  it('MDV-8 : sans session, 401 sur les quatre routes, base inchangée', async () => {
    const { admin } = await comptes(ctx);
    const m = await creer(ctx, admin, 'Vue');
    const a = appel(ctx);
    await refus(ctx, () => a.get('/api/modeles-vue'), 401, NON_AUTH, 'GET');
    await refus(ctx, () => a.post('/api/modeles-vue', complet('N')), 401, NON_AUTH, 'POST');
    await refus(
      ctx,
      () => a.patch(`/api/modeles-vue/${m.id}`, { nom: 'N' }),
      401,
      NON_AUTH,
      'PATCH',
    );
    await refus(ctx, () => a.delete(`/api/modeles-vue/${m.id}`), 401, NON_AUTH, 'DELETE');
  });

  it('MDV-9 : rôle ressource, 403 sur les quatre routes (avant 400 et 404), base inchangée', async () => {
    const { admin, ressource } = await comptes(ctx);
    const m = await creer(ctx, admin, 'Vue');
    const a = appel(ctx, ressource);
    await refus(ctx, () => a.get('/api/modeles-vue'), 403, INTERDIT, 'GET');
    await refus(ctx, () => a.post('/api/modeles-vue', complet('N')), 403, INTERDIT, 'POST');
    await refus(ctx, () => a.post('/api/modeles-vue', { nom: '' }), 403, INTERDIT, 'POST invalide');
    await refus(
      ctx,
      () => a.patch(`/api/modeles-vue/${m.id}`, { nom: 'N' }),
      403,
      INTERDIT,
      'PATCH',
    );
    await refus(
      ctx,
      () => a.patch('/api/modeles-vue/999999', { nom: '' }),
      403,
      INTERDIT,
      'PATCH 404',
    );
    await refus(ctx, () => a.delete(`/api/modeles-vue/${m.id}`), 403, INTERDIT, 'DELETE');
    await refus(ctx, () => a.delete('/api/modeles-vue/abc'), 403, INTERDIT, 'DELETE mal formé');
  });

  // Cas de 400 communs au POST et au PATCH (forme contenu) : un cas par requête.
  const cas400: [string, Corps][] = [
    ['clé inconnue', complet('N', { extra: 1 })],
    ['affichage absent', { nom: 'N', regroupement: 'ressource', colonnes: [] }],
    ['affichage hors valeurs', complet('N', { affichage: 'autre' })],
    ['affichage non texte', complet('N', { affichage: 1 })],
    ['regroupement absent', { nom: 'N', affichage: 'charge', colonnes: [] }],
    // Révision MDV-10-r1, MDV-11-r1 (D-271, D-415) : `equipe` est devenu une valeur valide (SPEC §12.7 point 42 i).
    ['regroupement hors valeurs', complet('N', { regroupement: 'autre' })],
    ['colonnes absente', { nom: 'N', affichage: 'charge', regroupement: 'ressource' }],
    ['colonnes non liste', complet('N', { colonnes: 'projet.code' })],
    ['colonnes null', complet('N', { colonnes: null })],
    ['colonnes élément non texte', complet('N', { colonnes: [1] })],
    ['colonnes identifiant inconnu', complet('N', { colonnes: ['projet.inconnu'] })],
    ['colonnes doublon', complet('N', { colonnes: ['projet.code', 'projet.code'] })],
    ['equipe 0', complet('N', { equipe: 0 })],
    ['equipe -1', complet('N', { equipe: -1 })],
    ['equipe 1.5', complet('N', { equipe: 1.5 })],
    ['equipe hors plage', complet('N', { equipe: 2147483648 })],
    ['equipe texte numérique', complet('N', { equipe: '12' })],
    ['equipe Aucune', complet('N', { equipe: 'Aucune' })],
    ['equipe vide', complet('N', { equipe: '' })],
    ['equipe booléen', complet('N', { equipe: true })],
    ['equipe objet', complet('N', { equipe: {} })],
  ];
  const casNom: [string, Corps][] = [
    ['nom absent', contenu()],
    ['nom non texte', complet('N', { nom: 5 })],
    ['nom vide', complet('')],
    ['nom d’espaces', complet('   ')],
    ['nom de 81 caractères', complet('x'.repeat(81))],
    ['nom de 81 caractères avec espaces', complet(` ${'x'.repeat(81)} `)],
    ['nom avec NUL', complet('a\u0000b')],
  ];

  it('MDV-10-r1 : POST 400, un cas par requête, base inchangée', async () => {
    const { admin } = await comptes(ctx);
    await creer(ctx, admin, 'Existe');
    for (const [libelle, c] of [...casNom, ...cas400]) {
      await refus(ctx, () => appel(ctx, admin).post('/api/modeles-vue', c), 400, INVALIDE, libelle);
    }
  });

  it('MDV-11-r1 : PATCH forme { nom } seule et forme contenu seule ; mélange, corps vide, cas de MDV-10 → 400', async () => {
    const { admin } = await comptes(ctx);
    const m = await creer(ctx, admin, 'Vue');
    await creer(ctx, admin, 'Autre');
    const url = `/api/modeles-vue/${m.id}`;
    expect((await appel(ctx, admin).patch(url, { nom: 'Renommée' })).statusCode).toBe(200);
    expect((await appel(ctx, admin).patch(url, contenu())).statusCode).toBe(200);

    const melange = complet('Mélange');
    await refus(ctx, () => appel(ctx, admin).patch(url, melange), 400, INVALIDE, 'mélange');
    await refus(
      ctx,
      () => appel(ctx, admin).patch(url, { nom: 'N', affichage: 'cout' }),
      400,
      INVALIDE,
      'nom + affichage',
    );
    await refus(ctx, () => appel(ctx, admin).patch(url, {}), 400, INVALIDE, 'corps vide');
    await refus(
      ctx,
      () => appel(ctx, admin).patch(url, { nom: 'N', extra: 1 }),
      400,
      INVALIDE,
      'nom + inconnue',
    );
    for (const [libelle, c] of [
      ['nom absent (nom seul invalide)', { nom: '' }],
      ['nom 81', { nom: 'x'.repeat(81) }],
      ['nom NUL', { nom: 'a\u0000b' }],
      ['nom non texte', { nom: 5 }],
      ['nom d’espaces', { nom: '  ' }],
    ] as [string, Corps][]) {
      await refus(ctx, () => appel(ctx, admin).patch(url, c), 400, INVALIDE, libelle);
    }
    for (const [libelle, c] of cas400) {
      if (libelle === 'clé inconnue') continue; // couvert par « nom + inconnue » et ci-dessous
      const sansNom = Object.fromEntries(Object.entries(c).filter(([k]) => k !== 'nom'));
      await refus(
        ctx,
        () => appel(ctx, admin).patch(url, sansNom),
        400,
        INVALIDE,
        `contenu : ${libelle}`,
      );
    }
    await refus(
      ctx,
      () => appel(ctx, admin).patch(url, contenu({ extra: 1 })),
      400,
      INVALIDE,
      'contenu : clé inconnue',
    );
  });
});

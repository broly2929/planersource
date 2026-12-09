// Révision MDV-21-r1 (D-271, D-416) : clé `periode` de l'objet modèle.
// Lot vues-1 (D-354) : refus et règles transverses, MDV-12 à MDV-21. Valeurs recopiées de SPEC §12.7 points 19 à 21.
import { describe, expect, it } from 'vitest';
import { CATALOGUE } from '../src/charge/tableau.js';
import { useTestApp } from './helpers.js';
import { appel } from './lot1-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import {
  INTROUVABLE,
  INVALIDE,
  NOM_EXISTANT,
  PLAFOND,
  comptes,
  complet,
  contenu,
  creer,
  refus,
  remplir,
  type Modele,
} from './modeles-vue-helpers.js';

describe('Lot vues-1 : refus et règles transverses de /api/modeles-vue (D-354)', () => {
  const ctx = useTestApp();

  it('MDV-12 : PATCH et DELETE 404 (mal formé, hors plage, inconnu, autre compte), base inchangée', async () => {
    const { admin, chef } = await comptes(ctx);
    const duChef = await creer(ctx, chef, 'Chef');
    await creer(ctx, admin, 'Admin');
    const ids = ['abc', '0', '-1', '1.5', '2147483648', '99999999999', '999999', String(duChef.id)];
    for (const id of ids) {
      await refus(
        ctx,
        () => appel(ctx, admin).patch(`/api/modeles-vue/${id}`, { nom: 'N' }),
        404,
        INTROUVABLE,
        `PATCH nom ${id}`,
      );
      await refus(
        ctx,
        () => appel(ctx, admin).patch(`/api/modeles-vue/${id}`, contenu()),
        404,
        INTROUVABLE,
        `PATCH contenu ${id}`,
      );
      await refus(
        ctx,
        () => appel(ctx, admin).delete(`/api/modeles-vue/${id}`),
        404,
        INTROUVABLE,
        `DELETE ${id}`,
      );
    }
  });

  it('MDV-13 : nom_existant (casse et espaces ignorés, POST et PATCH), casse de son propre nom permise', async () => {
    const { admin, chef } = await comptes(ctx);
    const a = await creer(ctx, admin, 'Alpha');
    const b = await creer(ctx, admin, 'Bravo');
    for (const nom of ['Alpha', 'alpha', 'ALPHA', '  alpha  ']) {
      await refus(
        ctx,
        () => appel(ctx, admin).post('/api/modeles-vue', complet(nom)),
        422,
        NOM_EXISTANT,
        `POST ${nom}`,
      );
    }
    for (const nom of ['Alpha', 'ALPHA', ' alpha ']) {
      await refus(
        ctx,
        () => appel(ctx, admin).patch(`/api/modeles-vue/${b.id}`, { nom }),
        422,
        NOM_EXISTANT,
        `PATCH ${nom}`,
      );
    }
    const casse = await appel(ctx, admin).patch(`/api/modeles-vue/${a.id}`, { nom: 'ALPHA' });
    expect(casse.statusCode, casse.body).toBe(200);
    expect((casse.json() as Modele).nom).toBe('ALPHA');
    const meme = await appel(ctx, admin).patch(`/api/modeles-vue/${a.id}`, { nom: 'ALPHA' });
    expect(meme.statusCode).toBe(200);
    // Même nom chez un autre compte : permis.
    expect((await creer(ctx, chef, 'alpha')).nom).toBe('alpha');
    // Le PATCH de contenu ne touche pas au nom : jamais nom_existant.
    expect((await appel(ctx, admin).patch(`/api/modeles-vue/${b.id}`, contenu())).statusCode).toBe(
      200,
    );
  });

  it('MDV-14 : plafond de 50 par compte (49 → 50e créé, 51e refusé, PATCH et DELETE permis à 50)', async () => {
    const { admin, chef } = await comptes(ctx);
    await remplir(ctx, admin.id, 49);
    const cinquante = await appel(ctx, admin).post('/api/modeles-vue', complet('Cinquantième'));
    expect(cinquante.statusCode, cinquante.body).toBe(201);
    await refus(
      ctx,
      () => appel(ctx, admin).post('/api/modeles-vue', complet('Cinquante et unième')),
      422,
      PLAFOND,
      'POST à 50',
    );
    const m = cinquante.json() as Modele;
    expect(
      (await appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, { nom: 'Renommé' })).statusCode,
    ).toBe(200);
    expect(
      (await appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, contenu({ affichage: 'cout' })))
        .statusCode,
    ).toBe(200);
    expect((await appel(ctx, admin).delete(`/api/modeles-vue/${m.id}`)).statusCode).toBe(204);
    expect(
      (await appel(ctx, admin).post('/api/modeles-vue', complet('Remplaçant'))).statusCode,
    ).toBe(201);
    // Par compte : un autre compte crée son premier modèle.
    expect((await appel(ctx, chef).post('/api/modeles-vue', complet('Premier'))).statusCode).toBe(
      201,
    );
  });

  it('MDV-15 : à 50 modèles, un nom existant donne nom_existant et non plafond_atteint', async () => {
    const { admin } = await comptes(ctx);
    await remplir(ctx, admin.id, 50);
    await refus(
      ctx,
      () => appel(ctx, admin).post('/api/modeles-vue', complet('m01')),
      422,
      NOM_EXISTANT,
      'nom existant à 50',
    );
    await refus(
      ctx,
      () => appel(ctx, admin).post('/api/modeles-vue', complet('Neuf')),
      422,
      PLAFOND,
      'nom neuf à 50',
    );
  });

  it('MDV-16 : ordre des refus (POST : 400 avant 422 ; PATCH : 400 avant 404, 404 avant 422)', async () => {
    const { admin, chef } = await comptes(ctx);
    await creer(ctx, admin, 'Alpha');
    await remplir(ctx, chef.id, 50);
    // POST : corps invalide sur nom existant → 400 ; à 50, corps invalide → 400 (avant plafond).
    await refus(
      ctx,
      () => appel(ctx, admin).post('/api/modeles-vue', complet('Alpha', { affichage: 'x' })),
      400,
      INVALIDE,
      'POST 400 avant nom_existant',
    );
    await refus(
      ctx,
      () => appel(ctx, chef).post('/api/modeles-vue', complet('Neuf', { affichage: 'x' })),
      400,
      INVALIDE,
      'POST 400 avant plafond',
    );
    // PATCH : corps invalide sur identifiant inconnu → 400 ; identifiant inconnu avec nom existant → 404.
    await refus(
      ctx,
      () => appel(ctx, admin).patch('/api/modeles-vue/999999', { nom: '' }),
      400,
      INVALIDE,
      'PATCH 400 avant 404',
    );
    await refus(
      ctx,
      () => appel(ctx, admin).patch('/api/modeles-vue/abc', contenu({ affichage: 'x' })),
      400,
      INVALIDE,
      'PATCH mal formé invalide → 400',
    );
    await refus(
      ctx,
      () => appel(ctx, admin).patch('/api/modeles-vue/999999', { nom: 'Alpha' }),
      404,
      INTROUVABLE,
      'PATCH 404 avant nom_existant',
    );
  });

  it('MDV-17 : isolation entre administrateur, chef de projet et leader métier', async () => {
    const { admin, chef, leader } = await comptes(ctx);
    const ma = await creer(ctx, admin, 'Commun');
    const mc = await creer(ctx, chef, 'Commun', { regroupement: 'projet' });
    const ml = await creer(ctx, leader, 'Commun', { colonnes: ['projet.code'] });
    for (const [qui, m] of [
      [admin, ma],
      [chef, mc],
      [leader, ml],
    ] as const) {
      const l = (await appel(ctx, qui).get('/api/modeles-vue')).json() as Modele[];
      expect(l).toEqual([m]);
    }
    for (const [qui, autres] of [
      [admin, [mc, ml]],
      [chef, [ma, ml]],
      [leader, [ma, mc]],
    ] as const) {
      for (const m of autres) {
        await refus(
          ctx,
          () => appel(ctx, qui).patch(`/api/modeles-vue/${m.id}`, { nom: 'Pris' }),
          404,
          INTROUVABLE,
          'PATCH autrui',
        );
        await refus(
          ctx,
          () => appel(ctx, qui).patch(`/api/modeles-vue/${m.id}`, contenu()),
          404,
          INTROUVABLE,
          'PATCH contenu autrui',
        );
        await refus(
          ctx,
          () => appel(ctx, qui).delete(`/api/modeles-vue/${m.id}`),
          404,
          INTROUVABLE,
          'DELETE autrui',
        );
      }
    }
  });

  it('MDV-18 : leader métier, affichage=cout accepté (POST et PATCH), colonne de vendu comprise', async () => {
    const { leader } = await comptes(ctx);
    const m = await creer(ctx, leader, 'Coût', {
      affichage: 'cout',
      regroupement: 'projet',
      colonnes: ['mesure.vendu', 'mesure.ecart_terminaison'],
    });
    expect(m.affichage).toBe('cout');
    expect(m.colonnes).toEqual(['mesure.vendu', 'mesure.ecart_terminaison']);
    const autre = await creer(ctx, leader, 'Charge');
    const r = await appel(ctx, leader).patch(
      `/api/modeles-vue/${autre.id}`,
      contenu({ affichage: 'cout', colonnes: ['mesure.vendu'] }),
    );
    expect(r.statusCode, r.body).toBe(200);
    expect((r.json() as Modele).affichage).toBe('cout');
  });

  it('MDV-19 : les 20 identifiants du catalogue sont acceptés, deux regroupements, deux affichages', async () => {
    const { admin } = await comptes(ctx);
    const ids = CATALOGUE.map((c) => c.id);
    expect(ids).toHaveLength(20);
    let n = 0;
    for (const affichage of ['charge', 'cout']) {
      for (const regroupement of ['ressource', 'projet']) {
        n += 1;
        const m = await creer(ctx, admin, `Tout ${n}`, { affichage, regroupement, colonnes: ids });
        expect(m.colonnes).toEqual(ids);
      }
    }
  });

  it('MDV-20 : à 49 modèles, deux POST simultanés → un 201 et un 422 plafond_atteint, 50 lignes (cinq tours)', async () => {
    const { admin } = await comptes(ctx);
    await remplir(ctx, admin.id, 49);
    for (let tour = 1; tour <= 5; tour += 1) {
      const [x, y] = await Promise.all([
        appel(ctx, admin).post('/api/modeles-vue', complet(`Course ${tour} A`)),
        appel(ctx, admin).post('/api/modeles-vue', complet(`Course ${tour} B`)),
      ]);
      expect([x.statusCode, y.statusCode].sort(), `${x.body} ${y.body}`).toEqual([201, 422]);
      const refuse = x.statusCode === 422 ? x : y;
      expect(refuse.json()).toEqual(PLAFOND);
      const n = await ctx.pool.query<{ n: string }>(
        'SELECT count(*)::text AS n FROM modele_vue WHERE compte = $1',
        [admin.id],
      );
      expect(n.rows[0]!.n).toBe('50');
      const gagnant = (x.statusCode === 201 ? x : y).json() as Modele;
      await ctx.pool.query('DELETE FROM modele_vue WHERE id = $1', [gagnant.id]);
    }
  });

  it('MDV-21-r1 : aucune écriture d’historique ; aucune clé de charge, de coût, de taux, de vendu ni de marge', async () => {
    const { admin } = await comptes(ctx);
    const avant = (await empreinte(ctx)).historique;
    const m = await creer(ctx, admin, 'Vue', { affichage: 'cout', colonnes: ['mesure.vendu'] });
    const reponses = [
      await appel(ctx, admin).get('/api/modeles-vue'),
      await appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, { nom: 'Vue 2' }),
      await appel(ctx, admin).patch(`/api/modeles-vue/${m.id}`, contenu()),
    ];
    const cles = new Set<string>();
    const parcourir = (v: unknown): void => {
      if (Array.isArray(v)) v.forEach(parcourir);
      else if (v && typeof v === 'object') {
        for (const [k, x] of Object.entries(v)) {
          cles.add(k);
          if (k !== 'colonnes') parcourir(x);
        }
      }
    };
    for (const r of reponses) {
      expect(r.statusCode).toBe(200);
      parcourir(r.json());
    }
    parcourir(m);
    expect([...cles].sort()).toEqual([
      'affichage',
      'colonnes',
      'cree_le',
      'equipe',
      'id',
      'modifie_le',
      'nom',
      'periode',
      'regroupement',
    ]);
    expect(
      [...cles].some((k) => /charge|cout|coût|taux|vendu|marge|reel|planifi|disponible/i.test(k)),
    ).toBe(false);
    expect((await appel(ctx, admin).delete(`/api/modeles-vue/${m.id}`)).statusCode).toBe(204);
    expect((await empreinte(ctx)).historique).toEqual(avant);
  });
});

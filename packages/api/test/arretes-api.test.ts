// Lot arretes-3 (D-341) : routes `/api/arretes` (SPEC §12.7 points 11 et 12), ARR-1 à ARR-16.
// Valeurs attendues recopiées de SPEC §12.7 point 16 (ARC-1, ARC-2, ARC-3, ARC-5, ARC-8, ARR-1 à ARR-9).
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { creerProjet, type Acteur } from './lot1-helpers.js';
import { creerActivite } from './lot1-t2-helpers.js';
import { activite, planifier } from './mesures-helpers.js';
import {
  appel,
  enregistrer,
  J_FEVRIER,
  mondeArretes,
  sansEffet,
  type ArreteResume,
  type MondeMesures,
} from './arretes-helpers.js';

const horloge = { jour: J_FEVRIER };

/** Suppression posée en base (hors des gardes de l'API) : les lignes qui retiennent l'élément sont retirées d'abord. */
async function supprimerEnBase(
  ctx: TestCtx,
  table: 'projet' | 'equipe',
  id: number,
): Promise<void> {
  if (table === 'projet') {
    await ctx.pool.query('DELETE FROM validation_feuille WHERE projet_id = $1', [id]);
    await ctx.pool.query(
      'DELETE FROM imputation WHERE assignation_id IN (SELECT id FROM assignation WHERE projet_id = $1)',
      [id],
    );
  } else {
    await ctx.pool.query('UPDATE utilisateur SET equipe_id = NULL WHERE equipe_id = $1', [id]);
    await ctx.pool.query('DELETE FROM taux_equipe WHERE equipe_id = $1', [id]);
  }
  await ctx.pool.query(`DELETE FROM ${table} WHERE id = $1`, [id]);
}

type Objet = Record<string, unknown>;
interface Lecture {
  arrete: ArreteResume;
  mois: string[];
  ressources: (Objet & { ressource_id: number; nom: string })[];
  projets: (Objet & { projet_id: number; code: string })[];
  activites: (Objet & { element_id: number; projet_id: number; wbs: string; nom: string })[];
  disponibles: (Objet & { ressource_id: number; mois: string; disponible: number })[];
  lignes: (Objet & { ressource_id: number; projet_id: number; element_id: number; mois: string })[];
  mesures: (Objet & { ressource_id: number; element_id: number })[];
  monnaie: string;
}
const cles = (o: object) => Object.keys(o).sort();
const nombres = (n: number) => Math.round(n * 100) / 100;

describe('Arrêtés : routes /api/arretes (SPEC §12.7 points 11 et 12)', () => {
  const ctx = useTestApp(() => horloge.jour);
  const monde = async (jour = J_FEVRIER): Promise<MondeMesures> => {
    horloge.jour = jour;
    return mondeArretes(ctx);
  };
  const lire = async (qui: Acteur, id: number, requete = '?debut=2027-01'): Promise<Lecture> => {
    const r = await appel(ctx, qui).get(`/api/arretes/${id}${requete}`);
    expect(r.statusCode, r.body).toBe(200);
    return r.json() as Lecture;
  };
  const ligne = (l: Lecture, ressource: number, element: number, mois: string) =>
    l.lignes.find(
      (x) => x.ressource_id === ressource && x.element_id === element && x.mois === mois,
    );

  it("ARR-1 : date d'arrêté future : 422 date_future, aucune ligne écrite", async () => {
    const m = await monde('2027-02-20');
    const r = await sansEffet(ctx, 422, () =>
      appel(ctx, m.adm).post('/api/arretes', { nom: 'Futur', date_arrete: '2027-02-21' }),
    );
    expect(r.json()).toEqual({ erreur: "Date d'arrêté future", code: 'date_future' });
    const { rows } = await ctx.pool.query('SELECT 1 FROM arrete');
    expect(rows).toHaveLength(0);
    // La date du jour elle-même est acceptée.
    const ok = await appel(ctx, m.adm).post('/api/arretes', {
      nom: 'Jour',
      date_arrete: '2027-02-20',
    });
    expect(ok.statusCode).toBe(201);
  });

  it('ARR-2 : nom déjà utilisé (casse ignorée) : 422 nom_existant, base inchangée ; le même nom par C : 201', async () => {
    const m = await monde();
    await enregistrer(ctx, m.adm, 'Février');
    const r = await sansEffet(ctx, 422, () =>
      appel(ctx, m.adm).post('/api/arretes', { nom: 'février', date_arrete: J_FEVRIER }),
    );
    expect(r.json()).toEqual({ erreur: 'Nom déjà utilisé', code: 'nom_existant' });
    const c = await appel(ctx, m.c).post('/api/arretes', {
      nom: 'Février',
      date_arrete: J_FEVRIER,
    });
    expect(c.statusCode).toBe(201);
  });

  it("ARR-3 : C lit l'arrêté de ARC-1 : PT seul, Alice et Dave, montants compris ; sa liste le contient", async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const l = await lire(m.c, a.id);
    expect(l.projets.map((p) => p.projet_id)).toEqual([m.pt.id]);
    expect(l.ressources.map((r) => r.ressource_id)).toEqual([m.alice.id, m.dave.id]);
    expect(new Set(l.lignes.map((x) => x.projet_id))).toEqual(new Set([m.pt.id]));
    expect(ligne(l, m.alice.id, m.a1.id, '2027-02')).toMatchObject({
      realise: 1,
      realise_cout: 400,
      reste: 1.5,
      reste_cout: 600,
    });
    const liste = (await appel(ctx, m.c).get('/api/arretes')).json() as ArreteResume[];
    expect(liste.map((x) => x.id)).toEqual([a.id]);
  });

  it("ARR-4 : H lit l'arrêté de ARC-1 : Q et Erin ; K : 404, absent de sa liste", async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const l = await lire(m.h, a.id);
    expect(l.projets.map((p) => p.projet_id)).toEqual([m.q.id]);
    expect(l.ressources.map((r) => r.ressource_id)).toEqual([m.erin.id]);
    await sansEffet(ctx, 404, () => appel(ctx, m.k).get(`/api/arretes/${a.id}?debut=2027-01`));
    expect((await appel(ctx, m.k).get('/api/arretes')).json()).toEqual([]);
  });

  it('ARR-5 : arrêté de C (A = 15/02/2027) : PT seul ; Adm le lit en entier ; H : 404', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.c, 'Chef');
    const adm = await lire(m.adm, a.id);
    expect(adm.projets.map((p) => p.projet_id)).toEqual([m.pt.id]);
    expect(adm.lignes.length).toBeGreaterThan(0);
    await sansEffet(ctx, 404, () => appel(ctx, m.h).get(`/api/arretes/${a.id}?debut=2027-01`));
  });

  it('ARR-6 : leader métier et rôle ressource : 403 partout, base inchangée', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    for (const qui of [m.l, m.alice]) {
      for (const [verbe, url] of [
        ['post', '/api/arretes'],
        ['get', '/api/arretes'],
        ['get', `/api/arretes/${a.id}?debut=2027-01`],
        ['get', `/api/arretes/${a.id}/export`],
        ['delete', `/api/arretes/${a.id}`],
      ] as const) {
        const r = await sansEffet(
          ctx,
          403,
          () =>
            verbe === 'post'
              ? appel(ctx, qui).post(url, { nom: 'X', date_arrete: J_FEVRIER })
              : verbe === 'get'
                ? appel(ctx, qui).get(url)
                : appel(ctx, qui).delete(url),
          `${verbe} ${url}`,
        );
        expect(r.json()).toEqual({ erreur: 'Interdit' });
      }
    }
  });

  it('ARR-7 : DELETE par C : 403, base inchangée ; par Adm : 204, arrêté et contenu supprimés', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const r = await sansEffet(ctx, 403, () => appel(ctx, m.c).delete(`/api/arretes/${a.id}`));
    expect(r.json()).toEqual({ erreur: 'Interdit' });
    const d = await appel(ctx, m.adm).delete(`/api/arretes/${a.id}`);
    expect(d.statusCode).toBe(204);
    for (const t of [
      'arrete',
      'arrete_projet',
      'arrete_activite',
      'arrete_ressource',
      'arrete_disponible',
      'arrete_ligne',
    ]) {
      const { rows } = await ctx.pool.query(`SELECT 1 FROM ${t}`);
      expect(rows, t).toHaveLength(0);
    }
    await sansEffet(ctx, 404, () => appel(ctx, m.adm).delete(`/api/arretes/${a.id}`));
  });

  it('ARR-8 : photo figée : A1 renommée, Q supprimé, Erin supprimée : lecture de Adm identique ; H : 404', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const avant = await lire(m.adm, a.id);
    await ctx.pool.query("UPDATE element SET nom = 'Étude' WHERE id = $1", [m.a1.id]);
    await supprimerEnBase(ctx, 'projet', m.q.id);
    await ctx.pool.query(
      'UPDATE utilisateur SET supprime_le = now(), login = NULL, email = NULL, mot_de_passe_hash = NULL, actif = false WHERE id = $1',
      [m.erin.id],
    );
    expect(await lire(m.adm, a.id)).toEqual(avant);
    expect(avant.activites.find((x) => x.element_id === m.a1.id)).toMatchObject({
      wbs: '1',
      nom: 'Conception',
    });
    expect(avant.projets.map((p) => `${p.code} · ${p.nom}`)).toContain('Q · Projet Q');
    expect(avant.ressources.map((r) => r.nom)).toContain('Erin');
    await sansEffet(ctx, 404, () => appel(ctx, m.h).get(`/api/arretes/${a.id}?debut=2027-01`));
  });

  it('ARR-9 : chef sans projet où il écrit : 422 aucun_projet, base inchangée', async () => {
    const m = await monde();
    const r = await sansEffet(ctx, 422, () =>
      appel(ctx, m.k).post('/api/arretes', { nom: 'Vide', date_arrete: J_FEVRIER }),
    );
    expect(r.json()).toEqual({ erreur: 'Aucun projet', code: 'aucun_projet' });
  });

  it('ARR-10-r1 : contenu de ARC-1, ARC-2, ARC-3, ARC-5 : clés exactes (monnaie au premier niveau, D-376), lignes, mesures, vendu', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const l = await lire(m.adm, a.id);
    expect(cles(l)).toEqual(
      [
        'activites',
        'arrete',
        'disponibles',
        'lignes',
        'mesures',
        'mois',
        'monnaie',
        'projets',
        'ressources',
      ].sort(),
    );
    expect(l.monnaie).toBe('EUR');
    expect(cles(l.arrete)).toEqual(['auteur', 'cree_le', 'date_arrete', 'id', 'nom']);
    expect(l.arrete).toMatchObject({
      nom: 'Février',
      date_arrete: '2027-02-15',
      auteur: { id: m.adm.id, nom: 'Adm' },
    });
    expect(l.mois[0]).toBe('2027-01');
    expect(l.mois).toHaveLength(12);
    expect(cles(l.ressources[0]!)).toEqual(
      ['actif', 'equipe_id', 'equipe_nom', 'nom', 'ressource_id', 'taux', 'taux_source'].sort(),
    );
    expect(cles(l.projets[0]!)).toEqual(
      [
        'chef',
        'clos',
        'code',
        'debut_planifie',
        'fin_planifiee',
        'nom',
        'non_recalcule',
        'otp_effectif',
        'parent_id',
        'projet_id',
      ].sort(),
    );
    expect(cles(l.activites[0]!)).toEqual(
      [
        'charge_vendue',
        'debut_planifie',
        'element_id',
        'fin_planifiee',
        'nom',
        'otp_effectif',
        'projet_id',
        'wbs',
      ].sort(),
    );
    expect(cles(l.lignes[0]!)).toEqual(
      [
        'charge',
        'cout',
        'element_id',
        'mois',
        'projet_id',
        'realise',
        'realise_cout',
        'realise_non_valide',
        'realise_non_valide_cout',
        'reste',
        'reste_cout',
        'ressource_id',
        'taux_manquant',
      ].sort(),
    );
    expect(cles(l.mesures[0]!)).toEqual(
      [
        'element_id',
        'projet_id',
        'realise',
        'realise_cout',
        'realise_non_valide',
        'realise_non_valide_cout',
        'reste',
        'reste_cout',
        'ressource_id',
        'taux_manquant',
        'terminaison',
        'terminaison_cout',
      ].sort(),
    );
    // ARC-1 : A1 × Alice.
    expect(ligne(l, m.alice.id, m.a1.id, '2027-01')).toMatchObject({
      realise: 1,
      realise_non_valide: 0,
      reste: 0,
      charge: 1,
      realise_cout: 600,
      reste_cout: 0,
      cout: 600,
      taux_manquant: false,
    });
    expect(ligne(l, m.alice.id, m.a1.id, '2027-02')).toMatchObject({
      realise: 1,
      realise_non_valide: 1,
      reste: 1.5,
      charge: 2.5,
      realise_cout: 400,
      realise_non_valide_cout: 400,
      reste_cout: 600,
      cout: 1000,
    });
    expect(ligne(l, m.alice.id, m.a1.id, '2027-03')).toMatchObject({
      realise: 0,
      reste: 1,
      charge: 1,
      reste_cout: 700,
      cout: 700,
    });
    const mA1 = l.mesures.find((x) => x.ressource_id === m.alice.id && x.element_id === m.a1.id)!;
    expect(mA1).toMatchObject({
      realise: 2,
      realise_cout: 1000,
      realise_non_valide: 1,
      realise_non_valide_cout: 400,
      reste: 2.5,
      reste_cout: 1300,
      terminaison: 4.5,
      terminaison_cout: 2300,
      taux_manquant: false,
    });
    // ARC-2 : A2 × Dave.
    expect(ligne(l, m.dave.id, m.a2.id, '2027-01')).toMatchObject({
      realise: 2,
      realise_cout: 800,
    });
    expect(ligne(l, m.dave.id, m.a2.id, '2027-03')).toMatchObject({ reste: 1, reste_cout: 400 });
    expect(ligne(l, m.dave.id, m.a2.id, '2027-07')).toMatchObject({
      reste: 1,
      reste_cout: 0,
      taux_manquant: true,
    });
    expect(l.mesures.find((x) => x.ressource_id === m.dave.id)).toMatchObject({
      realise: 2,
      realise_cout: 800,
      realise_non_valide: 0,
      reste: 2,
      reste_cout: 400,
      terminaison: 4,
      terminaison_cout: 1200,
      taux_manquant: true,
    });
    // ARC-3 : vendu des activités (6 et 3).
    expect(l.activites.map((x) => x.charge_vendue)).toEqual([6, 3, null]);
    // ARC-5 : Q, B1 × Erin.
    expect(ligne(l, m.erin.id, m.b1.id, '2027-02')).toMatchObject({
      realise: 1,
      realise_cout: 0,
      taux_manquant: false,
    });
    expect(l.lignes).toHaveLength(7);
    // Taux résolus à A (équipe, 400) ; Erin sans taux.
    expect(l.ressources.find((r) => r.ressource_id === m.alice.id)).toMatchObject({
      nom: 'Alice',
      actif: true,
      equipe_nom: 'Dev',
      taux: 400,
      taux_source: 'equipe',
    });
    expect(l.ressources.find((r) => r.ressource_id === m.erin.id)).toMatchObject({
      equipe_id: null,
      equipe_nom: null,
      taux: null,
      taux_source: null,
    });
    // Disponible figé : 21, 20, 23 pour janvier à mars (calendrier par défaut).
    const dispoAlice = l.disponibles
      .filter((d) => d.ressource_id === m.alice.id)
      .map((d) => d.disponible);
    expect(dispoAlice.slice(0, 3)).toEqual([21, 20, 23]);
    expect(nombres(dispoAlice.reduce((s, x) => s + x, 0))).toBe(261);
    expect(l.disponibles.every((d) => l.mois.includes(d.mois))).toBe(true);
  });

  it("ARR-11 : POST : 201 forme exacte, nom rogné ; refus dans l'ordre 401, 403, 400, 422 ; base inchangée", async () => {
    const m = await monde();
    const r = await appel(ctx, m.adm).post('/api/arretes', {
      nom: '  Mon arrêté  ',
      date_arrete: '2027-02-10',
    });
    expect(r.statusCode).toBe(201);
    const a = r.json() as ArreteResume;
    expect(cles(a)).toEqual(['auteur', 'cree_le', 'date_arrete', 'id', 'nom']);
    expect(a).toMatchObject({
      nom: 'Mon arrêté',
      date_arrete: '2027-02-10',
      auteur: { id: m.adm.id, nom: 'Adm' },
    });
    expect(Number.isNaN(Date.parse(a.cree_le))).toBe(false);
    await sansEffet(ctx, 401, () =>
      appel(ctx).post('/api/arretes', { nom: 'X', date_arrete: J_FEVRIER }),
    );
    // 403 avant 400.
    await sansEffet(ctx, 403, () => appel(ctx, m.l).post('/api/arretes', {}));
    const invalides: Objet[] = [
      {},
      { nom: 'X' },
      { date_arrete: J_FEVRIER },
      { nom: '   ', date_arrete: J_FEVRIER },
      { nom: 'x'.repeat(101), date_arrete: J_FEVRIER },
      { nom: 'X', date_arrete: '2027-02-30' },
      { nom: 'X', date_arrete: '2027-2-1' },
      { nom: 'X', date_arrete: '1999-12-31' },
      { nom: 'X', date_arrete: '2100-01-01' },
      { nom: 'X', date_arrete: J_FEVRIER, en_trop: 1 },
      { nom: 5, date_arrete: J_FEVRIER },
    ];
    for (const corps of invalides) {
      const e = await sansEffet(
        ctx,
        400,
        () => appel(ctx, m.adm).post('/api/arretes', corps),
        JSON.stringify(corps),
      );
      expect(e.json()).toEqual({ erreur: 'Données invalides' });
    }
    // 400 avant 422 (date future invalide d'abord par la forme, puis nom existant avant aucun_projet).
    const ok100 = await appel(ctx, m.adm).post('/api/arretes', {
      nom: 'x'.repeat(100),
      date_arrete: J_FEVRIER,
    });
    expect(ok100.statusCode).toBe(201);
    const futurEtDoublon = await sansEffet(ctx, 422, () =>
      appel(ctx, m.adm).post('/api/arretes', { nom: 'mon arrêté', date_arrete: '2027-03-01' }),
    );
    expect((futurEtDoublon.json() as Objet).code).toBe('date_future');
  });

  it("ARR-12 : liste : A décroissante, puis cree_le décroissant, puis id décroissant ; chef : les siens plus ceux d'autrui sur ses projets", async () => {
    const m = await monde();
    const a1 = await enregistrer(ctx, m.adm, 'Ancien', '2027-01-31');
    const a2 = await enregistrer(ctx, m.adm, 'Récent', '2027-02-10');
    const a3 = await enregistrer(ctx, m.adm, 'Même jour', '2027-02-10');
    const liste = (await appel(ctx, m.adm).get('/api/arretes')).json() as ArreteResume[];
    expect(liste.map((x) => x.id)).toEqual([a3.id, a2.id, a1.id]);
    expect(cles(liste[0]!)).toEqual(['auteur', 'cree_le', 'date_arrete', 'id', 'nom']);
    const h = await appel(ctx, m.h).get('/api/arretes');
    expect((h.json() as ArreteResume[]).map((x) => x.id)).toEqual([a3.id, a2.id, a1.id]);
    const own = await enregistrer(ctx, m.h, 'À H', '2027-02-12');
    const k = (await appel(ctx, m.k).get('/api/arretes')).json() as ArreteResume[];
    expect(k).toEqual([]);
    expect(((await appel(ctx, m.h).get('/api/arretes')).json() as ArreteResume[])[0]!.id).toBe(
      own.id,
    );
  });

  it("ARR-13 : lecture : 400 (debut, equipe) puis 404 ; 12 mois depuis debut ; filtre d'équipe sur la copie", async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    await sansEffet(ctx, 401, () => appel(ctx).get(`/api/arretes/${a.id}?debut=2027-01`));
    for (const q of [
      '',
      '?debut=2027-13',
      '?debut=1999-01',
      '?debut=2027-01&equipe=abc',
      '?debut=2027-01&equipe=-1',
    ]) {
      const r = await sansEffet(
        ctx,
        400,
        () => appel(ctx, m.adm).get(`/api/arretes/${a.id}${q}`),
        q,
      );
      expect(r.json()).toEqual({ erreur: 'Données invalides' });
    }
    for (const id of ['0', '9999999', 'abc', '99999999999999999999', '-1']) {
      await sansEffet(
        ctx,
        404,
        () => appel(ctx, m.adm).get(`/api/arretes/${id}?debut=2027-01`),
        id,
      );
    }
    const mars = await lire(m.adm, a.id, '?debut=2027-03');
    expect(mars.mois).toEqual(
      [
        '2027-03',
        '2027-04',
        '2027-05',
        '2027-06',
        '2027-07',
        '2027-08',
        '2027-09',
        '2027-10',
        '2027-11',
        '2027-12',
        '2028-01',
        '2028-02',
      ].slice(0, 12),
    );
    expect(new Set(mars.lignes.map((x) => x.mois))).toEqual(new Set(['2027-03', '2027-07']));
    // `mesures` : toute la vie des paires visibles, indépendante de `debut`.
    expect(mars.mesures.find((x) => x.ressource_id === m.alice.id)).toMatchObject({
      realise: 2,
      reste: 2.5,
    });
    const dev = await lire(m.adm, a.id, `?debut=2027-01&equipe=${m.dev}`);
    expect(dev.ressources.map((r) => r.ressource_id)).toEqual([m.alice.id, m.dave.id]);
    const aucune = await lire(m.adm, a.id, '?debut=2027-01&equipe=aucune');
    expect(aucune.ressources.map((r) => r.ressource_id)).toEqual([m.erin.id]);
    const inconnue = await lire(m.adm, a.id, '?debut=2027-01&equipe=999999');
    expect(inconnue.lignes).toEqual([]);
  });

  it('ARR-14 : migration 030 : six tables, aucune clé étrangère vers projet, utilisateur ou équipe, cascade depuis arrete seulement', async () => {
    const m = await monde();
    const { rows: fk } = await ctx.pool.query<{ t: string; cible: string }>(
      `SELECT c.conrelid::regclass::text AS t, c.confrelid::regclass::text AS cible
         FROM pg_constraint c WHERE c.contype = 'f' AND c.conrelid::regclass::text LIKE 'arrete%'`,
    );
    expect(fk.filter((x) => x.cible !== 'arrete')).toEqual([]);
    expect(new Set(fk.map((x) => x.t))).toEqual(
      new Set([
        'arrete_projet',
        'arrete_activite',
        'arrete_ressource',
        'arrete_disponible',
        'arrete_ligne',
      ]),
    );
    const a = await enregistrer(ctx, m.adm);
    // Un projet, une équipe, un utilisateur supprimés ne sont pas bloqués par l'arrêté.
    await supprimerEnBase(ctx, 'projet', m.q.id);
    await supprimerEnBase(ctx, 'equipe', m.ops);
    const { rows } = await ctx.pool.query('SELECT 1 FROM arrete_ligne WHERE arrete_id = $1', [
      a.id,
    ]);
    expect(rows.length).toBe(7);
    // Unicité (auteur, lower(nom)) en base.
    await expect(
      ctx.pool.query(
        `INSERT INTO arrete (nom, date_arrete, auteur_id, auteur_nom) VALUES ('FÉVRIER', '2027-02-01', $1, 'Adm')`,
        [m.adm.id],
      ),
    ).rejects.toMatchObject({ code: '23505' });
  });

  it('ARR-15 : la photo ne change plus : imputation et planification ajoutées après, lecture identique', async () => {
    const m = await monde();
    const a = await enregistrer(ctx, m.adm);
    const avant = await lire(m.adm, a.id);
    await ctx.pool.query(
      "INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, '2027-04-12', 3)",
      [m.a1.assignation],
    );
    await ctx.pool.query(
      "INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, '2027-02-11', 1)",
      [m.a2.assignation],
    );
    await ctx.pool.query("UPDATE utilisateur SET nom = 'Zoé' WHERE id = $1", [m.alice.id]);
    expect(await lire(m.adm, a.id)).toEqual(avant);
  });

  it('ARR-16 : périmètre : modèle jamais, sous-projet et projet clos en projets propres, projet sans rien exclu, vendu seul inclus ; chef : ses projets seuls', async () => {
    const m = await monde();
    await creerProjet(ctx, m.adm, { code: 'VIDE', nom: 'Projet vide', chef_id: m.c.id });
    const sous = await creerProjet(ctx, m.adm, {
      code: 'SP',
      nom: 'Sous-projet',
      chef_id: m.c.id,
      parent_id: m.pt.id,
    });
    const sp = await activite(ctx, m.adm, sous.id, m.dave, 'Travail SP');
    await planifier(ctx, sp.assignation, '2027-04-12', 2);
    const vendu = await creerProjet(ctx, m.adm, {
      code: 'VEN',
      nom: 'Vendu seul',
      chef_id: m.h.id,
    });
    await creerActivite(ctx, m.adm, vendu.id, { nom: 'Vendue', charge_vendue: 4 });
    const modele = await creerProjet(ctx, m.adm, { code: 'MOD', nom: 'Modèle' });
    await creerActivite(ctx, m.adm, modele.id, { nom: 'Modèle activité', charge_vendue: 2 });
    await ctx.pool.query('UPDATE projet SET est_modele = true WHERE id = $1', [modele.id]);
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.q.id]);
    const a = await enregistrer(ctx, m.adm, 'Tout');
    const tout = await lire(m.adm, a.id);
    expect(tout.projets.map((p) => p.code).sort()).toEqual(['PT', 'Q', 'SP']);
    expect(tout.projets.find((p) => p.code === 'SP')).toMatchObject({ parent_id: m.pt.id });
    expect(tout.projets.find((p) => p.code === 'Q')).toMatchObject({ clos: true });
    // Projet à vendu seul : sans ligne, donc absent de la lecture, mais copié dans l'arrêté.
    const { rows } = await ctx.pool.query<{ code: string }>(
      'SELECT code FROM arrete_projet WHERE arrete_id = $1 ORDER BY code',
      [a.id],
    );
    expect(rows.map((r) => r.code)).toEqual(['PT', 'Q', 'SP', 'VEN']);
    // Chef H : Q et VEN seulement, jamais PT ni SP.
    const ah = await enregistrer(ctx, m.h, 'De H');
    const { rows: h } = await ctx.pool.query<{ code: string }>(
      'SELECT code FROM arrete_projet WHERE arrete_id = $1 ORDER BY code',
      [ah.id],
    );
    expect(h.map((r) => r.code)).toEqual(['Q', 'VEN']);
  });

  it('ARC-8 : planning non recalculé : PT vrai après une modification postérieure au calcul, Q faux', async () => {
    const m = await monde();
    await appel(ctx, m.adm).patch(`/api/activites/${m.a1.id}`, { nom: 'Conception 2' });
    const a = await enregistrer(ctx, m.adm);
    const l = await lire(m.adm, a.id);
    expect(l.projets.find((p) => p.projet_id === m.pt.id)!.non_recalcule).toBe(true);
    expect(l.projets.find((p) => p.projet_id === m.q.id)!.non_recalcule).toBe(false);
    // Aucun calcul : vrai pour tout projet non clos.
    await ctx.pool.query('DELETE FROM dernier_calcul');
    const b = await enregistrer(ctx, m.adm, 'Sans calcul');
    const lb = await lire(m.adm, b.id);
    expect(lb.projets.every((p) => p.non_recalcule === true)).toBe(true);
  });
});

// Lot calcul-global (D-318) : calcul global, droits, corps strict, dernier calcul. CGL-1 à CGL-11, CGL-13 (D-456),
// CGL-14 à CGL-18 (D-458), CGL-19 à CGL-23 (D-491).
// Valeurs attendues recopiées de SPEC §6 « Calcul global (calcul-global, D-318) », cas CG-1 à CG-17
// (jeu de 5.5 : D0 = lundi 04/01/2027, Alice et Bob 1 j/jour, affectations à 100 %).
import { describe, expect, it } from 'vitest';
import { buildApp, type AppDeps } from '../src/app.js';
import { redaterJalonsClos } from '../src/planning/jalons-clos.js';
import { testConfig, useTestApp, type TestCtx } from './helpers.js';
import { affecter, appel, corps, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import { creerActivite, creerDependance, creerJalon } from './lot1-t2-helpers.js';
import {
  calculer,
  datesActivite,
  datesProjet,
  empreinte,
  jours,
  tache,
  travail,
} from './lot2a-helpers.js';
import { LEADER } from './droits-helpers.js';
import { imputer } from './lot4a-helpers.js';

const D0 = '2027-01-04';
const calcul = { d0: D0 };
const plein = (...n: number[]) =>
  jours(...n).map((jour) => ({ jour, charge: 1, surcharge: false }));

interface Acteurs {
  admin: Acteur;
  c1: Acteur;
  c2: Acteur;
  alice: Acteur;
  bob: Acteur;
}

async function acteurs(ctx: TestCtx): Promise<Acteurs> {
  return {
    admin: await creerActeur(ctx, 'admin@example.test', 'administrateur'),
    c1: await creerActeur(ctx, 'c1@example.test', 'chef_de_projet'),
    c2: await creerActeur(ctx, 'c2@example.test', 'chef_de_projet'),
    alice: await creerActeur(ctx, 'alice@example.test', 'ressource', true),
    bob: await creerActeur(ctx, 'bob@example.test', 'ressource', true),
  };
}

const dernier = (ctx: TestCtx, qui: Acteur | undefined) =>
  appel(ctx, qui).get('/api/calcul/dernier');

async function clore(ctx: TestCtx, projetId: number): Promise<void> {
  await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [projetId]);
}

/** CG-2 : P1 et P2 ; A (P1) Alice 3 j → FD → B (P2) Bob 2 j. */
async function donneesCg2(ctx: TestCtx, a: Acteurs) {
  const p1 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
  const p2 = await creerProjet(ctx, a.admin, { chef_id: a.c2.id });
  await affecter(ctx, p1.id, a.alice.id);
  await affecter(ctx, p2.id, a.bob.id);
  const ta = await tache(ctx, a.admin, p1.id, a.alice.id, 3);
  const tb = await tache(ctx, a.admin, p2.id, a.bob.id, 2);
  await creerDependance(ctx, a.admin, p2.id, ta.activite.id, tb.activite.id);
  return { p1, p2, ta, tb };
}

describe('Calcul global (SPEC §6 « Calcul global », D-318)', () => {
  const ctx = useTestApp();

  it('CGL-1 : CG-1, le chef de P2 (sans écriture sur P1) lance le calcul global : P1 (rang 1) prend Alice d’abord', async () => {
    const a = await acteurs(ctx);
    const p1 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    const p2 = await creerProjet(ctx, a.admin, { chef_id: a.c2.id });
    const { rows } = await ctx.pool.query<{ id: number; rang: number }>(
      'SELECT id, rang FROM projet WHERE id = ANY($1) ORDER BY rang',
      [[p1.id, p2.id]],
    );
    expect(rows.map((r) => r.id)).toEqual([p1.id, p2.id]);
    await affecter(ctx, p1.id, a.alice.id);
    await affecter(ctx, p2.id, a.alice.id);
    const t2 = await tache(ctx, a.admin, p2.id, a.alice.id, 2);
    // Données initiales : P2 calculé alors que P1 n'a aucune activité.
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await travail(ctx, t2.assignation.id)).toEqual(plein(4, 5));

    const t1 = await tache(ctx, a.admin, p1.id, a.alice.id, 2);
    const res = await calculer(ctx, a.c2, calcul);
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res).projets).toEqual([p1.id, p2.id]);
    expect(await travail(ctx, t1.assignation.id)).toEqual(plein(4, 5));
    expect(await travail(ctx, t2.assignation.id)).toEqual(plein(6, 7));
    expect(await datesProjet(ctx, p1.id)).toEqual({
      debut_planifie: '2027-01-04',
      fin_planifiee: '2027-01-05',
    });
    expect(await datesProjet(ctx, p2.id)).toEqual({
      debut_planifie: '2027-01-06',
      fin_planifiee: '2027-01-07',
    });
  });

  it('CGL-2 : CG-2, dépendance P1 → P2 calculée dans le même calcul : A du 04 au 06/01, B les 07 et 08/01', async () => {
    const a = await acteurs(ctx);
    const { ta, tb } = await donneesCg2(ctx, a);
    const res = await calculer(ctx, a.c1, calcul);
    expect(res.statusCode, res.body).toBe(200);
    expect(await travail(ctx, ta.assignation.id)).toEqual(plein(4, 5, 6));
    expect(await travail(ctx, tb.assignation.id)).toEqual(plein(7, 8));
  });

  it('CGL-3 : CG-3, projet clos hors calcul : son travail et ses dates inchangés, consommés comme travail externe', async () => {
    const a = await acteurs(ctx);
    const p3 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    const p1 = await creerProjet(ctx, a.admin, { chef_id: a.c2.id });
    await affecter(ctx, p3.id, a.alice.id);
    await affecter(ctx, p1.id, a.alice.id);
    const t3 = await tache(ctx, a.admin, p3.id, a.alice.id, 2);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await travail(ctx, t3.assignation.id)).toEqual(plein(4, 5));
    await clore(ctx, p3.id);
    const activite3 = await datesActivite(ctx, t3.activite.id);
    const projet3 = await datesProjet(ctx, p3.id);

    const t1 = await tache(ctx, a.admin, p1.id, a.alice.id, 2);
    const res = await calculer(ctx, a.admin, calcul);
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res).projets).toEqual([p1.id]);
    expect(await travail(ctx, t3.assignation.id)).toEqual(plein(4, 5));
    expect(await datesActivite(ctx, t3.activite.id)).toEqual(activite3);
    expect(await datesProjet(ctx, p3.id)).toEqual(projet3);
    expect(await travail(ctx, t1.assignation.id)).toEqual(plein(6, 7));
  });

  it('CGL-4 : CG-4, modèle hors calcul : aucun travail, dates null ; projets = [P1]', async () => {
    const a = await acteurs(ctx);
    const res0 = await appel(ctx, a.admin).post('/api/modeles', {
      code: 'M',
      nom: 'Modèle',
      date_debut: D0,
    });
    expect(res0.statusCode).toBe(201);
    const m = corps(res0) as { id: number };
    const p1 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    await affecter(ctx, m.id, a.alice.id);
    await affecter(ctx, p1.id, a.alice.id);
    const tm = await tache(ctx, a.admin, m.id, a.alice.id, 2);
    const t1 = await tache(ctx, a.admin, p1.id, a.alice.id, 2);
    const res = await calculer(ctx, a.admin, calcul);
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res).projets).toEqual([p1.id]);
    expect(await travail(ctx, tm.assignation.id)).toEqual([]);
    expect(await datesActivite(ctx, tm.activite.id)).toMatchObject({
      debut_planifie: null,
      fin_planifiee: null,
    });
    expect(await datesProjet(ctx, m.id)).toEqual({ debut_planifie: null, fin_planifiee: null });
    expect(await travail(ctx, t1.assignation.id)).toEqual(plein(4, 5));
  });

  it('CGL-13 : CG-8, activité puis projet clos sans calcul entre les deux : planifié périmé supprimé au calcul suivant', async () => {
    const a = await acteurs(ctx);
    const p1 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    const p3 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    await affecter(ctx, p1.id, a.alice.id);
    await affecter(ctx, p3.id, a.alice.id);
    const a3 = await tache(ctx, a.admin, p3.id, a.alice.id, 4);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await travail(ctx, a3.assignation.id)).toEqual(plein(4, 5, 6, 7));
    await imputer(ctx, a.alice, D0, [
      {
        assignation_id: a3.assignation.id,
        imputations: jours(4, 5).map((jour) => ({ jour, charge: 1 })),
      },
    ]);
    const api = appel(ctx, a.admin);
    expect((await api.patch(`/api/activites/${a3.activite.id}`, { close: true })).statusCode).toBe(
      200,
    );
    expect((await api.patch(`/api/projets/${p3.id}`, { clos: true })).statusCode).toBe(200);
    const a1 = await tache(ctx, a.admin, p1.id, a.alice.id, 2);
    for (let passe = 1; passe <= 2; passe += 1) {
      expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
      expect(await travail(ctx, a3.assignation.id), `calcul ${passe}`).toEqual([]);
      expect(await travail(ctx, a1.assignation.id), `calcul ${passe}`).toEqual(plein(6, 7));
      const { lignes } = (await api.get('/api/charge?debut=2027-01')).json() as {
        lignes: { projet_id: number; mois: string; reel: number; planifie: number }[];
      };
      const deP3 = lignes.filter((l) => l.projet_id === p3.id && l.mois === '2027-01');
      expect(deP3.map((l) => [l.reel, l.planifie])).toEqual([[2, 0]]);
    }
  });

  it('CGL-5 : CG-5, sous-projets compris, sous-projet d’un projet clos exclu ; nombre_projets = 2 avant et après', async () => {
    const a = await acteurs(ctx);
    const p1 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    const s1 = await creerProjet(ctx, a.admin, { chef_id: a.c2.id, parent_id: p1.id });
    const p3 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    await creerProjet(ctx, a.admin, { chef_id: a.c1.id, parent_id: p3.id });
    await clore(ctx, p3.id);
    expect(
      (await appel(ctx, a.admin).post('/api/modeles', { code: 'M', nom: 'M', date_debut: D0 }))
        .statusCode,
    ).toBe(201);
    const avant = await dernier(ctx, a.admin);
    expect(avant.statusCode, avant.body).toBe(200);
    expect(corps(avant).nombre_projets).toBe(2);
    const res = await calculer(ctx, a.admin, calcul);
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res).projets).toEqual([p1.id, s1.id]);
    expect(corps(await dernier(ctx, a.admin)).nombre_projets).toBe(2);
  });

  it('CGL-6 : corps strict : `projets`, clé inconnue, d0 mal formé → 400, base inchangée', async () => {
    const a = await acteurs(ctx);
    const { p1 } = await donneesCg2(ctx, a);
    const avant = await empreinte(ctx);
    for (const corpsInvalide of [
      { projets: [p1.id] },
      { projets: [p1.id], d0: D0 },
      { projets: [] },
      { x: 1 },
      { d0: '2027-13-40' },
      { d0: 4 },
    ]) {
      const res = await calculer(ctx, a.admin, corpsInvalide);
      expect(res.statusCode, JSON.stringify(corpsInvalide)).toBe(400);
      expect(corps(res)).toEqual({ erreur: 'Données invalides' });
    }
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('CGL-7 : droits : leader 200 ; ressource 403 (même avec un corps invalide), 401 sans session, base inchangée', async () => {
    const a = await acteurs(ctx);
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    await donneesCg2(ctx, a);
    const avant = await empreinte(ctx);
    const r403 = await calculer(ctx, a.alice, calcul);
    expect(r403.statusCode).toBe(403);
    expect(corps(r403)).toEqual({ erreur: 'Interdit' });
    expect((await calculer(ctx, a.alice, { projets: [1] })).statusCode).toBe(403);
    expect((await calculer(ctx, undefined, calcul)).statusCode).toBe(401);
    expect(await empreinte(ctx)).toEqual(avant);
    const res = await calculer(ctx, leader, calcul);
    expect(res.statusCode, res.body).toBe(200);
  });

  it('CGL-9 : CG-6, dernier calcul : null, puis { date, utilisateur_id, nom, d0 } ; inchangé après 422 et 400', async () => {
    const a = await acteurs(ctx);
    await ctx.pool.query('UPDATE utilisateur SET nom = $1 WHERE id = $2', ['Chef Deux', a.c2.id]);
    const { p1, p2, tb } = await donneesCg2(ctx, a);
    const vide = await dernier(ctx, a.c2);
    expect(vide.statusCode, vide.body).toBe(200);
    expect(corps(vide).dernier).toBeNull();

    const debut = Date.now();
    expect((await calculer(ctx, a.c2, calcul)).statusCode).toBe(200);
    const fin = Date.now();
    const lu = corps(await dernier(ctx, a.c2)).dernier as {
      date: string;
      utilisateur_id: number | null;
      nom: string | null;
      d0: string;
    };
    expect(Object.keys(lu).sort()).toEqual(['d0', 'date', 'nom', 'utilisateur_id']);
    expect({ utilisateur_id: lu.utilisateur_id, nom: lu.nom, d0: lu.d0 }).toEqual({
      utilisateur_id: a.c2.id,
      nom: 'Chef Deux',
      d0: D0,
    });
    const instant = Date.parse(lu.date);
    expect(instant).toBeGreaterThanOrEqual(debut - 1000);
    expect(instant).toBeLessThanOrEqual(fin + 1000);

    // Cycle entre P1 et P2 posé en base (DEPX-7) : 422, dernier calcul inchangé. Révision -r1 (D-271) : le
    // déclencheur `dependance_controles` refuse un cycle direct ; cycle par l'agrégation d'un parent,
    // Par (P1) → B (P2) → Enf (P1, enfant de Par), comme DPA-19.
    const par = await creerActivite(ctx, a.admin, p1.id, { nom: 'Parent' });
    const enf = await creerActivite(ctx, a.admin, p1.id, { nom: 'Enfant', parent_id: par.id });
    await ctx.pool.query(
      `INSERT INTO dependance (projet_id, predecesseur_id, successeur_id)
       VALUES ($1, $2, $3), ($4, $5, $6)`,
      [p2.id, par.id, tb.activite.id, p1.id, tb.activite.id, enf.id],
    );
    const refus = await calculer(ctx, a.admin, calcul);
    expect(refus.statusCode, refus.body).toBe(422);
    expect(corps(refus).code).toBe('cycle_dependances');
    expect(corps(await dernier(ctx, a.admin)).dernier).toEqual(lu);
    expect((await calculer(ctx, a.admin, { projets: [p1.id] })).statusCode).toBe(400);
    expect(corps(await dernier(ctx, a.admin)).dernier).toEqual(lu);
  });

  it('CGL-10 : CG-7, utilisateur supprimé : utilisateur_id null, nom null', async () => {
    const a = await acteurs(ctx);
    await donneesCg2(ctx, a);
    const u = await creerActeur(ctx, 'u@example.test', 'chef_de_projet');
    expect((await calculer(ctx, u, calcul)).statusCode).toBe(200);
    await ctx.pool.query('DELETE FROM session WHERE utilisateur_id = $1', [u.id]);
    await ctx.pool.query('DELETE FROM utilisateur WHERE id = $1', [u.id]);
    expect(corps(await dernier(ctx, a.admin)).dernier).toMatchObject({
      utilisateur_id: null,
      nom: null,
      d0: D0,
    });
  });

  it('CGL-11 : GET /api/calcul/dernier : administrateur, leader, chef 200 ; ressource 403 ; 401 ; aucune écriture', async () => {
    const a = await acteurs(ctx);
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    await donneesCg2(ctx, a);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    const avant = await empreinte(ctx);
    for (const qui of [a.admin, leader, a.c1]) {
      const res = await dernier(ctx, qui);
      expect(res.statusCode, res.body).toBe(200);
      expect(Object.keys(corps(res)).sort()).toEqual(['dernier', 'nombre_projets']);
    }
    const r403 = await dernier(ctx, a.alice);
    expect(r403.statusCode).toBe(403);
    expect(corps(r403)).toEqual({ erreur: 'Interdit' });
    expect((await dernier(ctx, undefined)).statusCode).toBe(401);
    expect(await empreinte(ctx)).toEqual(avant);
  });
});

describe('Calcul global : date du serveur par défaut (D-318 point 3)', () => {
  const ctx = useTestApp(() => D0);

  it('CGL-12 : `{}` → 200, d0 = date du serveur', async () => {
    const a = await acteurs(ctx);
    const { ta } = await donneesCg2(ctx, a);
    const res = await calculer(ctx, a.admin, {});
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res).d0).toBe(D0);
    expect(await travail(ctx, ta.assignation.id)).toEqual(plein(4, 5, 6));
  });
});

describe('Calcul global : dates des activités closes d’un projet clos (D-458)', () => {
  const ctx = useTestApp();

  /** CG-9 jusqu'à la clôture de P3, sans calcul après le premier ; `reel` : jours de janvier imputés sur a3. */
  async function donneesCg9(reel: number[], sousProjet = false) {
    const a = await acteurs(ctx);
    const p1 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    const q = sousProjet ? await creerProjet(ctx, a.admin, { chef_id: a.c1.id }) : null;
    if (q) await creerJalon(ctx, a.admin, q.id, { type: 'fixe', date_validee: '2027-01-08' });
    const p3 = await creerProjet(ctx, a.admin, {
      chef_id: a.c1.id,
      ...(q ? { parent_id: q.id } : {}),
    });
    await affecter(ctx, p1.id, a.bob.id);
    await affecter(ctx, p3.id, a.alice.id);
    const g = await creerActivite(ctx, a.admin, p3.id);
    const a3 = await tache(ctx, a.admin, p3.id, a.alice.id, 4, { parent_id: g.id });
    const b = await tache(ctx, a.admin, p1.id, a.bob.id, 2);
    await creerDependance(ctx, a.admin, p1.id, a3.activite.id, b.activite.id);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await travail(ctx, a3.assignation.id)).toEqual(plein(4, 5, 6, 7));
    expect(await travail(ctx, b.assignation.id)).toEqual(plein(8, 11));
    if (reel.length > 0) {
      await imputer(ctx, a.alice, D0, [
        {
          assignation_id: a3.assignation.id,
          imputations: jours(...reel).map((jour) => ({ jour, charge: 1 })),
        },
      ]);
    }
    const api = appel(ctx, a.admin);
    for (const [adresse, corpsClos] of [
      [`/api/activites/${a3.activite.id}`, { close: true }],
      [`/api/activites/${g.id}`, { close: true }],
      [`/api/projets/${p3.id}`, { clos: true }],
      ...(q ? [[`/api/projets/${q.id}`, { clos: true }] as const] : []),
    ] as const) {
      expect((await api.patch(adresse, corpsClos)).statusCode, adresse).toBe(200);
    }
    return { a, p1, p3, q, g, a3, b };
  }

  const dates = (debut: string | null, fin: string | null) => ({
    debut_planifie: debut,
    fin_planifiee: fin,
  });

  it('CGL-14 : CG-9, dates de l’activité, de sa parente et du projet = réel ; successeur d’un autre projet avancé', async () => {
    const { a, p3, g, a3, b } = await donneesCg9([4, 5]);
    for (let passe = 1; passe <= 2; passe += 1) {
      expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
      const attendu = dates('2027-01-04', '2027-01-05');
      for (const id of [a3.activite.id, g.id]) {
        expect(await datesActivite(ctx, id), `calcul ${passe}`).toEqual({
          ...attendu,
          drapeaux: [],
        });
      }
      expect(await datesProjet(ctx, p3.id), `calcul ${passe}`).toEqual(attendu);
      expect(await travail(ctx, b.assignation.id), `calcul ${passe}`).toEqual(plein(6, 7));
    }
  });

  it('CGL-15 : CG-10, aucun réel : aucune date, dépendance ignorée', async () => {
    const { a, p3, g, a3, b } = await donneesCg9([]);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    const attendu = dates(null, null);
    for (const id of [a3.activite.id, g.id]) {
      expect(await datesActivite(ctx, id)).toEqual({ ...attendu, drapeaux: [] });
    }
    expect(await datesProjet(ctx, p3.id)).toEqual(attendu);
    expect(await travail(ctx, b.assignation.id)).toEqual(plein(4, 5));
  });

  it('CGL-16 : CG-11, calcul refusé (422) : planifié périmé et dates inchangés', async () => {
    const { a, p1, a3 } = await donneesCg9([4, 5]);
    const fautive = await creerActivite(ctx, a.admin, p1.id);
    await ctx.pool.query("UPDATE activite SET mode = 'ETAL' WHERE id = $1", [fautive.id]);
    const avant = await empreinte(ctx);
    const res = await calculer(ctx, a.admin, calcul);
    expect(res.statusCode).toBe(422);
    expect(corps(res)).toEqual({
      erreur: 'Calcul impossible',
      code: 'entree_invalide',
      ids: [fautive.id],
    });
    expect(await empreinte(ctx)).toEqual(avant);
    expect(await travail(ctx, a3.assignation.id)).toEqual(plein(4, 5, 6, 7));
    expect(await datesActivite(ctx, a3.activite.id)).toMatchObject(
      dates('2027-01-04', '2027-01-07'),
    );
  });

  it('CGL-18 : CG-13, projet parent clos réagrégé, sous-projet et jalon compris', async () => {
    const { a, p3, q } = await donneesCg9([4, 5], true);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await datesProjet(ctx, p3.id)).toEqual(dates('2027-01-04', '2027-01-05'));
    expect(await datesProjet(ctx, q!.id)).toEqual(dates('2027-01-04', '2027-01-08'));
  });

  it('CGL-17 : CG-12, activité close d’un modèle : planifié et dates épargnés', async () => {
    const a = await acteurs(ctx);
    const m = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    await affecter(ctx, m.id, a.alice.id);
    const t = await tache(ctx, a.admin, m.id, a.alice.id, 2);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    await ctx.pool.query('UPDATE projet SET est_modele = true WHERE id = $1', [m.id]);
    await ctx.pool.query('UPDATE activite SET close = true WHERE id = $1', [t.activite.id]);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await travail(ctx, t.assignation.id)).toEqual(plein(4, 5));
    const attendu = dates('2027-01-04', '2027-01-05');
    expect(await datesActivite(ctx, t.activite.id)).toMatchObject(attendu);
    expect(await datesProjet(ctx, m.id)).toEqual(attendu);
  });
});

describe('Calcul global : jalons flottants d’un projet clos (D-491)', () => {
  const ctx = useTestApp();

  const dateJalon = async (id: number) =>
    (
      await ctx.pool.query<{ d: string | null }>(
        'SELECT date_planifiee::text AS d FROM jalon WHERE id = $1',
        [id],
      )
    ).rows[0]!.d;

  /** CG-14, CG-15 (`chaine`) ou CG-17 (`parente`), jusqu'à la clôture de P3 ; `reel` : jours de janvier imputés sur a3. */
  async function donnees(
    reel: number[],
    chaine = false,
    parente = false,
    lien: 'FD' | 'DD et FF' | 'vers parente' | 'depuis parente' = 'FD',
  ) {
    const a = await acteurs(ctx);
    const p1 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    const p3 = await creerProjet(ctx, a.admin, { chef_id: a.c1.id });
    await affecter(ctx, p1.id, a.bob.id);
    await affecter(ctx, p3.id, a.alice.id);
    const g = await creerActivite(ctx, a.admin, p3.id);
    const a3 = await tache(ctx, a.admin, p3.id, a.alice.id, 4, { parent_id: g.id });
    const g1 = parente ? await creerActivite(ctx, a.admin, p1.id) : null;
    const x = g1 ? await tache(ctx, a.admin, p1.id, a.bob.id, 2, { parent_id: g1.id }) : null;
    if (g1) await tache(ctx, a.admin, p1.id, a.bob.id, 1, { parent_id: g1.id });
    const b = await tache(ctx, a.admin, p1.id, a.bob.id, 2);
    const gj = lien === 'vers parente' ? await creerActivite(ctx, a.admin, p3.id) : null;
    const j = await creerJalon(ctx, a.admin, p3.id, gj ? { parent_id: gj.id } : {});
    if (lien === 'DD et FF') {
      await creerDependance(ctx, a.admin, p3.id, a3.activite.id, j.id, { type: 'DD' });
      await creerDependance(ctx, a.admin, p3.id, g.id, j.id, { type: 'FF', delai: 1 });
    } else {
      const avant = lien === 'depuis parente' ? g.id : a3.activite.id;
      await creerDependance(ctx, a.admin, p3.id, avant, gj?.id ?? j.id);
    }
    if (g1 && x) {
      const k = await creerJalon(ctx, a.admin, p3.id);
      await creerDependance(ctx, a.admin, p3.id, g1.id, j.id);
      await creerDependance(ctx, a.admin, p3.id, x.activite.id, k.id);
    }
    const g2 = chaine ? await creerActivite(ctx, a.admin, p3.id) : null;
    const j2 = g2 ? await creerJalon(ctx, a.admin, p3.id, { parent_id: g2.id }) : null;
    const j3 = chaine
      ? await creerJalon(ctx, a.admin, p3.id, { date_validee: '2027-01-12' })
      : null;
    if (j2) await creerDependance(ctx, a.admin, p3.id, j.id, j2.id, { delai: 1 });
    await creerDependance(ctx, a.admin, p1.id, (j2 ?? j).id, b.activite.id);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    const tard = lien === 'DD et FF';
    expect(await dateJalon(j.id)).toBe(tard ? '2027-01-08' : '2027-01-07');
    if (!chaine) {
      expect(await travail(ctx, b.assignation.id)).toEqual(tard ? plein(11, 12) : plein(8, 11));
    }
    if (reel.length > 0) {
      await imputer(ctx, a.alice, D0, [
        {
          assignation_id: a3.assignation.id,
          imputations: jours(...reel).map((jour) => ({ jour, charge: 1 })),
        },
      ]);
    }
    const api = appel(ctx, a.admin);
    for (const id of [a3.activite.id, g.id, ...(g2 ? [g2.id] : []), ...(gj ? [gj.id] : [])]) {
      expect((await api.patch(`/api/activites/${id}`, { close: true })).statusCode).toBe(200);
    }
    expect((await api.patch(`/api/projets/${p3.id}`, { clos: true })).statusCode).toBe(200);
    return { a, p3, a3, b, j, g2, j2, j3 };
  }

  it('CGL-19 : CG-14, jalon ramené à la fin réelle, successeur d’un autre projet avancé', async () => {
    const { a, p3, b, j } = await donnees([4, 5]);
    for (let passe = 1; passe <= 2; passe += 1) {
      expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
      expect(await dateJalon(j.id), `calcul ${passe}`).toBe('2027-01-05');
      expect(await datesProjet(ctx, p3.id), `calcul ${passe}`).toEqual({
        debut_planifie: '2027-01-04',
        fin_planifiee: '2027-01-05',
      });
      expect(await travail(ctx, b.assignation.id), `calcul ${passe}`).toEqual(plein(6, 7));
    }
  });

  it('CGL-20 : CG-15, chaîne de jalons, parente et projet réagrégés, jalon sans lien inchangé', async () => {
    const { a, p3, b, j, g2, j2, j3 } = await donnees([4, 5], true);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect([await dateJalon(j.id), await dateJalon(j2!.id), await dateJalon(j3!.id)]).toEqual([
      '2027-01-05',
      '2027-01-06',
      '2027-01-12',
    ]);
    expect(await datesActivite(ctx, g2!.id)).toMatchObject({
      debut_planifie: '2027-01-06',
      fin_planifiee: '2027-01-06',
    });
    expect(await datesProjet(ctx, p3.id)).toEqual({
      debut_planifie: '2027-01-04',
      fin_planifiee: '2027-01-12',
    });
    expect(await travail(ctx, b.assignation.id)).toEqual(plein(7, 8));
  });

  it('CGL-21 : CG-16, aucun réel : jalon au début du projet', async () => {
    const { a, a3, b, j } = await donnees([]);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await datesActivite(ctx, a3.activite.id)).toMatchObject({
      debut_planifie: null,
      fin_planifiee: null,
    });
    expect(await dateJalon(j.id)).toBe('2027-01-04');
    expect(await travail(ctx, b.assignation.id)).toEqual(plein(5, 6));
  });

  it('CGL-22 : CG-17, prédécesseur parente d’un projet calculé : ses dates enregistrées', async () => {
    const { a, p3, b, j } = await donnees([4, 5], false, true);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await dateJalon(j.id)).toBe('2027-01-06');
    expect(await datesProjet(ctx, p3.id)).toEqual({
      debut_planifie: '2027-01-04',
      fin_planifiee: '2027-01-06',
    });
    expect(await travail(ctx, b.assignation.id)).toEqual(plein(7, 8));
  });

  it('CGL-24 : CG-18, jalon lié au début et à la fin d’une activité corrigée', async () => {
    const { a, b, j } = await donnees([4, 5], false, false, 'DD et FF');
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await dateJalon(j.id)).toBe('2027-01-06');
    expect(await travail(ctx, b.assignation.id)).toEqual(plein(7, 8));
  });

  it('CGL-25 : CG-19, dépendance portée par la parente du jalon', async () => {
    const { a, b, j } = await donnees([4, 5], false, false, 'vers parente');
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await dateJalon(j.id)).toBe('2027-01-05');
    expect(await travail(ctx, b.assignation.id)).toEqual(plein(6, 7));
  });

  it('CGL-26 : CG-20, prédécesseur parente d’une activité corrigée', async () => {
    const { a, b, j } = await donnees([4, 5], false, false, 'depuis parente');
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    expect(await dateJalon(j.id)).toBe('2027-01-05');
    expect(await travail(ctx, b.assignation.id)).toEqual(plein(6, 7));
  });

  it('CGL-23 : longue chaîne de jalons redatée sans débordement de pile', async () => {
    const nb = 5000;
    const element = (id: number, flottant: boolean, jour: string) => ({
      id,
      parent_id: null,
      hors_calcul: true,
      flottant,
      date_validee: null,
      debut: jour,
      fin: jour,
      debut_projet: D0,
    });
    // identifiants décroissants le long de la chaîne : le premier jalon atteint dépend de tous les autres
    const reponses: unknown[][] = [
      Array.from({ length: nb }, (_, i) =>
        // le jalon suivant de la chaîne, et l'activité corrigée
        [...new Set([i + 2, nb + 1])].map((predecesseur_id) => ({
          predecesseur_id,
          successeur_id: i + 1,
          type: 'FD',
          delai: 0,
        })),
      ).flat(),
      [
        ...Array.from({ length: nb }, (_, i) => element(i + 1, true, '2027-01-07')),
        element(nb + 1, false, '2027-01-05'),
      ],
      [{ id: 1, jours: [1, 2, 3, 4, 5], feries: [] }],
      [],
    ];
    const db = { query: () => Promise.resolve({ rows: reponses.shift() }) };
    const changes = await redaterJalonsClos(db as never, [], [nb + 1]);
    expect(changes).toHaveLength(nb);
    expect(reponses).toEqual([]);
  });
});

describe('Calcul global : verrou (D-318 point 3)', () => {
  const ctx = useTestApp();

  it('CGL-8 : verrou tenu au-delà du délai → 409, base et dernier calcul inchangés', async () => {
    await ctx.app.close();
    ctx.app = buildApp({ pool: ctx.pool, config: testConfig(), delaiVerrouCalcul: 300 } as AppDeps);
    await ctx.app.ready();
    const a = await acteurs(ctx);
    await donneesCg2(ctx, a);
    expect((await calculer(ctx, a.admin, calcul)).statusCode).toBe(200);
    const lu = corps(await dernier(ctx, a.admin)).dernier;
    const avant = await empreinte(ctx);
    const client = await ctx.pool.connect();
    await client.query('SELECT pg_advisory_lock(hashtext($1))', ['calcul']);
    try {
      const res = await calculer(ctx, a.c1, { d0: '2027-01-11' });
      expect(res.statusCode).toBe(409);
      expect(corps(res)).toEqual({ erreur: 'Un calcul est déjà en cours' });
    } finally {
      await client.query('SELECT pg_advisory_unlock(hashtext($1))', ['calcul']);
      client.release();
    }
    expect(await empreinte(ctx)).toEqual(avant);
    expect(corps(await dernier(ctx, a.admin)).dernier).toEqual(lu);
  });
});

// Planning de référence et écarts (D-325) : REF-1 à REF-16. Valeurs recopiées de SPEC §7 « Planning de référence et
// écarts (reference, D-325) », points 1 à 8. Tout refus : empreinte de la base relue, inchangée.
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import {
  affecter,
  appel,
  corps,
  creerActeur,
  creerProjet,
  liste,
  type Acteur,
  type Corps,
} from './lot1-helpers.js';
import { creerActivite, creerAssignation, creerJalon, url, type Objet } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { clesProfondes, JOUR, LEADER } from './droits-helpers.js';

const references = (projetId: number | string) => `/api/projets/${projetId}/references`;
const reference = (id: number | string) => `/api/references/${id}`;
const ecarts = (projet: number | string, ref: number | string) =>
  `/api/ecarts?projet=${projet}&reference=${ref}`;
const exportEcarts = (projet: number | string, ref: number | string) =>
  `/api/ecarts/export?projet=${projet}&reference=${ref}`;

type Reponse = { statusCode: number; body: string; json: () => unknown };

/** Refus : code (et corps partiel attendu), empreinte de la base inchangée. */
async function refus(
  ctx: TestCtx,
  envoi: () => Promise<Reponse>,
  code: number,
  attendu?: Record<string, unknown>,
  libelle = '',
): Promise<void> {
  const avant = await empreinte(ctx);
  const res = await envoi();
  expect(res.statusCode, `${libelle} ${res.body}`).toBe(code);
  if (attendu) expect(res.json(), libelle).toMatchObject(attendu);
  expect(await empreinte(ctx), libelle).toEqual(avant);
}

async function nommer(ctx: TestCtx, id: number, nom: string): Promise<void> {
  await ctx.pool.query('UPDATE utilisateur SET nom = $2 WHERE id = $1', [id, nom]);
}

async function dates(ctx: TestCtx, id: number, debut: string, fin: string): Promise<void> {
  await ctx.pool.query(
    'UPDATE activite SET debut_planifie = $2, fin_planifiee = $3 WHERE id = $1',
    [id, debut, fin],
  );
}

async function dateJalon(ctx: TestCtx, id: number, date: string): Promise<void> {
  await ctx.pool.query('UPDATE jalon SET date_planifiee = $2 WHERE id = $1', [id, date]);
}

interface MondeRef {
  admin: Acteur;
  chef: Acteur;
  alice: Acteur;
  bob: Acteur;
  p1: Objet;
  p11: Objet;
  analyse: Objet;
  realisation: Objet;
  dev: Objet;
  tests: Objet;
  livraison: Objet;
  doc: Objet;
  formation: Objet;
  /** Assignations : Analyse (Alice, Bob), Développement, Tests, Documentation, Formation. */
  aAnalyse: Objet;
  bAnalyse: Objet;
  bTests: Objet;
  aFormation: Objet;
}

/** Jeu du point 8, état de la version « Initiale ». */
async function monde(ctx: TestCtx): Promise<MondeRef> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
  await nommer(ctx, chef.id, 'Chef C');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  await nommer(ctx, alice.id, 'Alice');
  const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
  await nommer(ctx, bob.id, 'Bob');
  await ctx.pool.query(
    "INSERT INTO calendrier_ferie (calendrier_id, jour) SELECT id, '2027-01-21' FROM calendrier WHERE est_defaut",
  );
  const p1 = await creerProjet(ctx, admin, { code: 'P1', nom: 'Projet un', chef_id: chef.id });
  const p11 = await creerProjet(ctx, admin, {
    code: 'P1.1',
    nom: 'Sous-projet un',
    chef_id: chef.id,
    parent_id: p1.id,
  });
  for (const r of [alice, bob]) {
    await affecter(ctx, p1.id, r.id);
    await affecter(ctx, p11.id, r.id);
  }
  const analyse = await creerActivite(ctx, admin, p1.id, { nom: 'Analyse' });
  const realisation = await creerActivite(ctx, admin, p1.id, { nom: 'Réalisation' });
  const dev = await creerActivite(ctx, admin, p1.id, {
    nom: 'Développement',
    parent_id: realisation.id,
  });
  const tests = await creerActivite(ctx, admin, p1.id, { nom: 'Tests', parent_id: realisation.id });
  const livraison = await creerJalon(ctx, admin, p1.id, { nom: 'Livraison' });
  const doc = await creerActivite(ctx, admin, p1.id, { nom: 'Documentation' });
  const formation = await creerActivite(ctx, admin, p11.id, { nom: 'Formation' });
  const aAnalyse = await creerAssignation(ctx, admin, analyse.id, alice.id, { charge_assignee: 3 });
  const bAnalyse = await creerAssignation(ctx, admin, analyse.id, bob.id, { charge_assignee: 2 });
  await creerAssignation(ctx, admin, dev.id, alice.id, { charge_assignee: 4 });
  const bTests = await creerAssignation(ctx, admin, tests.id, bob.id, { charge_assignee: 2 });
  await creerAssignation(ctx, admin, doc.id, bob.id, { charge_assignee: 1 });
  const aFormation = await creerAssignation(ctx, admin, formation.id, alice.id, {
    charge_assignee: 0,
  });
  await dates(ctx, analyse.id, '2027-01-04', '2027-01-08');
  await dates(ctx, realisation.id, '2027-01-11', '2027-01-19');
  await dates(ctx, dev.id, '2027-01-11', '2027-01-15');
  await dates(ctx, tests.id, '2027-01-18', '2027-01-19');
  await dateJalon(ctx, livraison.id, '2027-01-20');
  await dates(ctx, doc.id, '2027-01-11', '2027-01-12');
  await dates(ctx, formation.id, '2027-01-11', '2027-01-11');
  return {
    admin,
    chef,
    alice,
    bob,
    p1,
    p11,
    analyse,
    realisation,
    dev,
    tests,
    livraison,
    doc,
    formation,
    aAnalyse,
    bAnalyse,
    bTests,
    aFormation,
  };
}

/** Enregistre une version (201 attendu) et la date du 15/01/2027 (date de la version du point 8). */
async function enregistrer(
  ctx: TestCtx,
  par: Acteur,
  projetId: number,
  nom = 'Initiale',
  creeLe = '2027-01-15T10:00:00Z',
): Promise<Corps & { id: number }> {
  const res = await appel(ctx, par).post(references(projetId), { nom });
  expect(res.statusCode, res.body).toBe(201);
  const r = corps(res) as Corps & { id: number };
  await ctx.pool.query('UPDATE reference SET cree_le = $2 WHERE id = $1', [r.id, creeLe]);
  return r;
}

/** Passe de l'état « Initiale » à l'état actuel du point 8. */
async function modifier(ctx: TestCtx, m: MondeRef): Promise<Objet> {
  const a = appel(ctx, m.admin);
  expect((await a.patch(url.assignation(m.bAnalyse.id), { charge_assignee: 3 })).statusCode).toBe(
    200,
  );
  expect((await a.patch(url.assignation(m.bTests.id), { charge_assignee: 2.5 })).statusCode).toBe(
    200,
  );
  expect((await a.patch(url.assignation(m.aFormation.id), { charge_assignee: 1 })).statusCode).toBe(
    200,
  );
  expect((await a.delete(url.activite(m.doc.id))).statusCode).toBe(204);
  const support = await creerActivite(ctx, m.admin, m.p1.id, { nom: 'Support' });
  await creerAssignation(ctx, m.admin, support.id, m.alice.id, { charge_assignee: 2 });
  await dates(ctx, m.analyse.id, '2027-01-04', '2027-01-11');
  await dates(ctx, m.realisation.id, '2027-01-11', '2027-01-22');
  await dates(ctx, m.dev.id, '2027-01-11', '2027-01-14');
  await dates(ctx, m.tests.id, '2027-01-18', '2027-01-22');
  await dateJalon(ctx, m.livraison.id, '2027-01-25');
  await dates(ctx, support.id, '2027-01-25', '2027-01-29');
  return support;
}

const val = (
  charge_reference: number | null,
  charge_actuelle: number | null,
  ecart_charge: number | null,
  ecart_pourcent: number | null,
  fin_reference: string | null,
  fin_actuelle: string | null,
  ecart_fin: number | null,
) => ({
  charge_reference,
  charge_actuelle,
  ecart_charge,
  ecart_pourcent,
  fin_reference,
  fin_actuelle,
  ecart_fin,
});

describe('Planning de référence : enregistrement (D-325, points 1 à 3)', () => {
  const ctx = useTestApp(() => JOUR);

  it('REF-1 : le chef enregistre « Initiale » → 201, clés exactes ; contenu figé de P1 et P1.1', async () => {
    const m = await monde(ctx);
    const res = await appel(ctx, m.chef).post(references(m.p1.id), { nom: ' Initiale ' });
    expect(res.statusCode, res.body).toBe(201);
    const r = corps(res);
    expect(Object.keys(r).sort()).toEqual(['auteur', 'cree_le', 'id', 'nom']);
    expect(r.nom).toBe('Initiale');
    expect(r.auteur).toBe('Chef C');
    expect(String(r.cree_le)).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/);
    const { rows: ref } = await ctx.pool.query(
      'SELECT projet_id, nom, auteur_id, auteur_nom FROM reference WHERE id = $1',
      [r.id],
    );
    expect(ref).toEqual([
      { projet_id: m.p1.id, nom: 'Initiale', auteur_id: m.chef.id, auteur_nom: 'Chef C' },
    ]);
    const { rows: elements } = await ctx.pool.query(
      `SELECT element_id, parent_id, projet_id, projet_code, projet_nom, projet_rang, wbs, nom, type,
              to_char(debut, 'YYYY-MM-DD') AS debut, to_char(fin, 'YYYY-MM-DD') AS fin
         FROM reference_element WHERE reference_id = $1 ORDER BY projet_rang, element_id`,
      [r.id],
    );
    const e = (
      o: Objet,
      parent: Objet | null,
      p: Objet,
      rang: number,
      wbs: string,
      nom: string,
      type: string,
      debut: string,
      fin: string,
    ) => ({
      element_id: o.id,
      parent_id: parent ? parent.id : null,
      projet_id: p.id,
      projet_code: p.code,
      projet_nom: p.nom,
      projet_rang: rang,
      wbs,
      nom,
      type,
      debut,
      fin,
    });
    expect(elements).toEqual([
      e(m.analyse, null, m.p1, 1, '1', 'Analyse', 'activite', '2027-01-04', '2027-01-08'),
      e(m.realisation, null, m.p1, 1, '2', 'Réalisation', 'activite', '2027-01-11', '2027-01-19'),
      e(
        m.dev,
        m.realisation,
        m.p1,
        1,
        '2.1',
        'Développement',
        'activite',
        '2027-01-11',
        '2027-01-15',
      ),
      e(m.tests, m.realisation, m.p1, 1, '2.2', 'Tests', 'activite', '2027-01-18', '2027-01-19'),
      e(m.livraison, null, m.p1, 1, '3', 'Livraison', 'jalon', '2027-01-20', '2027-01-20'),
      e(m.doc, null, m.p1, 1, '4', 'Documentation', 'activite', '2027-01-11', '2027-01-12'),
      e(m.formation, null, m.p11, 2, '1', 'Formation', 'activite', '2027-01-11', '2027-01-11'),
    ]);
    const { rows: assignations } = await ctx.pool.query(
      `SELECT element_id, ressource_id, ressource_nom, charge::float8 AS charge
         FROM reference_assignation WHERE reference_id = $1 ORDER BY element_id, ressource_id`,
      [r.id],
    );
    expect(assignations).toEqual([
      { element_id: m.analyse.id, ressource_id: m.alice.id, ressource_nom: 'Alice', charge: 3 },
      { element_id: m.analyse.id, ressource_id: m.bob.id, ressource_nom: 'Bob', charge: 2 },
      { element_id: m.dev.id, ressource_id: m.alice.id, ressource_nom: 'Alice', charge: 4 },
      { element_id: m.tests.id, ressource_id: m.bob.id, ressource_nom: 'Bob', charge: 2 },
      { element_id: m.doc.id, ressource_id: m.bob.id, ressource_nom: 'Bob', charge: 1 },
      { element_id: m.formation.id, ressource_id: m.alice.id, ressource_nom: 'Alice', charge: 0 },
    ]);
  });

  it('REF-2 : administrateur et leader 201 ; chef hors portée 403 ; ressource 403 ; sans session 401 ; base inchangée', async () => {
    const m = await monde(ctx);
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    const horsPortee = await creerActeur(ctx, 'hors@example.test', 'chef_de_projet');
    await enregistrer(ctx, m.admin, m.p1.id, 'Par l’administrateur');
    await enregistrer(ctx, leader, m.p1.id, 'Par le leader');
    await refus(ctx, () => appel(ctx, horsPortee).post(references(m.p1.id), { nom: 'X' }), 403, {
      erreur: 'Interdit',
    });
    await refus(ctx, () => appel(ctx, m.alice).post(references(m.p1.id), { nom: 'X' }), 403, {
      erreur: 'Interdit',
    });
    await refus(ctx, () => appel(ctx).post(references(m.p1.id), { nom: 'X' }), 401);
    // Ressource : 403 avant le 404 et le 400.
    await refus(ctx, () => appel(ctx, m.alice).post(references(999999), {}), 403);
  });

  it('REF-3 : projet inconnu, hors plage ou mal formé → 404, base inchangée', async () => {
    const m = await monde(ctx);
    for (const id of ['999999', '2147483648', 'abc']) {
      await refus(
        ctx,
        () => appel(ctx, m.admin).post(references(id), { nom: 'X' }),
        404,
        undefined,
        id,
      );
    }
  });

  it('REF-4 : modèle : administrateur → 422 modele ; chef de projet → 403 ; base inchangée', async () => {
    const m = await monde(ctx);
    const res = await appel(ctx, m.admin).post('/api/modeles', {
      code: 'M1',
      nom: 'Modèle',
      date_debut: '2027-01-04',
    });
    expect(res.statusCode, res.body).toBe(201);
    const modele = corps(res) as Objet;
    await refus(ctx, () => appel(ctx, m.admin).post(references(modele.id), { nom: 'X' }), 422, {
      erreur: 'Projet modèle',
      code: 'modele',
    });
    await refus(ctx, () => appel(ctx, m.chef).post(references(modele.id), { nom: 'X' }), 403);
  });

  it('REF-5 : corps invalide → 400 (nom absent, vide, espaces, 101 caractères, clé en plus) ; 100 caractères → 201', async () => {
    const m = await monde(ctx);
    for (const corpsInvalide of [
      {},
      { nom: '' },
      { nom: '   ' },
      { nom: 'x'.repeat(101) },
      { nom: 'Initiale', autre: 1 },
      { nom: 12 },
    ]) {
      await refus(
        ctx,
        () => appel(ctx, m.chef).post(references(m.p1.id), corpsInvalide),
        400,
        { erreur: 'Données invalides' },
        JSON.stringify(corpsInvalide),
      );
    }
    const r = await enregistrer(ctx, m.chef, m.p1.id, 'y'.repeat(100));
    expect(r.nom).toBe('y'.repeat(100));
  });

  it('REF-6 : nom en double sans tenir compte de la casse → 422 nom_existant ; même nom sur un autre projet → 201', async () => {
    const m = await monde(ctx);
    await enregistrer(ctx, m.chef, m.p1.id, 'Initiale');
    await refus(
      ctx,
      () => appel(ctx, m.chef).post(references(m.p1.id), { nom: ' initiale ' }),
      422,
      {
        erreur: 'Nom déjà utilisé',
        code: 'nom_existant',
      },
    );
    await enregistrer(ctx, m.chef, m.p11.id, 'Initiale');
  });

  it('REF-7 : projet clos → 201', async () => {
    const m = await monde(ctx);
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.p1.id]);
    await enregistrer(ctx, m.chef, m.p1.id);
  });

  it('REF-8 : contenu figé après modifications ; aucune route de modification', async () => {
    const m = await monde(ctx);
    const r = await enregistrer(ctx, m.chef, m.p1.id);
    const a = appel(ctx, m.admin);
    expect((await a.patch(url.assignation(m.aAnalyse.id), { charge_assignee: 7 })).statusCode).toBe(
      200,
    );
    expect((await a.patch(url.activite(m.analyse.id), { nom: 'Analyse bis' })).statusCode).toBe(
      200,
    );
    await dates(ctx, m.analyse.id, '2027-01-04', '2027-01-20');
    const res = await appel(ctx, m.chef).get(ecarts(m.p1.id, r.id));
    expect(res.statusCode, res.body).toBe(200);
    const analyse = (corps(res) as { projets: { elements: Corps[] }[] }).projets[0]!.elements.find(
      (e) => e.element_id === m.analyse.id,
    )!;
    expect(analyse).toMatchObject({
      nom: 'Analyse bis',
      charge_reference: 5,
      charge_actuelle: 9,
      fin_reference: '2027-01-08',
      fin_actuelle: '2027-01-20',
    });
    await refus(ctx, () => appel(ctx, m.admin).patch(reference(r.id), { nom: 'Autre' }), 404);
  });

  it('REF-9 : liste, plus récente d’abord, clés exactes ; chef hors portée et leader 200 ; ressource 403 ; 401 ; 404', async () => {
    const m = await monde(ctx);
    const r1 = await enregistrer(ctx, m.chef, m.p1.id, 'Initiale', '2027-01-15T10:00:00Z');
    const r2 = await enregistrer(ctx, m.chef, m.p1.id, 'Révisée', '2027-02-01T09:00:00Z');
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    const horsPortee = await creerActeur(ctx, 'hors@example.test', 'chef_de_projet');
    for (const qui of [m.admin, m.chef, leader, horsPortee]) {
      const res = await appel(ctx, qui).get(references(m.p1.id));
      expect(res.statusCode, res.body).toBe(200);
      const l = liste(res);
      expect(l.map((x) => x.id)).toEqual([r2.id, r1.id]);
      expect(Object.keys(l[0]!).sort()).toEqual(['auteur', 'cree_le', 'id', 'nom']);
      expect(l[1]).toEqual({
        id: r1.id,
        nom: 'Initiale',
        cree_le: '2027-01-15T10:00:00.000Z',
        auteur: 'Chef C',
      });
    }
    await refus(ctx, () => appel(ctx, m.alice).get(references(m.p1.id)), 403);
    await refus(ctx, () => appel(ctx).get(references(m.p1.id)), 401);
    await refus(ctx, () => appel(ctx, m.admin).get(references(999999)), 404);
  });

  it('REF-10 : suppression : administrateur 204, contenu supprimé ; chef, leader, ressource 403 ; 401 ; inconnue 404', async () => {
    const m = await monde(ctx);
    const r = await enregistrer(ctx, m.chef, m.p1.id);
    const garde = await enregistrer(ctx, m.chef, m.p1.id, 'Gardée');
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    for (const qui of [m.chef, leader, m.alice]) {
      await refus(ctx, () => appel(ctx, qui).delete(reference(r.id)), 403, { erreur: 'Interdit' });
    }
    await refus(ctx, () => appel(ctx).delete(reference(r.id)), 401);
    for (const id of ['999999', '2147483648', 'abc']) {
      await refus(ctx, () => appel(ctx, m.admin).delete(reference(id)), 404, undefined, id);
    }
    const res = await appel(ctx, m.admin).delete(reference(r.id));
    expect(res.statusCode, res.body).toBe(204);
    for (const table of ['reference', 'reference_element', 'reference_assignation']) {
      const col = table === 'reference' ? 'id' : 'reference_id';
      const { rows } = await ctx.pool.query(
        `SELECT count(*)::int AS n FROM ${table} WHERE ${col} = $1`,
        [r.id],
      );
      expect(rows[0].n, table).toBe(0);
      const { rows: autres } = await ctx.pool.query(
        `SELECT count(*)::int AS n FROM ${table} WHERE ${col} = $1`,
        [garde.id],
      );
      expect(autres[0].n, table).toBeGreaterThan(0);
    }
  });
});

describe('Écarts : lecture et export (D-325, points 3 à 5 et 8)', () => {
  const ctx = useTestApp(() => JOUR);

  it('REF-11 : écart du cas du point 8', async () => {
    const m = await monde(ctx);
    const r = await enregistrer(ctx, m.chef, m.p1.id);
    const support = await modifier(ctx, m);
    const res = await appel(ctx, m.chef).get(ecarts(m.p1.id, r.id));
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res)).toEqual({
      reference: {
        id: r.id,
        nom: 'Initiale',
        cree_le: '2027-01-15T10:00:00.000Z',
        auteur: 'Chef C',
      },
      projets: [
        {
          projet_id: m.p1.id,
          code: 'P1',
          nom: 'Projet un',
          etat: 'commune',
          ...val(12, 14.5, 2.5, 21, '2027-01-20', '2027-01-29', 6),
          elements: [
            {
              element_id: m.analyse.id,
              type: 'activite',
              wbs: '1',
              nom: 'Analyse',
              etat: 'commune',
              ...val(5, 6, 1, 20, '2027-01-08', '2027-01-11', 1),
            },
            {
              element_id: m.realisation.id,
              type: 'activite',
              wbs: '2',
              nom: 'Réalisation',
              etat: 'commune',
              ...val(6, 6.5, 0.5, 8, '2027-01-19', '2027-01-22', 2),
            },
            {
              element_id: m.dev.id,
              type: 'activite',
              wbs: '2.1',
              nom: 'Développement',
              etat: 'commune',
              ...val(4, 4, 0, 0, '2027-01-15', '2027-01-14', -1),
            },
            {
              element_id: m.tests.id,
              type: 'activite',
              wbs: '2.2',
              nom: 'Tests',
              etat: 'commune',
              ...val(2, 2.5, 0.5, 25, '2027-01-19', '2027-01-22', 2),
            },
            {
              element_id: m.livraison.id,
              type: 'jalon',
              wbs: '3',
              nom: 'Livraison',
              etat: 'commune',
              ...val(null, null, null, null, '2027-01-20', '2027-01-25', 2),
            },
            {
              element_id: support.id,
              type: 'activite',
              wbs: '4',
              nom: 'Support',
              etat: 'nouvelle',
              ...val(null, 2, null, null, null, '2027-01-29', null),
            },
            {
              element_id: m.doc.id,
              type: 'activite',
              wbs: '4',
              nom: 'Documentation',
              etat: 'retiree',
              ...val(1, null, null, null, '2027-01-12', null, null),
            },
          ],
        },
        {
          projet_id: m.p11.id,
          code: 'P1.1',
          nom: 'Sous-projet un',
          etat: 'commune',
          ...val(0, 1, 1, null, '2027-01-11', '2027-01-11', 0),
          elements: [
            {
              element_id: m.formation.id,
              type: 'activite',
              wbs: '1',
              nom: 'Formation',
              etat: 'commune',
              ...val(0, 1, 1, null, '2027-01-11', '2027-01-11', 0),
            },
          ],
        },
      ],
    });
  });

  it('REF-12 : export du cas du point 8 : nom du fichier, en-têtes, contenu', async () => {
    const m = await monde(ctx);
    const r = await enregistrer(ctx, m.chef, m.p1.id);
    await modifier(ctx, m);
    const res = await appel(ctx, m.chef).get(exportEcarts(m.p1.id, r.id));
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="ecarts-P1-2027-01-15.csv"',
    );
    const attendu =
      '﻿' +
      [
        'Projet;Élément;Charge de référence;Charge actuelle;Écart de charge (j);Écart de charge (%);Fin de référence;Fin actuelle;Écart de fin (j ouvrés)',
        'P1 · Projet un;Total;12;14,5;2,5;21;20/01/2027;29/01/2027;6',
        'P1 · Projet un;1 Analyse;5;6;1;20;08/01/2027;11/01/2027;1',
        'P1 · Projet un;2 Réalisation;6;6,5;0,5;8;19/01/2027;22/01/2027;2',
        'P1 · Projet un;2.1 Développement;4;4;0;0;15/01/2027;14/01/2027;-1',
        'P1 · Projet un;2.2 Tests;2;2,5;0,5;25;19/01/2027;22/01/2027;2',
        'P1 · Projet un;3 Livraison (jalon);;;;;20/01/2027;25/01/2027;2',
        'P1 · Projet un;4 Support (nouvelle);;2;;;;29/01/2027;',
        'P1 · Projet un;4 Documentation (retirée);1;;;;12/01/2027;;',
        'P1.1 · Sous-projet un;Total;0;1;1;;11/01/2027;11/01/2027;0',
        'P1.1 · Sous-projet un;1 Formation;0;1;1;;11/01/2027;11/01/2027;0',
      ]
        .map((l) => `${l}\r\n`)
        .join('');
    expect(res.body).toBe(attendu);
  });

  it('REF-13 : refus de l’écart et de son export : 401, 403, 400, 404 ; base inchangée', async () => {
    const m = await monde(ctx);
    const r = await enregistrer(ctx, m.chef, m.p1.id);
    const autre = await enregistrer(ctx, m.chef, m.p11.id, 'Autre');
    const res = await appel(ctx, m.admin).post('/api/modeles', {
      code: 'M1',
      nom: 'Modèle',
      date_debut: '2027-01-04',
    });
    const modele = corps(res) as Objet;
    for (const base of ['/api/ecarts', '/api/ecarts/export']) {
      const u = (q: string) => `${base}?${q}`;
      await refus(ctx, () => appel(ctx).get(u(`projet=${m.p1.id}&reference=${r.id}`)), 401);
      await refus(
        ctx,
        () => appel(ctx, m.alice).get(u(`projet=${m.p1.id}&reference=${r.id}`)),
        403,
        {
          erreur: 'Interdit',
        },
      );
      // Ressource : 403 avant le 400.
      await refus(ctx, () => appel(ctx, m.alice).get(u('projet=x')), 403);
      for (const q of [
        `reference=${r.id}`,
        `projet=${m.p1.id}`,
        `projet=abc&reference=${r.id}`,
        `projet=${m.p1.id}&reference=1.5`,
      ]) {
        await refus(
          ctx,
          () => appel(ctx, m.chef).get(u(q)),
          400,
          { erreur: 'Données invalides' },
          q,
        );
      }
      for (const q of [
        `projet=999999&reference=${r.id}`,
        `projet=${m.p1.id}&reference=999999`,
        `projet=${m.p1.id}&reference=${autre.id}`,
        `projet=${modele.id}&reference=${r.id}`,
        `projet=2147483648&reference=${r.id}`,
      ]) {
        await refus(ctx, () => appel(ctx, m.chef).get(u(q)), 404, undefined, q);
      }
    }
  });

  it('REF-14 : liste blanche des clés, aucun montant ; leader et chef hors portée 200', async () => {
    const m = await monde(ctx);
    const r = await enregistrer(ctx, m.chef, m.p1.id);
    await modifier(ctx, m);
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    const horsPortee = await creerActeur(ctx, 'hors@example.test', 'chef_de_projet');
    const permises = new Set([
      'reference',
      'id',
      'nom',
      'cree_le',
      'auteur',
      'projets',
      'projet_id',
      'code',
      'etat',
      'charge_reference',
      'charge_actuelle',
      'ecart_charge',
      'ecart_pourcent',
      'fin_reference',
      'fin_actuelle',
      'ecart_fin',
      'elements',
      'element_id',
      'type',
      'wbs',
    ]);
    for (const qui of [leader, horsPortee, m.admin]) {
      const res = await appel(ctx, qui).get(ecarts(m.p1.id, r.id));
      expect(res.statusCode, res.body).toBe(200);
      const cles = clesProfondes(corps(res));
      expect([...cles].filter((c) => !permises.has(c))).toEqual([]);
      expect(res.body).not.toMatch(/cout|taux|vendu|marge|montant/i);
      const exp = await appel(ctx, qui).get(exportEcarts(m.p1.id, r.id));
      expect(exp.statusCode).toBe(200);
      expect(exp.body).not.toMatch(/€|Coût|Taux|Vendu|Marge/);
    }
  });

  it('REF-15 : sous-projet supprimé après l’enregistrement : ligne retirée après les projets actuels', async () => {
    const m = await monde(ctx);
    const r = await enregistrer(ctx, m.chef, m.p1.id);
    const p2 = await creerProjet(ctx, m.admin, {
      code: 'P1.2',
      nom: 'Sous-projet deux',
      chef_id: m.chef.id,
      parent_id: m.p1.id,
    });
    await creerActivite(ctx, m.admin, p2.id, { nom: 'Nouvelle étude' });
    expect((await appel(ctx, m.admin).delete(`/api/projets/${m.p11.id}`)).statusCode).toBe(204);
    const res = await appel(ctx, m.chef).get(ecarts(m.p1.id, r.id));
    expect(res.statusCode, res.body).toBe(200);
    const projets = (corps(res) as { projets: (Corps & { elements: Corps[] })[] }).projets;
    expect(projets.map((p) => [p.code, p.etat])).toEqual([
      ['P1', 'commune'],
      ['P1.2', 'nouvelle'],
      ['P1.1', 'retiree'],
    ]);
    expect(projets[2]).toMatchObject({
      nom: 'Sous-projet un',
      ...val(0, null, null, null, '2027-01-11', null, null),
    });
    expect(projets[2]!.elements).toEqual([
      {
        element_id: m.formation.id,
        type: 'activite',
        wbs: '1',
        nom: 'Formation',
        etat: 'retiree',
        ...val(0, null, null, null, '2027-01-11', null, null),
      },
    ]);
  });

  it('REF-16 : projet supprimé : ses versions supprimées ; aucune clé étrangère vers utilisateur ni element', async () => {
    const m = await monde(ctx);
    const q = await creerProjet(ctx, m.admin, { code: 'Q1', nom: 'Projet Q', chef_id: m.chef.id });
    const r = await enregistrer(ctx, m.chef, q.id);
    await enregistrer(ctx, m.chef, m.p1.id);
    expect((await appel(ctx, m.admin).delete(`/api/projets/${q.id}`)).statusCode).toBe(204);
    for (const table of ['reference', 'reference_element', 'reference_assignation']) {
      const col = table === 'reference' ? 'id' : 'reference_id';
      const { rows } = await ctx.pool.query(
        `SELECT count(*)::int AS n FROM ${table} WHERE ${col} = $1`,
        [r.id],
      );
      expect(rows[0].n, table).toBe(0);
    }
    const { rows: restantes } = await ctx.pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM reference',
    );
    expect(restantes[0]!.n).toBe(1);
    const { rows: cles } = await ctx.pool.query<{ table: string; cible: string }>(
      `SELECT c.conrelid::regclass::text AS table, c.confrelid::regclass::text AS cible
         FROM pg_constraint c
        WHERE c.contype = 'f'
          AND c.conrelid::regclass::text IN ('reference', 'reference_element', 'reference_assignation')
        ORDER BY 1, 2`,
    );
    expect(cles).toEqual([
      { table: 'reference', cible: 'projet' },
      { table: 'reference_assignation', cible: 'reference' },
      { table: 'reference_element', cible: 'reference' },
    ]);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { refusSansEffet, testConfig, useTestApp } from './helpers.js';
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
import {
  creerActivite,
  creerAssignation,
  creerDependance,
  creerJalon,
  planning,
  url,
  type Objet,
} from './lot1-t2-helpers.js';
import {
  agir,
  idFeuille,
  imputationsEnBase,
  imputer,
  j,
  S1,
  statutFeuille,
} from './lot4a-helpers.js';
import {
  auto,
  horloge,
  imputations as imputationsAuto,
  j as jIA,
  jeuIA,
} from './imputation-auto-helpers.js';

/** Déplacer vers un autre projet (SPEC §6 « Déplacer vers un autre projet (deplacer-projet, D-503) »). */

const REGLE = { erreur: 'Règle de planning non respectée' };
const TABLES = [
  'projet',
  'element',
  'activite',
  'jalon',
  'dependance',
  'assignation',
  'imputation',
  'affectation_projet',
  'feuille_temps',
  'validation_feuille',
  'historique',
];

interface Monde {
  admin: Acteur;
  chef: Acteur;
  autreChef: Acteur;
  alice: Acteur;
  P: Objet;
  Q: Objet;
  A: Objet;
  A1: Objet;
  A2: Objet;
  B: Objet;
  X: Objet;
  /** Assignation d'Alice à A1. */
  s1: Objet;
}

describe('déplacer une activité vers un autre projet (D-503)', () => {
  const ctx = useTestApp(() => '2027-01-29');

  /** Jeu de SPEC point 10. */
  async function monde(): Promise<Monde> {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    const autreChef = await creerActeur(ctx, 'autre@example.test', 'chef_de_projet');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const P = await creerProjet(ctx, admin, { chef_id: chef.id, code: 'PP', nom: 'Projet P' });
    const Q = await creerProjet(ctx, admin, { chef_id: chef.id, code: 'QQ', nom: 'Projet Q' });
    const A = await creerActivite(ctx, chef, P.id, { nom: 'A' });
    const A1 = await creerActivite(ctx, chef, P.id, { nom: 'A1', parent_id: A.id });
    const A2 = await creerActivite(ctx, chef, P.id, { nom: 'A2', parent_id: A.id });
    const B = await creerActivite(ctx, chef, P.id, { nom: 'B' });
    const X = await creerActivite(ctx, chef, Q.id, { nom: 'X' });
    const aff = await appel(ctx, chef).post(`/api/projets/${P.id}/affectations`, {
      ressource_id: alice.id,
      taux: 50,
      date_debut: '2027-01-04',
      date_fin: '2027-12-31',
    });
    expect(aff.statusCode, aff.body).toBe(201);
    const s1 = await creerAssignation(ctx, chef, A1.id, alice.id, { charge_assignee: 5 });
    await imputer(ctx, alice, S1, [
      {
        assignation_id: s1.id,
        imputations: [
          { jour: j(4), charge: 1 },
          { jour: j(5), charge: 1 },
        ],
      },
    ]);
    return { admin, chef, autreChef, alice, P, Q, A, A1, A2, B, X, s1 };
  }

  const deplacer = (qui: Acteur | undefined, id: number, c: Corps) =>
    appel(ctx, qui).post(url.deplacer(id), c);

  async function deplace(qui: Acteur, id: number, c: Corps) {
    const res = await deplacer(qui, id, c);
    expect(res.statusCode, res.body).toBe(200);
    return corps(res);
  }

  const wbs = async (m: Monde, projetId: number) =>
    (await planning(ctx, m.chef, projetId)).map((l) => [l.id, l.wbs]);

  const affectations = async (projetId: number) =>
    (
      await ctx.pool.query(
        `SELECT ressource_id, taux::float AS taux, date_debut::text AS debut, date_fin::text AS fin
           FROM affectation_projet WHERE projet_id = $1 ORDER BY ressource_id`,
        [projetId],
      )
    ).rows as unknown[];

  const validations = async (feuilleId: number) =>
    (
      await ctx.pool.query(
        `SELECT projet_id, validateur_id, date::text AS date FROM validation_feuille
          WHERE feuille_id = $1 ORDER BY projet_id`,
        [feuilleId],
      )
    ).rows as unknown[];

  it('DPJ-1 : le sous-arbre passe dans Q avec assignation, imputations et affectation', async () => {
    const m = await monde();
    const avant = await imputationsEnBase(ctx);
    const ligne = await deplace(m.chef, m.A.id, { projet_id: m.Q.id });
    expect(ligne).toMatchObject({ id: m.A.id, parent_id: null, rang: 2, wbs: '2', nom: 'A' });
    expect(await wbs(m, m.P.id)).toEqual([[m.B.id, '1']]);
    expect(await wbs(m, m.Q.id)).toEqual([
      [m.X.id, '1'],
      [m.A.id, '2'],
      [m.A1.id, '2.1'],
      [m.A2.id, '2.2'],
    ]);
    expect(liste(await appel(ctx, m.chef).get(url.assignationsProjet(m.P.id)))).toEqual([]);
    expect(liste(await appel(ctx, m.chef).get(url.assignationsProjet(m.Q.id)))).toMatchObject([
      {
        id: m.s1.id,
        activite_id: m.A1.id,
        projet_id: m.Q.id,
        charge_assignee: 5,
        charge_reelle: 2,
        reste_a_faire: 3,
      },
    ]);
    expect(avant).toHaveLength(2);
    expect(await imputationsEnBase(ctx)).toEqual(avant);
    const alice = [{ ressource_id: m.alice.id, taux: 50, debut: '2027-01-04', fin: '2027-12-31' }];
    expect(await affectations(m.Q.id)).toEqual(alice);
    expect(await affectations(m.P.id)).toEqual(alice);
  });

  it('DPJ-2 : rang demandé ; affectation existante à Q gardée telle quelle', async () => {
    const m = await monde();
    await affecter(ctx, m.Q.id, m.alice.id, 80);
    await deplace(m.chef, m.A.id, { projet_id: m.Q.id, rang: 1 });
    expect(await wbs(m, m.Q.id)).toEqual([
      [m.A.id, '1'],
      [m.A1.id, '1.1'],
      [m.A2.id, '1.2'],
      [m.X.id, '2'],
    ]);
    expect(await affectations(m.Q.id)).toEqual([
      { ressource_id: m.alice.id, taux: 80, debut: null, fin: null },
    ]);
  });

  it('DPJ-3 : dépendances gardées, rattachées au projet du successeur', async () => {
    const m = await monde();
    const Y = await creerActivite(ctx, m.chef, m.Q.id, { nom: 'Y' });
    const d1 = await creerDependance(ctx, m.chef, m.P.id, m.A1.id, m.B.id, { delai: 3 });
    const d2 = await creerDependance(ctx, m.chef, m.P.id, m.B.id, m.A2.id, { type: 'DD' });
    const d3 = await creerDependance(ctx, m.chef, m.P.id, Y.id, m.A2.id);
    await deplace(m.chef, m.A.id, { projet_id: m.Q.id });
    const { rows } = await ctx.pool.query(
      'SELECT id, projet_id, predecesseur_id, successeur_id, type, delai FROM dependance ORDER BY id',
    );
    expect(rows).toEqual([
      { ...d1, projet_id: m.P.id },
      { ...d2, projet_id: m.Q.id },
      { ...d3, projet_id: m.Q.id },
    ]);
    const internes = async (p: number) =>
      liste(await appel(ctx, m.chef).get(url.dependances(p))).map((d) => d.id);
    expect(await internes(m.P.id)).toEqual([]);
    expect(await internes(m.Q.id)).toEqual([d3.id]);
    const ext = corps(await appel(ctx, m.chef).get(`/api/projets/${m.Q.id}/liens-externes`));
    expect(ext.liens_externes).toMatchObject([
      { id: d1.id, sens: 'avant', element_id: m.A1.id },
      { id: d2.id, sens: 'apres', element_id: m.A2.id },
    ]);
  });

  it('DPJ-4 : semaine validée : elle le reste, validation recopiée pour Q et retirée de P', async () => {
    const m = await monde();
    const f = (await idFeuille(ctx, m.alice.id, S1))!;
    await agir(ctx, m.alice, f, 'soumettre');
    await agir(ctx, m.chef, f, 'valider');
    expect(await statutFeuille(ctx, f)).toBe('validee');
    await deplace(m.chef, m.A.id, { projet_id: m.Q.id });
    expect(await statutFeuille(ctx, f)).toBe('validee');
    expect(await validations(f)).toEqual([
      { projet_id: m.Q.id, validateur_id: m.chef.id, date: '2027-01-29' },
    ]);
  });

  /** DPJ-5 et DPJ-6 : Alice impute aussi sur X et B ; feuille soumise, validée pour un seul projet. */
  async function soumise(m: Monde, valide: number): Promise<number> {
    await affecter(ctx, m.Q.id, m.alice.id);
    const sx = await creerAssignation(ctx, m.chef, m.X.id, m.alice.id, { charge_assignee: 2 });
    const sb = await creerAssignation(ctx, m.chef, m.B.id, m.alice.id, { charge_assignee: 2 });
    await imputer(ctx, m.alice, S1, [
      { assignation_id: sx.id, imputations: [{ jour: j(6), charge: 0.5 }] },
      { assignation_id: sb.id, imputations: [{ jour: j(6), charge: 0.5 }] },
    ]);
    const f = (await idFeuille(ctx, m.alice.id, S1))!;
    await agir(ctx, m.alice, f, 'soumettre');
    await ctx.pool.query(
      `INSERT INTO validation_feuille (feuille_id, projet_id, validateur_id, date)
       VALUES ($1, $2, $3, '2027-01-20')`,
      [f, valide, m.admin.id],
    );
    return f;
  }

  it('DPJ-5 : semaine soumise, validée pour Q seulement : tout est à valider', async () => {
    const m = await monde();
    const f = await soumise(m, m.Q.id);
    await deplace(m.chef, m.A.id, { projet_id: m.Q.id });
    expect(await statutFeuille(ctx, f)).toBe('soumise');
    expect(await validations(f)).toEqual([]);
  });

  it('DPJ-6 : semaine soumise, validée pour P seulement : P gardée, Q à valider', async () => {
    const m = await monde();
    const f = await soumise(m, m.P.id);
    await deplace(m.chef, m.A.id, { projet_id: m.Q.id });
    expect(await statutFeuille(ctx, f)).toBe('soumise');
    expect(await validations(f)).toEqual([
      { projet_id: m.P.id, validateur_id: m.admin.id, date: '2027-01-20' },
    ]);
  });

  it('DPJ-7 : le réalisé passe à Q dans le Pilotage ; le bilan enregistré ne change pas', async () => {
    const m = await monde();
    const reels = async () => {
      const res = await appel(ctx, m.chef).get('/api/charge?debut=2027-01');
      expect(res.statusCode, res.body).toBe(200);
      return (corps(res).lignes as Corps[])
        .filter((l) => l.reel !== 0)
        .map((l) => [l.projet_id, l.element_id, l.mois, l.reel]);
    };
    const cree = await appel(ctx, m.chef).post('/api/arretes', {
      nom: 'Janvier',
      date_arrete: '2027-01-29',
    });
    expect(cree.statusCode, cree.body).toBe(201);
    const bilan = async () => {
      const res = await appel(ctx, m.chef).get(
        `/api/arretes/${String(corps(cree).id)}?debut=2027-01`,
      );
      expect(res.statusCode, res.body).toBe(200);
      return corps(res);
    };
    const avant = await bilan();
    expect(await reels()).toEqual([[m.P.id, m.A1.id, '2027-01', 2]]);
    await deplace(m.chef, m.A.id, { projet_id: m.Q.id });
    expect(await reels()).toEqual([[m.Q.id, m.A1.id, '2027-01', 2]]);
    expect(await bilan()).toEqual(avant);
  });

  it('DPJ-8 : historique dans les deux projets, rien pour les descendants', async () => {
    const m = await monde();
    const { rows: max } = await ctx.pool.query<{ id: number }>(
      'SELECT max(id) AS id FROM historique',
    );
    await deplace(m.chef, m.A.id, { projet_id: m.Q.id });
    const { rows } = await ctx.pool.query(
      `SELECT projet_id, entite, entite_id, operation, champ, ancienne_valeur, nouvelle_valeur,
              utilisateur_id
         FROM historique WHERE id > $1 AND entite <> 'affectation'
        ORDER BY projet_id, champ`,
      [max[0]!.id],
    );
    const modif = (projet: number, champ: string, avant: number, apres: number) => ({
      projet_id: projet,
      entite: 'activite',
      entite_id: m.A.id,
      operation: 'modification',
      champ,
      ancienne_valeur: avant,
      nouvelle_valeur: apres,
      utilisateur_id: m.chef.id,
    });
    expect(rows).toEqual([
      modif(m.P.id, 'projet_id', m.P.id, m.Q.id),
      modif(m.P.id, 'rang', 1, 2),
      modif(m.Q.id, 'projet_id', m.P.id, m.Q.id),
      modif(m.Q.id, 'rang', 1, 2),
    ]);
    const { rows: aff } = await ctx.pool.query(
      `SELECT projet_id, operation, nouvelle_valeur ->> 'ressource_id' AS ressource
         FROM historique WHERE id > $1 AND entite = 'affectation'`,
      [max[0]!.id],
    );
    expect(aff).toEqual([
      { projet_id: m.Q.id, operation: 'creation', ressource: String(m.alice.id) },
    ]);
  });

  it('DPJ-9 : activité étalée séparée de ses bornes refusée ; déplacée avec elles', async () => {
    const m = await monde();
    const Z = await creerActivite(ctx, m.chef, m.P.id, {
      nom: 'Z',
      mode: 'ETAL',
      borne_apres_id: m.A1.id,
      borne_avant_id: m.B.id,
    });
    const coupee = {
      erreur: 'Une activité étalée et ses bornes doivent rester dans le même projet',
      code: 'borne_coupee',
    };
    // une borne part, l'étalée reste ; puis l'étalée part, ses bornes restent
    for (const id of [m.A.id, Z.id]) {
      await refusSansEffet(ctx, TABLES, 422, async () => {
        const res = await deplacer(m.chef, id, { projet_id: m.Q.id });
        expect(corps(res)).toEqual(coupee);
        return res;
      });
    }
    const maj = await appel(ctx, m.chef).patch(url.activite(Z.id), { borne_avant_id: m.A2.id });
    expect(maj.statusCode, maj.body).toBe(200);
    await deplace(m.chef, Z.id, { parent_id: m.A.id });
    await deplace(m.chef, m.A.id, { projet_id: m.Q.id });
    const { rows } = await ctx.pool.query(
      `SELECT e.projet_id, a.borne_apres_id, a.borne_avant_id
         FROM activite a JOIN element e ON e.id = a.id WHERE a.id = $1`,
      [Z.id],
    );
    expect(rows).toEqual([{ projet_id: m.Q.id, borne_apres_id: m.A1.id, borne_avant_id: m.A2.id }]);
  });

  it('DPJ-10 : dépendance avec la parente d’arrivée, puis cycle : refus', async () => {
    const m = await monde();
    const d = await creerDependance(ctx, m.chef, m.P.id, m.X.id, m.A.id);
    await refusSansEffet(ctx, TABLES, 422, async () => {
      const res = await deplacer(m.chef, m.A.id, { projet_id: m.Q.id, parent_id: m.X.id });
      expect(corps(res)).toEqual({ ...REGLE, code: 'dependance_hierarchie' });
      return res;
    });
    expect((await appel(ctx, m.chef).delete(url.dependance(d.id))).statusCode).toBe(204);
    const Y = await creerActivite(ctx, m.chef, m.Q.id, { nom: 'Y' });
    await creerDependance(ctx, m.chef, m.Q.id, m.A.id, Y.id);
    await creerDependance(ctx, m.chef, m.Q.id, Y.id, m.X.id);
    await refusSansEffet(ctx, TABLES, 422, async () => {
      const res = await deplacer(m.chef, m.A.id, { projet_id: m.Q.id, parent_id: m.X.id });
      expect(corps(res)).toEqual(REGLE);
      return res;
    });
  });

  it('DPJ-11 : accès et corps, dans l’ordre des refus ; base inchangée', async () => {
    const m = await monde();
    const R = await creerProjet(ctx, m.admin, { chef_id: m.autreChef.id });
    const cas: [string, Acteur | undefined, number, Corps, number][] = [
      ['sans session', undefined, m.A.id, { projet_id: m.Q.id }, 401],
      ['élément inconnu', m.chef, 999999, { projet_id: m.Q.id }, 404],
      ['ressource', m.alice, m.A.id, { projet_id: m.Q.id }, 404],
      ['sans écriture sur P', m.autreChef, m.A.id, { projet_id: R.id }, 403],
      ['projet_id texte', m.chef, m.A.id, { projet_id: 'x' }, 400],
      ['projet_id null', m.chef, m.A.id, { projet_id: null }, 400],
      ['Q inconnu', m.chef, m.A.id, { projet_id: 999999 }, 404],
      ['sans écriture sur Q', m.chef, m.A.id, { projet_id: R.id }, 403],
    ];
    for (const [nom, qui, id, c, statut] of cas) {
      await refusSansEffet(ctx, TABLES, statut, () => deplacer(qui, id, c), nom);
    }
  });

  it('DPJ-12 : modèle, projet clos, ancêtre clos, parent refusé ; base inchangée', async () => {
    const m = await monde();
    const refuse = (id: number, c: Corps, attendu: Corps, nom: string) =>
      refusSansEffet(
        ctx,
        TABLES,
        422,
        async () => {
          const res = await deplacer(m.admin, id, c);
          expect(corps(res), nom).toEqual(attendu);
          return res;
        },
        nom,
      );
    const MODELE = {
      erreur: 'Un modèle ne peut ni donner ni recevoir d’élément d’un autre projet',
      code: 'projet_modele',
    };
    const CLOS = {
      erreur: 'L’un des deux projets, ou un projet parent, est clos',
      code: 'projet_clos',
    };
    const mod = await appel(ctx, m.admin).post('/api/modeles', {
      code: 'MOD',
      nom: 'Modèle',
      date_debut: '2027-01-04',
    });
    expect(mod.statusCode, mod.body).toBe(201);
    const modele = corps(mod) as Objet;
    const dansModele = await creerActivite(ctx, m.admin, modele.id);
    await refuse(m.A.id, { projet_id: modele.id }, MODELE, 'vers un modèle');
    await refuse(dansModele.id, { projet_id: m.Q.id }, MODELE, 'depuis un modèle');

    const programme = await creerProjet(ctx, m.admin);
    const fils = await creerProjet(ctx, m.admin, { parent_id: programme.id });
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [programme.id]);
    await refuse(m.A.id, { projet_id: programme.id }, CLOS, 'Q clos');
    await refuse(m.A.id, { projet_id: fils.id }, CLOS, 'ancêtre de Q clos');
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.P.id]);
    await refuse(m.A.id, { projet_id: m.Q.id }, CLOS, 'P clos');
    await ctx.pool.query('UPDATE projet SET clos = false WHERE id = $1', [m.P.id]);

    const jalon = await creerJalon(ctx, m.admin, m.Q.id);
    const close = await creerActivite(ctx, m.admin, m.Q.id);
    await ctx.pool.query('UPDATE activite SET close = true WHERE id = $1', [close.id]);
    await affecter(ctx, m.Q.id, m.alice.id);
    await creerAssignation(ctx, m.admin, m.X.id, m.alice.id);
    const vers = (parent: number) => ({ projet_id: m.Q.id, parent_id: parent });
    await refuse(m.A.id, vers(m.B.id), REGLE, 'parent resté dans P');
    await refuse(m.A.id, vers(m.A1.id), REGLE, 'parent dans le sous-arbre');
    await refuse(m.A.id, vers(jalon.id), REGLE, 'parent jalon');
    await refuse(m.A.id, vers(m.X.id), { ...REGLE, code: 'parent_assigne' }, 'parent assigné');
    await refuse(
      m.A.id,
      vers(close.id),
      { erreur: 'Le projet ou l’activité parente est clos', code: 'parent_clos' },
      'parent clos',
    );
  });

  it('DPJ-13 : projet_id égal au projet de l’élément : déplacement ordinaire', async () => {
    const m = await monde();
    await deplace(m.chef, m.B.id, { projet_id: m.P.id, parent_id: m.A.id });
    expect(await wbs(m, m.P.id)).toEqual([
      [m.A.id, '1'],
      [m.A1.id, '1.1'],
      [m.A2.id, '1.2'],
      [m.B.id, '1.3'],
    ]);
  });

  it('DPJ-14 : Q clos ou élément parti entre le contrôle et l’écriture : refus', async () => {
    const m = await monde();
    let pendant: () => Promise<unknown> = () => Promise.resolve();
    const app = buildApp({
      pool: ctx.pool,
      config: testConfig(),
      aujourdhui: () => '2027-01-29',
      entreControleEtEcriture: async (point) => {
        if (point === 'element-deplacement') await pendant();
      },
    });
    await app.ready();
    const course = (c: Corps) =>
      app.inject({
        method: 'POST',
        url: url.deplacer(m.A.id),
        payload: c,
        headers: { cookie: m.chef.cookie },
      });
    try {
      pendant = () => ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.Q.id]);
      const sansProjet = TABLES.filter((t) => t !== 'projet');
      await refusSansEffet(ctx, sansProjet, 422, async () => {
        const clos = await course({ projet_id: m.Q.id });
        expect(corps(clos).code).toBe('projet_clos');
        return clos;
      });
      await ctx.pool.query('UPDATE projet SET clos = false WHERE id = $1', [m.Q.id]);

      // chef remplacé sur Q : le droit est relu
      pendant = () =>
        ctx.pool.query('UPDATE projet SET chef_id = $2 WHERE id = $1', [m.Q.id, m.autreChef.id]);
      await refusSansEffet(ctx, sansProjet, 403, () => course({ projet_id: m.Q.id }));
      await ctx.pool.query('UPDATE projet SET chef_id = $2 WHERE id = $1', [m.Q.id, m.chef.id]);

      // élément déplacé dans Q par une autre requête : un déplacement ordinaire dans P est refusé
      pendant = () => deplace(m.chef, m.A.id, { projet_id: m.Q.id });
      const parti = await course({ parent_id: null, rang: 1 });
      expect([parti.statusCode, corps(parti)]).toEqual([
        409,
        { erreur: 'Élément déplacé entre-temps' },
      ]);
      expect(await wbs(m, m.Q.id)).toEqual([
        [m.X.id, '1'],
        [m.A.id, '2'],
        [m.A1.id, '2.1'],
        [m.A2.id, '2.2'],
      ]);
    } finally {
      await app.close();
    }
  });

  it('DPJ-17 : élément parti dans Q pendant une autre écriture : 409, base inchangée', async () => {
    const m = await monde();
    await affecter(ctx, m.Q.id, m.alice.id);
    const sb = await creerAssignation(ctx, m.chef, m.B.id, m.alice.id, { charge_assignee: 2 });
    const d = await creerDependance(ctx, m.chef, m.P.id, m.A1.id, m.B.id);
    const J = await creerJalon(ctx, m.chef, m.P.id);
    const projet = 'UPDATE element SET projet_id = $2, rang = $3 WHERE id = $1';
    /** L'élément passe dans Q dans une transaction validée une fois la requête en attente de son verrou. */
    const pendant = async (
      id: number,
      rang: number,
      requete: () => ReturnType<typeof deplacer>,
    ) => {
      const client = await ctx.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(projet, [id, m.Q.id, 9]);
        const reponse = requete();
        for (let i = 0; i < 100; i += 1) {
          const { rows } = await ctx.pool.query(
            `SELECT 1 FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'`,
          );
          if (rows.length > 0) break;
          await new Promise((r) => setTimeout(r, 20));
        }
        await client.query('COMMIT');
        const res = await reponse;
        // remis dans P : la base se compare à l'état de départ
        await client.query(projet, [id, m.P.id, rang]);
        return res;
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    };
    const { rows: rangs } = await ctx.pool.query<{ id: number; rang: number }>(
      'SELECT id, rang FROM element WHERE id = ANY($1)',
      [[m.B.id, J.id]],
    );
    const rang = (id: number) => rangs.find((r) => r.id === id)!.rang;
    const chef = appel(ctx, m.chef);
    const cas: [string, number, () => ReturnType<typeof deplacer>][] = [
      ['modifier', m.B.id, () => chef.patch(url.activite(m.B.id), { nom: 'B2' })],
      ['finir', m.B.id, () => chef.post(`${url.activite(m.B.id)}/finir`, {})],
      ['supprimer', m.B.id, () => chef.delete(url.activite(m.B.id))],
      [
        'saisies',
        m.B.id,
        () => chef.put(`${url.activite(m.B.id)}/saisies?mois=2027-01`, { saisies: [] }),
      ],
      ['modifier le jalon', J.id, () => chef.patch(`/api/jalons/${J.id}`, { nom: 'J2' })],
      ['supprimer le jalon', J.id, () => chef.delete(`/api/jalons/${J.id}`)],
      [
        'modifier l’assignation',
        m.B.id,
        () => chef.patch(`/api/assignations/${sb.id}`, { taux: 5 }),
      ],
      ['retirer l’assignation', m.B.id, () => chef.delete(`/api/assignations/${sb.id}`)],
      ['modifier la dépendance', m.B.id, () => chef.patch(url.dependance(d.id), { delai: 4 })],
      ['supprimer la dépendance', m.B.id, () => chef.delete(url.dependance(d.id))],
    ];
    for (const [nom, id, requete] of cas) {
      await refusSansEffet(
        ctx,
        TABLES,
        409,
        async () => {
          const res = await pendant(id, rang(id), requete);
          expect(res.body, nom).toBe(JSON.stringify({ erreur: 'Élément déplacé entre-temps' }));
          return res;
        },
        nom,
      );
    }
  });

  it('DPJ-18 : leader métier accepté, contrôleur de gestion refusé', async () => {
    const m = await monde();
    const leader = await creerActeur(ctx, 'leader@example.test', 'ressource');
    const controleur = await creerActeur(ctx, 'controle@example.test', 'ressource');
    const role = 'UPDATE utilisateur SET role = $2 WHERE id = $1';
    await ctx.pool.query(role, [leader.id, 'leader_metier']);
    await ctx.pool.query(role, [controleur.id, 'controleur_gestion']);
    await refusSansEffet(ctx, TABLES, 403, () =>
      deplacer(controleur, m.A.id, { projet_id: m.Q.id }),
    );
    await deplace(leader, m.A.id, { projet_id: m.Q.id });
  });

  it('DPJ-19 : validation de Q gardée si P était validé ; validation de P gardée s’il reste imputé', async () => {
    const m = await monde();
    const f = await soumise(m, m.P.id);
    const R = await creerProjet(ctx, m.admin, { chef_id: m.autreChef.id });
    const deQ = { projet_id: m.Q.id, validateur_id: m.autreChef.id, date: '2027-01-21' };
    const deP = { projet_id: m.P.id, validateur_id: m.admin.id, date: '2027-01-20' };
    await ctx.pool.query('INSERT INTO validation_feuille VALUES ($1, $2, $3, $4)', [
      f,
      deQ.projet_id,
      deQ.validateur_id,
      deQ.date,
    ]);
    // un troisième projet, imputé et non validé, garde la feuille soumise
    const autre = await creerActivite(ctx, m.admin, R.id);
    await affecter(ctx, R.id, m.alice.id);
    const s = await creerAssignation(ctx, m.admin, autre.id, m.alice.id, { charge_assignee: 1 });
    await ctx.pool.query(
      'INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, $2, 1)',
      [s.id, j(7)],
    );
    await deplace(m.chef, m.A2.id, { projet_id: m.Q.id });
    await deplace(m.chef, m.A.id, { projet_id: m.Q.id });
    expect(await statutFeuille(ctx, f)).toBe('soumise');
    expect(await validations(f)).toEqual([deP, deQ]);

    // feuille validée, Q déjà validé par un autre : gardé ; plus rien d'imputé dans P : retirée
    await ctx.pool.query("UPDATE feuille_temps SET statut = 'validee' WHERE id = $1", [f]);
    await deplace(m.chef, m.B.id, { projet_id: m.Q.id });
    expect(await statutFeuille(ctx, f)).toBe('validee');
    expect(await validations(f)).toEqual([deQ]);
  });

  it('DPJ-16 : ressource désactivée : affectée à Q, son réalisé suit', async () => {
    const m = await monde();
    await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [m.alice.id]);
    await deplace(m.chef, m.A.id, { projet_id: m.Q.id });
    expect(await affectations(m.Q.id)).toEqual([
      { ressource_id: m.alice.id, taux: 50, debut: '2027-01-04', fin: '2027-12-31' },
    ]);
    expect(await imputationsEnBase(ctx)).toHaveLength(2);
  });
});

describe('déplacer vers un autre projet, imputation automatique (D-503)', () => {
  const ctx = useTestApp(() => horloge.jour);
  beforeEach(() => {
    horloge.jour = jIA(15);
  });

  it('DPJ-15 : jours manquants d’un descendant remplis après le déplacement', async () => {
    const m = await jeuIA(ctx);
    expect(m.creation.statusCode, m.creation.body).toBe(201);
    const Q = await creerProjet(ctx, m.admin, { date_debut: '2027-01-01' });
    const groupe = await creerActivite(ctx, m.admin, m.projetId, { nom: 'Groupe' });
    const sous = await appel(ctx, m.admin).post(url.deplacer(m.activiteId), {
      parent_id: groupe.id,
    });
    expect(sous.statusCode, sous.body).toBe(200);
    await ctx.pool.query('DELETE FROM imputation WHERE assignation_id = $1', [m.id]);
    const res = await appel(ctx, m.admin).post(url.deplacer(groupe.id), { projet_id: Q.id });
    expect(res.statusCode, res.body).toBe(200);
    const ouvres = [4, 5, 6, 7, 8, 11, 12, 13, 14, 15].map(jIA);
    expect(await imputationsAuto(ctx, m.id)).toEqual(auto(ouvres, '0.30'));
  });
});

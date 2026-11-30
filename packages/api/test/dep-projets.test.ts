import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp, type AppDeps } from '../src/app.js';
import { idsVisibles } from '../src/planning/projets.js';
import { refusSansEffet, releve, testConfig, useTestApp } from './helpers.js';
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
  url,
  type Objet,
} from './lot1-t2-helpers.js';
import { calculer, empreinte, etatDes, jours, travail } from './lot2a-helpers.js';
import { LEADER } from './droits-helpers.js';

/**
 * Dépendances entre projets, API (SPEC §2 « Dépendances entre projets », §3 « Dépendance entre
 * projets », §5.1, §5.3, §6 « Dépendances entre projets (dep-projets, D-303) » point 1, §11.2 ;
 * D-303, D-304). P et Q sont deux projets racines ; Alice est affectée à P, Bob à Q.
 */

const REGLE = { erreur: 'Règle de planning non respectée' };
const INTERDIT = { erreur: 'Interdit' };
const TABLES = ['dependance', 'historique', 'element', 'activite', 'jalon', 'projet'];
const D0 = '2027-01-04';

interface MondeDep {
  admin: Acteur;
  chefP: Acteur;
  chefQ: Acteur;
  leader: Acteur;
  alice: Acteur;
  bob: Acteur;
  P: Objet;
  Q: Objet;
  /** A, élément de P ; B, élément de Q. */
  A: Objet;
  B: Objet;
}

describe('dépendances entre projets, API (D-303, D-304)', () => {
  const ctx = useTestApp();

  /** Identifiants de P (777001) et de A (888001) reconnaissables dans une réponse sérialisée. */
  async function monde(): Promise<MondeDep> {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chefP = await creerActeur(ctx, 'chefp@example.test', 'chef_de_projet');
    const chefQ = await creerActeur(ctx, 'chefq@example.test', 'chef_de_projet');
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
    await ctx.pool.query("SELECT setval('projet_id_seq', 777000)");
    await ctx.pool.query("SELECT setval('element_id_seq', 888000)");
    const P = await creerProjet(ctx, admin, { chef_id: chefP.id, code: 'PCODE', nom: 'Projet P' });
    const Q = await creerProjet(ctx, admin, { chef_id: chefQ.id, code: 'QCODE', nom: 'Projet Q' });
    await affecter(ctx, P.id, alice.id);
    await affecter(ctx, Q.id, bob.id);
    const A = await creerActivite(ctx, admin, P.id, { nom: 'Activité A secrète' });
    const B = await creerActivite(ctx, admin, Q.id, { nom: 'Activité B' });
    return { admin, chefP, chefQ, leader, alice, bob, P, Q, A, B };
  }

  const lien = (pred: number, succ: number, champs: Corps = {}) => ({
    predecesseur_id: pred,
    successeur_id: succ,
    ...champs,
  });

  async function historiqueDependance(id: number) {
    const { rows } = await ctx.pool.query<{ projet_id: number; operation: string }>(
      `SELECT projet_id, operation FROM historique
        WHERE entite = 'dependance' AND entite_id = $1 ORDER BY projet_id, id`,
      [id],
    );
    return rows;
  }

  async function poserDates(id: number, debut: string | null, fin: string | null) {
    await ctx.pool.query(
      'UPDATE activite SET debut_planifie = $2, fin_planifiee = $3 WHERE id = $1',
      [id, debut, fin],
    );
  }

  /** Application dont la règle de lecture ne lit pas `cache` (point d'injection de test, D-304 (3)). */
  async function appSans(cache: number): Promise<FastifyInstance> {
    const deps = {
      pool: ctx.pool,
      config: testConfig(),
      lectureProjets: async (_db: unknown, user: { id: number; role: string }) => {
        const ids = await idsVisibles(ctx.pool, user as Parameters<typeof idsVisibles>[1]);
        ids.delete(cache);
        return ids;
      },
    };
    const app = buildApp(deps as AppDeps);
    await app.ready();
    return app;
  }

  function appelSur(app: FastifyInstance, acteur: Acteur) {
    const call = (method: 'GET' | 'POST' | 'PATCH' | 'DELETE', adresse: string, payload?: Corps) =>
      app.inject({
        method,
        url: adresse,
        ...(payload ? { payload } : {}),
        headers: { cookie: acteur.cookie },
      });
    return {
      get: (adresse: string) => call('GET', adresse),
      post: (adresse: string, payload: Corps) => call('POST', adresse, payload),
      patch: (adresse: string, payload: Corps) => call('PATCH', adresse, payload),
      delete: (adresse: string) => call('DELETE', adresse),
    };
  }

  it('DPA-1 : POST /api/projets/:Q/dependances A (P) → B (Q) par l’administrateur, le chef de Q et un leader → 201 ; projet_id = Q ; historique de création dans Q seulement', async () => {
    const m = await monde();
    const A2 = await creerActivite(ctx, m.admin, m.P.id);
    const A3 = await creerActivite(ctx, m.admin, m.P.id);
    for (const [qui, pred] of [
      [m.admin, m.A.id],
      [m.chefQ, A2.id],
      [m.leader, A3.id],
    ] as const) {
      const res = await appel(ctx, qui).post(
        url.dependances(m.Q.id),
        lien(pred, m.B.id, { type: 'FD', delai: 0 }),
      );
      expect(res.statusCode, qui.email).toBe(201);
      const d = corps(res) as Objet;
      expect(d).toMatchObject({
        projet_id: m.Q.id,
        predecesseur_id: pred,
        successeur_id: m.B.id,
        type: 'FD',
        delai: 0,
      });
      expect(await historiqueDependance(d.id)).toEqual([
        { projet_id: m.Q.id, operation: 'creation' },
      ]);
    }
  });

  it('DPA-2 : successeur qui n’est pas un élément du projet de l’adresse → 422 sans code ; base inchangée, historique compris', async () => {
    const m = await monde();
    let res: LightMyRequestResponse | undefined;
    await refusSansEffet(ctx, TABLES, 422, async () => {
      res = await appel(ctx, m.admin).post(url.dependances(m.P.id), lien(m.A.id, m.B.id));
      return res;
    });
    expect(corps(res!)).toEqual(REGLE);
  });

  it('DPA-3 : prédécesseur inconnu → 422, corps identique à DPA-2 ; base inchangée', async () => {
    const m = await monde();
    let res: LightMyRequestResponse | undefined;
    await refusSansEffet(ctx, TABLES, 422, async () => {
      res = await appel(ctx, m.admin).post(url.dependances(m.Q.id), lien(999999, m.B.id));
      return res;
    });
    expect(corps(res!)).toEqual(REGLE);
  });

  it('DPA-4 : prédécesseur dans un modèle, ou projet de l’adresse modèle avec un prédécesseur d’un autre projet → 422 sans code ; base inchangée', async () => {
    const m = await monde();
    const M = await creerProjet(ctx, m.admin);
    const X = await creerActivite(ctx, m.admin, M.id);
    await ctx.pool.query('UPDATE projet SET est_modele = true WHERE id = $1', [M.id]);
    for (const [adresse, pred, succ] of [
      [m.Q.id, X.id, m.B.id],
      [M.id, m.A.id, X.id],
    ] as const) {
      let res: LightMyRequestResponse | undefined;
      await refusSansEffet(ctx, TABLES, 422, async () => {
        res = await appel(ctx, m.admin).post(url.dependances(adresse), lien(pred, succ));
        return res;
      });
      expect(corps(res!)).toEqual(REGLE);
    }
  });

  it('DPA-5 : prédécesseur dans un projet clos ou sous un projet clos ; projet de l’adresse clos avec un prédécesseur d’un autre projet → 422 sans code ; base inchangée', async () => {
    const m = await monde();
    const C = await creerProjet(ctx, m.admin);
    const C1 = await creerProjet(ctx, m.admin, { parent_id: C.id });
    const XC = await creerActivite(ctx, m.admin, C.id);
    const XC1 = await creerActivite(ctx, m.admin, C1.id);
    const K = await creerProjet(ctx, m.admin);
    const XK = await creerActivite(ctx, m.admin, K.id);
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = ANY($1)', [[C.id, K.id]]);
    for (const [adresse, pred, succ] of [
      [m.Q.id, XC.id, m.B.id],
      [m.Q.id, XC1.id, m.B.id],
      [K.id, m.A.id, XK.id],
    ] as const) {
      let res: LightMyRequestResponse | undefined;
      await refusSansEffet(ctx, TABLES, 422, async () => {
        res = await appel(ctx, m.admin).post(url.dependances(adresse), lien(pred, succ));
        return res;
      });
      expect(corps(res!)).toEqual(REGLE);
    }
  });

  it('DPA-6 : chef de P hors portée de Q → 403 ; projet inconnu → 404 ; ordre 401, 404, 403, 400, 422 ; base inchangée', async () => {
    const m = await monde();
    const bon = lien(m.A.id, m.B.id);
    const mauvais = { predecesseur_id: 'x' };
    const cas: [number, () => Promise<LightMyRequestResponse>][] = [
      [401, () => appel(ctx).post(url.dependances(m.Q.id), bon)],
      [404, () => appel(ctx, m.chefP).post(url.dependances(999999), mauvais)],
      [403, () => appel(ctx, m.chefP).post(url.dependances(m.Q.id), mauvais)],
      [403, () => appel(ctx, m.chefP).post(url.dependances(m.Q.id), bon)],
      [400, () => appel(ctx, m.chefQ).post(url.dependances(m.Q.id), mauvais)],
      [422, () => appel(ctx, m.chefQ).post(url.dependances(m.Q.id), lien(m.B.id, m.A.id))],
    ];
    for (const [statut, requete] of cas) {
      await refusSansEffet(ctx, TABLES, statut, requete, String(statut));
    }
    expect(corps(await appel(ctx, m.chefP).post(url.dependances(m.Q.id), bon))).toEqual(INTERDIT);
  });

  it('DPA-7 : doublon d’une dépendance entre projets → 409 ; base inchangée', async () => {
    const m = await monde();
    await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    await refusSansEffet(ctx, TABLES, 409, () =>
      appel(ctx, m.admin).post(url.dependances(m.Q.id), lien(m.A.id, m.B.id, { type: 'DD' })),
    );
  });

  it('DPA-8 : cycle entre projets (deux projets, trois projets, borne d’activité étalée) → 422 exactement, sans nom ; base inchangée', async () => {
    const m = await monde();
    await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    const refuse = async (adresse: number, pred: number, succ: number) => {
      let res: LightMyRequestResponse | undefined;
      await refusSansEffet(ctx, TABLES, 422, async () => {
        res = await appel(ctx, m.admin).post(url.dependances(adresse), lien(pred, succ));
        return res;
      });
      expect(corps(res!)).toEqual(REGLE);
    };
    // deux projets : B (Q) → A (P), par la route de P
    await refuse(m.P.id, m.B.id, m.A.id);
    // trois projets : A (P) → B (Q) → C (R) → A (P)
    const R = await creerProjet(ctx, m.admin);
    const C = await creerActivite(ctx, m.admin, R.id);
    await creerDependance(ctx, m.admin, R.id, m.B.id, C.id);
    await refuse(m.P.id, C.id, m.A.id);
    // borne : X (P) → E (P, étalée entre X et Y) → B2 (Q) ; B2 (Q) → X (P) ferme le cycle
    const X = await creerJalon(ctx, m.admin, m.P.id);
    const Y = await creerJalon(ctx, m.admin, m.P.id);
    const E = await creerActivite(ctx, m.admin, m.P.id, {
      mode: 'ETAL',
      borne_apres_id: X.id,
      borne_avant_id: Y.id,
    });
    const B2 = await creerActivite(ctx, m.admin, m.Q.id);
    await creerDependance(ctx, m.admin, m.Q.id, E.id, B2.id);
    await refuse(m.P.id, B2.id, X.id);
  });

  it('DPA-9 : PATCH et DELETE d’une dépendance entre projets : chef de Q → 200 et 204 ; chef de P → 403 ; inconnue → 404 ; base inchangée pour chaque refus', async () => {
    const m = await monde();
    const d = await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    let res: LightMyRequestResponse | undefined;
    await refusSansEffet(ctx, TABLES, 403, async () => {
      res = await appel(ctx, m.chefP).patch(url.dependance(d.id), { delai: 3 });
      return res;
    });
    expect(corps(res!)).toEqual(INTERDIT);
    await refusSansEffet(ctx, TABLES, 403, () => appel(ctx, m.chefP).delete(url.dependance(d.id)));
    await refusSansEffet(ctx, TABLES, 404, () =>
      appel(ctx, m.chefQ).patch(url.dependance(999999), { delai: 3 }),
    );
    await refusSansEffet(ctx, TABLES, 404, () =>
      appel(ctx, m.chefQ).delete(url.dependance(999999)),
    );
    const patch = await appel(ctx, m.chefQ).patch(url.dependance(d.id), { type: 'DD', delai: 3 });
    expect(patch.statusCode).toBe(200);
    expect(corps(patch)).toMatchObject({ id: d.id, type: 'DD', delai: 3, projet_id: m.Q.id });
    expect((await appel(ctx, m.chefQ).delete(url.dependance(d.id))).statusCode).toBe(204);
    expect(await releve(ctx, 'dependance')).toEqual([]);
  });

  it('DPA-10 : lecture : `dependances` sans le lien entre projets ; `liens_externes` de P (avant) et de Q (après) ; GET …/liens-externes même liste ; GET …/dependances inchangé ; 404 ; rien n’est écrit', async () => {
    const m = await monde();
    const JP = await creerJalon(ctx, m.admin, m.P.id, { nom: 'Jalon P' });
    const B2 = await creerActivite(ctx, m.admin, m.Q.id, { nom: 'Activité B2' });
    await poserDates(m.A.id, '2027-01-04', '2027-01-08');
    await ctx.pool.query("UPDATE jalon SET date_planifiee = '2027-01-07' WHERE id = $1", [JP.id]);
    const d1 = await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    const d2 = await creerDependance(ctx, m.admin, m.Q.id, JP.id, B2.id, { type: 'DD', delai: 1 });
    const interne = await creerDependance(ctx, m.admin, m.Q.id, m.B.id, B2.id);
    const avant = await empreinte(ctx);

    const autreA = {
      projet_id: m.P.id,
      projet_code: 'PCODE',
      element_id: m.A.id,
      nom: 'Activité A secrète',
      type_element: 'activite',
      debut_planifie: '2027-01-04',
      fin_planifiee: '2027-01-08',
    };
    const attenduQ = [
      {
        id: d1.id,
        type: 'FD',
        delai: 0,
        drapeaux: [],
        element_id: m.B.id,
        sens: 'apres',
        peut_modifier: true,
        autre: autreA,
      },
      {
        id: d2.id,
        type: 'DD',
        delai: 1,
        drapeaux: [],
        element_id: B2.id,
        sens: 'apres',
        peut_modifier: true,
        autre: {
          projet_id: m.P.id,
          projet_code: 'PCODE',
          element_id: JP.id,
          nom: 'Jalon P',
          type_element: 'jalon',
          debut_planifie: '2027-01-07',
          fin_planifiee: '2027-01-07',
        },
      },
    ];
    const gQ = corps(await appel(ctx, m.admin).get(`/api/projets/${m.Q.id}/gantt`));
    expect((gQ.dependances as Corps[]).map((d) => d.id)).toEqual([interne.id]);
    expect(gQ.liens_externes).toEqual(attenduQ);
    const lQ = await appel(ctx, m.admin).get(`/api/projets/${m.Q.id}/liens-externes`);
    expect(lQ.statusCode).toBe(200);
    expect(corps(lQ)).toEqual({ liens_externes: attenduQ });
    expect(liste(await appel(ctx, m.admin).get(url.dependances(m.Q.id))).map((d) => d.id)).toEqual([
      interne.id,
    ]);

    // P lu par son chef : le lien appartient à Q, que le chef de P n'écrit pas
    const gP = corps(await appel(ctx, m.chefP).get(`/api/projets/${m.P.id}/gantt`));
    expect(gP.dependances).toEqual([]);
    expect(gP.liens_externes).toEqual([
      {
        id: d1.id,
        type: 'FD',
        delai: 0,
        drapeaux: [],
        element_id: m.A.id,
        sens: 'avant',
        peut_modifier: false,
        autre: {
          projet_id: m.Q.id,
          projet_code: 'QCODE',
          element_id: m.B.id,
          nom: 'Activité B',
          type_element: 'activite',
          debut_planifie: null,
          fin_planifiee: null,
        },
      },
      {
        id: d2.id,
        type: 'DD',
        delai: 1,
        drapeaux: [],
        element_id: JP.id,
        sens: 'avant',
        peut_modifier: false,
        autre: {
          projet_id: m.Q.id,
          projet_code: 'QCODE',
          element_id: B2.id,
          nom: 'Activité B2',
          type_element: 'activite',
          debut_planifie: null,
          fin_planifiee: null,
        },
      },
    ]);
    expect(liste(await appel(ctx, m.admin).get(url.dependances(m.P.id)))).toEqual([]);
    expect((await appel(ctx, m.admin).get('/api/projets/999999/liens-externes')).statusCode).toBe(
      404,
    );
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('DPA-11 : fonction de masquage, lecteur simulé qui ne lit pas l’autre projet : `autre` null, `drapeaux` [], `peut_modifier` faux ; rien de l’autre élément ni de l’autre projet dans la réponse sérialisée', async () => {
    const { masquerLiens } = await import('../src/planning/liens-externes.js');
    const brut = {
      id: 5,
      type: 'FD',
      delai: 0,
      drapeaux: ['dependance_non_respectee'],
      element_id: 12,
      sens: 'apres' as const,
      projet_successeur: 34,
      projet_predecesseur: 98762,
      autre: {
        projet_id: 98762,
        projet_code: 'CODE-SECRET',
        element_id: 98761,
        nom: 'Nom secret',
        type_element: 'activite' as const,
        debut_planifie: '2027-03-15',
        fin_planifiee: '2027-03-19',
      },
    };
    const masque = masquerLiens([brut], new Set([34]), new Set([34]));
    expect(masque).toEqual([
      {
        id: 5,
        type: 'FD',
        delai: 0,
        drapeaux: [],
        element_id: 12,
        sens: 'apres',
        peut_modifier: false,
        autre: null,
      },
    ]);
    const texte = JSON.stringify(masque);
    for (const secret of [
      '98761',
      '98762',
      'CODE-SECRET',
      'Nom secret',
      '2027-03-15',
      '2027-03-19',
    ]) {
      expect(texte).not.toContain(secret);
    }
    // lecteur qui lit les deux projets : rien n'est masqué
    expect(masquerLiens([brut], new Set([34, 98762]), new Set([34]))[0]).toMatchObject({
      drapeaux: ['dependance_non_respectee'],
      peut_modifier: true,
      autre: brut.autre,
    });
  });

  it('DPA-12 : lecteur qui ne lit pas P : PATCH et DELETE d’une dépendance dont le prédécesseur est dans P → 403 ; POST avec un tel prédécesseur → 422 identique à DPA-3 ; base inchangée', async () => {
    const m = await monde();
    const d = await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    const A2 = await creerActivite(ctx, m.admin, m.P.id);
    const app = await appSans(m.P.id);
    try {
      const api = appelSur(app, m.admin);
      let res: LightMyRequestResponse | undefined;
      await refusSansEffet(ctx, TABLES, 403, async () => {
        res = await api.patch(url.dependance(d.id), { delai: 2 });
        return res;
      });
      expect(corps(res!)).toEqual(INTERDIT);
      await refusSansEffet(ctx, TABLES, 403, () => api.delete(url.dependance(d.id)));
      await refusSansEffet(ctx, TABLES, 422, async () => {
        res = await api.post(url.dependances(m.Q.id), lien(A2.id, m.B.id));
        return res;
      });
      expect(corps(res!)).toEqual(REGLE);
    } finally {
      await app.close();
    }
  });

  it('DPA-13 : suppression d’un élément : A (P), prédécesseur de B (Q) → 204, dépendance supprimée ; historique de suppression de la dépendance dans P et dans Q, plus celle de A ; même chose en supprimant B', async () => {
    const m = await monde();
    const d = await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    expect((await appel(ctx, m.admin).delete(url.activite(m.A.id))).statusCode).toBe(204);
    expect(await releve(ctx, 'dependance')).toEqual([]);
    expect(await historiqueDependance(d.id)).toEqual([
      { projet_id: m.P.id, operation: 'suppression' },
      { projet_id: m.Q.id, operation: 'creation' },
      { projet_id: m.Q.id, operation: 'suppression' },
    ]);
    const { rows } = await ctx.pool.query(
      "SELECT projet_id, operation FROM historique WHERE entite = 'activite' AND entite_id = $1 AND operation = 'suppression'",
      [m.A.id],
    );
    expect(rows).toEqual([{ projet_id: m.P.id, operation: 'suppression' }]);

    const A2 = await creerActivite(ctx, m.admin, m.P.id);
    const d2 = await creerDependance(ctx, m.admin, m.Q.id, A2.id, m.B.id);
    expect((await appel(ctx, m.admin).delete(url.activite(m.B.id))).statusCode).toBe(204);
    expect(await releve(ctx, 'dependance')).toEqual([]);
    expect(await historiqueDependance(d2.id)).toEqual([
      { projet_id: m.P.id, operation: 'suppression' },
      { projet_id: m.Q.id, operation: 'creation' },
      { projet_id: m.Q.id, operation: 'suppression' },
    ]);
  });

  it('DPA-14 : suppression d’un projet : DELETE /api/projets/:P → 204, dépendances entre P et Q supprimées ; entrée de suppression de chaque dépendance dans l’historique de Q', async () => {
    const m = await monde();
    const B2 = await creerActivite(ctx, m.admin, m.Q.id);
    const A2 = await creerActivite(ctx, m.admin, m.P.id);
    const d1 = await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    const d2 = await creerDependance(ctx, m.admin, m.P.id, B2.id, A2.id);
    expect((await appel(ctx, m.admin).delete(`/api/projets/${m.P.id}`)).statusCode).toBe(204);
    expect(await releve(ctx, 'dependance')).toEqual([]);
    for (const d of [d1, d2]) {
      const { rows } = await ctx.pool.query(
        `SELECT operation FROM historique
          WHERE entite = 'dependance' AND entite_id = $1 AND projet_id = $2 AND operation = 'suppression'`,
        [d.id, m.Q.id],
      );
      expect(rows, String(d.id)).toHaveLength(1);
    }
  });

  it('DPA-15 : copie : liens recopiés entre projets copiés ensemble, non copiés vers un projet hors de la copie, compte `liens_externes_non_copies` ; variante modèle ; source et R inchangés', async () => {
    const m = await monde();
    const P1 = await creerProjet(ctx, m.admin, { parent_id: m.P.id, code: 'P1' });
    const R = await creerProjet(ctx, m.admin, { code: 'RCODE' });
    const Bp1 = await creerActivite(ctx, m.admin, P1.id, { nom: 'B de P1' });
    const C = await creerActivite(ctx, m.admin, m.P.id, { nom: 'C' });
    const D = await creerActivite(ctx, m.admin, R.id, { nom: 'D' });
    await creerDependance(ctx, m.admin, P1.id, m.A.id, Bp1.id, { type: 'DD', delai: 2 });
    await creerDependance(ctx, m.admin, R.id, C.id, D.id);
    const sources = async () => ({
      etat: await etatDes(ctx, [m.P.id, P1.id, R.id]),
      dependances: (
        await ctx.pool.query<{ l: string }>(
          `SELECT d::text AS l FROM dependance d JOIN element e ON e.id = d.successeur_id
            WHERE e.projet_id = ANY($1) ORDER BY d.id`,
          [[m.P.id, P1.id, R.id]],
        )
      ).rows.map((r) => r.l),
    });
    let avant = await sources();

    const copier = async (code: string, champs: Corps) => {
      const res = await appel(ctx, m.admin).post(`/api/projets/${m.P.id}/copie`, {
        nom: `Copie ${code}`,
        code,
        date_debut: '2027-02-01',
        ...champs,
      });
      expect(res.statusCode, code).toBe(201);
      return corps(res) as Objet;
    };
    const depsDe = async (codeRacine: string) => {
      const { rows } = await ctx.pool.query<{
        pred: string;
        succ: string;
        pp: string;
        ps: string;
        type: string;
        delai: number;
      }>(
        `SELECT ep.nom AS pred, es.nom AS succ, pp.code AS pp, ps.code AS ps, d.type, d.delai
           FROM dependance d
           JOIN element ep ON ep.id = d.predecesseur_id JOIN projet pp ON pp.id = ep.projet_id
           JOIN element es ON es.id = d.successeur_id JOIN projet ps ON ps.id = es.projet_id
          WHERE pp.code LIKE $1 OR ps.code LIKE $1 ORDER BY d.id`,
        [`${codeRacine}%`],
      );
      return rows;
    };

    const avec = await copier('K1', { sous_projets: true });
    expect(avec.liens_externes_non_copies).toBe(1);
    expect(await depsDe('K1')).toEqual([
      { pred: 'Activité A secrète', succ: 'B de P1', pp: 'K1', ps: 'K1-P1', type: 'DD', delai: 2 },
    ]);
    const sans = await copier('K2', { sous_projets: false });
    expect(sans.liens_externes_non_copies).toBe(2);
    expect(await depsDe('K2')).toEqual([]);
    expect(await sources()).toEqual(avant);

    const E = await creerActivite(ctx, m.admin, R.id, { nom: 'E' });
    await creerDependance(ctx, m.admin, m.P.id, E.id, m.A.id);
    avant = await sources();
    const encore = await copier('K3', { sous_projets: true });
    expect(encore.liens_externes_non_copies).toBe(2);
    expect(await depsDe('K3')).toEqual([
      { pred: 'Activité A secrète', succ: 'B de P1', pp: 'K3', ps: 'K3-P1', type: 'DD', delai: 2 },
    ]);
    const modele = await copier('K4', { sous_projets: true, est_modele: true });
    expect(modele.liens_externes_non_copies).toBe(2);
    expect(await depsDe('K4')).toEqual([
      { pred: 'Activité A secrète', succ: 'B de P1', pp: 'K4', ps: 'K4-P1', type: 'DD', delai: 2 },
    ]);

    expect(await sources()).toEqual(avant);
  });

  it('DPA-16-r1 : calcul de Q seul (P clos en base, D-318), prédécesseur A (P) à dates enregistrées (DEPX-1) → B les 11 et 12/01 ; P inchangé ; drapeaux de la dépendance écrits', async () => {
    const m = await monde();
    await creerAssignation(ctx, m.admin, m.A.id, m.alice.id, { charge_assignee: 5 });
    const sB = await creerAssignation(ctx, m.admin, m.B.id, m.bob.id, { charge_assignee: 2 });
    await poserDates(m.A.id, '2027-01-04', '2027-01-08');
    const d = await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    await ctx.pool.query(
      "UPDATE dependance SET drapeaux = '{dependance_non_respectee}' WHERE id = $1",
      [d.id],
    );
    // Révision D-318 (règle (b), SPEC « Calcul global » point 11) : le projet hors de l'entrée est clos en base.
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.P.id]);
    const etatP = await etatDes(ctx, [m.P.id]);
    const res = await calculer(ctx, m.admin, { d0: D0 });
    expect(res.statusCode, res.body).toBe(200);
    expect((await travail(ctx, sB.id)).map((t) => t.jour)).toEqual(jours(11, 12));
    expect(await etatDes(ctx, [m.P.id])).toEqual(etatP);
    const { rows } = await ctx.pool.query('SELECT drapeaux FROM dependance WHERE id = $1', [d.id]);
    expect(rows).toEqual([{ drapeaux: [] }]);
  });

  it('DPA-17-r1 : calcul de P seul (Q clos en base, D-318) : drapeaux de A (P) → B (Q) inchangés, rien n’est écrit dans Q', async () => {
    const m = await monde();
    await creerAssignation(ctx, m.admin, m.A.id, m.alice.id, { charge_assignee: 3 });
    await creerAssignation(ctx, m.admin, m.B.id, m.bob.id, { charge_assignee: 2 });
    const d = await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    await ctx.pool.query(
      "UPDATE dependance SET drapeaux = '{dependance_non_respectee}' WHERE id = $1",
      [d.id],
    );
    // Révision D-318 (règle (b), SPEC « Calcul global » point 11) : le projet hors de l'entrée est clos en base.
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.Q.id]);
    const etatQ = await etatDes(ctx, [m.Q.id]);
    const depsAvant = await releve(ctx, 'dependance');
    const res = await calculer(ctx, m.admin, { d0: D0 });
    expect(res.statusCode, res.body).toBe(200);
    expect(await etatDes(ctx, [m.Q.id])).toEqual(etatQ);
    expect(await releve(ctx, 'dependance')).toEqual(depsAvant);
  });

  it('DPA-18-r1 : calcul partiel (P clos en base, D-318), prédécesseur sans date (DEPX-5) → B les 04 et 05/01, drapeaux vides ; successeur REGUL (DEPX-8) → `dependance_non_respectee` sur B et sur la dépendance', async () => {
    const m = await monde();
    const sB = await creerAssignation(ctx, m.admin, m.B.id, m.bob.id, { charge_assignee: 2 });
    const d = await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    await ctx.pool.query(
      "UPDATE dependance SET drapeaux = '{dependance_non_respectee}' WHERE id = $1",
      [d.id],
    );
    // Révision D-318 (règle (b), SPEC « Calcul global » point 11) : le projet hors de l'entrée est clos en base.
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.P.id]);
    let res = await calculer(ctx, m.admin, { d0: D0 });
    expect(res.statusCode, res.body).toBe(200);
    expect((await travail(ctx, sB.id)).map((t) => t.jour)).toEqual(jours(4, 5));
    const drapeaux = async () =>
      (
        await ctx.pool.query(
          `SELECT (SELECT drapeaux FROM activite WHERE id = $1) AS b,
                  (SELECT drapeaux FROM dependance WHERE id = $2) AS d`,
          [m.B.id, d.id],
        )
      ).rows[0] as { b: string[]; d: string[] };
    expect(await drapeaux()).toEqual({ b: [], d: [] });

    await poserDates(m.A.id, '2027-01-04', '2027-01-06');
    const patch = await appel(ctx, m.admin).patch(url.activite(m.B.id), {
      mode: 'REGUL',
      debut_valide: '2027-01-04',
      fin_valide: '2027-01-08',
    });
    expect(patch.statusCode, patch.body).toBe(200);
    res = await calculer(ctx, m.admin, { d0: D0 });
    expect(res.statusCode, res.body).toBe(200);
    const t = await travail(ctx, sB.id);
    expect(t.map((x) => [x.jour, x.charge])).toEqual(jours(4, 5, 6, 7, 8).map((j) => [j, 0.4]));
    const f = await drapeaux();
    expect(f.b).toContain('dependance_non_respectee');
    expect(f.d).toEqual(['dependance_non_respectee']);
  });

  it('DPA-19 : calcul de P et Q ensemble (DEPX-6) → A du 04 au 06/01, B les 07 et 08/01 ; cycle entre projets écrit en SQL (DEPX-7) → 422 `cycle_dependances`, rien n’est écrit', async () => {
    const m = await monde();
    const sA = await creerAssignation(ctx, m.admin, m.A.id, m.alice.id, { charge_assignee: 3 });
    const sB = await creerAssignation(ctx, m.admin, m.B.id, m.bob.id, { charge_assignee: 2 });
    await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    const res = await calculer(ctx, m.admin, { d0: D0 });
    expect(res.statusCode, res.body).toBe(200);
    expect((await travail(ctx, sA.id)).map((t) => t.jour)).toEqual(jours(4, 5, 6));
    expect((await travail(ctx, sB.id)).map((t) => t.jour)).toEqual(jours(7, 8));

    // cycle par l'agrégation d'un parent : Par (P) → B (Q) → Enf (P, enfant de Par)
    const Par = await creerActivite(ctx, m.admin, m.P.id, { nom: 'Parent' });
    const Enf = await creerActivite(ctx, m.admin, m.P.id, { nom: 'Enfant', parent_id: Par.id });
    await ctx.pool.query(
      `INSERT INTO dependance (projet_id, predecesseur_id, successeur_id) VALUES ($1, $2, $3), ($4, $5, $6)`,
      [m.Q.id, Par.id, m.B.id, m.P.id, m.B.id, Enf.id],
    );
    const avant = await empreinte(ctx);
    const cycle = await calculer(ctx, m.admin, { d0: D0 });
    expect(cycle.statusCode).toBe(422);
    expect(corps(cycle)).toMatchObject({ code: 'cycle_dependances' });
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('DPA-20 : PATCH d’une dépendance entre projets → entrée de modification dans Q seulement ; valeur inchangée non historisée ; historique de P sans la création ni la modification', async () => {
    const m = await monde();
    const d = await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    expect((await appel(ctx, m.chefQ).patch(url.dependance(d.id), { delai: 2 })).statusCode).toBe(
      200,
    );
    expect((await appel(ctx, m.chefQ).patch(url.dependance(d.id), { delai: 2 })).statusCode).toBe(
      200,
    );
    const { rows } = await ctx.pool.query(
      `SELECT projet_id, operation, champ FROM historique
        WHERE entite = 'dependance' AND entite_id = $1 ORDER BY id`,
      [d.id],
    );
    expect(rows).toEqual([
      { projet_id: m.Q.id, operation: 'creation', champ: null },
      { projet_id: m.Q.id, operation: 'modification', champ: 'delai' },
    ]);
    const hP = liste(await appel(ctx, m.admin).get(`/api/projets/${m.P.id}/historique`));
    expect(hP.filter((e) => e.entite === 'dependance')).toEqual([]);
  });

  it('DPA-21 : masquage par les routes : lecteur qui ne lit pas P : GET …/liens-externes et GET …/gantt de Q → `autre` null, `drapeaux` [], `peut_modifier` faux ; rien de A ni de P dans la réponse', async () => {
    const m = await monde();
    await poserDates(m.A.id, '2027-03-15', '2027-03-19');
    const d = await creerDependance(ctx, m.admin, m.Q.id, m.A.id, m.B.id);
    await ctx.pool.query(
      "UPDATE dependance SET drapeaux = '{dependance_non_respectee}' WHERE id = $1",
      [d.id],
    );
    const app = await appSans(m.P.id);
    try {
      const api = appelSur(app, m.admin);
      const attendu = [
        {
          id: d.id,
          type: 'FD',
          delai: 0,
          drapeaux: [],
          element_id: m.B.id,
          sens: 'apres',
          peut_modifier: false,
          autre: null,
        },
      ];
      const l = await api.get(`/api/projets/${m.Q.id}/liens-externes`);
      const g = await api.get(`/api/projets/${m.Q.id}/gantt`);
      expect(corps(l)).toEqual({ liens_externes: attendu });
      expect(corps(g).liens_externes).toEqual(attendu);
      for (const res of [l, g]) {
        for (const secret of [
          String(m.A.id),
          String(m.P.id),
          'Activité A secrète',
          'PCODE',
          'Projet P',
          '2027-03-15',
          '2027-03-19',
        ]) {
          expect(res.body, secret).not.toContain(secret);
        }
      }
    } finally {
      await app.close();
    }
  });

  it('DPA-22 : SEC-33 : chaîne de 10 000 dépendances dans un projet, puis entre deux projets : cycle refusé (422, base inchangée) ou création acceptée (201), jamais de 500', async () => {
    const m = await monde();
    const N = 10_000;
    const chaine = async (projetId: number, n: number, prefixe: string): Promise<number[]> => {
      const { rows } = await ctx.pool.query<{ id: number }>(
        `WITH e AS (
           INSERT INTO element (projet_id, type, rang, nom)
           SELECT $1, 'activite', 1000 + g, $3 || g FROM generate_series(1, $2) g RETURNING id)
         INSERT INTO activite (id) SELECT id FROM e RETURNING id`,
        [projetId, n, prefixe],
      );
      const ids = rows.map((r) => r.id).sort((a, b) => a - b);
      return ids;
    };
    const relier = async (projetId: number, ids: number[]) => {
      await ctx.pool.query(
        `INSERT INTO dependance (projet_id, predecesseur_id, successeur_id)
         SELECT $1, p, s FROM unnest($2::int[], $3::int[]) AS u (p, s)`,
        [projetId, ids.slice(0, -1), ids.slice(1)],
      );
    };
    /** Activité étalée du projet, bornée par deux éléments de la chaîne : le contrôle des bornes parcourt le graphe. */
    const etalee = async (projetId: number, apres: number, avant: number) => {
      const { rows } = await ctx.pool.query<{ id: number }>(
        "INSERT INTO element (projet_id, type, rang, nom) VALUES ($1, 'activite', 999, 'Étalée') RETURNING id",
        [projetId],
      );
      await ctx.pool.query(
        "INSERT INTO activite (id, mode, borne_apres_id, borne_avant_id) VALUES ($1, 'ETAL', $2, $3)",
        [rows[0]!.id, apres, avant],
      );
    };

    const c = await chaine(m.P.id, N, 'C');
    await relier(m.P.id, c);
    await etalee(m.P.id, c[0]!, c[1]!);
    await refusSansEffet(ctx, TABLES, 422, () =>
      appel(ctx, m.admin).post(url.dependances(m.P.id), lien(c[N - 1]!, c[0]!)),
    );
    const X = await creerActivite(ctx, m.admin, m.P.id);
    const ok = await appel(ctx, m.admin).post(url.dependances(m.P.id), lien(c[N - 1]!, X.id));
    expect(ok.statusCode, ok.body).toBe(201);

    // entre deux projets : C (P, 10 000) → D (Q, 10 000)
    const dq = await chaine(m.Q.id, N, 'D');
    await relier(m.Q.id, dq);
    await etalee(m.Q.id, dq[0]!, dq[1]!);
    await ctx.pool.query(
      'INSERT INTO dependance (projet_id, predecesseur_id, successeur_id) VALUES ($1, $2, $3)',
      [m.Q.id, X.id, dq[0]],
    );
    await refusSansEffet(ctx, TABLES, 422, () =>
      appel(ctx, m.admin).post(url.dependances(m.P.id), lien(dq[N - 1]!, c[0]!)),
    );
    const Y = await creerActivite(ctx, m.admin, m.Q.id);
    const ok2 = await appel(ctx, m.admin).post(url.dependances(m.Q.id), lien(c[0]!, Y.id));
    expect(ok2.statusCode, ok2.body).toBe(201);
  }, 120_000);

  it('DPA-23 : SEC-34 : suppression d’un jalon ou d’une activité sur une erreur 23001 sans nom de borne retrouvé → 422 `borne_etalee` sans nom ; base inchangée', async () => {
    const m = await monde();
    const J = await creerJalon(ctx, m.admin, m.P.id);
    // borne posée en SQL depuis une activité étalée de Q : le nom n'est pas retrouvé dans P
    const { rows } = await ctx.pool.query<{ id: number }>(
      "INSERT INTO element (projet_id, type, rang, nom) VALUES ($1, 'activite', 99, 'Étalée de Q') RETURNING id",
      [m.Q.id],
    );
    await ctx.pool.query(
      "INSERT INTO activite (id, mode, borne_apres_id, borne_avant_id) VALUES ($1, 'ETAL', $2, $3)",
      [rows[0]!.id, J.id, m.A.id],
    );
    const attendu = { erreur: 'Borne d’une activité étalée', code: 'borne_etalee' };
    for (const adresse of [url.jalon(J.id), url.activite(m.A.id)]) {
      let res: LightMyRequestResponse | undefined;
      await refusSansEffet(ctx, TABLES, 422, async () => {
        res = await appel(ctx, m.admin).delete(adresse);
        return res;
      });
      expect(corps(res!), adresse).toEqual(attendu);
    }
  });
  it('DPA-25 : SEC-35 : cycle entre projets passant par un parent, sans borne : Par (P) → B (Q) puis B (Q) → Enf (P) → 422 ; base inchangée', async () => {
    const m = await monde();
    const Par = await creerActivite(ctx, m.admin, m.P.id, { nom: 'Parent' });
    const Enf = await creerActivite(ctx, m.admin, m.P.id, { nom: 'Enfant', parent_id: Par.id });
    await creerDependance(ctx, m.admin, m.Q.id, Par.id, m.B.id);
    let res: LightMyRequestResponse | undefined;
    await refusSansEffet(ctx, TABLES, 422, async () => {
      res = await appel(ctx, m.admin).post(url.dependances(m.P.id), lien(m.B.id, Enf.id));
      return res;
    });
    expect(corps(res!)).toEqual(REGLE);
  });

  it('DPA-26 : SEC-36 : suppression d’une activité imputée → 409, jamais 422 `borne_etalee` ; base inchangée', async () => {
    const m = await monde();
    const s = await creerAssignation(ctx, m.admin, m.A.id, m.alice.id, { charge_assignee: 2 });
    await ctx.pool.query(
      "INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, '2027-01-04', 1)",
      [s.id],
    );
    let res: LightMyRequestResponse | undefined;
    await refusSansEffet(ctx, [...TABLES, 'assignation', 'imputation'], 409, async () => {
      res = await appel(ctx, m.admin).delete(url.activite(m.A.id));
      return res;
    });
    expect(corps(res!).code).toBeUndefined();
  });
});

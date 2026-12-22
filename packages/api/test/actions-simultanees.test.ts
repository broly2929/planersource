// Lot actions-simultanees (D-420) : courses entre un contrôle et l'écriture qu'il garde (SEC-28, SEC-38, SEC-55, SEC-57)
// et bornes lues sans contrôle de projet (SEC-40). SIM-5 à SIM-16 (docs/tests.md). Les écritures concurrentes passent
// par le point d'injection `AppDeps.entreControleEtEcriture` (tests seulement) ou par une seconde connexion.
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { describe, expect, it } from 'vitest';
import { buildApp, type AppDeps, type PointCourse } from '../src/app.js';
import {
  supprimerUtilisateur,
  type ResultatSuppression,
} from '../src/planning/suppression-utilisateur.js';
import { LEADER } from './droits-helpers.js';
import { releve, testConfig, useTestApp, type TestCtx } from './helpers.js';
import {
  affecter,
  appel,
  creerActeur,
  creerProjet,
  type Acteur,
  type Corps,
} from './lot1-helpers.js';
import { creerActivite, creerAssignation, creerJalon } from './lot1-t2-helpers.js';

const REGLE = { erreur: 'Règle de planning non respectée' };
const CHEF_INVALIDE = { erreur: 'Chef de projet invalide' };
const RESSOURCE_INACTIVE = { erreur: 'L’utilisateur n’est pas une ressource active' };
const UTILISATEUR_SUPPRIME = { erreur: 'Utilisateur supprimé', code: 'utilisateur_supprime' };

/** Attend que la promesse soit réglée ou qu'une connexion de la base attende un verrou (5 s au plus). */
async function attendreAttenteOuFin(ctx: TestCtx, p: Promise<unknown>): Promise<void> {
  let fini = false;
  void p.then(
    () => (fini = true),
    () => (fini = true),
  );
  for (let i = 0; i < 100 && !fini; i += 1) {
    const { rows } = await ctx.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (rows[0]!.n > 0) return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

describe('actions simultanées (D-420)', () => {
  const ctx = useTestApp();

  /** Application dont le point d'injection exécute, une fois, l'action prévue pour un point. */
  async function appAvec(actions: Partial<Record<PointCourse, () => Promise<void>>>) {
    const deps: AppDeps = {
      pool: ctx.pool,
      config: testConfig(),
      entreControleEtEcriture: async (point) => {
        const action = actions[point];
        if (!action) return;
        delete actions[point];
        await action();
      },
    };
    const app = buildApp(deps);
    await app.ready();
    return app;
  }

  function appelSur(app: FastifyInstance, acteur: Acteur) {
    const call = (method: 'POST' | 'PATCH' | 'DELETE' | 'GET', adresse: string, payload?: Corps) =>
      app.inject({
        method,
        url: adresse,
        ...(payload ? { payload } : {}),
        headers: { cookie: acteur.cookie },
      });
    return {
      get: (a: string) => call('GET', a),
      post: (a: string, p: Corps) => call('POST', a, p),
      patch: (a: string, p: Corps) => call('PATCH', a, p),
      delete: (a: string) => call('DELETE', a),
    };
  }

  /** Envoie la requête et vérifie le code et le corps du refus (l'état en base est vérifié par chaque test). */
  async function refusSansEcriture(
    requete: () => Promise<LightMyRequestResponse>,
    statut: number,
    attendu: unknown,
  ): Promise<void> {
    const res = await requete();
    expect(res.statusCode, res.body).toBe(statut);
    expect(res.json()).toEqual(attendu);
  }

  const supprime = async (id: number) =>
    (
      await ctx.pool.query<{ s: boolean }>(
        'SELECT supprime_le IS NOT NULL AS s FROM utilisateur WHERE id = $1',
        [id],
      )
    ).rows[0]!.s;

  it('SIM-5 : SEC-28, DELETE d’un sous-sous-projet attend le verrou de la racine tenu par une autre transaction, puis 204', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const A = await creerProjet(ctx, admin, { code: 'RA', nom: 'Racine A' });
    const B = await creerProjet(ctx, admin, { code: 'SB', nom: 'Sous B', parent_id: A.id });
    const C = await creerProjet(ctx, admin, { code: 'SC', nom: 'Sous C', parent_id: B.id });
    const client = await ctx.pool.connect();
    let repondu = false;
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM projet WHERE id = $1 FOR UPDATE', [A.id]);
      const enCours = ctx.app
        .inject({
          method: 'DELETE',
          url: `/api/projets/${C.id}`,
          headers: { cookie: admin.cookie },
        })
        .then((r) => {
          repondu = true;
          return r;
        });
      await attendreAttenteOuFin(ctx, enCours);
      expect(repondu, 'DELETE doit attendre le verrou de la racine').toBe(false);
      const { rows } = await ctx.pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_stat_activity
          WHERE datname = current_database() AND wait_event_type = 'Lock'`,
      );
      expect(rows[0]!.n).toBe(1);
      await client.query('COMMIT');
      const res = await enCours;
      expect(res.statusCode, res.body).toBe(204);
    } finally {
      client.release();
    }
    expect((await ctx.pool.query('SELECT 1 FROM projet WHERE id = $1', [C.id])).rowCount).toBe(0);
  });

  it('SIM-6 : SEC-38, POST dépendance entre projets, projet du prédécesseur clos entre le contrôle et l’écriture → 422, rien n’est écrit', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const P = await creerProjet(ctx, admin, { code: 'PP', nom: 'Projet P' });
    const Q = await creerProjet(ctx, admin, { code: 'QQ', nom: 'Projet Q' });
    const a = await creerActivite(ctx, admin, P.id, { nom: 'A' });
    const b = await creerActivite(ctx, admin, Q.id, { nom: 'B' });
    const app = await appAvec({
      'dependance-creation': async () => {
        await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [P.id]);
      },
    });
    try {
      const dependances = await releve(ctx, 'dependance');
      const historique = await releve(ctx, 'historique');
      await refusSansEcriture(
        () =>
          appelSur(app, admin).post(`/api/projets/${Q.id}/dependances`, {
            predecesseur_id: a.id,
            successeur_id: b.id,
          }),
        422,
        REGLE,
      );
      expect(await releve(ctx, 'dependance')).toEqual(dependances);
      expect(await releve(ctx, 'historique')).toEqual(historique);
    } finally {
      await app.close();
    }
  });

  it('SIM-7 : SEC-55, POST projet, chef supprimé entre le contrôle et l’écriture → 422, aucun projet ni historique', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    const app = await appAvec({
      'projet-creation': async () => {
        expect(await supprimerUtilisateur(ctx.pool, admin.id, chef.id)).toMatchObject({
          statut: 'ok',
        });
      },
    });
    try {
      const projets = await releve(ctx, 'projet');
      const historique = (await releve(ctx, 'historique')).length;
      await refusSansEcriture(
        () =>
          appelSur(app, admin).post('/api/projets', {
            code: 'NV',
            nom: 'Nouveau',
            chef_id: chef.id,
            date_debut: '2027-01-04',
          }),
        422,
        CHEF_INVALIDE,
      );
      expect(await releve(ctx, 'projet')).toEqual(projets);
      // seule l'entrée de la suppression de l'utilisateur s'ajoute
      expect((await releve(ctx, 'historique')).length).toBe(historique + 1);
    } finally {
      await app.close();
    }
  });

  it('SIM-18 : SEC-169, création depuis un modèle sous un parent, auteur supprimé entre le contrôle et l’écriture → 422, aucun projet ni historique', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    const parent = await creerProjet(ctx, admin, { code: 'PA', nom: 'Parent' });
    const app = await appAvec({
      'projet-copie': async () => {
        expect(await supprimerUtilisateur(ctx.pool, admin.id, leader.id)).toMatchObject({
          statut: 'ok',
        });
      },
    });
    try {
      const cree = await appelSur(app, admin).post('/api/modeles', {
        code: 'MO',
        nom: 'Modèle',
        date_debut: '2027-01-04',
      });
      const projets = await releve(ctx, 'projet');
      const historique = (await releve(ctx, 'historique')).length;
      await refusSansEcriture(
        () =>
          appelSur(app, leader).post(`/api/projets/${cree.json<{ id: number }>().id}/copie`, {
            code: 'NV',
            nom: 'Nouveau',
            date_debut: '2027-01-04',
            parent_id: parent.id,
          }),
        422,
        CHEF_INVALIDE,
      );
      expect(await releve(ctx, 'projet')).toEqual(projets);
      // seule l'entrée de la suppression de l'utilisateur s'ajoute
      expect((await releve(ctx, 'historique')).length).toBe(historique + 1);
    } finally {
      await app.close();
    }
  });

  it('SIM-8-r1 : SEC-55, POST affectation, ressource supprimée entre le contrôle et l’écriture → 422, aucune affectation', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const P = await creerProjet(ctx, admin, { code: 'PA', nom: 'Projet A' });
    const app = await appAvec({
      'affectation-creation': async () => {
        expect(await supprimerUtilisateur(ctx.pool, admin.id, alice.id)).toMatchObject({
          statut: 'ok',
        });
      },
    });
    try {
      const affectations = await releve(ctx, 'affectation_projet');
      // révision -r1 (D-453) : historique relevé ; seule la suppression de la ressource y entre
      const historique = (await releve(ctx, 'historique')).length;
      await refusSansEcriture(
        () =>
          appelSur(app, admin).post(`/api/projets/${P.id}/affectations`, {
            ressource_id: alice.id,
          }),
        422,
        RESSOURCE_INACTIVE,
      );
      expect(await releve(ctx, 'affectation_projet')).toEqual(affectations);
      expect((await releve(ctx, 'historique')).length).toBe(historique + 1);
    } finally {
      await app.close();
    }
  });

  it('SIM-9-r1 : SEC-55, POST assignation, ressource supprimée entre le contrôle et l’écriture → 422 utilisateur_supprime, aucune assignation', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const P = await creerProjet(ctx, admin, { code: 'PS', nom: 'Projet S' });
    await affecter(ctx, P.id, alice.id);
    const x = await creerActivite(ctx, admin, P.id, { nom: 'X' });
    const app = await appAvec({
      'assignation-creation': async () => {
        expect(await supprimerUtilisateur(ctx.pool, admin.id, alice.id)).toMatchObject({
          statut: 'ok',
        });
      },
    });
    try {
      const assignations = await releve(ctx, 'assignation');
      // révision -r1 (D-453) : historique relevé ; seule la suppression de la ressource y entre
      const historique = (await releve(ctx, 'historique')).length;
      await refusSansEcriture(
        () =>
          appelSur(app, admin).post(`/api/activites/${x.id}/assignations`, {
            ressource_id: alice.id,
            charge_assignee: 2,
          }),
        422,
        UTILISATEUR_SUPPRIME,
      );
      expect(await releve(ctx, 'assignation')).toEqual(assignations);
      expect((await releve(ctx, 'historique')).length).toBe(historique + 1);
    } finally {
      await app.close();
    }
  });

  it('SIM-10 : SEC-55, PATCH assignation avec reste_a_faire > 0, ressource supprimée entre le contrôle et l’écriture → 422, assignation et historique inchangés', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const P = await creerProjet(ctx, admin, { code: 'PR', nom: 'Projet R' });
    await affecter(ctx, P.id, alice.id);
    const x = await creerActivite(ctx, admin, P.id, { nom: 'X' });
    // charge nulle : aucun reste, la suppression n'est pas bloquée
    const s = await creerAssignation(ctx, admin, x.id, alice.id, { charge_assignee: 0 });
    const app = await appAvec({
      'assignation-modification': async () => {
        expect(await supprimerUtilisateur(ctx.pool, admin.id, alice.id)).toMatchObject({
          statut: 'ok',
        });
      },
    });
    try {
      const assignations = await releve(ctx, 'assignation');
      const historique = (await releve(ctx, 'historique')).length;
      await refusSansEcriture(
        () => appelSur(app, admin).patch(`/api/assignations/${s.id}`, { reste_a_faire: 2 }),
        422,
        UTILISATEUR_SUPPRIME,
      );
      expect(await releve(ctx, 'assignation')).toEqual(assignations);
      expect((await releve(ctx, 'historique')).length).toBe(historique + 1);
    } finally {
      await app.close();
    }
  });

  it('SIM-11 : SEC-57, PATCH d’un modèle, nouveau chef (administrateur) désactivé entre le contrôle et l’écriture → 422, chef inchangé, aucun historique', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const admin2 = await creerActeur(ctx, 'admin2@example.test', 'administrateur');
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/modeles',
      headers: { cookie: admin.cookie },
      payload: { code: 'MOD', nom: 'Modèle', date_debut: '2027-01-04' },
    });
    expect(res.statusCode, res.body).toBe(201);
    const modele = res.json() as { id: number };
    const app = await appAvec({
      'projet-modification': async () => {
        await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [admin2.id]);
      },
    });
    try {
      const projets = await releve(ctx, 'projet');
      const historique = await releve(ctx, 'historique');
      await refusSansEcriture(
        () => appelSur(app, admin).patch(`/api/projets/${modele.id}`, { chef_id: admin2.id }),
        422,
        CHEF_INVALIDE,
      );
      expect(await releve(ctx, 'projet')).toEqual(projets);
      expect(await releve(ctx, 'historique')).toEqual(historique);
    } finally {
      await app.close();
    }
  });

  it('SIM-12 : SEC-57, PATCH d’un projet ordinaire, nouveau chef désactivé entre le contrôle et l’écriture → 422, chef inchangé, aucun historique', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef2 = await creerActeur(ctx, 'chef2@example.test', 'chef_de_projet');
    const P = await creerProjet(ctx, admin, { code: 'PO', nom: 'Projet O' });
    const app = await appAvec({
      'projet-modification': async () => {
        await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [chef2.id]);
      },
    });
    try {
      const projets = await releve(ctx, 'projet');
      const historique = await releve(ctx, 'historique');
      await refusSansEcriture(
        () => appelSur(app, admin).patch(`/api/projets/${P.id}`, { chef_id: chef2.id }),
        422,
        CHEF_INVALIDE,
      );
      expect(await releve(ctx, 'projet')).toEqual(projets);
      expect(await releve(ctx, 'historique')).toEqual(historique);
    } finally {
      await app.close();
    }
  });

  it('SIM-13 : SEC-55, suppression du chef lancée dans la transaction de POST projet : elle attend la validation, puis est refusée (chef_projet)', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    let suppression: Promise<ResultatSuppression> | undefined;
    const app = await appAvec({
      'projet-creation-ecriture': async () => {
        suppression = supprimerUtilisateur(ctx.pool, admin.id, chef.id);
        await attendreAttenteOuFin(ctx, suppression);
      },
    });
    try {
      const res = await appelSur(app, admin).post('/api/projets', {
        code: 'NV',
        nom: 'Nouveau',
        chef_id: chef.id,
        date_debut: '2027-01-04',
      });
      const resultat = await suppression!;
      expect(resultat).toMatchObject({ refus: 'utilisateur_bloque' });
      expect(res.statusCode, res.body).toBe(201);
      expect(await supprime(chef.id)).toBe(false);
      const { rowCount } = await ctx.pool.query(
        `SELECT 1 FROM projet p JOIN utilisateur u ON u.id = p.chef_id WHERE u.supprime_le IS NOT NULL`,
      );
      expect(rowCount, 'aucun projet n’a un chef supprimé').toBe(0);
    } finally {
      await app.close();
    }
  });

  it('SIM-14 : SEC-40, borne posée en base sur un élément d’un autre projet : son nom n’apparaît pas dans le planning de la ressource, bornes nulles', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const P = await creerProjet(ctx, admin, { code: 'PB', nom: 'Projet B' });
    const Q = await creerProjet(ctx, admin, { code: 'QB', nom: 'Projet Q' });
    await affecter(ctx, P.id, alice.id);
    const j1 = await creerJalon(ctx, admin, P.id, {
      nom: 'Jalon après',
      type: 'fixe',
      date_validee: '2027-01-08',
    });
    const j2 = await creerJalon(ctx, admin, P.id, {
      nom: 'Jalon avant',
      type: 'fixe',
      date_validee: '2027-01-22',
    });
    const x = await creerActivite(ctx, admin, P.id, {
      nom: 'Étalée',
      mode: 'ETAL',
      borne_apres_id: j1.id,
      borne_avant_id: j2.id,
    });
    await creerAssignation(ctx, admin, x.id, alice.id);
    const etranger = await creerJalon(ctx, admin, Q.id, {
      nom: 'Jalon secret de Q',
      type: 'fixe',
      date_validee: '2027-01-11',
    });
    // SQL de test : la règle « même projet » contournée (l'API la refuse)
    await ctx.pool.query('UPDATE activite SET borne_apres_id = $2 WHERE id = $1', [
      x.id,
      etranger.id,
    ]);
    const res = await ctx.app.inject({
      method: 'GET',
      url: `/api/ressources/${alice.id}/planning`,
      headers: { cookie: admin.cookie },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.body).not.toContain('Jalon secret de Q');
    const ligne = (
      res.json() as { lignes: { activite: { id: number; bornes: unknown } | null }[] }
    ).lignes.find((l) => l.activite?.id === x.id)!;
    expect(ligne.activite!.bornes).toBeNull();
  });

  it('SIM-15 : SEC-57, suppression du nouveau chef lancée dans la transaction de PATCH projet : elle attend la validation, puis est refusée (chef_projet)', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef2 = await creerActeur(ctx, 'chef2@example.test', 'chef_de_projet');
    const P = await creerProjet(ctx, admin, { code: 'PO', nom: 'Projet O' });
    let suppression: Promise<ResultatSuppression> | undefined;
    const app = await appAvec({
      'projet-modification-ecriture': async () => {
        suppression = supprimerUtilisateur(ctx.pool, admin.id, chef2.id);
        await attendreAttenteOuFin(ctx, suppression);
      },
    });
    try {
      const res = await appelSur(app, admin).patch(`/api/projets/${P.id}`, { chef_id: chef2.id });
      const resultat = await suppression!;
      expect(res.statusCode, res.body).toBe(200);
      expect(resultat).toMatchObject({ refus: 'utilisateur_bloque' });
      expect(await supprime(chef2.id)).toBe(false);
    } finally {
      await app.close();
    }
  });

  it('SIM-16 : SEC-55, suppression de la ressource lancée dans la transaction de POST assignation : elle attend la validation, puis est refusée (reste_a_faire)', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const P = await creerProjet(ctx, admin, { code: 'PS', nom: 'Projet S' });
    await affecter(ctx, P.id, alice.id);
    const x = await creerActivite(ctx, admin, P.id, { nom: 'X' });
    let suppression: Promise<ResultatSuppression> | undefined;
    const app = await appAvec({
      'assignation-creation-ecriture': async () => {
        suppression = supprimerUtilisateur(ctx.pool, admin.id, alice.id);
        await attendreAttenteOuFin(ctx, suppression);
      },
    });
    try {
      const res = await appelSur(app, admin).post(`/api/activites/${x.id}/assignations`, {
        ressource_id: alice.id,
        charge_assignee: 2,
      });
      const resultat = await suppression!;
      expect(res.statusCode, res.body).toBe(201);
      expect(resultat).toMatchObject({ refus: 'utilisateur_bloque' });
      expect(await supprime(alice.id)).toBe(false);
    } finally {
      await app.close();
    }
  });

  it('SIM-17 : SEC-55, comme SIM-16 avec un chef de projet pour auteur : seul le verrou de la ressource fait attendre la suppression, refusée ensuite (reste_a_faire)', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const P = await creerProjet(ctx, admin, { code: 'PS', nom: 'Projet S', chef_id: chef.id });
    await affecter(ctx, P.id, alice.id);
    const x = await creerActivite(ctx, admin, P.id, { nom: 'X' });
    let suppression: Promise<ResultatSuppression> | undefined;
    const app = await appAvec({
      'assignation-creation-ecriture': async () => {
        suppression = supprimerUtilisateur(ctx.pool, admin.id, alice.id);
        await attendreAttenteOuFin(ctx, suppression);
      },
    });
    try {
      const res = await appelSur(app, chef).post(`/api/activites/${x.id}/assignations`, {
        ressource_id: alice.id,
        charge_assignee: 2,
      });
      const resultat = await suppression!;
      expect(res.statusCode, res.body).toBe(201);
      expect(resultat).toMatchObject({ refus: 'utilisateur_bloque' });
      expect(await supprime(alice.id)).toBe(false);
    } finally {
      await app.close();
    }
  });

  it('SIM-19-r1 : SEC-175, équipe assignée avec charge depuis le taux, mode changé entre le contrôle et l’écriture → 422, aucune assignation', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const equipe = await appel(ctx, admin).post('/api/equipes', { nom: 'Dév' });
    const equipeId = (equipe.json() as { id: number }).id;
    await ctx.pool.query('UPDATE utilisateur SET equipe_id = $1 WHERE id = $2', [
      equipeId,
      alice.id,
    ]);
    const P = await creerProjet(ctx, admin, { code: 'PM', nom: 'Projet M' });
    const x = await creerActivite(ctx, admin, P.id, {
      nom: 'X',
      mode: 'REGUL',
      debut_valide: '2027-01-04',
      fin_valide: '2027-01-29',
    });
    const app = await appAvec({
      'assignation-equipe': async () => {
        await ctx.pool.query("UPDATE activite SET mode = 'ASAP' WHERE id = $1", [x.id]);
      },
    });
    try {
      const avant = [await releve(ctx, 'assignation'), await releve(ctx, 'historique')];
      await refusSansEcriture(
        () =>
          appelSur(app, admin).post(`/api/activites/${x.id}/assignations/lot`, {
            equipe_id: equipeId,
            charge_assignee: 0,
            charge_depuis_taux: true,
            affecter: true,
          }),
        422,
        { erreur: 'Mode incompatible', code: 'mode_incompatible' },
      );
      expect([await releve(ctx, 'assignation'), await releve(ctx, 'historique')]).toEqual(avant);
      const { rows } = await ctx.pool.query<{ mode: string }>(
        'SELECT mode FROM activite WHERE id = $1',
        [x.id],
      );
      expect(rows[0]!.mode, 'le point d’injection a servi').toBe('ASAP');
    } finally {
      await app.close();
    }
  });

  it('SIM-20 : SEC-172, situation et champ libre attendent l’auteur ou l’équipe sans tenir la personne ni le champ', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const id = async (adresse: string, c: Corps) => {
      const r = await appel(ctx, admin).post(adresse, c);
      expect(r.statusCode, r.body).toBe(201);
      return (r.json() as { id: number }).id;
    };
    const equipe = await id('/api/equipes', { nom: 'Dév' });
    const champ = await id('/api/champs-libres', { nom: 'Site' });
    const situations = `/api/utilisateurs/${alice.id}/situations`;
    const periode = await id(situations, { debut: '2027-01-01', fin: '2027-01-31', poste: 'X' });
    const a = appel(ctx, admin);
    const cas: [string, number, string, number, () => Promise<LightMyRequestResponse>][] = [
      [
        'utilisateur',
        admin.id,
        'utilisateur',
        alice.id,
        () => a.post(situations, { debut: '2027-02-01', fin: '2027-02-28', poste: 'Y' }),
      ],
      [
        'equipe',
        equipe,
        'utilisateur',
        alice.id,
        () => a.post(situations, { debut: '2027-03-01', equipe_id: equipe }),
      ],
      [
        'equipe',
        equipe,
        'utilisateur',
        alice.id,
        () => a.patch(`/api/situations/${periode}`, { equipe_id: equipe }),
      ],
      ['utilisateur', admin.id, 'situation', periode, () => a.delete(`/api/situations/${periode}`)],
      [
        'utilisateur',
        admin.id,
        'champ_libre',
        champ,
        () => a.delete(`/api/champs-libres/${champ}`),
      ],
    ];
    for (const [tenue, idTenu, libre, idLibre, requete] of cas) {
      const client = await ctx.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query(`SELECT 1 FROM ${tenue} WHERE id = $1 FOR UPDATE`, [idTenu]);
        const enCours = requete();
        await attendreAttenteOuFin(ctx, enCours);
        // la ligne visée est libre : sinon NOWAIT échoue (55P03), et l'interblocage est possible
        await client.query(`SELECT 1 FROM ${libre} WHERE id = $1 FOR UPDATE NOWAIT`, [idLibre]);
        await client.query('COMMIT');
        const res = await enCours;
        expect(res.statusCode, res.body).toBeLessThan(300);
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
    }
  });
});

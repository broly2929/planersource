// Lot demandes-simultanees (D-519) : SPEC §8 « Demandes simultanées », DSM-1 à DSM-15 (docs/tests.md). Les écritures
// concurrentes passent par le point d'injection `AppDeps.entreControleEtEcriture` ou par une seconde connexion.
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildApp, type AppDeps, type PointCourse } from '../src/app.js';
import { createPool } from '../src/db/pool.js';
import { transaction, transactionSerialisee } from '../src/db/transaction.js';
import { rattraper } from '../src/planning/imputation-auto.js';
import { releve, testConfig, testDbUrl, useTestApp, type TestCtx } from './helpers.js';
import { cree, horloge, imputations, j, jeuIA } from './imputation-auto-helpers.js';
import {
  affecter,
  appel,
  creerActeur,
  creerProjet,
  type Acteur,
  type Corps,
} from './lot1-helpers.js';
import { creerActivite } from './lot1-t2-helpers.js';

const OCCUPE = { erreur: 'Service occupé' };
const annulee = (code: string) => Object.assign(new Error('annulée par la base'), { code });
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Attend qu'une connexion de la base attende un verrou (5 s au plus). */
async function attendreVerrou(ctx: TestCtx): Promise<void> {
  for (let i = 0; i < 250; i += 1) {
    const { rows } = await ctx.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (rows[0]!.n > 0) return;
    await attendre(20);
  }
  throw new Error('aucune attente de verrou');
}

describe('demandes simultanées (D-519)', () => {
  const ctx = useTestApp(() => horloge.jour);
  beforeEach(() => {
    horloge.jour = j(15);
  });

  const TABLES = ['projet', 'element', 'activite', 'assignation', 'historique'];
  const etat = () => Promise.all(TABLES.map((t) => releve(ctx, t)));

  async function appAvec(
    action: (point: PointCourse) => Promise<void>,
    pool: pg.Pool = ctx.pool,
  ): Promise<FastifyInstance> {
    const deps: AppDeps = { pool, config: testConfig(), entreControleEtEcriture: action };
    const app = buildApp(deps);
    await app.ready();
    return app;
  }

  /** Exécute `action` une seule fois, au point donné. */
  const uneFois = (point: PointCourse, action: () => Promise<unknown>) => {
    let faite = false;
    return async (p: PointCourse) => {
      if (p !== point || faite) return;
      faite = true;
      await action();
    };
  };

  const envoyer = (
    app: FastifyInstance,
    acteur: Acteur,
    method: 'POST' | 'PATCH' | 'DELETE',
    url: string,
    payload?: Corps,
  ): Promise<LightMyRequestResponse> =>
    app.inject({
      method,
      url,
      headers: { cookie: acteur.cookie },
      ...(payload ? { payload } : {}),
    });

  function exigerOccupe(res: LightMyRequestResponse): void {
    expect(res.statusCode, res.body).toBe(503);
    expect(res.json()).toEqual(OCCUPE);
    expect(res.headers['retry-after']).toBe('5');
  }

  it('DSM-1 : deux transactions qui se bloquent aboutissent toutes les deux, chaque écriture une fois', async () => {
    await ctx.pool.query('CREATE TABLE compteur (id int PRIMARY KEY, n int NOT NULL)');
    await ctx.pool.query('INSERT INTO compteur VALUES (1, 0), (2, 0)');
    const arrivees: (() => void)[] = [];
    /** Au premier essai seulement, attend que l'autre transaction tienne aussi sa première ligne. */
    const rendezVous = () =>
      new Promise<void>((r) => {
        arrivees.push(r);
        if (arrivees.length === 2) arrivees.forEach((f) => f());
      });
    let essais = 0;
    const croiser = (premier: number, second: number) => {
      let premierEssai = true;
      return transaction(ctx.pool, async (db) => {
        essais += 1;
        await db.query('UPDATE compteur SET n = n + 1 WHERE id = $1', [premier]);
        if (premierEssai) {
          premierEssai = false;
          await rendezVous();
        }
        await db.query('UPDATE compteur SET n = n + 1 WHERE id = $1', [second]);
      });
    };
    const issues = await Promise.allSettled([croiser(1, 2), croiser(2, 1)]);
    expect(issues.map((i) => i.status)).toEqual(['fulfilled', 'fulfilled']);
    expect(essais).toBe(3);
    const { rows } = await ctx.pool.query('SELECT id, n FROM compteur ORDER BY id');
    expect(rows).toEqual([
      { id: 1, n: 2 },
      { id: 2, n: 2 },
    ]);
  });

  it('DSM-2 : création de projet annulée une fois par la base → 201, un projet et un historique', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    for (const code of ['40P01', '40001']) {
      const app = await appAvec(
        uneFois('projet-creation-ecriture', () => Promise.reject(annulee(code))),
      );
      try {
        const avant = await releve(ctx, 'historique');
        const res = await envoyer(app, admin, 'POST', '/api/projets', {
          code: `P${code}`,
          nom: 'Projet',
          date_debut: '2027-01-04',
        });
        expect(res.statusCode, res.body).toBe(201);
        const { rows } = await ctx.pool.query('SELECT 1 FROM projet WHERE code = $1', [`P${code}`]);
        expect(rows).toHaveLength(1);
        expect(await releve(ctx, 'historique')).toHaveLength(avant.length + 1);
      } finally {
        await app.close();
      }
    }
  });

  it('DSM-3 : création de projet annulée à chaque essai → trois essais, 503, base inchangée', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    let essais = 0;
    const app = await appAvec((p) => {
      if (p !== 'projet-creation-ecriture') return Promise.resolve();
      essais += 1;
      return Promise.reject(annulee('40P01'));
    });
    try {
      const avant = await etat();
      const res = await envoyer(app, admin, 'POST', '/api/projets', {
        code: 'P3',
        nom: 'Projet',
        date_debut: '2027-01-04',
      });
      exigerOccupe(res);
      expect(essais).toBe(3);
      expect(await etat()).toEqual(avant);
    } finally {
      await app.close();
    }
  });

  it('DSM-4 : PATCH d’un utilisateur victime d’un interblocage → 200, modification faite (SEC-131)', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const bob = await creerActeur(ctx, 'bob@example.test', 'chef_de_projet');
    const client = await ctx.pool.connect();
    try {
      await client.query('BEGIN');
      // l'autre transaction ne se déclare jamais victime : la demande de l'application l'est
      await client.query("SET LOCAL deadlock_timeout = '60s'");
      await client.query('SELECT 1 FROM utilisateur WHERE id = $1 FOR UPDATE', [bob.id]);
      const enCours = appel(ctx, admin).patch(`/api/utilisateurs/${bob.id}`, { nom: 'Robert' });
      await attendreVerrou(ctx); // les administrateurs tenus, attend Bob
      await client.query('SELECT 1 FROM utilisateur WHERE id = $1 FOR KEY SHARE', [admin.id]);
      await client.query('COMMIT');
      const res = await enCours;
      expect(res.statusCode, res.body).toBe(200);
      const { rows } = await ctx.pool.query('SELECT nom FROM utilisateur WHERE id = $1', [bob.id]);
      expect(rows).toEqual([{ nom: 'Robert' }]);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('DSM-5-r1 : transaction sérialisée annulée en 40001, rejouée sous le même verrou, verrou rendu (SEC-126)', async () => {
    let essais = 0;
    const r = await transactionSerialisee(ctx.pool, 'essai-dsm', async (db) => {
      essais += 1;
      if (essais === 1) throw annulee('40001');
      const { rows } = await db.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND granted AND pid = pg_backend_pid()",
      );
      return rows[0]!.n;
    });
    expect({ essais, verrous: r }).toEqual({ essais: 2, verrous: 1 });
    const { rows } = await ctx.pool.query<{ pris: boolean }>(
      "SELECT pg_try_advisory_xact_lock(hashtext('essai-dsm')) AS pris",
    );
    expect(rows[0]!.pris).toBe(true);
  });

  it('DSM-6 : racine tenue ailleurs → suppression du projet en 503 après 5 s, base inchangée (SEC-133)', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const p = await creerProjet(ctx, admin, { code: 'P6', nom: 'Projet' });
    const avant = await etat();
    const client = await ctx.pool.connect();
    const debut = Date.now();
    try {
      await client.query('BEGIN');
      await client.query('SELECT 1 FROM projet WHERE id = $1 FOR UPDATE', [p.id]);
      const enCours = appel(ctx, admin).delete(`/api/projets/${p.id}`);
      const r = await Promise.race([enCours, attendre(8000).then(() => null)]);
      await client.query('ROLLBACK');
      await enCours;
      expect(r, 'attente sans délai').not.toBeNull();
      exigerOccupe(r!);
      expect(Date.now() - debut).toBeGreaterThanOrEqual(4900);
      expect(await etat()).toEqual(avant);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('DSM-7 : aucune connexion libre → 503 après le délai ; 10 s dans le pool de l’application (SEC-120)', async () => {
    const reel = createPool(testDbUrl());
    expect(reel.options.connectionTimeoutMillis).toBe(10000);
    await reel.end();
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const pool = new pg.Pool({
      connectionString: testDbUrl(),
      max: 1,
      connectionTimeoutMillis: 200,
    });
    const app = await appAvec(() => Promise.resolve(), pool);
    const tenue = await pool.connect();
    try {
      exigerOccupe(
        await app.inject({
          method: 'GET',
          url: '/api/projets',
          headers: { cookie: admin.cookie },
        }),
      );
    } finally {
      tenue.release();
      await app.close();
      await pool.end();
    }
  });

  describe('contrôles relus sous verrou', () => {
    let admin: Acteur;
    let chef: Acteur;
    let autre: Acteur;
    let parentId: number;
    beforeEach(async () => {
      admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
      chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
      autre = await creerActeur(ctx, 'autre@example.test', 'chef_de_projet');
      parentId = (await creerProjet(ctx, chef, { code: 'PARENT', nom: 'Parent' })).id;
    });

    const NOUVEAU = { code: 'N', nom: 'Nouveau', date_debut: '2027-01-04' };

    it('DSM-8-r1 : parent confié à un autre chef avant l’écriture → 403, base inchangée (SEC-170)', async () => {
      const mien = await creerProjet(ctx, chef, { code: 'MIEN', nom: 'Mien' });
      const modele = await appel(ctx, admin).post('/api/modeles', {
        code: 'MOD',
        nom: 'Modèle',
        date_debut: '2027-01-04',
      });
      const modeleId = (modele.json() as { id: number }).id;
      const cas: [PointCourse, 'POST' | 'PATCH', string, Corps][] = [
        ['projet-creation', 'POST', '/api/projets', { ...NOUVEAU, parent_id: parentId }],
        [
          'projet-copie',
          'POST',
          `/api/projets/${modeleId}/copie`,
          { ...NOUVEAU, parent_id: parentId },
        ],
        ['projet-modification', 'PATCH', `/api/projets/${mien.id}`, { parent_id: parentId }],
      ];
      for (const [point, methode, url, corps] of cas) {
        await ctx.pool.query('UPDATE projet SET chef_id = $1 WHERE id = $2', [chef.id, parentId]);
        let avant: unknown;
        const app = await appAvec(
          uneFois(point, async () => {
            await ctx.pool.query('UPDATE projet SET chef_id = $1 WHERE id = $2', [
              autre.id,
              parentId,
            ]);
            avant = await etat();
          }),
        );
        try {
          const res = await envoyer(app, chef, methode, url, corps);
          expect(res.statusCode, `${point} ${res.body}`).toBe(403);
          expect(res.json()).toEqual({ erreur: 'Interdit' });
          expect(await etat()).toEqual(avant);
        } finally {
          await app.close();
        }
      }
    });

    it('DSM-9 : copie sous un parent clos entre-temps, code déjà pris → 422 parent_clos, base inchangée', async () => {
      const modele = await appel(ctx, admin).post('/api/modeles', {
        code: 'MOD',
        nom: 'Modèle',
        date_debut: '2027-01-04',
      });
      const modeleId = (modele.json() as { id: number }).id;
      let avant: unknown;
      const app = await appAvec(
        uneFois('projet-copie', async () => {
          await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [parentId]);
          avant = await etat();
        }),
      );
      try {
        const res = await envoyer(app, chef, 'POST', `/api/projets/${modeleId}/copie`, {
          ...NOUVEAU,
          code: 'PARENT',
          parent_id: parentId,
        });
        expect(res.statusCode, res.body).toBe(422);
        expect(res.json()).toMatchObject({ code: 'parent_clos' });
        expect(await etat()).toEqual(avant);
      } finally {
        await app.close();
      }
    });

    it('DSM-10 : assignation avec charge depuis le taux, mode changé avant l’écriture → 422, base inchangée (SEC-175)', async () => {
      const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
      await affecter(ctx, parentId, alice.id);
      const x = await creerActivite(ctx, admin, parentId, {
        nom: 'X',
        mode: 'REGUL',
        debut_valide: '2027-01-04',
        fin_valide: '2027-01-29',
      });
      let avant: unknown;
      const app = await appAvec(
        uneFois('assignation-creation', async () => {
          await ctx.pool.query("UPDATE activite SET mode = 'ASAP' WHERE id = $1", [x.id]);
          avant = await etat();
        }),
      );
      try {
        const res = await envoyer(app, chef, 'POST', `/api/activites/${x.id}/assignations`, {
          ressource_id: alice.id,
          charge_assignee: 0,
          charge_depuis_taux: true,
        });
        expect(res.statusCode, res.body).toBe(422);
        expect(res.json()).toEqual({ erreur: 'Mode incompatible', code: 'mode_incompatible' });
        expect(await etat()).toEqual(avant);
      } finally {
        await app.close();
      }
    });
  });

  it('DSM-11 : rang en double signalé par la base → 409 sur l’ordre, base inchangée (SEC-132)', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const app = await appAvec((p) =>
      p === 'projet-creation-ecriture'
        ? Promise.reject(Object.assign(annulee('23505'), { constraint: 'projet_rang_unique' }))
        : Promise.resolve(),
    );
    try {
      const avant = await etat();
      const res = await envoyer(app, admin, 'POST', '/api/projets', {
        code: 'P11',
        nom: 'Projet',
        date_debut: '2027-01-04',
      });
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json()).toEqual({ erreur: 'Ordre modifié en même temps, réessayez' });
      expect(await etat()).toEqual(avant);
    } finally {
      await app.close();
    }
  });

  it('DSM-12 : semaine validée incomplète : aucun jour ajouté, les autres semaines remplies (SEC-179)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    // un jour retiré dans la semaine validée du 04/01 et un autre dans la semaine ouverte du 11/01
    await ctx.pool.query('DELETE FROM imputation WHERE assignation_id = $1 AND jour = ANY($2)', [
      m.id,
      [j(6), j(13)],
    ]);
    const { rows } = await ctx.pool.query<{ id: number }>(
      `INSERT INTO feuille_temps (ressource_id, lundi, statut) VALUES ($1, $2, 'validee') RETURNING id`,
      [m.alice.id, j(4)],
    );
    await ctx.pool.query(
      'INSERT INTO validation_feuille (feuille_id, projet_id, validateur_id, date) VALUES ($1, $2, $3, $4)',
      [rows[0]!.id, m.projetId, m.admin.id, j(8)],
    );
    await rattraper(ctx.pool, j(15));
    expect((await imputations(ctx, m.id)).map((i) => i.jour)).toEqual(
      [4, 5, 7, 8, 11, 12, 13, 14, 15].map(j),
    );
  });

  it('DSM-13 : feuille renvoyée à l’identique : aucun rattrapage, donc aucune attente de son verrou (SEC-138)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    const passage = await appel(ctx, m.admin).patch(`/api/assignations/${m.id}`, {
      imputation_auto_mode: 'reste',
    });
    expect(passage.statusCode, passage.body).toBe(200);
    const simple = await creerActivite(ctx, m.admin, m.projetId, { nom: 'Simple' });
    const s = await appel(ctx, m.admin).post(`/api/activites/${simple.id}/assignations`, {
      ressource_id: m.alice.id,
      charge_assignee: 5,
    });
    const lignes = [
      {
        assignation_id: (s.json() as { id: number }).id,
        imputations: [{ jour: j(12), charge: 0.5 }],
      },
    ];
    const enregistrer = () =>
      ctx.app.inject({
        method: 'PUT',
        url: `/api/feuilles?semaine=${j(11)}`,
        headers: { cookie: m.alice.cookie },
        payload: { lignes },
      });
    const premiere = await enregistrer();
    expect(premiere.statusCode, premiere.body).toBe(200);
    const client = await ctx.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext('imputation_auto'))");
      const enCours = enregistrer();
      const r = await Promise.race([enCours, attendre(2000).then(() => null)]);
      await client.query('ROLLBACK');
      await enCours;
      expect(r, 'la demande attend le rattrapage').not.toBeNull();
      expect(r!.statusCode, r!.body).toBe(200);
      expect(r!.json()).toEqual(premiere.json());
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  });

  it('DSM-14 : temps restant sans imputation automatique refusé par la base, ligne inchangée (SEC-139)', async () => {
    const m = await jeuIA(ctx, { auto: false });
    cree(m);
    const avant = await releve(ctx, 'assignation');
    await expect(
      ctx.pool.query("UPDATE assignation SET imputation_auto_mode = 'reste' WHERE id = $1", [m.id]),
    ).rejects.toMatchObject({ code: '23514', constraint: 'assignation_reste_automatique' });
    expect(await releve(ctx, 'assignation')).toEqual(avant);
  });

  it('DSM-15 : taux et montée en compétence attendent l’auteur sans tenir la personne (SEC-172)', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const a = appel(ctx, admin);
    const id = async (adresse: string, c: Corps) => {
      const r = await a.post(adresse, c);
      expect(r.statusCode, r.body).toBe(201);
      return (r.json() as { id: number }).id;
    };
    const taux = `/api/utilisateurs/${alice.id}/taux`;
    const efficacites = `/api/utilisateurs/${alice.id}/efficacites`;
    const t = await id(taux, { debut: '2027-01-01', fin: '2027-01-31', montant: 500 });
    const e = await id(efficacites, { debut: '2027-01-01', fin: '2027-01-31', valeur: 0.5 });
    const cas: (() => Promise<LightMyRequestResponse>)[] = [
      () => a.post(taux, { debut: '2027-02-01', montant: 600 }),
      () => a.patch(`/api/taux/${t}`, { montant: 550 }),
      () => a.post(efficacites, { debut: '2027-02-01', valeur: 0.8 }),
      () => a.patch(`/api/efficacites/${e}`, { valeur: 0.6 }),
    ];
    for (const requete of cas) {
      const client = await ctx.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('SELECT 1 FROM utilisateur WHERE id = $1 FOR UPDATE', [admin.id]);
        const enCours = requete();
        await attendreVerrou(ctx);
        await client.query('SELECT 1 FROM utilisateur WHERE id = $1 FOR UPDATE NOWAIT', [alice.id]);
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

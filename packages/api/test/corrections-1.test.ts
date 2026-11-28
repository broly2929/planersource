// Lot corrections-1 (D-283) : COR-1 à COR-6.
// Valeurs attendues recopiées de SPEC §4, « Absences et charge depuis le taux (absences, D-276) », points 1, 4, 5
// et 8 (marque « modifié par D-283 »). Concurrence déterministe : une première connexion tient le verrou de la
// ligne utilisateur ; la requête testée est lancée, on attend qu'elle soit bloquée sur un verrou (ou terminée,
// ce qui est le défaut), puis la première connexion écrit et valide.
import type { PoolClient } from 'pg';
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { affecter, appel, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import { creerActivite, creerAssignation } from './lot1-t2-helpers.js';
import { requete } from './droits-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { S1 } from './lot4a-helpers.js';
import { transaction } from '../src/db/transaction.js';
import { modifierAbsence, RefusAbsence } from '../src/planning/absences.js';

const JOUR = '2027-01-15';
const j = (n: number): string => `2027-01-${String(n).padStart(2, '0')}`;
const INVALIDE = { erreur: 'Données invalides' };

interface Monde {
  admin: Acteur;
  chef: Acteur;
  alice: Acteur;
  p: { id: number };
}

async function monde(ctx: TestCtx): Promise<Monde> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const p = await creerProjet(ctx, admin, { chef_id: chef.id });
  await affecter(ctx, p.id, alice.id);
  return { admin, chef, alice, p };
}

const corpsAbsence = (ressourceId: number, champs: Record<string, unknown> = {}) => ({
  ressource_id: ressourceId,
  debut: j(4),
  fin: j(4),
  portion: 'journee',
  motif: 'conge',
  ...champs,
});

async function poserOk(ctx: TestCtx, qui: Acteur, corps: Record<string, unknown>) {
  const res = await appel(ctx, qui).post('/api/absences', corps);
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as { id: number };
}

/** Première connexion : transaction ouverte qui tient le verrou de la ligne utilisateur. */
async function tenirVerrou(ctx: TestCtx, utilisateurId: number): Promise<PoolClient> {
  const c = await ctx.pool.connect();
  await c.query('BEGIN');
  await c.query('SELECT id FROM utilisateur WHERE id = $1 FOR UPDATE', [utilisateurId]);
  return c;
}

/** Attend que la requête lancée soit bloquée sur un verrou ('verrou') ou terminée sans l'avoir été ('termine'). */
async function attendreVerrou(ctx: TestCtx, requeteLancee: Promise<unknown>) {
  let terminee = false;
  void requeteLancee.then(
    () => (terminee = true),
    () => (terminee = true),
  );
  const fin = Date.now() + 5000;
  while (Date.now() < fin) {
    if (terminee) return 'termine';
    const { rows } = await ctx.pool.query(
      `SELECT 1 FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock' AND pid <> pg_backend_pid()`,
    );
    if (rows.length > 0) return 'verrou';
    await new Promise((r) => setTimeout(r, 20));
  }
  return 'delai';
}

async function liberer(c: PoolClient): Promise<void> {
  await c.query('ROLLBACK').catch(() => undefined);
  c.release();
}

async function historiqueAbsences(ctx: TestCtx): Promise<number> {
  const { rows } = await ctx.pool.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM historique WHERE entite = 'absence'`,
  );
  return Number(rows[0]!.n);
}

describe('corrections-1, verrou de la ligne utilisateur (SEC-22, SPEC §4 points 4 et 5)', () => {
  const ctx = useTestApp(() => JOUR);

  it('COR-1 : PUT de la feuille attend le verrou de la ligne utilisateur, puis refuse jour_absence', async () => {
    const m = await monde(ctx);
    const act = await creerActivite(ctx, m.admin, m.p.id, { nom: 'Activité' });
    const ass = await creerAssignation(ctx, m.admin, act.id, m.alice.id, { charge_assignee: 5 });
    const a = await tenirVerrou(ctx, m.alice.id);
    try {
      const put = requete(ctx, m.alice, 'PUT', `/api/feuilles?semaine=${S1}`, {
        lignes: [{ assignation_id: ass.id, imputations: [{ jour: j(5), charge: 1 }] }],
      });
      expect(await attendreVerrou(ctx, put), 'le PUT attend le verrou').toBe('verrou');
      await a.query(
        `INSERT INTO absence (ressource_id, debut, fin, portion, motif)
         VALUES ($1, $2, $2, 'journee', 'conge')`,
        [m.alice.id, j(5)],
      );
      await a.query('COMMIT');
      const res = await put;
      expect(res.statusCode, res.body).toBe(422);
      expect(res.json()).toMatchObject({ code: 'jour_absence' });
    } finally {
      await liberer(a);
    }
    const { rows: imputations } = await ctx.pool.query('SELECT 1 FROM imputation');
    const { rows: feuilles } = await ctx.pool.query('SELECT 1 FROM feuille_temps');
    expect(imputations).toEqual([]);
    expect(feuilles).toEqual([]);
  });

  it('COR-2 : POST et PATCH d’absence attendent le verrou, puis voient l’état validé (caractérisation)', async () => {
    const m = await monde(ctx);
    const existante = await poserOk(
      ctx,
      m.admin,
      corpsAbsence(m.alice.id, { debut: j(11), fin: j(12) }),
    );
    const a = await tenirVerrou(ctx, m.alice.id);
    try {
      const post = appel(ctx, m.admin).post(
        '/api/absences',
        corpsAbsence(m.alice.id, { debut: j(5), fin: j(5) }),
      );
      expect(await attendreVerrou(ctx, post), 'le POST attend le verrou').toBe('verrou');
      await a.query(
        `INSERT INTO absence (ressource_id, debut, fin, portion, motif)
         VALUES ($1, $2, $2, 'journee', 'formation')`,
        [m.alice.id, j(5)],
      );
      await a.query('COMMIT');
      const res = await post;
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json()).toMatchObject({ code: 'absence_chevauchement' });
    } finally {
      await liberer(a);
    }
    const b = await tenirVerrou(ctx, m.alice.id);
    try {
      const patch = appel(ctx, m.admin).patch(`/api/absences/${existante.id}`, { debut: j(5) });
      expect(await attendreVerrou(ctx, patch), 'le PATCH attend le verrou').toBe('verrou');
      await b.query('COMMIT');
      const res = await patch;
      expect(res.statusCode, res.body).toBe(409);
    } finally {
      await liberer(b);
    }
    const { rows } = await ctx.pool.query<{ debut: string }>(
      `SELECT to_char(debut, 'YYYY-MM-DD') AS debut FROM absence WHERE id = $1`,
      [existante.id],
    );
    expect(rows[0]!.debut).toBe(j(11));
  });
});

describe('corrections-1, état fusionné d’un PATCH d’absence (SEC-23, SPEC §4 point 8)', () => {
  const ctx = useTestApp(() => JOUR);

  it('COR-3 : modifierAbsence refuse un état fusionné incohérent par un refus métier, base inchangée', async () => {
    const m = await monde(ctx);
    const a = await poserOk(ctx, m.admin, corpsAbsence(m.alice.id, { debut: j(4), fin: j(8) }));
    const avant = await empreinte(ctx);
    for (const champs of [{ fin: j(3) }, { portion: 'matin' as const }]) {
      const erreur = await transaction(ctx.pool, (db) =>
        modifierAbsence(db, m.admin.id, a.id, champs),
      ).then(
        () => null,
        (e: unknown) => e,
      );
      expect(erreur, JSON.stringify(champs)).toBeInstanceOf(RefusAbsence);
    }
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('COR-4 : PATCH devenu incohérent entre la lecture et le verrou → 400, jamais 500, base inchangée', async () => {
    const m = await monde(ctx);
    const a = await poserOk(ctx, m.admin, corpsAbsence(m.alice.id, { debut: j(4), fin: j(10) }));
    const histo = await historiqueAbsences(ctx);
    const c = await tenirVerrou(ctx, m.alice.id);
    try {
      const patch = appel(ctx, m.admin).patch(`/api/absences/${a.id}`, { fin: j(6) });
      expect(await attendreVerrou(ctx, patch), 'le PATCH attend le verrou').toBe('verrou');
      await c.query('UPDATE absence SET debut = $2, fin = $3 WHERE id = $1', [a.id, j(8), j(10)]);
      await c.query('COMMIT');
      const res = await patch;
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json()).toEqual(INVALIDE);
    } finally {
      await liberer(c);
    }
    const { rows } = await ctx.pool.query<{ debut: string; fin: string }>(
      `SELECT to_char(debut, 'YYYY-MM-DD') AS debut, to_char(fin, 'YYYY-MM-DD') AS fin
         FROM absence WHERE id = $1`,
      [a.id],
    );
    expect(rows).toEqual([{ debut: j(8), fin: j(10) }]);
    expect(await historiqueAbsences(ctx)).toBe(histo);
  });
});

describe('corrections-1, durée maximale en base (SEC-24, SPEC §4 point 1)', () => {
  const ctx = useTestApp(() => JOUR);

  it('COR-5 : contrainte absence_duree_max NOT VALID ; 367 jours refusés par la base, 366 acceptés', async () => {
    const m = await monde(ctx);
    const { rows } = await ctx.pool.query<{ convalidated: boolean }>(
      `SELECT convalidated FROM pg_constraint WHERE conname = 'absence_duree_max'`,
    );
    expect(rows).toEqual([{ convalidated: false }]);
    const inserer = (debut: string, fin: string) =>
      ctx.pool.query(
        `INSERT INTO absence (ressource_id, debut, fin, portion, motif)
         VALUES ($1, $2::date, $3::date, 'journee', 'conge')`,
        [m.alice.id, debut, fin],
      );
    await expect(inserer('2027-01-01', '2028-01-02')).rejects.toMatchObject({ code: '23514' });
    const { rows: vides } = await ctx.pool.query('SELECT 1 FROM absence');
    expect(vides).toEqual([]);
    await inserer('2027-01-01', '2028-01-01');
    const { rows: une } = await ctx.pool.query('SELECT 1 FROM absence');
    expect(une).toHaveLength(1);
  });
});

describe('corrections-1, lecture des absences avec bornes obligatoires (SEC-26, SPEC §4 point 8)', () => {
  const ctx = useTestApp(() => JOUR);

  it('COR-6 : GET /api/absences sans du ou sans au → 400, base inchangée ; avec les deux → 200 ; 401 sans session', async () => {
    const m = await monde(ctx);
    await poserOk(ctx, m.alice, corpsAbsence(m.alice.id));
    const avant = await empreinte(ctx);
    const urls = [
      '/api/absences',
      '/api/absences?du=2027-01-01',
      '/api/absences?au=2027-01-31',
      `/api/absences?ressource_id=${m.alice.id}`,
      `/api/absences?ressource_id=${m.alice.id}&du=2027-01-01`,
    ];
    for (const qui of [m.admin, m.chef, m.alice]) {
      for (const url of urls) {
        const res = await appel(ctx, qui).get(url);
        expect(res.statusCode, `${qui.email} ${url} ${res.body}`).toBe(400);
        expect(res.json()).toEqual(INVALIDE);
      }
    }
    expect(await empreinte(ctx)).toEqual(avant);
    const ok = await appel(ctx, m.chef).get('/api/absences?du=2027-01-01&au=2027-01-31');
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toHaveLength(1);
    const sans = await appel(ctx).get('/api/absences');
    expect(sans.statusCode).toBe(401);
  });
});

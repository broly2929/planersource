// Lot ordre-projets-1 (D-287) : rang des projets, route PUT /api/projets/ordre, calcul par l'ordre.
// Valeurs recopiées de SPEC §3 « Rang d'un projet », §5.10 et §11.2 (marque « modifié par D-287 »).
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { refusSansEffet, resetDb, testDbUrl, useTestApp, type TestCtx } from './helpers.js';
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
import { calculer, creerMonde, jours, tache, travail } from './lot2a-helpers.js';
import { LEADER } from './droits-helpers.js';

const TABLES = ['projet', 'historique'];

function ordre(ctx: TestCtx, qui: Acteur | undefined, payload?: unknown) {
  return ctx.app.inject({
    method: 'PUT',
    url: '/api/projets/ordre',
    ...(payload === undefined ? {} : { payload: payload as Corps }),
    headers: qui ? { cookie: qui.cookie } : {},
  });
}

async function rangs(ctx: TestCtx, ids: number[]): Promise<number[]> {
  const { rows } = await ctx.pool.query<{ id: number; rang: number }>(
    'SELECT id, rang FROM projet WHERE id = ANY($1)',
    [ids],
  );
  return ids.map((id) => rows.find((r) => r.id === id)!.rang);
}

async function lignesRang(ctx: TestCtx, id: number) {
  const { rows } = await ctx.pool.query<{
    utilisateur_id: number;
    operation: string;
    ancienne_valeur: unknown;
    nouvelle_valeur: unknown;
  }>(
    `SELECT utilisateur_id, operation, ancienne_valeur, nouvelle_valeur FROM historique
      WHERE entite = 'projet' AND entite_id = $1 AND champ = 'rang' ORDER BY id`,
    [id],
  );
  return rows;
}

describe('Ordre des projets : migration 023 (D-287)', () => {
  let pool: pg.Pool;
  beforeAll(() => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
  });
  beforeEach(async () => {
    await resetDb(pool, { migrate: false });
  });
  afterAll(async () => {
    await pool.end();
  });

  it('ORP-1 : rang entier non nul, 1 à n par fratrie (parent, modèle) par priorité puis code ; aucune autre donnée modifiée', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ps-migrations-022-'));
    for (const f of readdirSync(MIGRATIONS_DIR).filter((n) => Number(n.slice(0, 3)) <= 22)) {
      copyFileSync(join(MIGRATIONS_DIR, f), join(dir, f));
    }
    await migrate(pool, dir);
    const chef = (
      await pool.query<{ id: number }>(
        `INSERT INTO utilisateur (nom, email, mot_de_passe_hash, role, est_ressource, capacite, actif)
         VALUES ('Admin', 'a@example.test', 'x', 'administrateur', false, 1, true) RETURNING id`,
      )
    ).rows[0]!.id;
    const inserer = async (
      code: string,
      priorite: number,
      parent: number | null = null,
      modele = false,
    ) =>
      (
        await pool.query<{ id: number }>(
          `INSERT INTO projet (code, nom, parent_id, est_modele, priorite, chef_id, date_debut)
           VALUES ($1, $1, $2, $3, $4, $5, '2027-01-04') RETURNING id`,
          [code, parent, modele, priorite, chef],
        )
      ).rows[0]!.id;
    // racines ordinaires : C (500), A (500), B (100), D (900)
    const c = await inserer('C', 500);
    const a = await inserer('A', 500);
    const b = await inserer('B', 100);
    const d = await inserer('D', 900);
    // sous-projets de A : Y (500), X (500), Z (200)
    const y = await inserer('Y', 500, a);
    const x = await inserer('X', 500, a);
    const z = await inserer('Z', 200, a);
    // modèles racines : M2 (500), M1 (500) ; sous-modèle N de M2
    const m2 = await inserer('M2', 500, null, true);
    const m1 = await inserer('M1', 500, null, true);
    const n = await inserer('N', 500, m2, true);
    const avant = (
      await pool.query<{ ligne: string }>(
        `SELECT (to_jsonb(t) - 'rang')::text AS ligne FROM projet t ORDER BY id`,
      )
    ).rows.map((r) => r.ligne);

    await migrate(pool);

    const col = await pool.query<{ data_type: string; is_nullable: string }>(
      `SELECT data_type, is_nullable FROM information_schema.columns
        WHERE table_name = 'projet' AND column_name = 'rang'`,
    );
    expect(col.rows).toEqual([{ data_type: 'integer', is_nullable: 'NO' }]);
    const { rows } = await pool.query<{ id: number; rang: number }>('SELECT id, rang FROM projet');
    const rang = (id: number) => rows.find((r) => r.id === id)!.rang;
    expect([b, a, c, d].map(rang)).toEqual([1, 2, 3, 4]);
    expect([z, x, y].map(rang)).toEqual([1, 2, 3]);
    expect([m1, m2].map(rang)).toEqual([1, 2]);
    expect(rang(n)).toBe(1);
    // aucune autre colonne ni ligne modifiée
    const apres = (
      await pool.query<{ ligne: string }>(
        `SELECT (to_jsonb(t) - 'rang')::text AS ligne FROM projet t ORDER BY id`,
      )
    ).rows.map((r) => r.ligne);
    expect(apres).toEqual(avant);
    const histo = await pool.query('SELECT 1 FROM historique');
    expect(histo.rowCount).toBe(0);
  });
});

describe('Ordre des projets : API (D-287)', () => {
  const ctx = useTestApp();

  it('ORP-2 : GET renvoie rang ; création d’une racine, d’un sous-projet, d’un modèle en fin de fratrie ; historique de création avec rang', async () => {
    const m = await creerMonde(ctx);
    const p3 = await creerProjet(ctx, m.admin);
    expect(p3.rang).toBe(3);
    const s1 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    const s2 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    expect([s1.rang, s2.rang]).toEqual([1, 2]);
    const resModele = await appel(ctx, m.admin).post('/api/modeles', {
      code: 'MOD1',
      nom: 'Modèle 1',
      date_debut: '2027-01-04',
    });
    expect(resModele.statusCode).toBe(201);
    expect(corps(resModele).rang).toBe(1);

    const tous = liste(await appel(ctx, m.admin).get('/api/projets'));
    const rangDe = (id: number) => tous.find((p) => p.id === id)!.rang;
    expect([m.projet.id, m.autre.id, p3.id, s1.id, s2.id].map(rangDe)).toEqual([1, 2, 3, 1, 2]);
    expect(corps(await appel(ctx, m.admin).get(`/api/projets/${p3.id}`)).rang).toBe(3);
    const modeles = liste(await appel(ctx, m.admin).get('/api/modeles'));
    expect(modeles.map((p) => p.rang)).toEqual([1]);

    const { rows } = await ctx.pool.query<{ nouvelle_valeur: Corps }>(
      `SELECT nouvelle_valeur FROM historique
        WHERE entite = 'projet' AND entite_id = $1 AND operation = 'creation'`,
      [p3.id],
    );
    expect(rows[0]!.nouvelle_valeur.rang).toBe(3);
  });

  it('ORP-3 : déplacement vers un autre parent en fin de fratrie, historisé ; PATCH sans changement de parent garde le rang ; PATCH { rang } → 400', async () => {
    const m = await creerMonde(ctx);
    const s1 = await creerProjet(ctx, m.admin, { parent_id: m.autre.id });
    const s2 = await creerProjet(ctx, m.admin, { parent_id: m.autre.id });
    // projet (racine, rang 1) déplacé sous autre : rang 3
    const res = await appel(ctx, m.admin).patch(`/api/projets/${m.projet.id}`, {
      parent_id: m.autre.id,
    });
    expect(res.statusCode).toBe(200);
    expect(corps(res).rang).toBe(3);
    expect(await rangs(ctx, [s1.id, s2.id, m.projet.id])).toEqual([1, 2, 3]);
    expect(await lignesRang(ctx, m.projet.id)).toEqual([
      {
        utilisateur_id: m.admin.id,
        operation: 'modification',
        ancienne_valeur: 1,
        nouvelle_valeur: 3,
      },
    ]);
    // retour à la racine : fin de la fratrie des racines (autre est rang 2)
    const retour = await appel(ctx, m.admin).patch(`/api/projets/${m.projet.id}`, {
      parent_id: null,
    });
    expect(retour.statusCode).toBe(200);
    expect(corps(retour).rang).toBe(3);

    const nom = await appel(ctx, m.admin).patch(`/api/projets/${s1.id}`, {
      nom: 'Renommé',
      parent_id: m.autre.id,
    });
    expect(nom.statusCode).toBe(200);
    expect(corps(nom).rang).toBe(1);

    await refusSansEffet(ctx, TABLES, 400, () =>
      appel(ctx, m.admin).patch(`/api/projets/${s2.id}`, { rang: 1 }),
    );
  });

  it('ORP-4 : la copie va en fin des racines ; ses sous-projets gardent l’ordre des rangs source', async () => {
    const m = await creerMonde(ctx);
    const sa = await creerProjet(ctx, m.admin, { parent_id: m.projet.id, code: 'SA' });
    const sb = await creerProjet(ctx, m.admin, { parent_id: m.projet.id, code: 'SB' });
    // ordre source inverse des identifiants : SB rang 1, SA rang 2
    expect(
      (await ordre(ctx, m.admin, { parent_id: m.projet.id, ids: [sb.id, sa.id] })).statusCode,
    ).toBe(200);
    const res = await appel(ctx, m.admin).post(`/api/projets/${m.projet.id}/copie`, {
      nom: 'Copie',
      code: 'CP',
      date_debut: '2027-01-04',
    });
    expect(res.statusCode).toBe(201);
    const copie = corps(res) as Corps & { id: number };
    expect(copie.rang).toBe(3);
    const { rows } = await ctx.pool.query<{ code: string; rang: number }>(
      'SELECT code, rang FROM projet WHERE parent_id = $1 ORDER BY rang',
      [copie.id],
    );
    expect(rows).toEqual([
      { code: 'CP-SB', rang: 1 },
      { code: 'CP-SA', rang: 2 },
    ]);
  });

  it('ORP-5 : PUT par l’administrateur : 200, rangs 1 à n dans l’ordre de ids, historique des seuls rangs changés', async () => {
    const m = await creerMonde(ctx);
    const p3 = await creerProjet(ctx, m.admin);
    const res = await ordre(ctx, m.admin, {
      parent_id: null,
      ids: [p3.id, m.projet.id, m.autre.id],
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual([
      { id: p3.id, rang: 1 },
      { id: m.projet.id, rang: 2 },
      { id: m.autre.id, rang: 3 },
    ]);
    expect(await rangs(ctx, [p3.id, m.projet.id, m.autre.id])).toEqual([1, 2, 3]);
    expect(await lignesRang(ctx, p3.id)).toEqual([
      {
        utilisateur_id: m.admin.id,
        operation: 'modification',
        ancienne_valeur: 3,
        nouvelle_valeur: 1,
      },
    ]);
    expect(await lignesRang(ctx, m.projet.id)).toEqual([
      {
        utilisateur_id: m.admin.id,
        operation: 'modification',
        ancienne_valeur: 1,
        nouvelle_valeur: 2,
      },
    ]);
    // autre : 2 → 3
    expect(await lignesRang(ctx, m.autre.id)).toHaveLength(1);

    // sous-projets : rang inchangé non historisé
    const s1 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    const s2 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    const s3 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    const sous = await ordre(ctx, m.admin, { parent_id: m.projet.id, ids: [s1.id, s3.id, s2.id] });
    expect(sous.statusCode).toBe(200);
    expect(await rangs(ctx, [s1.id, s3.id, s2.id])).toEqual([1, 2, 3]);
    expect(await lignesRang(ctx, s1.id)).toEqual([]);
    expect(await lignesRang(ctx, s2.id)).toHaveLength(1);
    expect(await lignesRang(ctx, s3.id)).toHaveLength(1);
  });

  it('ORP-6 : PUT refusé, rien n’est écrit : 401 sans session ; 403 chef, leader métier, ressource', async () => {
    const m = await creerMonde(ctx);
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    const corpsValide = { parent_id: null, ids: [m.autre.id, m.projet.id] };
    await refusSansEffet(ctx, TABLES, 401, () => ordre(ctx, undefined, corpsValide));
    for (const qui of [m.chef, leader, m.alice]) {
      await refusSansEffet(ctx, TABLES, 403, () => ordre(ctx, qui, corpsValide), qui.email);
    }
  });

  it('ORP-7 : PUT, corps invalide → 400, rien n’est écrit', async () => {
    const m = await creerMonde(ctx);
    const corpsInvalides: unknown[] = [
      undefined,
      { ids: [m.projet.id, m.autre.id] },
      { parent_id: null },
      { parent_id: null, ids: 'x' },
      { parent_id: null, ids: [] },
      { parent_id: null, ids: [m.projet.id, 1.5] },
      { parent_id: null, ids: [m.projet.id, 2147483648] },
      { parent_id: 'a', ids: [m.projet.id, m.autre.id] },
      { parent_id: null, ids: [m.projet.id, m.autre.id], rang: 1 },
    ];
    for (const c of corpsInvalides) {
      await refusSansEffet(ctx, TABLES, 400, () => ordre(ctx, m.admin, c), JSON.stringify(c));
    }
  });

  it('ORP-8 : PUT, ids qui ne sont pas exactement la fratrie → 422, rien n’est écrit', async () => {
    const m = await creerMonde(ctx);
    const s1 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    const s2 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    const modele = await appel(ctx, m.admin).post('/api/modeles', {
      code: 'MOD',
      nom: 'Modèle',
      date_debut: '2027-01-04',
    });
    const modeleId = corps(modele).id as number;
    const cas: [string, unknown][] = [
      ['manquant', { parent_id: null, ids: [m.projet.id] }],
      ['en trop (autre parent)', { parent_id: null, ids: [m.projet.id, m.autre.id, s1.id] }],
      ['doublon', { parent_id: null, ids: [m.projet.id, m.autre.id, m.autre.id] }],
      ['inconnu', { parent_id: null, ids: [m.projet.id, m.autre.id, 999999] }],
      ['parent inconnu', { parent_id: 999999, ids: [s1.id, s2.id] }],
      ['autre parent', { parent_id: m.autre.id, ids: [s1.id, s2.id] }],
      ['modèle parmi les racines', { parent_id: null, ids: [m.projet.id, m.autre.id, modeleId] }],
      ['sous-projets manquant', { parent_id: m.projet.id, ids: [s2.id] }],
    ];
    for (const [libelle, c] of cas) {
      await refusSansEffet(ctx, TABLES, 422, () => ordre(ctx, m.admin, c), libelle);
    }
  });

  it('ORP-9 : calcul par l’ordre (ORD-1, ORD-2, ORD-4) : priorités de projet sans effet', async () => {
    const m = await creerMonde(ctx);
    // P1 = projet (rang 1, priorité 900), P2 = autre (rang 2, priorité 100)
    await affecter(ctx, m.autre.id, m.alice.id);
    for (const [id, priorite] of [
      [m.projet.id, 900],
      [m.autre.id, 100],
    ] as const) {
      expect((await appel(ctx, m.admin).patch(`/api/projets/${id}`, { priorite })).statusCode).toBe(
        200,
      );
    }
    const a1 = (await tache(ctx, m.admin, m.projet.id, m.alice.id, 2)).assignation;
    const a2 = (await tache(ctx, m.admin, m.autre.id, m.alice.id, 2)).assignation;
    const tousLesJours = (j: number[]) =>
      jours(...j).map((jour) => ({ jour, charge: 1, surcharge: false }));
    const calcul = { projets: [m.projet.id, m.autre.id], d0: '2027-01-04' };

    expect((await calculer(ctx, m.admin, calcul)).statusCode).toBe(200);
    expect(await travail(ctx, a1.id)).toEqual(tousLesJours([4, 5]));
    expect(await travail(ctx, a2.id)).toEqual(tousLesJours([6, 7]));

    const res = await ordre(ctx, m.admin, { parent_id: null, ids: [m.autre.id, m.projet.id] });
    expect(res.statusCode).toBe(200);
    expect((await calculer(ctx, m.admin, calcul)).statusCode).toBe(200);
    expect(await travail(ctx, a2.id)).toEqual(tousLesJours([4, 5]));
    expect(await travail(ctx, a1.id)).toEqual(tousLesJours([6, 7]));
  });

  it('ORP-11 : SEC-28, sous-projet supprimé pendant un PUT de sa fratrie → 422, aucun historique écrit par le PUT', async () => {
    const m = await creerMonde(ctx);
    const s1 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    const s2 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    // base du worker : celle du pool de ctx
    const base = (await ctx.pool.query<{ d: string }>('SELECT current_database() AS d')).rows[0]!.d;
    const url = new URL(testDbUrl());
    url.pathname = `/${base}`;
    const client = new pg.Client({ connectionString: url.toString() });
    await client.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM projet WHERE id = $1', [s1.id]);
      const historiqueAvant = await ctx.pool.query('SELECT count(*)::int AS n FROM historique');
      const enCours = ordre(ctx, m.admin, { parent_id: m.projet.id, ids: [s2.id, s1.id] });
      // le PUT attend le verrou de ligne tenu par la suppression
      for (let i = 0; i < 100; i += 1) {
        const { rows } = await ctx.pool.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'`,
        );
        if (rows[0]!.n > 0) break;
        await new Promise((r) => setTimeout(r, 50));
      }
      await client.query('COMMIT');
      const res = await enCours;
      expect(res.statusCode).toBe(422);
      const historiqueApres = await ctx.pool.query('SELECT count(*)::int AS n FROM historique');
      expect(historiqueApres.rows).toEqual(historiqueAvant.rows);
      expect(await rangs(ctx, [s2.id])).toEqual([2]);
    } finally {
      await client.end();
    }
  });

  it('ORP-12 : DELETE d’un projet attend le verrou consultatif des rangs tenu par une autre transaction, puis répond 204', async () => {
    const m = await creerMonde(ctx);
    const s1 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    const base = (await ctx.pool.query<{ d: string }>('SELECT current_database() AS d')).rows[0]!.d;
    const url = new URL(testDbUrl());
    url.pathname = `/${base}`;
    const client = new pg.Client({ connectionString: url.toString() });
    await client.connect();
    try {
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext('projet_rang'))");
      const historiqueAvant = await ctx.pool.query('SELECT count(*)::int AS n FROM historique');
      let termine = false;
      const enCours = appel(ctx, m.admin)
        .delete(`/api/projets/${s1.id}`)
        .finally(() => {
          termine = true;
        });
      await new Promise((r) => setTimeout(r, 500));
      expect(termine, 'la suppression attend le verrou des rangs').toBe(false);
      const { rowCount } = await ctx.pool.query('SELECT 1 FROM projet WHERE id = $1', [s1.id]);
      expect(rowCount).toBe(1);
      const historiquePendant = await ctx.pool.query('SELECT count(*)::int AS n FROM historique');
      expect(historiquePendant.rows).toEqual(historiqueAvant.rows);
      await client.query('COMMIT');
      const res = await enCours;
      expect(res.statusCode).toBe(204);
      const apres = await ctx.pool.query('SELECT 1 FROM projet WHERE id = $1', [s1.id]);
      expect(apres.rowCount).toBe(0);
    } finally {
      await client.end();
    }
  });

  it('ORP-13 : le Gantt d’un projet renvoie ses sous-projets triés par rang (identifiants à l’inverse), sans clé nouvelle', async () => {
    const m = await creerMonde(ctx);
    const s1 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    const s2 = await creerProjet(ctx, m.admin, { parent_id: m.projet.id });
    const lire = async () => {
      const res = await appel(ctx, m.admin).get(`/api/projets/${m.projet.id}/gantt`);
      expect(res.statusCode).toBe(200);
      return corps(res).sous_projets as { id: number }[];
    };
    expect((await lire()).map((s) => s.id)).toEqual([s1.id, s2.id]);
    const res = await ordre(ctx, m.admin, { parent_id: m.projet.id, ids: [s2.id, s1.id] });
    expect(res.statusCode).toBe(200);
    const apres = await lire();
    expect(apres.map((s) => s.id)).toEqual([s2.id, s1.id]);
    expect(Object.keys(apres[0]!).sort()).toEqual(
      ['clos', 'code', 'debut_planifie', 'fin_planifiee', 'id', 'nom'].sort(),
    );
  });

  it('ORP-10 : priorite du projet toujours lue et écrite par PATCH, historisée', async () => {
    const m = await creerMonde(ctx);
    const res = await appel(ctx, m.admin).patch(`/api/projets/${m.projet.id}`, { priorite: 300 });
    expect(res.statusCode).toBe(200);
    expect(corps(res)).toMatchObject({ priorite: 300, rang: 1 });
    expect(corps(await appel(ctx, m.admin).get(`/api/projets/${m.projet.id}`)).priorite).toBe(300);
    const { rows } = await ctx.pool.query(
      `SELECT ancienne_valeur, nouvelle_valeur FROM historique
        WHERE entite = 'projet' AND entite_id = $1 AND champ = 'priorite'`,
      [m.projet.id],
    );
    expect(rows).toEqual([{ ancienne_valeur: 500, nouvelle_valeur: 300 }]);
  });
});

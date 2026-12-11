// Lot actions-simultanees (D-420) : migration 044, unicité du rang dans une fratrie (SEC-29), SIM-1 à SIM-4. Contrainte
// `UNIQUE NULLS NOT DISTINCT (parent_id, est_modele, rang)` différée ; contrôle préalable des doublons, rien n'est
// réécrit ni détruit.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, testDbUrl } from './helpers.js';

describe('Lot actions-simultanees : migration 044 (D-420, SEC-29)', () => {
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

  const jusqua = (n: number, prefixe: string): string => {
    const d = mkdtempSync(join(tmpdir(), prefixe));
    for (const f of readdirSync(MIGRATIONS_DIR).filter((x) => Number(x.slice(0, 3)) <= n)) {
      copyFileSync(join(MIGRATIONS_DIR, f), join(d, f));
    }
    return d;
  };
  const chef = async (): Promise<number> =>
    (
      await pool.query<{ id: number }>(
        `INSERT INTO utilisateur (nom, email, mot_de_passe_hash, role, est_ressource, capacite, actif)
         VALUES ('Chef', 'chef@example.test', 'x', 'administrateur', false, 1, true) RETURNING id`,
      )
    ).rows[0]!.id;
  const projet = async (
    code: string,
    chefId: number,
    parent: number | null = null,
    modele = false,
    rang: number | null = null,
  ): Promise<number> =>
    (
      await pool.query<{ id: number }>(
        `INSERT INTO projet (code, nom, parent_id, chef_id, date_debut, est_modele, rang)
         VALUES ($1, $1, $2, $3, '2027-01-04', $4, $5) RETURNING id`,
        [code, parent, chefId, modele, rang],
      )
    ).rows[0]!.id;
  const releve = async (): Promise<string[]> =>
    (await pool.query<{ l: string }>('SELECT t::text AS l FROM projet t ORDER BY id')).rows.map(
      (r) => r.l,
    );

  it('SIM-1 : après 044, deux sous-projets d’un même parent au même rang sont refusés par la base, base inchangée', async () => {
    await migrate(pool, jusqua(44, 'ps-migrations-044a-'));
    const c = await chef();
    const A = await projet('A', c);
    await projet('B', c, A);
    const C = await projet('C', c, A);
    const avant = await releve();
    await expect(pool.query('UPDATE projet SET rang = 1 WHERE id = $1', [C])).rejects.toThrow(
      /projet_rang_unique/,
    );
    await expect(projet('D', c, A, false, 2)).rejects.toThrow(/projet_rang_unique/);
    expect(await releve()).toEqual(avant);
  });

  it('SIM-2 : deux racines ordinaires au même rang sont refusées ; une racine ordinaire et une racine modèle au même rang sont acceptées', async () => {
    await migrate(pool, jusqua(44, 'ps-migrations-044b-'));
    const c = await chef();
    await projet('R1', c);
    const avant = await releve();
    await expect(projet('R2', c, null, false, 1)).rejects.toThrow(/projet_rang_unique/);
    expect(await releve()).toEqual(avant);
    const M = await projet('M1', c, null, true, 1);
    const { rows } = await pool.query<{ rang: number }>('SELECT rang FROM projet WHERE id = $1', [
      M,
    ]);
    expect(rows[0]!.rang).toBe(1);
  });

  it('SIM-3 : contrainte différée : deux rangs échangés en deux UPDATE d’une même transaction sont acceptés', async () => {
    await migrate(pool, jusqua(44, 'ps-migrations-044c-'));
    const c = await chef();
    const A = await projet('A', c);
    const B = await projet('B', c, A);
    const C = await projet('C', c, A);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('UPDATE projet SET rang = 2 WHERE id = $1', [B]);
      await client.query('UPDATE projet SET rang = 1 WHERE id = $1', [C]);
      await client.query('COMMIT');
    } finally {
      client.release();
    }
    const { rows } = await pool.query<{ id: number; rang: number }>(
      'SELECT id, rang FROM projet WHERE parent_id = $1 ORDER BY rang',
      [A],
    );
    expect(rows).toEqual([
      { id: C, rang: 1 },
      { id: B, rang: 2 },
    ]);
  });

  it('SIM-4 : un doublon existant fait échouer 044 avec un message (nombre, requête de contrôle), rien n’est modifié', async () => {
    expect((await migrate(pool, jusqua(43, 'ps-migrations-043-'))).applied.at(-1)).toBe(43);
    const c = await chef();
    const A = await projet('A', c);
    await projet('B', c, A, false, 1);
    await projet('C', c, A, false, 1);
    await projet('R2', c, null, false, 1);
    const avant = await releve();
    await expect(migrate(pool, jusqua(44, 'ps-migrations-044d-'))).rejects.toThrow(
      /Migration 044 : 2 groupe\(s\) de rangs en double.*GROUP BY parent_id, est_modele, rang HAVING count\(\*\) > 1/s,
    );
    expect(await releve()).toEqual(avant);
    expect((await pool.query('SELECT 1 FROM schema_version WHERE version = 44')).rowCount).toBe(0);
    const k = await pool.query("SELECT 1 FROM pg_constraint WHERE conname = 'projet_rang_unique'");
    expect(k.rowCount).toBe(0);
  });
});

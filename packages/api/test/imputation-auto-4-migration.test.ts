// Lot imputation-auto-4 (D-423) : TRU-12, migration 045 (SPEC §4 point 44, TR-12). Ajout de colonne seulement : une
// assignation à imputation automatique écrite avant la migration vaut 'taux'.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, testDbUrl } from './helpers.js';

describe('Lot imputation-auto-4 : migration 045 (D-423)', () => {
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

  const jusqua = (n: number): string => {
    const d = mkdtempSync(join(tmpdir(), 'ps-migrations-045-'));
    for (const f of readdirSync(MIGRATIONS_DIR).filter((x) => Number(x.slice(0, 3)) <= n)) {
      copyFileSync(join(MIGRATIONS_DIR, f), join(d, f));
    }
    return d;
  };

  it('TRU-12 : colonne texte non nulle, défaut taux, assignation existante en taux, valeur x refusée (TR-12)', async () => {
    await migrate(pool, jusqua(44));
    const u = await pool.query<{ id: number }>(
      `INSERT INTO utilisateur (nom, email, mot_de_passe_hash, role, est_ressource, capacite, actif)
       VALUES ('Chef', 'chef@example.test', 'x', 'administrateur', true, 1, true) RETURNING id`,
    );
    const uid = u.rows[0]!.id;
    const p = await pool.query<{ id: number }>(
      `INSERT INTO projet (code, nom, chef_id, date_debut) VALUES ('P', 'P', $1, '2027-01-01') RETURNING id`,
      [uid],
    );
    const pid = p.rows[0]!.id;
    const e = await pool.query<{ id: number }>(
      `INSERT INTO element (projet_id, type, nom, rang) VALUES ($1, 'activite', 'A', 1) RETURNING id`,
      [pid],
    );
    const eid = e.rows[0]!.id;
    await pool.query(
      `INSERT INTO activite (id, mode, debut_valide, fin_valide) VALUES ($1, 'REGUL', '2027-01-04', '2027-01-29')`,
      [eid],
    );
    await pool.query(
      'INSERT INTO affectation_projet (projet_id, ressource_id, taux) VALUES ($1, $2, 100)',
      [pid, uid],
    );
    const a = await pool.query<{ id: number }>(
      `INSERT INTO assignation (activite_id, projet_id, ressource_id, taux, charge_assignee, reste_a_faire,
                                charge_depuis_taux, imputation_auto)
       VALUES ($1, $2, $3, 30, 0, 0, true, true) RETURNING id`,
      [eid, pid, uid],
    );
    await migrate(pool);
    const { rows: col } = await pool.query(
      `SELECT data_type, is_nullable, column_default FROM information_schema.columns
        WHERE table_name = 'assignation' AND column_name = 'imputation_auto_mode'`,
    );
    expect(col).toHaveLength(1);
    expect(col[0]).toMatchObject({ data_type: 'text', is_nullable: 'NO' });
    expect(String((col[0] as { column_default: string }).column_default)).toContain("'taux'");
    const { rows } = await pool.query(
      'SELECT imputation_auto_mode AS m FROM assignation WHERE id = $1',
      [a.rows[0]!.id],
    );
    expect(rows).toEqual([{ m: 'taux' }]);
    await expect(
      pool.query("UPDATE assignation SET imputation_auto_mode = 'x' WHERE id = $1", [
        a.rows[0]!.id,
      ]),
    ).rejects.toThrow();
  });
});

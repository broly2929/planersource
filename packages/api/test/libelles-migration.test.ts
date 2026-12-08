// Lot libelles (D-400) : migration 036 (SPEC §8 « Paramètres (param, D-374) » point 10 g), LIB-11. Ajout d'une colonne
// nullable, aucune donnée réécrite ni détruite.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, testDbUrl } from './helpers.js';

describe('Lot libelles : migration 036 (D-400, SPEC §8 point 10 g)', () => {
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

  it('LIB-11 : sur une base peuplée jusqu’à 035, seule 036 est appliquée, la ligne des paramètres est intacte et `libelles` vaut null ; la forme est contrôlée', async () => {
    const jusqua = (n: number, prefixe: string): string => {
      const d = mkdtempSync(join(tmpdir(), prefixe));
      for (const f of readdirSync(MIGRATIONS_DIR).filter((x) => Number(x.slice(0, 3)) <= n)) {
        copyFileSync(join(MIGRATIONS_DIR, f), join(d, f));
      }
      return d;
    };
    expect((await migrate(pool, jusqua(35, 'ps-migrations-035-'))).applied.at(-1)).toBe(35);
    await pool.query(
      "UPDATE parametres SET nom_organisation = 'Org', monnaie = 'USD', bandeau_texte = 'Info'",
    );
    const avant = (await pool.query('SELECT t::text AS l FROM parametres t')).rows[0].l as string;
    expect(avant).not.toContain('libelles');

    expect((await migrate(pool, jusqua(36, 'ps-migrations-036-'))).applied).toEqual([36]);

    const { rows } = await pool.query(
      'SELECT nom_organisation, monnaie::text AS monnaie, bandeau_texte, libelles FROM parametres WHERE id = 1',
    );
    expect(rows).toEqual([
      { nom_organisation: 'Org', monnaie: 'USD', bandeau_texte: 'Info', libelles: null },
    ]);
    // Forme : objet aux seules clés connues, valeurs textes.
    await pool.query(`UPDATE parametres SET libelles = '{"realise":"Actual"}'::jsonb`);
    for (const mauvais of [
      '{"autre":"X"}',
      '["Actual"]',
      '"Actual"',
      '{"realise":3}',
      '{"realise":""}',
    ]) {
      await expect(
        pool.query('UPDATE parametres SET libelles = $1::jsonb', [mauvais]),
        mauvais,
      ).rejects.toThrow(/parametres_libelles_forme/);
    }
    const v = await pool.query('SELECT 1 FROM schema_version WHERE version = 36');
    expect(v.rowCount).toBe(1);
  });
});

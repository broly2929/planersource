// Lot langue-1 (D-470) : migration 049 (`parametres.langue`, `utilisateur.langue`), LNG-6. Ajouts seulement.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, seedUser, testDbUrl } from './helpers.js';

describe('Lot langue-1 : migration 049 (D-470)', () => {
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

  it('LNG-6 : base peuplée jusqu’à 048 : seule 049 appliquée, données conservées, `fr` et null, contraintes', async () => {
    expect((await migrate(pool, jusqua(48, 'ps-migrations-048-'))).applied.at(-1)).toBe(48);
    await pool.query(`UPDATE parametres SET nom_organisation = 'Acme', monnaie = 'USD'`);
    await seedUser(pool, { email: 'chef@langue.test', role: 'chef_de_projet' });
    const lire = async () => [
      (await pool.query('SELECT nom_organisation, monnaie::text FROM parametres')).rows,
      (await pool.query('SELECT id, nom, login, email, role FROM utilisateur ORDER BY id')).rows,
    ];
    const avant = await lire();

    expect((await migrate(pool, jusqua(49, 'ps-migrations-049-'))).applied).toEqual([49]);

    expect(await lire()).toEqual(avant);
    expect((await pool.query('SELECT langue FROM parametres')).rows).toEqual([{ langue: 'fr' }]);
    expect((await pool.query('SELECT DISTINCT langue FROM utilisateur')).rows).toEqual([
      { langue: null },
    ]);
    for (const table of ['parametres', 'utilisateur']) {
      await expect(pool.query(`UPDATE ${table} SET langue = 'de'`), table).rejects.toThrow(
        /check constraint/,
      );
      await pool.query(`UPDATE ${table} SET langue = 'en'`);
    }
  });
});

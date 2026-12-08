// Lot libelles-2 (D-401) : migration 037 (SPEC §8 point 10 b, modifié par D-401), LIB-13 à LIB-15. Ajout d'une
// contrainte seulement ; données existantes vérifiées avant l'ajout, rien n'est réécrit ni détruit.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, testDbUrl } from './helpers.js';

describe('Lot libelles-2 : migration 037 (D-401)', () => {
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
  const libelles = async (): Promise<unknown> =>
    (await pool.query('SELECT libelles FROM parametres WHERE id = 1')).rows[0].libelles;
  const poser = (json: unknown) =>
    pool.query('UPDATE parametres SET libelles = $1::jsonb', [JSON.stringify(json)]);

  it('LIB-13 : sur une base peuplée jusqu’à 036, seule 037 est appliquée et les libellés valides sont conservés', async () => {
    expect((await migrate(pool, jusqua(36, 'ps-migrations-036b-'))).applied.at(-1)).toBe(36);
    const valides = { realise: 'A'.repeat(40), reste: 'ETC', code_imputation: 'Réalisé ’26' };
    await poser(valides);
    expect((await migrate(pool, jusqua(37, 'ps-migrations-037-'))).applied).toEqual([37]);
    expect(await libelles()).toEqual(valides);
    const v = await pool.query('SELECT 1 FROM schema_version WHERE version = 37');
    expect(v.rowCount).toBe(1);
  });

  it('LIB-14 : après 037, un UPDATE direct d’un libellé de 41 caractères, ou avec LF ou CR, est refusé par la base', async () => {
    await migrate(pool, jusqua(37, 'ps-migrations-037b-'));
    await poser({ realise: 'Actual' });
    for (const mauvais of [
      { realise: 'A'.repeat(41) },
      { reste: 'A\nB' },
      { code_imputation: 'A\rB' },
      { realise: 'OK', reste: 'x'.repeat(41) },
      { realise: '😀'.repeat(41) },
    ]) {
      await expect(poser(mauvais), JSON.stringify(mauvais)).rejects.toThrow(
        /parametres_libelles_valeurs/,
      );
    }
    expect(await libelles()).toEqual({ realise: 'Actual' });
    await poser({ realise: '😀'.repeat(40), reste: 'A'.repeat(40) });
    expect(await libelles()).toEqual({ realise: '😀'.repeat(40), reste: 'A'.repeat(40) });
  });

  it('LIB-15 : une donnée existante qui violerait la contrainte fait échouer la migration, sans rien réécrire', async () => {
    await migrate(pool, jusqua(36, 'ps-migrations-036c-'));
    const trop = { realise: 'A'.repeat(41), reste: 'ETC' };
    await poser(trop);
    const avant = (await pool.query('SELECT t::text AS l FROM parametres t')).rows[0].l as string;
    await expect(migrate(pool, jusqua(37, 'ps-migrations-037c-'))).rejects.toThrow();
    expect(await libelles()).toEqual(trop);
    expect((await pool.query('SELECT t::text AS l FROM parametres t')).rows[0].l).toBe(avant);
    expect((await pool.query('SELECT 1 FROM schema_version WHERE version = 37')).rowCount).toBe(0);
    const c = await pool.query(
      "SELECT 1 FROM pg_constraint WHERE conname = 'parametres_libelles_valeurs'",
    );
    expect(c.rowCount).toBe(0);
  });
});

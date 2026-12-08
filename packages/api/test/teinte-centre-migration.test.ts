// Lot securite-4 (D-407), SEC-105 : migration 039, contrainte sur `couleurs.teinte_centre`. TCM-1, TCM-2.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, testDbUrl } from './helpers.js';

const ZONES = {
  barre_laterale: '#112233',
  barre_active: '#223344',
  bandeau_titre: '#334455',
  accent: '#445566',
  barres_gantt: '#556677',
  lignes_groupe: '#667788',
};

describe('Migration 039 : teinte du centre en base (SEC-105)', () => {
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
  const poser = (c: unknown) =>
    pool.query('UPDATE parametres SET couleurs = $1::jsonb', [JSON.stringify(c)]);
  const couleurs = async () =>
    (await pool.query('SELECT couleurs FROM parametres WHERE id = 1')).rows[0].couleurs;

  it('TCM-1 : après 039, une teinte_centre invalide est refusée par la base ; absente, nulle ou #RRGGBB acceptées', async () => {
    await migrate(pool, jusqua(39, 'ps-migrations-039-'));
    for (const bonne of [
      ZONES,
      { ...ZONES, teinte_centre: null },
      { ...ZONES, teinte_centre: '#DBEAFE' },
      { ...ZONES, teinte_centre: '#dbeafe' },
    ]) {
      await poser(bonne);
      expect(await couleurs()).toEqual(bonne);
    }
    await poser(ZONES);
    for (const mauvaise of [
      'rouge',
      '#12345',
      '#GGGGGG',
      '#1234567',
      'url(x)',
      12,
      true,
      ['#112233'],
    ]) {
      await expect(
        poser({ ...ZONES, teinte_centre: mauvaise }),
        JSON.stringify(mauvaise),
      ).rejects.toThrow(/parametres_teinte_centre/);
    }
    expect(await couleurs()).toEqual(ZONES);
  });

  it('TCM-2 : base à 038 avec une teinte invalide : 039 s’arrête avec un message clair, donnée intacte', async () => {
    await migrate(pool, jusqua(38, 'ps-migrations-038b-'));
    const mauvaise = { ...ZONES, teinte_centre: 'rouge' };
    await poser(mauvaise);
    const avant = (await pool.query('SELECT t::text AS l FROM parametres t')).rows[0].l as string;
    await expect(migrate(pool, jusqua(39, 'ps-migrations-039c-'))).rejects.toThrow(/Migration 039/);
    expect(await couleurs()).toEqual(mauvaise);
    expect((await pool.query('SELECT t::text AS l FROM parametres t')).rows[0].l).toBe(avant);
    expect((await pool.query('SELECT 1 FROM schema_version WHERE version = 39')).rowCount).toBe(0);
    expect(
      (await pool.query("SELECT 1 FROM pg_constraint WHERE conname = 'parametres_teinte_centre'"))
        .rowCount,
    ).toBe(0);
  });
});

// Lot bilan-libelles (D-402) : migration 038 (SPEC §8 point 10 b, modifié par D-402), LIB-21. Ajout seulement : le contrôle
// de forme de `parametres.libelles` (036) accepte la clé `terminaison` ; données existantes conservées telles quelles.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, testDbUrl } from './helpers.js';

describe('Lot bilan-libelles : migration 038 (D-402)', () => {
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

  it('LIB-21 : sur une base peuplée jusqu’à 037, seule 038 est appliquée, libellés conservés ; `terminaison` acceptée (40 caractères), clé inconnue, 41 caractères et LF refusés', async () => {
    expect((await migrate(pool, jusqua(37, 'ps-migrations-037c-'))).applied.at(-1)).toBe(37);
    // Avant 038 : la clé `terminaison` est refusée par le contrôle de forme de 036.
    await expect(poser({ terminaison: 'EAC' })).rejects.toThrow(/parametres_libelles_forme/);
    const valides = { realise: 'A'.repeat(40), reste: 'ETC', code_imputation: 'Réalisé ’26' };
    await poser(valides);

    expect((await migrate(pool, jusqua(38, 'ps-migrations-038-'))).applied).toEqual([38]);
    expect(await libelles()).toEqual(valides);
    expect((await pool.query('SELECT 1 FROM schema_version WHERE version = 38')).rowCount).toBe(1);

    await poser({ ...valides, terminaison: 'EAC' });
    expect(await libelles()).toEqual({ ...valides, terminaison: 'EAC' });
    await poser({ terminaison: 'A'.repeat(40) });
    for (const mauvais of [{ inconnue: 'x' }, { terminaison: '' }, { terminaison: 3 }]) {
      await expect(poser(mauvais), JSON.stringify(mauvais)).rejects.toThrow(
        /parametres_libelles_forme/,
      );
    }
    for (const mauvais of [{ terminaison: 'A'.repeat(41) }, { terminaison: 'A\nB' }]) {
      await expect(poser(mauvais), JSON.stringify(mauvais)).rejects.toThrow(
        /parametres_libelles_valeurs/,
      );
    }
    expect(await libelles()).toEqual({ terminaison: 'A'.repeat(40) });
  });
});

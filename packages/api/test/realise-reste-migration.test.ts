// Lot realise-reste (D-399) : migration 035, RRS-9. Élargit la contrainte `modele_vue.affichage` (SPEC §12.7 point 41 f),
// sans donnée réécrite ni détruite.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, testDbUrl } from './helpers.js';

describe('Lot realise-reste : migration 035 (D-399, SPEC §12.7 point 41 f)', () => {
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

  it('RRS-9 : sur une base peuplée jusqu’à 034, seule 035 est appliquée, les modèles existants sont intacts, `realise-reste` devient acceptée', async () => {
    const jusqua = (n: number, prefixe: string): string => {
      const d = mkdtempSync(join(tmpdir(), prefixe));
      for (const f of readdirSync(MIGRATIONS_DIR).filter((x) => Number(x.slice(0, 3)) <= n)) {
        copyFileSync(join(MIGRATIONS_DIR, f), join(d, f));
      }
      return d;
    };
    expect((await migrate(pool, jusqua(34, 'ps-migrations-034-'))).applied.at(-1)).toBe(34);
    await pool.query(
      `INSERT INTO utilisateur (nom, email, mot_de_passe_hash, role, est_ressource, capacite, actif)
       VALUES ('A', 'a@example.test', 'x', 'administrateur', false, 1, true)`,
    );
    const { rows: u } = await pool.query<{ id: number }>('SELECT id FROM utilisateur');
    await pool.query(
      `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes, equipe)
       VALUES ($1, 'Coût', 'cout', 'projet', ARRAY['mesure.total'], 'aucune'),
              ($1, 'Charge', 'charge', 'ressource', ARRAY[]::text[], NULL)`,
      [u[0]!.id],
    );
    const avant = (await pool.query('SELECT t::text AS l FROM modele_vue t ORDER BY id')).rows;
    expect(avant).toHaveLength(2);
    // Avant 035 : la troisième valeur est refusée.
    await expect(
      pool.query(
        `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes)
         VALUES ($1, 'RR', 'realise-reste', 'projet', ARRAY[]::text[])`,
        [u[0]!.id],
      ),
    ).rejects.toThrow(/modele_vue_affichage_check/);

    expect((await migrate(pool, jusqua(35, 'ps-migrations-035-'))).applied).toEqual([35]);

    const apres = (await pool.query('SELECT t::text AS l FROM modele_vue t ORDER BY id')).rows;
    expect(apres).toEqual(avant);
    await pool.query(
      `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes)
       VALUES ($1, 'RR', 'realise-reste', 'projet', ARRAY[]::text[])`,
      [u[0]!.id],
    );
    await expect(
      pool.query(
        `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes)
         VALUES ($1, 'X', 'realise', 'projet', ARRAY[]::text[])`,
        [u[0]!.id],
      ),
    ).rejects.toThrow(/modele_vue_affichage_check/);
    const v = await pool.query('SELECT 1 FROM schema_version WHERE version = 35');
    expect(v.rows).toHaveLength(1);
  });
});

// Lot exercice-fiscal (D-416) : migrations 041 (`parametres.exercice_debut`) et 042 (`modele_vue.periode`), EXA-6.
// SPEC §8 « Paramètres (param, D-374) » point 11 a, §12.7 point 48. Ajouts seulement : aucune donnée réécrite.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, seedUser, testDbUrl } from './helpers.js';

describe('Lot exercice-fiscal : migrations 041 et 042 (D-416)', () => {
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

  it('EXA-6 : sur une base peuplée jusqu’à 040, seules 041 et 042 sont appliquées, données conservées ; contraintes', async () => {
    expect((await migrate(pool, jusqua(40, 'ps-migrations-040e-'))).applied.at(-1)).toBe(40);
    await pool.query(
      `UPDATE parametres SET nom_organisation = 'Acme', monnaie = 'USD', libelles = '{"reste": "ETC"}'::jsonb
        WHERE id = 1`,
    );
    const compte = await seedUser(pool, { email: 'chef@exercice.test', role: 'chef_de_projet' });
    await pool.query(
      `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes, equipe)
       VALUES ($1, 'Ma vue', 'cout', 'equipe', '{mesure.total}', 'aucune')`,
      [compte],
    );
    const parametresAvant = (
      await pool.query(`SELECT nom_organisation, monnaie::text, libelles FROM parametres`)
    ).rows;
    const vuesAvant = (
      await pool.query(
        `SELECT id, compte, nom, affichage, regroupement, colonnes, equipe, cree_le, modifie_le FROM modele_vue`,
      )
    ).rows;

    expect((await migrate(pool, jusqua(42, 'ps-migrations-042-'))).applied).toEqual([41, 42]);

    expect(
      (await pool.query(`SELECT nom_organisation, monnaie::text, libelles FROM parametres`)).rows,
    ).toEqual(parametresAvant);
    expect(
      (
        await pool.query(
          `SELECT id, compte, nom, affichage, regroupement, colonnes, equipe, cree_le, modifie_le FROM modele_vue`,
        )
      ).rows,
    ).toEqual(vuesAvant);
    expect((await pool.query('SELECT exercice_debut FROM parametres')).rows).toEqual([
      { exercice_debut: 1 },
    ]);
    expect((await pool.query('SELECT periode FROM modele_vue')).rows).toEqual([{ periode: null }]);

    for (const v of [0, 13]) {
      await expect(
        pool.query('UPDATE parametres SET exercice_debut = $1', [v]),
        String(v),
      ).rejects.toThrow(/check constraint/);
    }
    await pool.query('UPDATE parametres SET exercice_debut = 12');
    await pool.query('UPDATE parametres SET exercice_debut = 1');
    await expect(pool.query(`UPDATE modele_vue SET periode = 'autre'`)).rejects.toThrow(
      /check constraint/,
    );
    await pool.query(`UPDATE modele_vue SET periode = 'exercice'`);
    expect((await pool.query('SELECT periode FROM modele_vue')).rows).toEqual([
      { periode: 'exercice' },
    ]);
  });
});

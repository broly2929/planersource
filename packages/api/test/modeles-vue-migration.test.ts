// Révision MDV-2-r1 (D-271, D-416) : colonne `periode` (text, nullable) ajoutée par la migration 042.
// Lot vues-1 (D-354) : migration 031, MDV-1 et MDV-2. Valeurs de SPEC §12.7 point 20.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, testDbUrl } from './helpers.js';

async function releveTables(pool: pg.Pool): Promise<Record<string, string[]>> {
  const { rows: tables } = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_version' ORDER BY 1`,
  );
  const r: Record<string, string[]> = {};
  for (const { tablename } of tables) {
    const { rows } = await pool.query<{ l: string }>(
      `SELECT t::text AS l FROM "${tablename}" t ORDER BY 1`,
    );
    r[tablename] = rows.map((x) => x.l);
  }
  return r;
}

describe('Lot vues-1 : migration 031 (D-354, SPEC §12.7 point 20)', () => {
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

  it('MDV-1-r1 : sur une base peuplée jusqu’à 030, seule 031 est appliquée et aucune donnée existante n’est touchée', async () => {
    const jusqua = (n: number, prefixe: string): string => {
      const d = mkdtempSync(join(tmpdir(), prefixe));
      for (const f of readdirSync(MIGRATIONS_DIR).filter((x) => Number(x.slice(0, 3)) <= n)) {
        copyFileSync(join(MIGRATIONS_DIR, f), join(d, f));
      }
      return d;
    };
    const dir = jusqua(30, 'ps-migrations-030-');
    const dejaLa = (await migrate(pool, dir)).applied;
    expect(dejaLa.at(-1)).toBe(30);
    await pool.query(
      `INSERT INTO utilisateur (nom, email, mot_de_passe_hash, role, est_ressource, capacite, actif)
       VALUES ('A', 'a@example.test', 'x', 'administrateur', false, 1, true),
              ('B', 'b@example.test', 'x', 'ressource', true, 1, true)`,
    );
    await pool.query(
      `INSERT INTO arrete (nom, date_arrete, auteur_id, auteur_nom) VALUES ('Fév', '2027-02-15', 1, 'A')`,
    );
    const avant = await releveTables(pool);
    expect(avant.utilisateur).toHaveLength(2);

    // r1 (D-376) : les migrations ultérieures (032, param-1) ne comptent pas ; seule 031 s'ajoute à 030.
    expect((await migrate(pool, jusqua(31, 'ps-migrations-031-'))).applied).toEqual([31]);

    const apres = await releveTables(pool);
    const { modele_vue: modeles, ...autres } = apres;
    expect(modeles).toEqual([]);
    expect(autres).toEqual(avant);
    const v = await pool.query<{ nom: string }>(
      'SELECT nom FROM schema_version WHERE version = 31',
    );
    expect(v.rows).toHaveLength(1);
  });

  it('MDV-2-r1 : colonnes, contraintes, clés et index de modele_vue', async () => {
    await migrate(pool);
    const cols = await pool.query<{ column_name: string; data_type: string; is_nullable: string }>(
      `SELECT column_name, data_type, is_nullable FROM information_schema.columns
        WHERE table_name = 'modele_vue' ORDER BY column_name`,
    );
    expect(cols.rows.map((c) => [c.column_name, c.data_type, c.is_nullable])).toEqual([
      ['affichage', 'text', 'NO'],
      ['colonnes', 'ARRAY', 'NO'],
      ['compte', 'integer', 'NO'],
      ['cree_le', 'timestamp with time zone', 'NO'],
      ['equipe', 'text', 'YES'],
      ['id', 'integer', 'NO'],
      ['modifie_le', 'timestamp with time zone', 'NO'],
      ['nom', 'text', 'NO'],
      ['periode', 'text', 'YES'],
      ['regroupement', 'text', 'NO'],
    ]);

    const u = await pool.query<{ id: number }>(
      `INSERT INTO utilisateur (nom, email, mot_de_passe_hash, role, est_ressource, capacite, actif)
       VALUES ('A', 'a@example.test', 'x', 'administrateur', false, 1, true),
              ('B', 'b@example.test', 'x', 'chef_de_projet', false, 1, true) RETURNING id`,
    );
    const [a, b] = [u.rows[0]!.id, u.rows[1]!.id];
    const ins = (
      compte: number,
      nom: string,
      aff = 'charge',
      reg = 'ressource',
      eq: string | null = null,
    ) =>
      pool.query(
        `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes, equipe)
         VALUES ($1, $2, $3, $4, '{}', $5)`,
        [compte, nom, aff, reg, eq],
      );

    await ins(a, 'Vue', 'cout', 'projet', 'aucune');
    await ins(a, 'Vue 2', 'charge', 'ressource', '12');
    await ins(a, 'Vue 3', 'charge', 'ressource', null);
    const ligne = await pool.query<{ cree_le: Date; modifie_le: Date }>(
      `SELECT cree_le, modifie_le FROM modele_vue WHERE nom = 'Vue'`,
    );
    expect(ligne.rows[0]!.cree_le).toBeInstanceOf(Date);
    expect(ligne.rows[0]!.modifie_le).toBeInstanceOf(Date);

    // Unicité (compte, lower(nom)) : refusée à la casse près pour un compte, permise pour un autre.
    await expect(ins(a, 'VUE')).rejects.toMatchObject({ code: '23505' });
    await ins(b, 'VUE');

    await expect(ins(a, 'x1', 'autre')).rejects.toMatchObject({ code: '23514' });
    await expect(ins(a, 'x2', 'charge', 'autre')).rejects.toMatchObject({ code: '23514' });
    for (const eq of ['0', '-3', '01', '1.5', 'abc', '']) {
      await expect(ins(a, `eq ${eq}`, 'charge', 'ressource', eq), eq).rejects.toMatchObject({
        code: '23514',
      });
    }
    await expect(
      pool.query(
        `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes)
         VALUES ($1, 'nul', 'charge', 'ressource', NULL)`,
        [a],
      ),
    ).rejects.toMatchObject({ code: '23502' });
    // Clé étrangère sur le compte seulement : équipe sans clé (équipe 999 inexistante acceptée).
    await expect(ins(999999, 'sans compte')).rejects.toMatchObject({ code: '23503' });
    await ins(a, 'equipe disparue', 'charge', 'ressource', '999');
    const fk = await pool.query<{ n: string }>(
      `SELECT count(*)::text AS n FROM information_schema.table_constraints
        WHERE table_name = 'modele_vue' AND constraint_type = 'FOREIGN KEY'`,
    );
    expect(fk.rows[0]!.n).toBe('1');
    const idx = await pool.query<{ indexdef: string }>(
      `SELECT indexdef FROM pg_indexes WHERE tablename = 'modele_vue' AND indexdef LIKE '%UNIQUE%'`,
    );
    expect(idx.rows.some((i) => /compte, lower\(nom\)/.test(i.indexdef))).toBe(true);
  });
});

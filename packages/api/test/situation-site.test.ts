// Lot sur-mesure-2 (D-509) : site d'origine dans la situation datée d'une personne (SPEC §3), SIT-10 et SIT-11.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, seedUser, testDbUrl, useTestApp } from './helpers.js';
import { appel, corps, type Corps } from './lot1-helpers.js';
import { creerMondeTaux, refus } from './taux-helpers.js';

const INVALIDE = { erreur: 'Données invalides' };

describe('Migration 055 (§3 « Situation datée d’une personne » point 1)', () => {
  let pool: pg.Pool;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
    await resetDb(pool, { migrate: false });
  });
  afterAll(async () => {
    await pool.end();
  });

  it('SIT-10 : seule 055 après 054, périodes conservées, longueur du site', async () => {
    const jusqua = (n: number): string => {
      const d = mkdtempSync(join(tmpdir(), `ps-migrations-${n}-`));
      for (const f of readdirSync(MIGRATIONS_DIR).filter((x) => Number(x.slice(0, 3)) <= n)) {
        copyFileSync(join(MIGRATIONS_DIR, f), join(d, f));
      }
      return d;
    };
    expect((await migrate(pool, jusqua(54))).applied.at(-1)).toBe(54);
    const id = await seedUser(pool, { email: 'dave@sit.test', role: 'ressource' });
    await pool.query(
      `INSERT INTO situation (utilisateur_id, debut, statut, poste) VALUES ($1, '2027-01-01', 'externe', 'Testeur')`,
      [id],
    );
    const lireTout = async () =>
      (await pool.query<Corps>('SELECT * FROM situation ORDER BY id')).rows;
    const avant = await lireTout();
    expect((await migrate(pool, jusqua(55))).applied).toEqual([55]);
    expect(await lireTout()).toEqual(avant.map((s) => ({ ...s, site: null })));
    const poser = (site: string) => pool.query('UPDATE situation SET site = $1', [site]);
    await poser('x'.repeat(100));
    for (const s of ['', 'x'.repeat(101)]) {
      await expect(poser(s)).rejects.toMatchObject({ code: '23514' });
    }
  });
});

describe('Site d’origine d’une situation (§3, D-509)', () => {
  const ctx = useTestApp(() => '2027-02-15');

  it('SIT-11 : créer, lire, modifier, effacer ; refus, base inchangée ; historique', async () => {
    const m = await creerMondeTaux(ctx);
    const a = appel(ctx, m.admin);
    const url = `/api/utilisateurs/${m.dave.id}/situations`;
    const r = await a.post(url, { debut: '2027-01-01', site: '  Lyon ' });
    expect(r.statusCode, r.body).toBe(201);
    const s = corps(r) as Corps & { id: number };
    expect(s).toEqual({
      id: s.id,
      utilisateur_id: m.dave.id,
      debut: '2027-01-01',
      fin: null,
      statut: null,
      poste: null,
      equipe_id: null,
      site: 'Lyon',
    });
    expect((await a.get(url)).json()).toEqual([s]);
    const une = `/api/situations/${s.id}`;
    for (const site of ['  ', 'x'.repeat(101), 'A\u0000B', 3]) {
      await refus(ctx, () => a.patch(une, { site }), 400, INVALIDE, String(site));
    }
    await refus(ctx, () => a.patch(une, { site: null }), 422, { erreur: 'Situation vide' }, 'vide');
    const p = await a.patch(une, { site: null, poste: 'Testeur' });
    expect(p.statusCode, p.body).toBe(200);
    expect(p.json()).toEqual({ ...s, site: null, poste: 'Testeur' });
    const { rows } = await ctx.pool.query<Corps>(
      `SELECT operation, ancienne_valeur, nouvelle_valeur FROM historique
        WHERE entite = 'situation' AND (operation = 'creation' OR champ = 'site') ORDER BY id`,
    );
    expect(rows).toEqual([
      { operation: 'creation', ancienne_valeur: null, nouvelle_valeur: s },
      { operation: 'modification', ancienne_valeur: 'Lyon', nouvelle_valeur: null },
    ]);
  });
});

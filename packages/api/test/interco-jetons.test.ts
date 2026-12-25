// Lot interco-1 (D-533) : ICO-1 à ICO-3. SPEC §14 point 1 : jetons d'instance donnés par l'administrateur.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, seedUser, testDbUrl, useTestApp } from './helpers.js';
import { appel, creerProjet } from './lot1-helpers.js';
import { creerSource, donnerAcces, JOUR, refus } from './interco-helpers.js';

const URL = '/api/jetons-instance';

describe('Migration 061 (SPEC §14 point 1)', () => {
  let pool: pg.Pool;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
    await resetDb(pool, { migrate: false });
  });
  afterAll(async () => {
    await pool.end();
  });

  it('ICO-1 : seule 061 après 060, historique et projets inchangés, entité acceptée', async () => {
    const jusqua = (n: number): string => {
      const d = mkdtempSync(join(tmpdir(), `ps-migrations-${n}-`));
      for (const f of readdirSync(MIGRATIONS_DIR).filter((x) => Number(x.slice(0, 3)) <= n)) {
        copyFileSync(join(MIGRATIONS_DIR, f), join(d, f));
      }
      return d;
    };
    expect((await migrate(pool, jusqua(60))).applied.at(-1)).toBe(60);
    const id = await seedUser(pool, { email: 'a@ico.test', role: 'administrateur' });
    const historiser = (entite: string) =>
      pool.query(
        `INSERT INTO historique (utilisateur_id, entite, entite_id, operation) VALUES ($1, $2, 1, 'creation')`,
        [id, entite],
      );
    await historiser('champ_libre');
    const lire = async () => (await pool.query('SELECT * FROM historique ORDER BY quand')).rows;
    const avant = await lire();
    await expect(historiser('jeton_instance')).rejects.toMatchObject({ code: '23514' });
    expect((await migrate(pool, jusqua(61))).applied).toEqual([61]);
    expect(await lire()).toEqual(avant);
    await historiser('jeton_instance');
    await expect(historiser('inconnue')).rejects.toMatchObject({ code: '23514' });
  });
});

describe('Jetons d’instance (SPEC §14 point 1)', () => {
  const ctx = useTestApp(() => JOUR);

  it('ICO-2 : créer, lister, révoquer ; jeton montré une fois, empreinte seule en base, historique sans jeton', async () => {
    const s = await creerSource(ctx);
    const cree = await donnerAcces(ctx, s, { nom: '  Site B ' });
    expect(cree.jeton).toMatch(/^psi_[A-Za-z0-9_-]{43}$/);
    const vue = {
      id: cree.id,
      nom: 'Site B',
      expire_le: '2027-12-31',
      dernier_usage: null,
      projets: [{ id: s.p.id, code: 'SRC', nom: 'Socle' }],
    };
    expect(cree).toMatchObject(vue);
    const liste = await appel(ctx, s.admin).get(URL);
    expect(liste.json()).toEqual([{ ...vue, cree_le: expect.any(String) as string }]);

    const { rows } = await ctx.pool.query<Record<string, unknown>>('SELECT * FROM jeton_instance');
    expect(rows[0]!.jeton_hash).toBe(createHash('sha256').update(cree.jeton).digest('hex'));
    expect(JSON.stringify(rows)).not.toContain(cree.jeton);
    const histo = async () =>
      (
        await ctx.pool.query<{ operation: string }>(
          `SELECT * FROM historique WHERE entite = 'jeton_instance' ORDER BY id`,
        )
      ).rows;
    const creation = JSON.stringify(await histo());
    expect(creation).toContain('Site B');
    expect(creation).not.toContain(cree.jeton);
    expect(creation).not.toContain(rows[0]!.jeton_hash);

    const r = await appel(ctx, s.admin).delete(`${URL}/${cree.id}`);
    expect(r.statusCode).toBe(204);
    expect((await appel(ctx, s.admin).get(URL)).json()).toEqual([]);
    expect((await histo()).map((h) => h.operation)).toEqual(['creation', 'suppression']);
  });

  it('ICO-3 : refus 401, 403, 400, 422, 404 ; base inchangée', async () => {
    const s = await creerSource(ctx);
    const modele = await creerProjet(ctx, s.admin, { code: 'MOD', chef_id: s.chef.id });
    await ctx.pool.query('UPDATE projet SET est_modele = true WHERE id = $1', [modele.id]);
    const { id } = await donnerAcces(ctx, s);
    const corps = { nom: 'C', expire_le: '2027-02-01', projets: [s.p.id] };
    await refus(ctx, 401, () => appel(ctx).get(URL));
    await refus(ctx, 401, () => appel(ctx).post(URL, corps));
    await refus(ctx, 401, () => appel(ctx).delete(`${URL}/${id}`));
    for (const qui of [s.chef, s.leader, s.controleur, s.alice]) {
      await refus(ctx, 403, () => appel(ctx, qui).get(URL), undefined, qui.email);
      await refus(ctx, 403, () => appel(ctx, qui).post(URL, corps), undefined, qui.email);
      await refus(ctx, 403, () => appel(ctx, qui).delete(`${URL}/${id}`), undefined, qui.email);
    }
    for (const c of [
      { nom: ' ' },
      { nom: 'x'.repeat(101) },
      { nom: 'a\u0000b' },
      { expire_le: JOUR },
      { expire_le: '2029-01-16' },
      { expire_le: '2027-02-30' },
      { projets: [] },
      { projets: ['1'] },
      { inconnu: 1 },
    ]) {
      const envoi = () => appel(ctx, s.admin).post(URL, { ...corps, ...c });
      await refus(ctx, 400, envoi, { erreur: 'Données invalides' }, JSON.stringify(c));
    }
    for (const projet of [s.sous.id, modele.id, 999999]) {
      await refus(
        ctx,
        422,
        () => appel(ctx, s.admin).post(URL, { ...corps, projets: [s.p.id, projet] }),
        { erreur: 'Projet racine attendu', code: 'projet_non_racine' },
        String(projet),
      );
    }
    for (const x of ['999999', 'abc']) {
      await refus(ctx, 404, () => appel(ctx, s.admin).delete(`${URL}/${x}`));
    }
    // borne haute : 731 jours après le jour
    await donnerAcces(ctx, s, { expire_le: '2029-01-15' });
  });
});

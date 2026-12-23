// Lot sur-mesure-1 (D-508) : vues enregistrées de l'onglet « Sur mesure » (SPEC §12.8 point 9), SPM-8 à SPM-10.
import { copyFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate.js';
import { resetDb, seedUser, testDbUrl, useTestApp } from './helpers.js';
import { appel, type Acteur, type Corps } from './lot1-helpers.js';
import {
  comptes,
  INTERDIT,
  INVALIDE,
  NOM_EXISTANT,
  NON_AUTH,
  PLAFOND,
  refus,
} from './modeles-vue-helpers.js';

const URL = '/api/vues-sur-mesure';
const INTROUVABLE = { erreur: 'Vue introuvable' };
const DEFINITION = { lignes: ['projet', 'equipe'], valeur: 'impute', colonnes: 'mois' };
const AUTRE = { lignes: ['otp'], valeur: 'restant', colonnes: 'exercice', periode: 'exercice' };
const CLES = ['cree_le', 'definition', 'id', 'modifie_le', 'nom'];

describe('Migration 054 (§12.8 point 9)', () => {
  let pool: pg.Pool;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
    await resetDb(pool, { migrate: false });
  });
  afterAll(async () => {
    await pool.end();
  });

  it('SPM-8 : seule 054 après 053, données conservées, contraintes et clés', async () => {
    const jusqua = (n: number): string => {
      const d = mkdtempSync(join(tmpdir(), `ps-migrations-${n}-`));
      for (const f of readdirSync(MIGRATIONS_DIR).filter((x) => Number(x.slice(0, 3)) <= n)) {
        copyFileSync(join(MIGRATIONS_DIR, f), join(d, f));
      }
      return d;
    };
    expect((await migrate(pool, jusqua(53))).applied.at(-1)).toBe(53);
    const compte = await seedUser(pool, { email: 'chef@spm.test', role: 'chef_de_projet' });
    await pool.query(
      `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes)
       VALUES ($1, 'Ma vue', 'charge', 'projet', '{}')`,
      [compte],
    );
    const lireTout = async () => [
      (await pool.query('SELECT * FROM utilisateur')).rows,
      (await pool.query('SELECT * FROM modele_vue')).rows,
    ];
    const avant = await lireTout();
    expect((await migrate(pool, jusqua(54))).applied).toEqual([54]);
    expect(await lireTout()).toEqual(avant);

    const poser = (c: number, nom: string, definition: string) =>
      pool.query(
        'INSERT INTO vue_sur_mesure (compte, nom, definition) VALUES ($1, $2, $3::jsonb)',
        [c, nom, definition],
      );
    await poser(compte, 'Vue', '{}');
    await expect(poser(compte, 'VUE', '{}')).rejects.toMatchObject({ code: '23505' });
    await expect(poser(compte, 'Liste', '[]')).rejects.toMatchObject({ code: '23514' });
    await expect(poser(999999, 'Orpheline', '{}')).rejects.toMatchObject({ code: '23503' });
  });
});

describe('Routes /api/vues-sur-mesure (§12.8 point 9)', () => {
  const ctx = useTestApp();
  const creer = async (qui: Acteur, nom: string, definition: Corps = DEFINITION) => {
    const r = await appel(ctx, qui).post(URL, { nom, definition });
    expect(r.statusCode, r.body).toBe(201);
    return r.json() as { id: number; nom: string; definition: Corps };
  };

  it('SPM-9 : créer, lister, renommer, remplacer, supprimer ; propres au compte', async () => {
    const { admin, chef } = await comptes(ctx);
    expect((await appel(ctx, admin).get(URL)).json()).toEqual([]);
    const b = await creer(admin, '  beta  ');
    await creer(admin, 'Alpha', AUTRE);
    await creer(chef, 'beta');
    expect(Object.keys(b).sort()).toEqual(CLES);
    expect(b).toMatchObject({ nom: 'beta', definition: DEFINITION });
    const noms = async (qui: Acteur) =>
      ((await appel(ctx, qui).get(URL)).json() as { nom: string }[]).map((v) => v.nom);
    expect(await noms(admin)).toEqual(['Alpha', 'beta']);
    expect(await noms(chef)).toEqual(['beta']);

    const renommee = await appel(ctx, admin).patch(`${URL}/${b.id}`, { nom: 'Gamma' });
    expect(renommee.statusCode, renommee.body).toBe(200);
    expect(renommee.json()).toMatchObject({ id: b.id, nom: 'Gamma', definition: DEFINITION });
    const remplacee = await appel(ctx, admin).patch(`${URL}/${b.id}`, { definition: AUTRE });
    expect(remplacee.statusCode, remplacee.body).toBe(200);
    expect(remplacee.json()).toMatchObject({ id: b.id, nom: 'Gamma', definition: AUTRE });
    expect((await appel(ctx, admin).delete(`${URL}/${b.id}`)).statusCode).toBe(204);
    expect(await noms(admin)).toEqual(['Alpha']);
    expect(await noms(chef)).toEqual(['beta']);
  });

  it('SPM-10 : refus, base inchangée ; vues effacées avec l’utilisateur', async () => {
    const { admin, chef, ressource } = await comptes(ctx);
    const v = await creer(chef, 'Vue');
    const w = await creer(admin, 'Une');
    await creer(admin, 'Deux');
    const essais: [
      Acteur | undefined,
      'post' | 'patch' | 'delete',
      string,
      Corps,
      number,
      Corps,
    ][] = [
      [undefined, 'post', URL, { nom: 'x', definition: DEFINITION }, 401, NON_AUTH],
      [ressource, 'post', URL, { nom: 'x', definition: DEFINITION }, 403, INTERDIT],
      [ressource, 'patch', `${URL}/${v.id}`, { nom: 'x' }, 403, INTERDIT],
      [admin, 'post', URL, { nom: ' ', definition: DEFINITION }, 400, INVALIDE],
      [admin, 'post', URL, { nom: 'x'.repeat(81), definition: DEFINITION }, 400, INVALIDE],
      [admin, 'post', URL, { nom: 'x' }, 400, INVALIDE],
      [admin, 'post', URL, { nom: 'x', definition: { ...DEFINITION, a: 1 } }, 400, INVALIDE],
      [admin, 'post', URL, { nom: 'x', definition: { ...DEFINITION, lignes: [] } }, 400, INVALIDE],
      [admin, 'post', URL, { nom: 'x', definition: DEFINITION, compte: 1 }, 400, INVALIDE],
      [admin, 'patch', `${URL}/${w.id}`, {}, 400, INVALIDE],
      [admin, 'patch', `${URL}/${w.id}`, { nom: 'x', definition: DEFINITION }, 400, INVALIDE],
      [admin, 'patch', `${URL}/${v.id}`, { nom: 'x' }, 404, INTROUVABLE],
      [admin, 'patch', `${URL}/abc`, { nom: 'x' }, 404, INTROUVABLE],
      [admin, 'delete', `${URL}/${v.id}`, {}, 404, INTROUVABLE],
      [admin, 'delete', `${URL}/2147483648`, {}, 404, INTROUVABLE],
      [admin, 'post', URL, { nom: ' UNE ', definition: DEFINITION }, 422, NOM_EXISTANT],
      [admin, 'patch', `${URL}/${w.id}`, { nom: 'deux' }, 422, NOM_EXISTANT],
    ];
    for (const [qui, methode, url, corps, code, attendu] of essais) {
      const a = appel(ctx, qui);
      await refus(
        ctx,
        () => (methode === 'delete' ? a.delete(url) : a[methode](url, corps)),
        code,
        attendu,
        `${methode} ${url} ${JSON.stringify(corps).slice(0, 60)}`,
      );
    }
    await ctx.pool.query(
      `INSERT INTO vue_sur_mesure (compte, nom, definition)
       SELECT $1, 'M' || g, '{}'::jsonb FROM generate_series(1, 48) g`,
      [admin.id],
    );
    await refus(
      ctx,
      () => appel(ctx, admin).post(URL, { nom: 'De trop', definition: DEFINITION }),
      422,
      PLAFOND,
      'plafond',
    );
    expect((await appel(ctx, admin).delete(`/api/utilisateurs/${chef.id}`)).statusCode).toBe(204);
    const { rows } = await ctx.pool.query('SELECT 1 FROM vue_sur_mesure WHERE compte = $1', [
      chef.id,
    ]);
    expect(rows).toHaveLength(0);
  });
});

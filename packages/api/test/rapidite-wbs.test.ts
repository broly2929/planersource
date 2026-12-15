// Lot rapidite-1 (D-412 (2)) : VOL-1 à VOL-3. Le WBS et l'héritage de l'OTP de plusieurs projets se calculent en une
// fois, sur les seuls projets de la réponse ; résultats comparés à l'ancien calcul, projet par projet, à l'octet, sur
// le jeu de volumétrie et sur la démo.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { creerAdminDeDeveloppement } from '../src/auth/dev-admin.js';
import type { Db } from '../src/db/erreurs.js';
import { remplirDemo } from '../src/demo/remplir.js';
import { lireWbsProjets } from '../src/planning/arbre-wbs.js';
import { lirePlanning } from '../src/planning/elements.js';
import { lireOtpActivites, lireOtpActivitesProjets } from '../src/planning/otp.js';
import { lirePriorites } from '../src/planning/priorites.js';
import type { Acteur } from '../src/planning/projets.js';
import { resetDb, testConfig, testDbUrl } from './helpers.js';
import { remplirVolumetrie } from './jeu-volumetrie.js';
import { lirePrioritesAncien } from './reference-rapidite.js';

const DUREE = 120000;

/** Ancien calcul : `lirePlanning` projet par projet, rang dans l'ordre du planning. */
async function wbsAncien(db: Db, ids: number[]) {
  const resultat = new Map<number, { projet_id: number; wbs: string; ordre: number }>();
  for (const p of ids) {
    (await lirePlanning(db, p, false)).forEach((l, i) =>
      resultat.set(l.id, { projet_id: p, wbs: l.wbs, ordre: i }),
    );
  }
  return resultat;
}

async function otpAncien(db: Db, acteur: Acteur, ids: number[]) {
  const resultat = new Map<number, unknown>();
  for (const p of ids)
    for (const [id, h] of await lireOtpActivites(db, acteur, p)) resultat.set(id, h);
  return resultat;
}

const enTexte = (m: Map<number, unknown>) => JSON.stringify([...m].sort((a, b) => a[0] - b[0]));

async function acteurs(pool: pg.Pool): Promise<Acteur[]> {
  const { rows } = await pool.query<Acteur>(
    `SELECT DISTINCT ON (role) id, role FROM utilisateur
      WHERE role IN ('administrateur', 'chef_de_projet', 'leader_metier') ORDER BY role, id`,
  );
  return rows;
}

async function comparer(pool: pg.Pool) {
  const ids = (await pool.query<{ id: number }>('SELECT id FROM projet ORDER BY id')).rows.map(
    (r) => r.id,
  );
  expect(ids.length).toBeGreaterThan(0);
  // VOL-1 : WBS
  const nouveau = await lireWbsProjets(pool, ids);
  const ancien = await wbsAncien(pool, ids);
  expect(nouveau.size).toBe(ancien.size);
  expect(enTexte(nouveau)).toBe(enTexte(ancien));
  // sous-ensemble : seuls les projets demandés sont lus
  const deux = await lireWbsProjets(pool, ids.slice(0, 2));
  expect(enTexte(deux)).toBe(enTexte(await wbsAncien(pool, ids.slice(0, 2))));
  return ids;
}

async function comparerOtp(pool: pg.Pool, ids: number[]) {
  for (const a of await acteurs(pool)) {
    expect(enTexte(await lireOtpActivitesProjets(pool, a, ids)), a.role).toBe(
      enTexte(await otpAncien(pool, a, ids)),
    );
  }
}

async function comparerPriorites(pool: pg.Pool) {
  for (const a of await acteurs(pool)) {
    const nouveau = await lirePriorites(pool, a);
    const ancien = await lirePrioritesAncien(pool, a);
    expect(nouveau.tronque, a.role).toBeUndefined();
    // D-426 : `ressources` et `activite.chemin` n'existent pas dans l'ancien calcul ; les autres clés restent comparées à l'octet
    const anciennesCles = nouveau.lignes.map(({ ressources: _r, ...ligne }) => ({
      ...ligne,
      activite: { id: ligne.activite.id, wbs: ligne.activite.wbs, nom: ligne.activite.nom },
    }));
    expect(JSON.stringify(anciennesCles), a.role).toBe(JSON.stringify(ancien));
  }
}

describe('rapidite-1 : jeu de volumétrie (D-412 (1))', () => {
  let pool: pg.Pool;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
    await resetDb(pool);
    await remplirVolumetrie(pool);
    // un OTP sur des projets et des activités parentes, pour que l'héritage ait des sources
    await pool.query("UPDATE projet SET otp = 'OTP-' || code WHERE id % 7 = 0");
    await pool.query(
      `UPDATE activite SET otp = 'OTP-A' || id
        WHERE id IN (SELECT parent_id FROM element WHERE parent_id IS NOT NULL) AND id % 5 = 0`,
    );
  }, DUREE);
  afterAll(async () => {
    await pool.end();
  });

  it(
    'VOL-1 : WBS de tous les projets en une fois, identique au calcul projet par projet',
    async () => {
      const ids = await comparer(pool);
      expect(ids.length).toBe(200);
    },
    DUREE,
  );

  it(
    'VOL-2 : héritage de l’OTP de plusieurs projets, identique au calcul projet par projet',
    async () => {
      const ids = (await pool.query<{ id: number }>('SELECT id FROM projet ORDER BY id')).rows.map(
        (r) => r.id,
      );
      await comparerOtp(pool, ids);
    },
    DUREE,
  );

  it('VOL-3 : Priorités identiques à l’ancien calcul', async () => comparerPriorites(pool), DUREE);
});

describe('rapidite-1 : démo (D-412 (2))', () => {
  let pool: pg.Pool;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
    await resetDb(pool);
    const app = buildApp({ pool, config: testConfig(), aujourdhui: () => '2027-01-06' });
    await app.ready();
    await creerAdminDeDeveloppement(pool, { nodeEnv: 'development' }, { warn: () => undefined });
    await remplirDemo(app, { lundi: '2027-01-04' });
    await app.close();
    // priorités posées sur une activité sur trois de la démo
    await pool.query(`UPDATE activite SET priorite = 100 + (id % 4) * 200 WHERE id % 3 = 0`);
  }, DUREE);
  afterAll(async () => {
    await pool.end();
  });

  it(
    'VOL-1, VOL-2, VOL-3 sur la démo',
    async () => {
      const ids = await comparer(pool);
      await comparerOtp(pool, ids);
      await comparerPriorites(pool);
      expect((await lirePriorites(pool, (await acteurs(pool))[0]!)).lignes.length).toBeGreaterThan(
        0,
      );
    },
    DUREE,
  );
});

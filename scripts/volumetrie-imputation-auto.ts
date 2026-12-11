/**
 * Mesure de l'imputation automatique (lot imputation-auto, D-418 ; SPEC §4 point 35) sur le jeu de
 * `packages/api/test/jeu-volumetrie.ts` : base `<préfixe>_volumetrie_ia_test` créée à côté de la base de
 * `TEST_DATABASE_URL`, remplie, puis supprimée à la fin. Les 300 premières assignations (par identifiant) passent sur une
 * activité REGUL du 05/01/2026 au 31/12/2027, charge depuis le taux, taux 30 %. Date du jour : 15/03/2027.
 * Mesures : `PATCH /api/assignations/:id` (taux) sans la case, puis avec la case (rattrapage de l'assignation compris),
 * médiane et maximum de 10 appels après un échauffement ; rattrapage complet de la première exécution (tous les jours
 * manquants) ; rattrapage sans jour manquant, médiane et maximum de 10 exécutions.
 *
 * Lancement : `npm run avec-base-test -- npx tsx scripts/volumetrie-imputation-auto.ts` (refus si la base n'est pas
 * `_test`). Hors CI.
 */
import pg from 'pg';
import { exigerBaseTest } from './lib/garde-base-test.mjs';
import { buildApp } from '../packages/api/src/app.js';
import { migrate } from '../packages/api/src/db/migrate.js';
import { rattraper } from '../packages/api/src/planning/imputation-auto.js';
import { remplirVolumetrie } from '../packages/api/test/jeu-volumetrie.js';

const APPELS = 10;
const ASSIGNATIONS = 300;
const MOT_DE_PASSE = 'volumetrie-mot-de-passe';
const AUJOURDHUI = '2027-03-15';

const urlTest = exigerBaseTest(process.env);
const nom = `${new URL(urlTest).pathname.slice(1).replace(/_test$/, '')}_volumetrie_ia_test`;
if (!/^[a-z0-9_]+_test$/.test(nom)) throw new Error(`nom de base refusé : ${nom}`);
const url = new URL(urlTest);
url.pathname = `/${nom}`;

const maintenance = new pg.Client({ connectionString: urlTest });
await maintenance.connect();
await maintenance.query(`DROP DATABASE IF EXISTS ${nom} WITH (FORCE)`);
await maintenance.query(`CREATE DATABASE ${nom}`);
const pool = new pg.Pool({ connectionString: url.toString() });

const mediane = (d: number[]) => {
  const t = [...d].sort((a, b) => a - b);
  return { mediane: (t[APPELS / 2 - 1]! + t[APPELS / 2]!) / 2, max: t[APPELS - 1]! };
};
const ms = (x: number) => x.toFixed(1);

try {
  await migrate(pool);
  const jeu = await remplirVolumetrie(pool, { motDePasse: MOT_DE_PASSE });
  const { rows: cibles } = await pool.query<{ id: number; activite_id: number }>(
    `SELECT s.id, s.activite_id FROM assignation s
      WHERE NOT EXISTS (SELECT 1 FROM element e WHERE e.parent_id = s.activite_id)
      ORDER BY s.id LIMIT $1`,
    [ASSIGNATIONS],
  );
  const activites = [...new Set(cibles.map((c) => c.activite_id))];
  await pool.query(
    `UPDATE activite SET mode = 'REGUL', debut_valide = '2026-01-05', fin_valide = '2027-12-31', close = false
      WHERE id = ANY($1::int[])`,
    [activites],
  );
  await pool.query('UPDATE projet SET date_debut = LEAST(date_debut, $1::date)', ['2026-01-05']);
  await pool.query(
    'UPDATE assignation SET charge_depuis_taux = true, taux = 30 WHERE id = ANY($1::int[])',
    [cibles.map((c) => c.id)],
  );
  const app = buildApp({
    pool,
    config: {
      databaseUrl: url.toString(),
      port: 0,
      sessionSecret: 'secret-de-volumetrie-au-moins-32-caracteres',
      nodeEnv: 'development',
    },
    aujourdhui: () => AUJOURDHUI,
  });
  await app.ready();
  const r = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: jeu.admin.email, mot_de_passe: MOT_DE_PASSE },
  });
  const cookie = `session=${r.cookies.find((x) => x.name === 'session')!.value}`;
  const patch = async (id: number, corps: Record<string, unknown>) => {
    const t = performance.now();
    const res = await app.inject({
      method: 'PATCH',
      url: `/api/assignations/${id}`,
      headers: { cookie },
      payload: corps,
    });
    if (res.statusCode !== 200) throw new Error(`PATCH ${res.statusCode} ${res.body}`);
    return performance.now() - t;
  };
  const mesurePatch = async (id: number) => {
    await patch(id, { taux: 30 });
    const d: number[] = [];
    for (let i = 0; i < APPELS; i += 1) d.push(await patch(id, { taux: i % 2 === 0 ? 40 : 30 }));
    return mediane(d);
  };
  const premiere = cibles[0]!.id;
  const avant = await mesurePatch(premiere);
  await pool.query('UPDATE assignation SET imputation_auto = true WHERE id = ANY($1::int[])', [
    cibles.slice(1).map((c) => c.id),
  ]);
  const t0 = performance.now();
  await rattraper(pool, AUJOURDHUI);
  const complet = performance.now() - t0;
  const { rows: n } = await pool.query<{ n: string }>(
    'SELECT count(*)::text AS n FROM imputation WHERE automatique',
  );
  const sansManque: number[] = [];
  for (let i = 0; i < APPELS; i += 1) {
    const t = performance.now();
    await rattraper(pool, AUJOURDHUI);
    sansManque.push(performance.now() - t);
  }
  await patch(premiere, { imputation_auto: true });
  const apres = await mesurePatch(premiere);
  await app.close();
  const s = mediane(sansManque);
  console.log(`Assignations à imputation automatique : ${cibles.length}`);
  console.log(`Lignes automatiques écrites : ${n[0]!.n}`);
  console.log('| Mesure | Médiane (ms) | Max (ms) |');
  console.log('|---|---|---|');
  console.log(
    `| PATCH /api/assignations/:id sans la case | ${ms(avant.mediane)} | ${ms(avant.max)} |`,
  );
  console.log(`| Rattrapage complet (première exécution) | ${ms(complet)} | ${ms(complet)} |`);
  console.log(`| Rattrapage sans jour manquant | ${ms(s.mediane)} | ${ms(s.max)} |`);
  console.log(
    `| PATCH /api/assignations/:id avec la case | ${ms(apres.mediane)} | ${ms(apres.max)} |`,
  );
} finally {
  await pool.end();
  await maintenance.query(`DROP DATABASE IF EXISTS ${nom} WITH (FORCE)`);
  await maintenance.end();
}

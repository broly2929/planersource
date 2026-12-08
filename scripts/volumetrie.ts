/**
 * Mesure de volumétrie (lot rapidite-1, D-412) : crée une base `<préfixe>_volumetrie_test` à côté de la base de
 * `TEST_DATABASE_URL`, la remplit avec le jeu de `packages/api/test/jeu-volumetrie.ts`, puis mesure le temps de
 * réponse des routes (application en mémoire, `inject`, sans réseau) : un appel d'échauffement non compté, puis
 * 10 appels ; médiane et maximum en millisecondes. La base est supprimée à la fin.
 *
 * Lancement : `npm run avec-base-test -- npx tsx scripts/volumetrie.ts` (refus si la base n'est pas `_test`).
 * Options : `--garder` garde la base à la fin ; `--reprendre` mesure une base gardée sans la recréer.
 * Hors CI (docs/tests.md, « Volumétrie »).
 */
import { createHash } from 'node:crypto';
import pg from 'pg';
import { exigerBaseTest } from './lib/garde-base-test.mjs';
import { buildApp } from '../packages/api/src/app.js';
import { migrate } from '../packages/api/src/db/migrate.js';
import { relireVolumetrie, remplirVolumetrie } from '../packages/api/test/jeu-volumetrie.js';

const APPELS = 10;
const MOT_DE_PASSE = 'volumetrie-mot-de-passe';
const AUJOURDHUI = '2027-03-15';

const urlTest = exigerBaseTest(process.env);
const url = new URL(urlTest);
const base = url.pathname.slice(1);
const nomVolumetrie = `${base.replace(/_test$/, '')}_volumetrie_test`;
if (!/^[a-z0-9_]+_test$/.test(nomVolumetrie))
  throw new Error(`nom de base refusé : ${nomVolumetrie}`);
const urlVolumetrie = new URL(urlTest);
urlVolumetrie.pathname = `/${nomVolumetrie}`;

const garder = process.argv.includes('--garder') || process.argv.includes('--reprendre');
const reprendre = process.argv.includes('--reprendre');
const maintenance = new pg.Client({ connectionString: urlTest });
await maintenance.connect();
if (!reprendre) {
  await maintenance.query(`DROP DATABASE IF EXISTS ${nomVolumetrie} WITH (FORCE)`);
  await maintenance.query(`CREATE DATABASE ${nomVolumetrie}`);
}

const pool = new pg.Pool({ connectionString: urlVolumetrie.toString() });
let code = 0;
try {
  const t0 = performance.now();
  const jeu = reprendre
    ? await relireVolumetrie(pool)
    : (await migrate(pool), await remplirVolumetrie(pool, { motDePasse: MOT_DE_PASSE }));
  const comptes = (
    await pool.query<{ t: string; n: string }>(
      `SELECT 'projets' AS t, count(*)::text AS n FROM projet
       UNION ALL SELECT 'activites', count(*)::text FROM activite
       UNION ALL SELECT 'jalons', count(*)::text FROM jalon
       UNION ALL SELECT 'dependances', count(*)::text FROM dependance
       UNION ALL SELECT 'dependances entre projets', count(*)::text FROM dependance d
                  JOIN element e ON e.id = d.predecesseur_id WHERE e.projet_id <> d.projet_id
       UNION ALL SELECT 'ressources', count(*)::text FROM utilisateur WHERE role = 'ressource'
       UNION ALL SELECT 'assignations', count(*)::text FROM assignation
       UNION ALL SELECT 'travail planifié (lignes)', count(*)::text FROM travail_planifie
       UNION ALL SELECT 'mois couverts', count(DISTINCT date_trunc('month', jour))::text FROM travail_planifie`,
    )
  ).rows;
  console.log(`Jeu rempli en ${Math.round(performance.now() - t0)} ms`);
  for (const c of comptes) console.log(`  ${c.t} : ${c.n}`);

  const app = buildApp({
    pool,
    config: {
      databaseUrl: urlVolumetrie.toString(),
      port: 0,
      sessionSecret: 'secret-de-volumetrie-au-moins-32-caracteres',
      nodeEnv: 'development',
    },
    aujourdhui: () => AUJOURDHUI,
  });
  await app.ready();
  const connexion = async (email: string): Promise<string> => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email, mot_de_passe: MOT_DE_PASSE },
    });
    const c = r.cookies.find((x) => x.name === 'session');
    if (!c) throw new Error(`connexion refusée (${r.statusCode})`);
    return `session=${c.value}`;
  };
  const admin = await connexion(jeu.admin.email);
  const ressource = await connexion(jeu.ressource.email);

  interface Mesure {
    route: string;
    statut: number;
    mediane: number;
    max: number;
    /** Empreinte du corps de la dernière réponse (lectures) : identique avant et après le lot. */
    empreinte: string;
  }
  const mesures: Mesure[] = [];
  const mesurer = async (
    route: string,
    attendu: number,
    appel: (i: number) => Promise<{ statusCode: number; body: string }>,
    echauffement = true,
  ) => {
    if (echauffement) await appel(-1);
    const durees: number[] = [];
    let statut = attendu;
    let empreinte = '';
    for (let i = 0; i < APPELS; i += 1) {
      const t = performance.now();
      const r = await appel(i);
      durees.push(performance.now() - t);
      empreinte = createHash('sha256').update(r.body).digest('hex').slice(0, 12);
      if (r.statusCode !== attendu) {
        statut = r.statusCode;
        console.error(`${route} : statut ${r.statusCode}, corps ${r.body.slice(0, 200)}`);
      }
    }
    durees.sort((a, b) => a - b);
    const mediane = (durees[APPELS / 2 - 1]! + durees[APPELS / 2]!) / 2;
    mesures.push({ route, statut, mediane, max: durees[APPELS - 1]!, empreinte });
  };
  const get =
    (url: string, cookie = admin) =>
    () =>
      app.inject({ method: 'GET', url, headers: { cookie } });

  const p = jeu.projetMesure;
  await mesurer('GET /api/priorites', 200, get('/api/priorites'));
  await mesurer('GET /api/projets', 200, get('/api/projets'));
  await mesurer('GET /api/projets/:id/gantt', 200, get(`/api/projets/${p}/gantt`));
  await mesurer('GET /api/projets/:id/planning', 200, get(`/api/projets/${p}/planning`));
  await mesurer('GET /api/charge', 200, get('/api/charge?debut=2027-01'));
  await mesurer('GET /api/charge?mesures=oui', 200, get('/api/charge?debut=2027-01&mesures=oui'));
  await mesurer('GET /api/charge/couts', 200, get('/api/charge/couts?debut=2027-01'));
  await mesurer(
    'GET /api/pilotage/export',
    200,
    get('/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=ressource'),
  );
  await mesurer('GET /api/mes-taches', 200, get('/api/mes-taches', ressource));
  await mesurer(
    'GET /api/ressources/:id/planning',
    200,
    get(`/api/ressources/${jeu.ressource.id}/planning`),
  );
  await mesurer(
    'GET /api/feuilles',
    200,
    get(`/api/feuilles?semaine=2027-03-15&ressource_id=${jeu.ressource.id}`),
  );
  await mesurer(
    'GET /api/imputations/export',
    200,
    get('/api/imputations/export?du=2027-01-01&au=2027-03-31'),
  );

  // Écritures : chaque appel ajoute une dépendance différente (feuille du lot 1 vers une feuille des lots 3 et 4,
  // vers l'avant : aucun cycle) ; le déplacement fait passer une feuille du rang 2 au rang 5 de son lot, puis revient.
  const f = jeu.feuillesMesure;
  await mesurer('POST /api/projets/:id/dependances', 201, (i) =>
    app.inject({
      method: 'POST',
      url: `/api/projets/${p}/dependances`,
      headers: { cookie: admin },
      payload: { predecesseur_id: f[(i + 1) % 8]!, successeur_id: f[16 + i + 1]! },
    }),
  );
  await mesurer('POST /api/elements/:id/deplacer', 200, (i) =>
    app.inject({
      method: 'POST',
      url: `/api/elements/${f[4]!}/deplacer`,
      headers: { cookie: admin },
      payload: { rang: i % 2 === 0 ? 5 : 2 },
    }),
  );

  await app.close();
  console.log('');
  console.log(`| Route | Statut | Médiane (ms) | Max (ms) | Empreinte de la réponse |`);
  console.log(`|---|---|---|---|---|`);
  for (const m of mesures) {
    console.log(
      `| ${m.route} | ${m.statut} | ${m.mediane.toFixed(1)} | ${m.max.toFixed(1)} | ${m.empreinte} |`,
    );
    if (m.statut !== 201 && m.statut !== 200) code = 1;
  }
} finally {
  await pool.end();
  if (!garder) await maintenance.query(`DROP DATABASE IF EXISTS ${nomVolumetrie} WITH (FORCE)`);
  else console.log(`Base gardée : ${nomVolumetrie}`);
  await maintenance.end();
}
process.exit(code);

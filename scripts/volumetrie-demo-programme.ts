/**
 * Mesure de volumétrie du jeu « grand projet » (lot demo-programme, D-427) : crée une base
 * `<préfixe>_programme_test` à côté de la base de `TEST_DATABASE_URL`, la remplit avec `remplirDemoProgramme` en
 * taille complète (340 personnes, deux ans d'imputations) pour un jour J fixe, puis mesure le temps de réponse des
 * routes les plus exposées (application en mémoire, `inject`, sans réseau) : un appel d'échauffement non compté,
 * puis 10 appels ; médiane et maximum en millisecondes. Mesure seulement : aucune correction (D-427).
 *
 * Lancement : `npm run avec-base-test -- npx tsx scripts/volumetrie-demo-programme.ts` (refus si la base n'est pas
 * `_test`). Option : `--garder` garde la base à la fin. Hors CI (docs/tests.md, « Volumétrie »).
 */
import pg from 'pg';
import { exigerBaseTest } from './lib/garde-base-test.mjs';
import { buildApp } from '../packages/api/src/app.js';
import { creerAdminDeDeveloppement } from '../packages/api/src/auth/dev-admin.js';
import { migrate } from '../packages/api/src/db/migrate.js';
import { motDePasseDemo } from '../packages/api/src/demo/remplir.js';
import { moisPlus, remplirDemoProgramme } from '../packages/api/src/demo/remplir-programme.js';

const APPELS = 10;
const J = '2027-03-17';
const LUNDI_PRECEDENT = '2027-03-08';

const urlTest = exigerBaseTest(process.env);
const url = new URL(urlTest);
const base = url.pathname.slice(1);
const nomBase = `${base.replace(/_test$/, '')}_programme_test`;
if (!/^[a-z0-9_]+_test$/.test(nomBase)) throw new Error(`nom de base refusé : ${nomBase}`);
const urlBase = new URL(urlTest);
urlBase.pathname = `/${nomBase}`;
const garder = process.argv.includes('--garder');

const maintenance = new pg.Client({ connectionString: urlTest });
await maintenance.connect();
await maintenance.query(`DROP DATABASE IF EXISTS ${nomBase} WITH (FORCE)`);
await maintenance.query(`CREATE DATABASE ${nomBase}`);

const pool = new pg.Pool({ connectionString: urlBase.toString() });
let code = 0;
try {
  await migrate(pool);
  await creerAdminDeDeveloppement(pool, { nodeEnv: 'development' }, { warn: () => undefined });
  const app = buildApp({
    pool,
    config: {
      databaseUrl: urlBase.toString(),
      port: 0,
      sessionSecret: 'secret-de-volumetrie-au-moins-32-caracteres',
      nodeEnv: 'test',
    },
    aujourdhui: () => J,
  });
  await app.ready();
  const t0 = performance.now();
  const resume = await remplirDemoProgramme(app, pool, {
    jour: J,
    taille: 'complete',
    journal: (m) => console.log(`[${Math.round((performance.now() - t0) / 1000)} s] ${m}`),
  });
  console.log(`Jeu rempli en ${Math.round((performance.now() - t0) / 1000)} s`);
  const comptes = (
    await pool.query<{ t: string; n: string }>(
      `SELECT 'personnes' AS t, count(*)::text AS n FROM utilisateur WHERE login <> 'admin'
       UNION ALL SELECT 'équipes', count(*)::text FROM equipe
       UNION ALL SELECT 'activités', count(*)::text FROM activite
       UNION ALL SELECT 'jalons', count(*)::text FROM jalon
       UNION ALL SELECT 'dépendances', count(*)::text FROM dependance
       UNION ALL SELECT 'assignations', count(*)::text FROM assignation
       UNION ALL SELECT 'imputations (lignes)', count(*)::text FROM imputation
       UNION ALL SELECT 'jours imputés', round(sum(charge))::text FROM imputation
       UNION ALL SELECT 'feuilles de temps', count(*)::text FROM feuille_temps
       UNION ALL SELECT 'absences', count(*)::text FROM absence
       UNION ALL SELECT 'travail planifié (lignes)', count(*)::text FROM travail_planifie
       UNION ALL SELECT 'bilans', count(*)::text FROM arrete
       UNION ALL SELECT 'taille de la base', pg_size_pretty(pg_database_size(current_database()))`,
    )
  ).rows;
  for (const c of comptes) console.log(`  ${c.t} : ${c.n}`);

  const connexion = async (login: string): Promise<string> => {
    const r = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifiant: login, mot_de_passe: motDePasseDemo(login) },
    });
    const c = r.cookies.find((x) => x.name === 'session');
    if (!c) throw new Error(`connexion de ${login} refusée (${r.statusCode})`);
    return `session=${c.value}`;
  };
  const admin = await connexion('admin');
  const chefBl = await connexion(resume.comptes.chefsBl[0]!);
  const { rows: rs } = await pool.query<{ id: number; login: string }>(
    `SELECT u.id, u.login FROM utilisateur u JOIN equipe e ON e.id = u.equipe_id
      WHERE e.nom = 'Logiciel 1 · Groupe A' ORDER BY u.id LIMIT 1`,
  );
  const dev = rs[0]!;
  const ressource = await connexion(dev.login);
  const { rows: refs } = await pool.query<{ id: number }>(
    `SELECT id FROM reference WHERE projet_id = $1 AND nom = 'Initiale'`,
    [resume.projets.BL3],
  );
  const { rows: bilans } = await pool.query<{ id: number }>(
    'SELECT id FROM arrete ORDER BY date_arrete DESC LIMIT 1',
  );

  interface Mesure {
    route: string;
    statut: number;
    mediane: number;
    max: number;
    octets: number;
  }
  const mesures: Mesure[] = [];
  const mesurer = async (
    route: string,
    attendu: number,
    appel: () => Promise<{ statusCode: number; body: string }>,
  ) => {
    await appel();
    const durees: number[] = [];
    let statut = attendu;
    let octets = 0;
    for (let i = 0; i < APPELS; i += 1) {
      const t = performance.now();
      const r = await appel();
      durees.push(performance.now() - t);
      octets = Buffer.byteLength(r.body);
      if (r.statusCode !== attendu) {
        statut = r.statusCode;
        console.error(`${route} : statut ${r.statusCode}, corps ${r.body.slice(0, 200)}`);
      }
    }
    durees.sort((a, b) => a - b);
    const mediane = (durees[APPELS / 2 - 1]! + durees[APPELS / 2]!) / 2;
    mesures.push({ route, statut, mediane, max: durees[APPELS - 1]!, octets });
  };
  const get =
    (u: string, cookie = admin) =>
    () =>
      app.inject({ method: 'GET', url: u, headers: { cookie } });
  const post =
    (u: string, payload: Record<string, unknown>, cookie = admin) =>
    () =>
      app.inject({ method: 'POST', url: u, payload, headers: { cookie } });

  const debut24 = moisPlus(J, -24).slice(0, 7);
  const finMois = J.slice(0, 7);
  const debut12 = moisPlus(J, -11).slice(0, 7);
  await mesurer('GET /api/projets', 200, get('/api/projets'));
  await mesurer(
    'GET /api/projets/:id/gantt (HORIZON)',
    200,
    get(`/api/projets/${resume.projets.HORIZON}/gantt`),
  );
  await mesurer(
    'GET /api/projets/:id/gantt (BL4)',
    200,
    get(`/api/projets/${resume.projets.BL4}/gantt`),
  );
  await mesurer('GET /api/priorites', 200, get('/api/priorites'));
  await mesurer(
    'GET /api/charge 12 mois, mesures',
    200,
    get(`/api/charge?debut=${debut12}&mesures=oui`),
  );
  await mesurer(
    'GET /api/charge 24 mois, mesures',
    200,
    get(`/api/charge?debut=${debut24}&fin=${finMois}&mesures=oui`),
  );
  await mesurer(
    'GET /api/charge/couts 24 mois',
    200,
    get(`/api/charge/couts?debut=${debut24}&fin=${finMois}`),
  );
  await mesurer(
    'GET /api/pilotage/export 24 mois, par équipe',
    200,
    get(
      `/api/pilotage/export?debut=${debut24}&fin=${finMois}&affichage=charge&regroupement=equipe`,
    ),
  );
  await mesurer(
    'GET /api/arretes/:id (bilan)',
    200,
    get(`/api/arretes/${bilans[0]!.id}?debut=${debut12}`),
  );
  await mesurer(
    'GET /api/ecarts (BL3, Initiale)',
    200,
    get(`/api/ecarts?projet=${resume.projets.BL3}&reference=${refs[0]!.id}`),
  );
  await mesurer(
    'GET /api/validations (chef de BL)',
    200,
    get(`/api/validations?semaine=${LUNDI_PRECEDENT}`, chefBl),
  );
  await mesurer(
    'GET /api/validations (administrateur)',
    200,
    get(`/api/validations?semaine=${LUNDI_PRECEDENT}`),
  );
  await mesurer(
    'GET /api/feuilles (ressource)',
    200,
    get(`/api/feuilles?semaine=${LUNDI_PRECEDENT}`, ressource),
  );
  await mesurer('GET /api/absences/grille', 200, get(`/api/absences/grille?mois=${finMois}`));
  await mesurer('GET /api/mes-taches (ressource)', 200, get('/api/mes-taches', ressource));
  await mesurer('GET /api/ressources/:id/planning', 200, get(`/api/ressources/${dev.id}/planning`));
  await mesurer(
    'GET /api/imputations/export 12 mois (maximum : 366 jours)',
    200,
    get(`/api/imputations/export?du=${moisPlus(J, -12)}&au=${J}`),
  );
  await mesurer('POST /api/calcul (D0 = J)', 200, post('/api/calcul', { d0: J }));
  let n = 0;
  await mesurer('POST /api/arretes', 201, () => {
    n += 1;
    return post('/api/arretes', { nom: `Mesure ${n}`, date_arrete: '2027-02-28' })();
  });

  await app.close();
  console.log('');
  console.log('| Route | Statut | Médiane (ms) | Max (ms) | Taille de la réponse (octets) |');
  console.log('|---|---|---|---|---|');
  for (const m of mesures) {
    console.log(
      `| ${m.route} | ${m.statut} | ${m.mediane.toFixed(1)} | ${m.max.toFixed(1)} | ${m.octets} |`,
    );
    if (m.statut !== 201 && m.statut !== 200) code = 1;
  }
} finally {
  await pool.end();
  if (!garder) await maintenance.query(`DROP DATABASE IF EXISTS ${nomBase} WITH (FORCE)`);
  else console.log(`Base gardée : ${nomBase}`);
  await maintenance.end();
}
process.exit(code);

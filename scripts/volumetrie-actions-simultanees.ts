/**
 * Mesure du lot actions-simultanees (D-420, point 8 du prompt) sur le jeu de `packages/api/test/jeu-volumetrie.ts` :
 * base `<préfixe>_volumetrie_as_test` créée à côté de la base de `TEST_DATABASE_URL`, remplie, puis supprimée à la fin.
 * Mesures (médiane et maximum de 10 appels après un échauffement, en millisecondes) :
 * - `POST /api/projets/:id/dependances` entre deux projets voisins de la chaîne (chaque dépendance créée est supprimée
 *   hors mesure) ;
 * - `PATCH /api/projets/:id` qui change le chef (deux chefs en alternance) ;
 * - `PATCH /api/projets/:id` qui déplace un sous-projet (deux parents en alternance) ;
 * - `PUT /api/projets/ordre` des racines ordinaires (ordre inversé en alternance).
 *
 * Lancement : `npm run avec-base-test -- npx tsx scripts/volumetrie-actions-simultanees.ts` (refus si la base n'est
 * pas `_test`). Hors CI.
 */
import pg from 'pg';
import { exigerBaseTest } from './lib/garde-base-test.mjs';
import { buildApp } from '../packages/api/src/app.js';
import { migrate } from '../packages/api/src/db/migrate.js';
import { remplirVolumetrie } from '../packages/api/test/jeu-volumetrie.js';

const APPELS = 10;
const MOT_DE_PASSE = 'volumetrie-mot-de-passe';

const urlTest = exigerBaseTest(process.env);
const nom = `${new URL(urlTest).pathname.slice(1).replace(/_test$/, '')}_volumetrie_as_test`;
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
  const app = buildApp({
    pool,
    config: {
      databaseUrl: url.toString(),
      port: 0,
      sessionSecret: 'secret-de-volumetrie-au-moins-32-caracteres',
      nodeEnv: 'development',
    },
  });
  await app.ready();
  const r = await app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email: jeu.admin.email, mot_de_passe: MOT_DE_PASSE },
  });
  const cookie = `session=${r.cookies.find((x) => x.name === 'session')!.value}`;
  const appel = async (
    method: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    adresse: string,
    corps?: unknown,
  ) => {
    const t = performance.now();
    const res = await app.inject({
      method,
      url: adresse,
      headers: { cookie },
      ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }),
    });
    const duree = performance.now() - t;
    if (res.statusCode >= 300)
      throw new Error(`${method} ${adresse} ${res.statusCode} ${res.body}`);
    return { duree, corps: res.body ? (JSON.parse(res.body) as { id?: number }) : {} };
  };
  const serie = async (une: (i: number) => Promise<number>) => {
    await une(-1);
    const d: number[] = [];
    for (let i = 0; i < APPELS; i += 1) d.push(await une(i));
    return mediane(d);
  };

  const feuilles = async (projet: number) =>
    (
      await pool.query<{ id: number }>(
        `SELECT e.id FROM element e WHERE e.projet_id = $1 AND e.type = 'activite'
            AND NOT EXISTS (SELECT 1 FROM element f WHERE f.parent_id = e.id)
          ORDER BY e.id`,
        [projet],
      )
    ).rows.map((x) => x.id);
  // Projets voisins de la chaîne (le jeu chaîne les projets dans l'ordre de création).
  const P = jeu.projets[60]!;
  const Q = jeu.projets[61]!;
  const fp = await feuilles(P);
  const fq = await feuilles(Q);
  const dependance = await serie(async (i) => {
    const k = i + 1;
    const { duree, corps } = await appel('POST', `/api/projets/${Q}/dependances`, {
      predecesseur_id: fp[k]!,
      successeur_id: fq[fq.length - 1 - k]!,
    });
    await appel('DELETE', `/api/dependances/${corps.id}`);
    return duree;
  });

  const { rows: chefs } = await pool.query<{ id: number }>(
    "SELECT id FROM utilisateur WHERE role = 'chef_de_projet' ORDER BY id LIMIT 2",
  );
  const cible = jeu.projets[10]!;
  const chef = await serie(
    async (i) =>
      (await appel('PATCH', `/api/projets/${cible}`, { chef_id: chefs[(i + 2) % 2]!.id })).duree,
  );

  const { rows: sous } = await pool.query<{ id: number; parent_id: number }>(
    'SELECT id, parent_id FROM projet WHERE parent_id IS NOT NULL ORDER BY id LIMIT 1',
  );
  const deplace = sous[0]!;
  const autreParent = jeu.projets[100]!;
  const deplacement = await serie(
    async (i) =>
      (
        await appel('PATCH', `/api/projets/${deplace.id}`, {
          parent_id: (i + 2) % 2 === 0 ? autreParent : deplace.parent_id,
        })
      ).duree,
  );

  const { rows: racines } = await pool.query<{ id: number }>(
    'SELECT id FROM projet WHERE parent_id IS NULL AND NOT est_modele ORDER BY rang',
  );
  const ids = racines.map((x) => x.id);
  const ordre = await serie(
    async (i) =>
      (
        await appel('PUT', '/api/projets/ordre', {
          parent_id: null,
          ids: (i + 2) % 2 === 0 ? [...ids].reverse() : ids,
        })
      ).duree,
  );
  await app.close();

  console.log(`Racines ordinaires réordonnées : ${ids.length}`);
  console.log('| Mesure | Médiane (ms) | Max (ms) |');
  console.log('|---|---|---|');
  console.log(
    `| POST /api/projets/:id/dependances (entre projets) | ${ms(dependance.mediane)} | ${ms(dependance.max)} |`,
  );
  console.log(`| PATCH /api/projets/:id (chef) | ${ms(chef.mediane)} | ${ms(chef.max)} |`);
  console.log(
    `| PATCH /api/projets/:id (déplacement) | ${ms(deplacement.mediane)} | ${ms(deplacement.max)} |`,
  );
  console.log(`| PUT /api/projets/ordre (racines) | ${ms(ordre.mediane)} | ${ms(ordre.max)} |`);
} finally {
  await pool.end();
  await maintenance.query(`DROP DATABASE IF EXISTS ${nom} WITH (FORCE)`);
  await maintenance.end();
}

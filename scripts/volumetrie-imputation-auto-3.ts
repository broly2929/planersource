/**
 * Mesure du lot imputation-auto-3 (D-421) sur le jeu de `packages/api/test/jeu-volumetrie.ts` : base
 * `<préfixe>_volumetrie_ia3_test` créée à côté de la base de `TEST_DATABASE_URL`, remplie, puis supprimée à la fin.
 * Un projet du jeu est mis en imputation automatique (toutes ses assignations : REGUL du 04/01 au 29/01/2027, taux 30 %,
 * date du jour du serveur 15/01/2027). Mesures (médiane et maximum de 10 appels après un échauffement, en ms) :
 * - `PATCH /api/projets/:id` de ce projet, `date_debut` en alternance (jours manquants effacés hors mesure : le
 *   rattrapage remplit) ;
 * - le même `PATCH`, sans jour manquant (état stable) ;
 * - `PATCH /api/activites/:id` d'une de ses activités, `debut_valide` en alternance (jours effacés hors mesure) ;
 * - `PATCH /api/projets/:id` d'un autre projet sans assignation automatique (le rattrapage ne trouve rien).
 *
 * Lancement : `npm run avec-base-test -- npx tsx scripts/volumetrie-imputation-auto-3.ts` (refus si la base n'est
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
const nom = `${new URL(urlTest).pathname.slice(1).replace(/_test$/, '')}_volumetrie_ia3_test`;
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
    aujourdhui: () => '2027-01-15',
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

  const P = jeu.projets[60]!;
  const autre = jeu.projets[61]!;
  await pool.query(
    `UPDATE activite SET mode = 'REGUL', debut_valide = '2027-01-04', fin_valide = '2027-01-29'
      WHERE id IN (SELECT activite_id FROM assignation WHERE projet_id = $1)`,
    [P],
  );
  await pool.query(
    `UPDATE assignation SET taux = 30, charge_depuis_taux = true, imputation_auto = true WHERE projet_id = $1`,
    [P],
  );
  await pool.query("UPDATE projet SET date_debut = '2027-01-01' WHERE id = $1", [P]);
  await pool.query(
    `INSERT INTO affectation_projet (projet_id, ressource_id, taux)
     SELECT DISTINCT projet_id, ressource_id, 100 FROM assignation WHERE projet_id = $1
     ON CONFLICT DO NOTHING`,
    [P],
  );
  const { rows: nb } = await pool.query<{ n: string }>(
    'SELECT count(*) n FROM assignation WHERE projet_id = $1 AND imputation_auto',
    [P],
  );
  const { rows: une } = await pool.query<{ activite_id: number }>(
    'SELECT activite_id FROM assignation WHERE projet_id = $1 ORDER BY id LIMIT 1',
    [P],
  );
  const effacer = () =>
    pool.query(
      `DELETE FROM imputation WHERE automatique AND assignation_id IN (SELECT id FROM assignation WHERE projet_id = $1)`,
      [P],
    );
  const alterne = (i: number, a: string, b: string) => ((i + 2) % 2 === 0 ? a : b);
  const projetRempli = await serie(async (i) => {
    await effacer();
    return (
      await appel('PATCH', `/api/projets/${P}`, {
        date_debut: alterne(i, '2027-01-02', '2027-01-01'),
      })
    ).duree;
  });
  const projetStable = await serie(
    async (i) =>
      (
        await appel('PATCH', `/api/projets/${P}`, {
          date_debut: alterne(i, '2027-01-02', '2027-01-01'),
        })
      ).duree,
  );
  const activite = await serie(async (i) => {
    await effacer();
    return (
      await appel('PATCH', `/api/activites/${une[0]!.activite_id}`, {
        debut_valide: alterne(i, '2027-01-04', '2027-01-05'),
      })
    ).duree;
  });
  const sans = await serie(
    async (i) =>
      (
        await appel('PATCH', `/api/projets/${autre}`, {
          date_debut: alterne(i, '2027-01-02', '2027-01-01'),
        })
      ).duree,
  );
  await app.close();

  console.log(`Assignations automatiques du projet mesuré : ${nb[0]!.n}`);
  console.log('| Mesure | Médiane (ms) | Max (ms) |');
  console.log('|---|---|---|');
  console.log(
    `| PATCH projet, date_debut, jours à remplir | ${ms(projetRempli.mediane)} | ${ms(projetRempli.max)} |`,
  );
  console.log(
    `| PATCH projet, date_debut, état stable | ${ms(projetStable.mediane)} | ${ms(projetStable.max)} |`,
  );
  console.log(
    `| PATCH activité, debut_valide, jours à remplir | ${ms(activite.mediane)} | ${ms(activite.max)} |`,
  );
  console.log(
    `| PATCH projet sans assignation automatique | ${ms(sans.mediane)} | ${ms(sans.max)} |`,
  );
} finally {
  await pool.end();
  await maintenance.query(`DROP DATABASE IF EXISTS ${nom} WITH (FORCE)`);
  await maintenance.end();
}

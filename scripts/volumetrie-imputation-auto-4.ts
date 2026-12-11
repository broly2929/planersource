/**
 * Mesure du lot imputation-auto-4 (D-423) sur le jeu de `packages/api/test/jeu-volumetrie.ts` : base
 * `<préfixe>_volumetrie_ia4_test` créée à côté de la base de `TEST_DATABASE_URL`, remplie, puis supprimée à la fin.
 * Date du jour du serveur : 15/01/2027. Mesures (médiane et maximum de 10 appels après un échauffement, en ms) :
 * - `PUT /api/feuilles` (administrateur pour la ressource du jeu, semaine du 11/01, une ligne, charge en alternance) ;
 * - `POST /api/calcul` (calcul global, D0 = 15/01).
 * Si la colonne `assignation.imputation_auto_mode` existe (code du lot), chaque ressource reçoit une assignation au
 * temps restant (activité REGUL du 04/01 au 29/01/2027, taux 100 %) dans un projet du jeu, et les deux mesures sont
 * refaites avec elles (« avec temps restant ») ; sinon seule la série « sans » est mesurée (code d'avant le lot).
 *
 * Lancement : `npm run avec-base-test -- npx tsx scripts/volumetrie-imputation-auto-4.ts` (refus si la base n'est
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
const nom = `${new URL(urlTest).pathname.slice(1).replace(/_test$/, '')}_volumetrie_ia4_test`;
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
  const appel = async (method: 'POST' | 'PUT', adresse: string, corps: unknown) => {
    const t = performance.now();
    const res = await app.inject({
      method,
      url: adresse,
      headers: { cookie },
      payload: corps as Record<string, unknown>,
    });
    const duree = performance.now() - t;
    if (res.statusCode >= 300)
      throw new Error(`${method} ${adresse} ${res.statusCode} ${res.body}`);
    return duree;
  };
  const serie = async (une: (i: number) => Promise<number>) => {
    await une(-1);
    const d: number[] = [];
    for (let i = 0; i < APPELS; i += 1) d.push(await une(i));
    return mediane(d);
  };
  const rid = jeu.ressource.id;
  // une assignation ordinaire de la ressource, ouverte, saisie dans la feuille mesurée
  const { rows: lignes } = await pool.query<{ id: number }>(
    `SELECT s.id FROM assignation s JOIN activite a ON a.id = s.activite_id
      WHERE s.ressource_id = $1 AND NOT a.close ORDER BY s.id LIMIT 1`,
    [rid],
  );
  const ligne = lignes[0]!.id;
  const feuille = (i: number) =>
    appel('PUT', `/api/feuilles?semaine=2027-01-11&ressource_id=${rid}`, {
      lignes: [
        {
          assignation_id: ligne,
          imputations: [{ jour: '2027-01-12', charge: i % 2 === 0 ? 0.4 : 0.3 }],
        },
      ],
    });
  const calcul = () => appel('POST', '/api/calcul', { d0: '2027-01-15' });

  const sansFeuille = await serie(feuille);
  const sansCalcul = await serie(calcul);

  const { rows: col } = await pool.query(
    `SELECT 1 FROM information_schema.columns WHERE table_name = 'assignation' AND column_name = 'imputation_auto_mode'`,
  );
  let avec: {
    feuille: ReturnType<typeof mediane>;
    calcul: ReturnType<typeof mediane>;
    n: number;
  } | null = null;
  if (col.length > 0) {
    // une activité REGUL « Core Team » par ressource, dans le projet mesuré, assignée au temps restant (API)
    const { rows: ressources } = await pool.query<{ id: number }>(
      'SELECT DISTINCT ressource_id AS id FROM assignation ORDER BY 1',
    );
    const p = jeu.projetMesure;
    await pool.query("UPDATE projet SET date_debut = '2027-01-01' WHERE id = $1", [p]);
    for (const res of ressources) {
      await pool.query(
        `INSERT INTO affectation_projet (projet_id, ressource_id, taux) VALUES ($1, $2, 100) ON CONFLICT DO NOTHING`,
        [p, res.id],
      );
      const a = await app.inject({
        method: 'POST',
        url: `/api/projets/${p}/activites`,
        headers: { cookie },
        payload: {
          nom: `Core ${res.id}`,
          mode: 'REGUL',
          debut_valide: '2027-01-04',
          fin_valide: '2027-01-29',
        },
      });
      if (a.statusCode !== 201) throw new Error(a.body);
      const s = await app.inject({
        method: 'POST',
        url: `/api/activites/${(a.json() as { id: number }).id}/assignations`,
        headers: { cookie },
        payload: {
          ressource_id: res.id,
          taux: 100,
          charge_assignee: 0,
          imputation_auto: true,
          imputation_auto_mode: 'reste',
        },
      });
      if (s.statusCode !== 201) throw new Error(s.body);
    }
    avec = { feuille: await serie(feuille), calcul: await serie(calcul), n: ressources.length };
  }
  await app.close();

  console.log('| Mesure | Médiane (ms) | Max (ms) |');
  console.log('|---|---|---|');
  console.log(
    `| PUT /api/feuilles, sans temps restant | ${ms(sansFeuille.mediane)} | ${ms(sansFeuille.max)} |`,
  );
  console.log(
    `| POST /api/calcul, sans temps restant | ${ms(sansCalcul.mediane)} | ${ms(sansCalcul.max)} |`,
  );
  if (avec) {
    console.log(
      `| PUT /api/feuilles, avec temps restant (${avec.n} ressources) | ${ms(avec.feuille.mediane)} | ${ms(avec.feuille.max)} |`,
    );
    console.log(
      `| POST /api/calcul, avec temps restant (${avec.n} ressources) | ${ms(avec.calcul.mediane)} | ${ms(avec.calcul.max)} |`,
    );
  } else console.log('Colonne imputation_auto_mode absente : série « avec » non mesurée.');
} finally {
  await pool.end();
  await maintenance.query(`DROP DATABASE IF EXISTS ${nom} WITH (FORCE)`);
  await maintenance.end();
}

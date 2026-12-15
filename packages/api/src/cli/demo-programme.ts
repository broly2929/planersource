import { creerAdminDeDeveloppement } from '../auth/dev-admin.js';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import {
  exigerBaseDemoProgramme,
  NOM_BASE_DEMO_PROGRAMME,
  urlBaseDemoProgramme,
} from '../demo/base.js';
import { messageDemoProgramme } from '../demo/message-programme.js';
import { remplirDemoProgramme } from '../demo/remplir-programme.js';
import { migrate } from '../db/migrate.js';
import { createPool } from '../db/pool.js';
import { chargerEnv } from '../env.js';
import { jourDuServeur } from '../jour.js';

chargerEnv();

const config = loadConfig();
const urlDemo = urlBaseDemoProgramme(config.databaseUrl);
try {
  exigerBaseDemoProgramme(urlDemo);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

// DROP et CREATE se font depuis la base de développement, qui n'est jamais modifiée.
const serveur = createPool(config.databaseUrl);
try {
  await serveur.query(`DROP DATABASE IF EXISTS ${NOM_BASE_DEMO_PROGRAMME} WITH (FORCE)`);
  await serveur.query(`CREATE DATABASE ${NOM_BASE_DEMO_PROGRAMME}`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
} finally {
  await serveur.end();
}

const pool = createPool(urlDemo);
// Jour J du lancement : l'horloge n'est lue qu'ici, le module de remplissage reçoit la date.
const jour = jourDuServeur();
let resume: Awaited<ReturnType<typeof remplirDemoProgramme>> | undefined;
try {
  await migrate(pool);
  // Compte d'amorce de D-071 (admin / admin), mot de passe d'amorce.
  await creerAdminDeDeveloppement(pool, { nodeEnv: 'development' }, { warn: () => undefined });
  const app = buildApp({
    pool,
    config: { ...config, databaseUrl: urlDemo },
    aujourdhui: () => jour,
  });
  await app.ready();
  const debut = performance.now();
  resume = await remplirDemoProgramme(app, pool, {
    jour,
    journal: (m) => console.log(`[${Math.round((performance.now() - debut) / 1000)} s] ${m}`),
  });
  await app.close();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}

if (!process.exitCode && resume) {
  console.log(messageDemoProgramme(jour, resume));
}

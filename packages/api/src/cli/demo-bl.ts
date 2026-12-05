import { creerAdminDeDeveloppement } from '../auth/dev-admin.js';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { exigerBaseDemoBl, NOM_BASE_DEMO_BL, urlBaseDemoBl } from '../demo/base.js';
import { messageDemoBl } from '../demo/message-bl.js';
import { remplirDemoBl } from '../demo/remplir-bl.js';
import { migrate } from '../db/migrate.js';
import { createPool } from '../db/pool.js';
import { chargerEnv } from '../env.js';

chargerEnv();

const config = loadConfig();
const urlDemo = urlBaseDemoBl(config.databaseUrl);
try {
  exigerBaseDemoBl(urlDemo);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
}

// DROP et CREATE se font depuis la base de développement, qui n'est jamais modifiée.
const serveur = createPool(config.databaseUrl);
try {
  await serveur.query(`DROP DATABASE IF EXISTS ${NOM_BASE_DEMO_BL} WITH (FORCE)`);
  await serveur.query(`CREATE DATABASE ${NOM_BASE_DEMO_BL}`);
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
} finally {
  await serveur.end();
}

const pool = createPool(urlDemo);
// Jour J du lancement : l'horloge n'est lue qu'ici, le module de remplissage reçoit la date.
const maintenant = new Date();
const jour = new Date(
  Date.UTC(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate()),
)
  .toISOString()
  .slice(0, 10);
let resume: Awaited<ReturnType<typeof remplirDemoBl>> | undefined;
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
  resume = await remplirDemoBl(app, { jour });
  await app.close();
} catch (err) {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await pool.end();
}

if (!process.exitCode && resume) {
  console.log(messageDemoBl(jour, resume));
}

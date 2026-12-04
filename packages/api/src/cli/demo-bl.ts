import { creerAdminDeDeveloppement } from '../auth/dev-admin.js';
import { buildApp } from '../app.js';
import { loadConfig } from '../config.js';
import { exigerBaseDemoBl, NOM_BASE_DEMO_BL, urlBaseDemoBl } from '../demo/base.js';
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
  console.log(`Base ${NOM_BASE_DEMO_BL} prête (jour J : ${jour}).

Comptes (mot de passe : admin pour admin, sinon <identifiant>-demonstration) :
  admin   administrateur
  chef1   chef de projet (BL1, BL3)
  chef2   chef de projet (BL2)
  leader  leader métier
  sys1 à sys3, log1 à log4, val1 à val3  ressources (équipes Système, Logiciel, Validation)

Projets : BL1, BL2, BL3
Arrêtés : ${resume.arretes.join(', ')}

Lancer : npm run dev:demo:bl
Adresse : http://localhost:5173`);
}

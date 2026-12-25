import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { creerAdminInitial } from './auth/dev-admin.js';
import { avertissementsConfiguration, loadConfig } from './config.js';
import { migrate } from './db/migrate.js';
import { createPool } from './db/pool.js';
import { jourDuServeur } from './jour.js';
import {
  demarrerImputationAuto,
  minutesImputationAuto,
  rattraperApres,
} from './planning/imputation-auto.js';
import { lireInstance } from './interco/client.js';
import { demarrerRelecture, relireInstances } from './interco/instances.js';
import { chargerEnv, ENV_RACINE } from './env.js';

chargerEnv(process.env.ENV_FILE ?? ENV_RACINE);

const config = loadConfig();
for (const message of avertissementsConfiguration(process.env))
  console.warn(`Avertissement : ${message}`);
const pool = createPool(config.databaseUrl);
await migrate(pool);
await creerAdminInitial(
  pool,
  {
    nodeEnv: process.env.NODE_ENV,
    devAdmin: process.env.DEV_ADMIN,
    initialAdmin: process.env.INITIAL_ADMIN,
  },
  console,
);
// Web compilé par `npm run build` (D-138 (1)) : servi s'il existe.
const dossierWeb = fileURLToPath(new URL('../../web/dist/', import.meta.url));
const app = buildApp({
  pool,
  config,
  ...(existsSync(`${dossierWeb}index.html`) ? { dossierWeb } : {}),
});
// Imputation automatique (D-418 point 35) : rattrapage au démarrage, puis toutes les IMPUTATION_AUTO_MINUTES minutes.
await demarrerImputationAuto({
  minutes: minutesImputationAuto(process.env),
  rattraper: async () => {
    await rattraperApres(pool, jourDuServeur(), {}, app.log);
  },
});
// Relecture de nuit des autres instances (SPEC §14 point 4) ; jamais pendant les tests de bout en bout.
if (config.nodeEnv !== 'test') {
  demarrerRelecture(
    () => relireInstances(pool, config.sessionSecret, new Date(), lireInstance),
    app.log,
  );
}
await app.listen({ port: config.port, host: '0.0.0.0' });

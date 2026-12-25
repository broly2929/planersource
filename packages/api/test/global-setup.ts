import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import {
  empreinte,
  nettoyerBasesWorker,
  preparerModele,
  prendreVerrouExecution,
} from '../../../scripts/lib/bases-worker.mjs';
import { exigerBaseTest } from '../../../scripts/lib/garde-base-test.mjs';
import { migrate, MIGRATE_FICHIER, MIGRATIONS_DIR } from '../src/db/migrate.js';

// Base par worker (D-196 (2), (4)) : modèle construit ou réutilisé selon l'empreinte des migrations,
// bases de worker supprimées au démarrage et à la fin.
export async function setup(): Promise<() => Promise<void>> {
  const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const maintenance = exigerBaseTest(process.env); // garde-fou avant toute connexion (D-193)
  // Une seule exécution à la fois sur cette base (D-345) : refus avant tout nettoyage.
  const libererExecution = await prendreVerrouExecution(maintenance);
  try {
    await nettoyerBasesWorker(maintenance);
    await preparerModele(maintenance, {
      empreinte: empreinte(MIGRATIONS_DIR, [MIGRATE_FICHIER]),
      migrer: async (url) => {
        const pool = new pg.Pool({ connectionString: url });
        try {
          await migrate(pool);
        } finally {
          await pool.end();
        }
      },
    });
  } catch (e) {
    await libererExecution();
    throw e;
  }
  // dossiers temporaires des tests réunis dans un seul, retiré à la fin (D-521) ; les workers héritent de TMPDIR
  const temporaire = mkdtempSync(join(tmpdir(), 'planersource-tests-'));
  const avant = process.env.TMPDIR;
  process.env.TMPDIR = temporaire;
  return async () => {
    if (avant === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = avant;
    rmSync(temporaire, { recursive: true, force: true });
    await nettoyerBasesWorker(maintenance);
    await libererExecution();
  };
}

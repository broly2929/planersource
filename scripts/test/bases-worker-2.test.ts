import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { exigerBaseTest } from '../lib/garde-base-test.mjs';
import { RACINE } from './outillage-helpers.js';

// Suite de D-196 (relecture, D-345) : empreinte du mécanisme de migration, URL de maintenance
// distincte de celle du worker, refus d'une seconde exécution sur la même base. Import dynamique :
// les tests échouent pour leur propre raison tant que le code n'existe pas.
const bw = () => import('../lib/bases-worker.mjs');

const envRacine = join(RACINE, '.env');
if (existsSync(envRacine)) process.loadEnvFile(envRacine);

describe('BPW-16 empreinte et fichier du mécanisme de migration', () => {
  it("le contenu d'un fichier supplémentaire change l'empreinte ; sans fichier, empreinte inchangée", async () => {
    const { empreinte } = await bw();
    const d = mkdtempSync(join(tmpdir(), 'bpw16-'));
    writeFileSync(join(d, '001_a.sql'), 'select 1;');
    const migrate = join(d, 'migrate.ts');
    writeFileSync(migrate, 'version 1');
    const seule = empreinte(d);
    const avec = empreinte(d, [migrate]);
    expect(avec).toMatch(/^[0-9a-f]{64}$/);
    expect(avec).not.toBe(seule);
    expect(empreinte(d, [migrate])).toBe(avec);
    writeFileSync(migrate, 'version 2');
    expect(empreinte(d, [migrate])).not.toBe(avec);
  });
});

describe('BPW-17 URL de maintenance distincte de celle du worker', () => {
  const A = 'postgres://u:p@localhost:5432/essai_a_test';
  const B = 'postgres://u:p@localhost:5432/essai_b_test';
  it('la variable de maintenance prime sur TEST_DATABASE_URL ; à défaut, TEST_DATABASE_URL ; hors règle : refus', async () => {
    const { urlMaintenance } = await bw();
    expect(urlMaintenance({ TEST_DATABASE_URL: A })).toBe(A);
    expect(urlMaintenance({ TEST_DATABASE_URL: B, TEST_DATABASE_MAINTENANCE_URL: A })).toBe(A);
    expect(() =>
      urlMaintenance({
        TEST_DATABASE_URL: A,
        TEST_DATABASE_MAINTENANCE_URL: 'postgres://u@h/prod',
      }),
    ).toThrow(/Garde-fou base de test/);
  });
});

describe('BPW-18 une seule exécution à la fois sur la même base de maintenance', () => {
  it('seconde prise refusée tant que la première est tenue ; reprise possible après libération', async () => {
    const { prendreVerrouExecution } = await bw();
    const maintenance = exigerBaseTest(process.env);
    const liberer = await prendreVerrouExecution(maintenance, { cle: 345_999 });
    try {
      await expect(prendreVerrouExecution(maintenance, { cle: 345_999 })).rejects.toThrow(
        /autre exécution/,
      );
    } finally {
      await liberer();
    }
    const encore = await prendreVerrouExecution(maintenance, { cle: 345_999 });
    await encore();
  });
});

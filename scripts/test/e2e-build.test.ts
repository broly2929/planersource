import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveConfig } from 'vite';
import { describe, expect, it } from 'vitest';
import { exigerBaseTest } from '../lib/garde-base-test.mjs';
import { RACINE } from './outillage-helpers.js';

// Les e2e tournent sur le build du front (D-333) : ENB-1 à ENB-3. `__CONTROLES__` porte le contrôle STRICT
// des dialogues : vrai en développement et dans le build des e2e, faux dans le build livré.
const WEB = join(RACINE, 'packages/web/vite.config.ts');
const PILE = join(RACINE, 'e2e/vite-pile.config.ts');

async function controles(configFile: string, commande: 'build' | 'serve') {
  const config = await resolveConfig(
    { configFile },
    commande,
    commande === 'build' ? 'production' : 'development',
  );
  return config.define?.__CONTROLES__;
}

describe('build des e2e (D-333)', () => {
  it('ENB-1 : build de production du web : __CONTROLES__ vaut false', async () => {
    expect(await controles(WEB, 'build')).toBe('false');
  });

  it('ENB-2 : développement (serve) du web : __CONTROLES__ vaut true', async () => {
    expect(await controles(WEB, 'serve')).toBe('true');
  });

  it('ENB-3 : configuration des piles e2e en build : __CONTROLES__ vaut true, sortie dans e2e/.piles/dist', async () => {
    expect(await controles(PILE, 'build')).toBe('true');
    const config = await resolveConfig({ configFile: PILE }, 'build', 'production');
    expect(config.build.outDir).toBe(join(RACINE, 'e2e/.piles/dist'));
  });
});

describe('build des e2e : React de production (D-333, D-348)', () => {
  it('ENB-6 : envBuildFront force NODE_ENV=production et garde les autres variables', async () => {
    const { envBuildFront } = await import('../lib/piles-e2e.mjs');
    const env = envBuildFront({ NODE_ENV: 'development', CI: '1', VITE_API_URL: 'x' });
    expect(env).toEqual({ NODE_ENV: 'production', CI: '1', VITE_API_URL: 'x' });
    expect(envBuildFront({}).NODE_ENV).toBe('production');
  });
});

describe('build des e2e : suppression à l’arrêt des piles (D-333 (9), D-334)', () => {
  const maintenance = () => exigerBaseTest(process.env);
  const nouveauBuild = () => {
    const d = mkdtempSync(join(tmpdir(), 'enb-'));
    const dist = join(d, 'dist');
    mkdirSync(join(dist, 'assets'), { recursive: true });
    writeFileSync(join(dist, 'assets', 'index.js'), '//');
    return { d, dist, registre: join(d, 'registre.json') };
  };

  it('ENB-4 : l’arrêt des piles par leur lanceur supprime le dossier du build (`dossiers`)', async () => {
    const { arreterPiles } = await import('../lib/piles-e2e.mjs');
    const { dist, registre } = nouveauBuild();
    await arreterPiles({
      registre,
      urlMaintenance: maintenance(),
      famille: 'essaienb',
      proprietaire: true,
      dossiers: [dist],
    });
    expect(existsSync(dist)).toBe(false);
  });

  it('ENB-5 : registre d’un autre lanceur : arrêt refusé, le dossier du build est gardé', async () => {
    const { arreterPiles } = await import('../lib/piles-e2e.mjs');
    const { dist, registre } = nouveauBuild();
    writeFileSync(
      registre,
      JSON.stringify({ lanceur: { pid: process.pid + 1, debut: null }, processus: [] }),
    );
    const resultat = await arreterPiles({
      registre,
      urlMaintenance: maintenance(),
      famille: 'essaienb',
      proprietaire: true,
      dossiers: [dist],
    });
    expect(resultat).toEqual({ arretes: [], bases: [] });
    expect(existsSync(join(dist, 'assets', 'index.js'))).toBe(true);
    expect(existsSync(registre)).toBe(true);
  });
});

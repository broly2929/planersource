import { spawn } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { RACINE } from './outillage-helpers.js';

// BKL-D19 (D-406) : un arrêt par signal de la suite complète nettoie ses dossiers de rapports et arrête ses
// enfants. Codes de sortie voulus par le porteur : 130 pour SIGINT, 143 pour SIGTERM.
const hote = join(RACINE, 'scripts', 'test', 'fixtures', 'arret-signal-hote.mjs');
const journal = join(RACINE, 'docs', 'journal-suites.jsonl');
const dossiers: string[] = [];
afterEach(() => {
  for (const d of dossiers.splice(0)) rmSync(d, { recursive: true, force: true });
});

const vivant = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

async function arreter(signal: 'SIGINT' | 'SIGTERM') {
  const p = spawn(process.execPath, [hote], { stdio: ['ignore', 'pipe', 'inherit'] });
  let sortie = '';
  const pret = new Promise<void>((ok, ko) => {
    p.stdout.on('data', (d) => {
      sortie += d;
      if (/enfant=\d+/.test(sortie)) ok();
    });
    p.on('exit', (c) => ko(new Error(`hôte terminé avant le signal (code ${c})`)));
  });
  await pret;
  const dossier = /dossier=(.+)/.exec(sortie)![1]!.trim();
  const enfant = Number(/enfant=(\d+)/.exec(sortie)![1]);
  dossiers.push(dossier);
  expect(existsSync(dossier), 'dossier créé avant le signal').toBe(true);
  const taille = existsSync(journal) ? (await import('node:fs')).statSync(journal).size : 0;
  p.removeAllListeners('exit');
  const code = await new Promise<number | null>((ok) => {
    p.on('exit', (c) => ok(c));
    p.kill(signal);
  });
  await new Promise((ok) => setTimeout(ok, 200));
  const tailleApres = existsSync(journal) ? (await import('node:fs')).statSync(journal).size : 0;
  return { code, dossier, enfant, taille, tailleApres };
}

describe('Arrêt par signal de la suite complète (BKL-D19)', () => {
  it('SUI-18 : SIGINT : enfant arrêté, dossier supprimé, code 130, journal inchangé', async () => {
    const r = await arreter('SIGINT');
    expect(r.code).toBe(130);
    expect(existsSync(r.dossier)).toBe(false);
    expect(vivant(r.enfant)).toBe(false);
    expect(r.tailleApres).toBe(r.taille);
  });

  it('SUI-19 : SIGTERM : enfant arrêté, dossier supprimé, code 143, journal inchangé', async () => {
    const r = await arreter('SIGTERM');
    expect(r.code).toBe(143);
    expect(existsSync(r.dossier)).toBe(false);
    expect(vivant(r.enfant)).toBe(false);
    expect(r.tailleApres).toBe(r.taille);
  });
});

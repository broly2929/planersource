// Lot securite-4 (D-407), SEC-92 : rotation des journaux Docker. DCK-1-r1 (service role, D-506).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { RACINE } from './outillage-helpers.js';

/** Bloc d'un service de docker-compose.yml : de « <nom>: » (indentation 2) au service suivant. */
function bloc(compose: string, nom: string): string {
  const m = new RegExp(`^  ${nom}:\\n((?:    .*\\n|\\s*\\n)+)`, 'm').exec(compose);
  if (!m) throw new Error(`service ${nom} absent`);
  return m[1]!;
}

describe('Rotation des journaux Docker (SEC-92, D-407 (0))', () => {
  it('DCK-1-r1 : db, role et app ont logging json-file, max-size 10m, max-file "3" ; installation.md décrit la règle', () => {
    const compose = readFileSync(join(RACINE, 'docker-compose.yml'), 'utf8');
    for (const service of ['db', 'role', 'app']) {
      const b = bloc(compose, service);
      expect(b, service).toMatch(/^ {4}logging:\n {6}driver: json-file\n {6}options:\n/m);
      expect(b, service).toMatch(/^ {8}max-size: '?10m'?$/m);
      expect(b, service).toMatch(/^ {8}max-file: ["']3["']$/m);
    }
    const services = [...compose.matchAll(/^ {2}([a-z]+):\n {4}(?:image|build):/gm)].map(
      (m) => m[1],
    );
    expect(services.sort()).toEqual(['app', 'db', 'role']);
    const install = readFileSync(join(RACINE, 'docs/installation.md'), 'utf8');
    expect(install).toMatch(/max-size/);
    expect(install).toMatch(/docker compose up -d/);
    expect(install).toMatch(/rotation/i);
  });
});

describe('Port publié sur la machine seule par défaut (SEC-115, D-413 (1))', () => {
  const lire = (f: string): string => readFileSync(join(RACINE, f), 'utf8');

  it('ADR-1 : port de app sur ${ADRESSE_PUBLICATION:-127.0.0.1}:${PORT:-8080}:8080 ; rien d’autre ne lit la variable', () => {
    const app = bloc(lire('docker-compose.yml'), 'app');
    expect(app).toMatch(
      /^ {4}ports:\n {6}- '\$\{ADRESSE_PUBLICATION:-127\.0\.0\.1\}:\$\{PORT:-8080\}:8080'$/m,
    );
    expect(app).toMatch(/^ {6}PORT: '8080'$/m);
    expect(bloc(lire('docker-compose.yml'), 'db')).not.toContain('ADRESSE_PUBLICATION');
    const lecteurs = execFileSync('git', ['grep', '-l', 'ADRESSE_PUBLICATION'], {
      cwd: RACINE,
      encoding: 'utf8',
    })
      .split('\n')
      .filter(Boolean)
      .filter((f) => !f.startsWith('docs/') && !f.endsWith('.test.ts'));
    expect(lecteurs.sort()).toEqual(['.env.production.example', 'docker-compose.yml']);
    for (const f of ['.env.example', '.env.production.example']) {
      expect(lire(f), f).not.toMatch(/^PORT=.*:/m);
    }
    expect(lire('.env.production.example')).toMatch(/^# ADRESSE_PUBLICATION=127\.0\.0\.1$/m);
  });

  it('ADR-2 : installation.md §4 et §6 : frontal ailleurs, sans frontal, mise à jour', () => {
    const doc = lire('docs/installation.md');
    const s4 = doc.slice(doc.indexOf('## 4.'), doc.indexOf('## 5.'));
    expect(s4).toContain('ADRESSE_PUBLICATION');
    expect(s4).toContain('0.0.0.0');
    expect(s4).toContain('TRUST_PROXY=0');
    expect(s4).not.toMatch(/`PORT=127\.0\.0\.1:/);
    const s6 = doc.slice(doc.indexOf('## 6.'), doc.indexOf('## 7.'));
    const notes = s6.slice(s6.indexOf('lot securite-6'));
    expect(notes).toContain('ADRESSE_PUBLICATION');
    expect(notes).toMatch(/n'est plus joignable depuis le réseau/);
    expect(notes).toContain('`PORT=8080`');
  });
});

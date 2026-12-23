// Lot compte-base-limite (D-506) : fichier d'accès à la base lu par l'application. CBL-1.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';

const dossier = mkdtempSync(join(tmpdir(), 'ps-acces-'));
afterAll(() => rmSync(dossier, { recursive: true, force: true }));

const MDP = `r0le'"\\$x;@:/#?% 'é`;
const env = (fichier?: string): NodeJS.ProcessEnv => ({
  DATABASE_URL: 'postgres://db:5432/planersource',
  SESSION_SECRET: 's'.repeat(32),
  ...(fichier === undefined ? {} : { DATABASE_ACCES_FICHIER: fichier }),
});
const ecrire = (nom: string, contenu: string): string => {
  const f = join(dossier, nom);
  writeFileSync(f, contenu);
  return f;
};

describe('Fichier d’accès à la base (D-506)', () => {
  it('CBL-1-r1 : compte et mot de passe du fichier ; sans variable, DATABASE_URL inchangé ; fichier absent ou incomplet refusé sans mot de passe', () => {
    const { databaseUrl } = loadConfig(env(ecrire('bon', `compte@limité\n${MDP}\n`)));
    const c = new pg.Client({ connectionString: databaseUrl });
    expect({
      user: c.user,
      password: c.password,
      host: c.host,
      port: c.port,
      database: c.database,
    }).toEqual({
      user: 'compte@limité',
      password: MDP,
      host: 'db',
      port: 5432,
      database: 'planersource',
    });
    for (const url of ['postgres://u:p%40@h:5432/b', 'postgres://db:5432/planersource'])
      expect(loadConfig({ ...env(), DATABASE_URL: url }).databaseUrl).toBe(url);
    // Compte déjà dans l'URL (serveur externe posé par docker-compose.override.yml) : il garde la priorité.
    const externe = 'postgres://u:p%40@h:5432/b';
    expect(loadConfig({ ...env(join(dossier, 'bon')), DATABASE_URL: externe }).databaseUrl).toBe(
      externe,
    );
    expect(() => loadConfig(env(join(dossier, 'absent')))).toThrow(/DATABASE_ACCES_FICHIER/);
    expect(() => loadConfig(env(ecrire('vide', '')))).toThrow(/DATABASE_ACCES_FICHIER/);
    expect(() => loadConfig(env(ecrire('sans-mdp', 'secret-seul\n')))).toThrow(
      /^(?!.*secret-seul).*DATABASE_ACCES_FICHIER/,
    );
  });
});

// Lot securite-5 (D-410 (4)), SEC-10 et SEC-95 : adresse du client derrière un frontal. PXY-1 à PXY-4.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp, type AppDeps } from '../src/app.js';
import { loadConfig, type Config } from '../src/config.js';
import { MOT_DE_PASSE, seedUser, testConfig, useTestApp } from './helpers.js';

const RACINE = resolve(import.meta.dirname, '../../..');
const lire = (f: string): string => readFileSync(resolve(RACINE, f), 'utf8');

describe('Adresse du client et TRUST_PROXY (SEC-10, SEC-95)', () => {
  const ctx = useTestApp();
  const apps: FastifyInstance[] = [];
  afterEach(async () => {
    for (const a of apps.splice(0)) await a.close();
  });
  async function monter(config: Config, extra: Partial<AppDeps> = {}): Promise<FastifyInstance> {
    const app = buildApp({ pool: ctx.pool, config, ...extra });
    apps.push(app);
    await app.ready();
    return app;
  }
  const tenter = (app: FastifyInstance, mdp: string, xff: string) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'x-forwarded-for': xff },
      payload: { identifiant: 'alice@pxy.test', mot_de_passe: mdp },
    });

  it('PXY-1 : trustProxy 1 : dernière adresse de X-Forwarded-For ; une adresse de gauche falsifiée ne contourne pas le limiteur', async () => {
    await seedUser(ctx.pool, { email: 'alice@pxy.test' });
    const app = await monter({ ...testConfig(), trustProxy: 1 } as unknown as Config);
    for (let i = 0; i < 5; i += 1) {
      expect((await tenter(app, 'faux', `10.0.0.${i}, 198.51.100.9`)).statusCode).toBe(401);
    }
    const bloque = await tenter(app, MOT_DE_PASSE, '10.0.0.99, 198.51.100.9');
    expect(bloque.statusCode).toBe(429);
    // Une autre adresse ajoutée par le frontal n'est pas bloquée.
    expect((await tenter(app, MOT_DE_PASSE, '10.0.0.1, 198.51.100.10')).statusCode).toBe(200);
  });

  it('PXY-2 : trustProxy absent ou 0 : X-Forwarded-For ignoré', async () => {
    await seedUser(ctx.pool, { email: 'alice@pxy.test' });
    for (const config of [testConfig(), { ...testConfig(), trustProxy: false }]) {
      const adresses: string[] = [];
      const limiteurConnexion = {
        verifier: (ip: string) => {
          adresses.push(ip);
          return { bloque: false, retryAfter: 0 };
        },
        echec: () => undefined,
        succes: () => undefined,
        premierBlocage: () => false,
        taille: () => 0,
      };
      const app = await monter(config, { limiteurConnexion });
      await tenter(app, 'faux', '203.0.113.50');
      expect(adresses).toEqual(['127.0.0.1']);
    }
  });

  it('PXY-3 : loadConfig lit TRUST_PROXY : nombre de sauts, adresse ou réseau, sinon faux', () => {
    const base = { DATABASE_URL: 'postgres://x/y', SESSION_SECRET: 'secret' };
    const v = (env: Record<string, string>) => loadConfig({ ...base, ...env }).trustProxy;
    expect(v({ TRUST_PROXY: '1' })).toBe(1);
    expect(v({ TRUST_PROXY: '2' })).toBe(2);
    expect(v({ TRUST_PROXY: '0' })).toBe(false);
    expect(v({})).toBe(false);
    expect(v({ TRUST_PROXY: '' })).toBe(false);
    expect(v({ TRUST_PROXY: 'oui' })).toBe(false);
    expect(v({ TRUST_PROXY: 'true' })).toBe(false);
    expect(v({ TRUST_PROXY: '172.18.0.1' })).toBe('172.18.0.1');
    expect(v({ TRUST_PROXY: '10.0.0.0/8' })).toBe('10.0.0.0/8');
  });

  it('PXY-4 : défaut 1 dans docker-compose.yml et les .env d’exemple ; documentation', () => {
    expect(lire('docker-compose.yml')).toMatch(/TRUST_PROXY: \$\{TRUST_PROXY:-1\}/);
    expect(lire('.env.example')).toMatch(/^TRUST_PROXY=1$/m);
    expect(lire('.env.production.example')).toMatch(/^TRUST_PROXY=1$/m);
    const doc = lire('docs/installation.md');
    expect(doc).toContain('TRUST_PROXY=0');
    for (const h of ['Host', 'X-Forwarded-Proto', 'X-Forwarded-For']) expect(doc).toContain(h);
    expect(doc).toContain('nginx');
  });
});

// Lot securite-5 (D-410 (3)), SEC-9 : contrôle de l'origine des requêtes d'écriture. ORI-1 à ORI-4.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { login, MOT_DE_PASSE, releve, seedUser, testConfig, useTestApp } from './helpers.js';

describe('Contrôle de l’origine (SEC-9)', () => {
  const ctx = useTestApp();
  const apps: FastifyInstance[] = [];
  afterEach(async () => {
    for (const a of apps.splice(0)) await a.close();
  });

  async function session(app: FastifyInstance = ctx.app): Promise<string> {
    await seedUser(ctx.pool, { email: 'adm@ori.test', role: 'administrateur' });
    return (await login(app, 'adm@ori.test')).cookie!;
  }
  const ecrire = (
    app: FastifyInstance,
    methode: 'POST' | 'PATCH' | 'PUT' | 'DELETE',
    cookie: string,
    entetes: Record<string, string>,
  ) =>
    app.inject({
      method: methode,
      url: methode === 'POST' ? '/api/projets' : '/api/projets/1',
      headers: { cookie, ...entetes },
      ...(methode === 'DELETE'
        ? {}
        : { payload: { code: 'ORI', nom: 'Origine', date_debut: '2027-01-04' } }),
    });
  const tables = async () => [...(await releve(ctx, 'projet')), ...(await releve(ctx, 'session'))];

  it('ORI-1 : cross-site et same-site refusés (403) sur toute méthode d’écriture, base inchangée', async () => {
    const cookie = await session();
    const avant = await tables();
    for (const site of ['cross-site', 'same-site']) {
      for (const m of ['POST', 'PATCH', 'PUT', 'DELETE'] as const) {
        const res = await ecrire(ctx.app, m, cookie, { 'sec-fetch-site': site });
        expect(res.statusCode, `${m} ${site}`).toBe(403);
      }
      const logout = await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/logout',
        headers: { cookie, 'sec-fetch-site': site },
      });
      expect(logout.statusCode, `logout ${site}`).toBe(403);
    }
    expect(await tables()).toEqual(avant);
  });

  it('ORI-2 : same-origin, none, aucun en-tête acceptés ; méthode sûre acceptée même en cross-site', async () => {
    const cookie = await session();
    for (const entetes of [{ 'sec-fetch-site': 'same-origin' }, { 'sec-fetch-site': 'none' }, {}]) {
      const res = await ecrire(ctx.app, 'POST', cookie, entetes);
      expect(res.statusCode, JSON.stringify(entetes)).toBe(201);
      await ctx.pool.query('DELETE FROM projet');
    }
    const lecture = await ctx.app.inject({
      method: 'GET',
      url: '/api/projets',
      headers: { cookie, 'sec-fetch-site': 'cross-site' },
    });
    expect(lecture.statusCode).toBe(200);
  });

  it('ORI-3 : Origin sans Sec-Fetch-Site : différent de l’hôte refusé, égal accepté, null refusé', async () => {
    const cookie = await session();
    const avant = await tables();
    for (const origin of ['http://evil.example', 'http://localhost:8081', 'null']) {
      const res = await ecrire(ctx.app, 'POST', cookie, {
        host: 'localhost:8080',
        origin,
      });
      expect(res.statusCode, origin).toBe(403);
    }
    expect(await tables()).toEqual(avant);
    const ok = await ecrire(ctx.app, 'POST', cookie, {
      host: 'localhost:8080',
      origin: 'http://localhost:8080',
    });
    expect(ok.statusCode).toBe(201);
  });

  it('ORI-4-r1 : derrière un frontal qui transmet Host public (Host $http_host) : écriture et connexion acceptées', async () => {
    // Révision de ORI-4 (D-413 (0), SEC-117) : l'hôte est celui de `Host`, jamais de `X-Forwarded-Host`.
    const entetes = {
      host: 'planer.example.org',
      'x-forwarded-proto': 'https',
      'x-forwarded-for': '203.0.113.7',
      origin: 'https://planer.example.org',
    };
    const derriere = buildApp({
      pool: ctx.pool,
      config: { ...testConfig(), trustProxy: 1 } as unknown as Config,
    });
    apps.push(derriere);
    await derriere.ready();
    const cookie = await session(derriere);
    const ok = await ecrire(derriere, 'POST', cookie, entetes);
    expect(ok.statusCode).toBe(201);
    const connexion = await derriere.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: entetes,
      payload: { identifiant: 'adm@ori.test', mot_de_passe: MOT_DE_PASSE },
    });
    expect(connexion.statusCode).toBe(200);
  });

  it('HST-1 : Origin différent de Host, X-Forwarded-Host égal à Origin : 403 avec et sans trustProxy, base inchangée', async () => {
    const entetes = {
      host: 'interne:8080',
      'x-forwarded-host': 'evil.example',
      'x-forwarded-for': '203.0.113.7',
      origin: 'https://evil.example',
    };
    const derriere = buildApp({
      pool: ctx.pool,
      config: { ...testConfig(), trustProxy: 1 } as unknown as Config,
    });
    apps.push(derriere);
    await derriere.ready();
    const cookie = await session(derriere);
    const avant = await tables();
    for (const [nom, app] of [
      ['trustProxy 1', derriere],
      ['sans trustProxy', ctx.app],
    ] as const) {
      for (const m of ['POST', 'PATCH', 'PUT', 'DELETE'] as const) {
        const res = await ecrire(app, m, cookie, entetes);
        expect(res.statusCode, `${m} ${nom}`).toBe(403);
      }
    }
    expect(await tables()).toEqual(avant);
  });

  it('HST-2 : Origin égal à Host accepté, X-Forwarded-Host différent ignoré ; l’exemple nginx transmet Host $http_host', async () => {
    const derriere = buildApp({
      pool: ctx.pool,
      config: { ...testConfig(), trustProxy: 1 } as unknown as Config,
    });
    apps.push(derriere);
    await derriere.ready();
    const cookie = await session(derriere);
    const res = await ecrire(derriere, 'POST', cookie, {
      host: 'planer.example.org:8443',
      'x-forwarded-host': 'autre.example',
      origin: 'https://planer.example.org:8443',
    });
    expect(res.statusCode).toBe(201);
    const doc = readFileSync(resolve(import.meta.dirname, '../../../docs/installation.md'), 'utf8');
    expect(doc).toContain('proxy_set_header Host $http_host;');
  });
});

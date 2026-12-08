// Lot securite-5 (D-410 (6)), SEC-113 : blocage du limiteur de connexion, journal et base. BLQ-1, BLQ-2.
import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { Config } from '../src/config.js';
import { creerLimiteur } from '../src/auth/limiteur.js';
import { MOT_DE_PASSE, resetDb, seedUser, testConfig, testDbUrl } from './helpers.js';

describe('Blocage du limiteur de connexion : une requête et une ligne par fenêtre (SEC-113)', () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let t = 1_000_000;
  const lignes: string[] = [];
  const objets = () => lignes.map((l) => JSON.parse(l) as Record<string, unknown>);
  const blocages = () =>
    objets().filter((o) => o.evenement === 'connexion' && o.resultat === 'bloque');

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
  });
  beforeEach(async () => {
    await resetDb(pool);
    t = 1_000_000;
    lignes.length = 0;
    const flux = new Writable({
      write(m: Buffer, _e, fin) {
        lignes.push(...m.toString().split('\n').filter(Boolean));
        fin();
      },
    });
    app = buildApp({
      pool,
      config: { ...testConfig(), logLevel: 'info', trustProxy: 1 } as unknown as Config,
      fluxJournal: flux,
      limiteurConnexion: creerLimiteur(() => t),
    });
    await app.ready();
    await seedUser(pool, { email: 'alice@blq.test' });
  });
  afterEach(async () => {
    vi.restoreAllMocks();
    await app.close();
  });
  afterAll(async () => {
    await pool.end();
  });

  const tenter = (identifiant: string, ip: string, mdp = 'faux') =>
    app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { 'x-forwarded-for': ip },
      payload: { identifiant, mot_de_passe: mdp },
    });
  const requetesUtilisateur = (espion: { mock: { calls: unknown[][] } }) =>
    espion.mock.calls.filter((c) => /FROM utilisateur WHERE login/.test(String(c[0]))).length;

  it('BLQ-1 : 10 requêtes bloquées : 429 inchangé, au plus une requête en base, une seule ligne de journal', async () => {
    for (let i = 0; i < 5; i += 1)
      expect((await tenter('alice@blq.test', '198.51.100.1')).statusCode).toBe(401);
    lignes.length = 0;
    const espion = vi.spyOn(pool, 'query');
    for (let i = 0; i < 10; i += 1) {
      const r = await tenter('alice@blq.test', '198.51.100.1', MOT_DE_PASSE);
      expect(r.statusCode).toBe(429);
      expect(Number(r.headers['retry-after'])).toBeGreaterThan(0);
      expect(r.json()).toEqual({ erreur: 'Trop de tentatives' });
    }
    expect(requetesUtilisateur(espion)).toBeLessThanOrEqual(1);
    expect(blocages()).toHaveLength(1);
    expect(blocages()[0]).toMatchObject({ identifiant: 'alice@blq.test', ip: '198.51.100.1' });
  });

  it('BLQ-3 : un identifiant inconnu bloqué n’est jamais écrit', async () => {
    const secret = 'MotDePasseEgareDansLidentifiant-77';
    for (let i = 0; i < 5; i += 1) await tenter(secret, '198.51.100.2');
    lignes.length = 0;
    for (let i = 0; i < 4; i += 1)
      expect((await tenter(secret, '198.51.100.2')).statusCode).toBe(429);
    expect(lignes.join('\n')).not.toContain(secret);
    expect(blocages()).toHaveLength(1);
    expect(blocages()[0]).toMatchObject({ identifiant: 'identifiant inconnu' });
  });

  it('BLQ-2 : après la fenêtre, le blocage suivant est journalisé de nouveau ; une autre adresse a sa ligne', async () => {
    for (let i = 0; i < 5; i += 1) await tenter('alice@blq.test', '198.51.100.1');
    await tenter('alice@blq.test', '198.51.100.1');
    await tenter('alice@blq.test', '198.51.100.1');
    expect(blocages()).toHaveLength(1);
    for (let i = 0; i < 5; i += 1) await tenter('alice@blq.test', '198.51.100.3');
    await tenter('alice@blq.test', '198.51.100.3');
    expect(blocages()).toHaveLength(2);
    t += 15 * 60 * 1000 + 1;
    for (let i = 0; i < 5; i += 1) await tenter('alice@blq.test', '198.51.100.1');
    expect((await tenter('alice@blq.test', '198.51.100.1')).statusCode).toBe(429);
    await tenter('alice@blq.test', '198.51.100.1');
    expect(blocages()).toHaveLength(3);
  });
});

// Lot securite-4 (D-407), SEC-90 : identifiant de connexion borné et journal. LGI-1 à LGI-3.
import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { creerLimiteur } from '../src/auth/limiteur.js';
import { MOT_DE_PASSE, releve, resetDb, seedUser, testConfig, testDbUrl } from './helpers.js';

describe('Identifiant de connexion (SEC-90)', () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  const lignes: string[] = [];
  const objets = () => lignes.map((l) => JSON.parse(l) as Record<string, unknown>);
  const connexions = () => objets().filter((o) => o.evenement === 'connexion');
  const ctx = () => ({ pool, app });

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
  });
  beforeEach(async () => {
    await resetDb(pool);
    lignes.length = 0;
    const flux = new Writable({
      write(m: Buffer, _e, fin) {
        lignes.push(...m.toString().split('\n').filter(Boolean));
        fin();
      },
    });
    app = buildApp({ pool, config: { ...testConfig(), logLevel: 'info' }, fluxJournal: flux });
    await app.ready();
  });
  afterEach(async () => {
    await app.close();
  });
  afterAll(async () => {
    await pool.end();
  });

  const essayer = (identifiant: string, mot_de_passe = 'secret-tape-par-erreur-77') =>
    app.inject({ method: 'POST', url: '/api/auth/login', payload: { identifiant, mot_de_passe } });

  it('LGI-1 : identifiant de 255 caractères : 401, même corps qu’un identifiant inconnu, base inchangée', async () => {
    await seedUser(pool, { email: 'alice@lgi.test', role: 'administrateur' });
    const avant = [...(await releve(ctx(), 'utilisateur')), ...(await releve(ctx(), 'session'))];
    const inconnu = await essayer('inconnu@lgi.test');
    const long = await essayer('a'.repeat(255));
    const limite = await essayer('b'.repeat(254));
    expect(long.statusCode).toBe(401);
    expect(long.body).toBe(inconnu.body);
    expect(limite.statusCode).toBe(401);
    expect(long.headers['set-cookie']).toBeUndefined();
    const apres = [...(await releve(ctx(), 'utilisateur')), ...(await releve(ctx(), 'session'))];
    expect(apres).toEqual(avant);
  });

  it('LGI-2 : échec sur un identifiant sans compte : « identifiant inconnu », IP, résultat ; ni l’identifiant tapé ni le mot de passe', async () => {
    await seedUser(pool, { email: 'alice@lgi.test', role: 'administrateur' });
    const MDP = 'MotDePasseTapeDansLeChampIdentifiant-9';
    await essayer(MDP);
    await essayer('personne@lgi.test');
    await essayer('c'.repeat(300));
    const c = connexions();
    expect(c.map((o) => [o.identifiant, o.ip, o.resultat])).toEqual([
      ['identifiant inconnu', '127.0.0.1', 'echec'],
      ['identifiant inconnu', '127.0.0.1', 'echec'],
      ['identifiant inconnu', '127.0.0.1', 'echec'],
    ]);
    const tout = lignes.join('\n');
    for (const interdit of [MDP, 'personne@lgi.test', 'secret-tape-par-erreur-77', 'cccccccc'])
      expect(tout).not.toContain(interdit);
  });

  it('LGI-3 : compte connu au login de 100 caractères : identifiant écrit tronqué à 64 caractères (échec et succès)', async () => {
    const login = 'l'.repeat(100);
    await seedUser(pool, { email: 'long@lgi.test', role: 'ressource' });
    await pool.query("UPDATE utilisateur SET login = $1 WHERE email = 'long@lgi.test'", [login]);
    expect((await essayer(login)).statusCode).toBe(401);
    expect((await essayer(login, MOT_DE_PASSE)).statusCode).toBe(200);
    const c = connexions();
    expect(c.map((o) => [o.identifiant, o.resultat])).toEqual([
      ['l'.repeat(64), 'echec'],
      ['l'.repeat(64), 'succes'],
    ]);
    expect(lignes.join('\n')).not.toContain('secret-tape-par-erreur-77');
  });

  it('LGI-4 : blocage du limiteur, base indisponible pour la recherche de l’identifiant : 429, « identifiant inconnu » au journal', async () => {
    await app.close();
    lignes.length = 0;
    const flux = new Writable({
      write(m: Buffer, _e, fin) {
        lignes.push(...m.toString().split('\n').filter(Boolean));
        fin();
      },
    });
    app = buildApp({
      pool,
      config: { ...testConfig(), logLevel: 'info' },
      fluxJournal: flux,
      limiteurConnexion: creerLimiteur(() => 0),
    });
    await app.ready();
    await seedUser(pool, { email: 'alice@lgi.test', role: 'administrateur' });
    for (let i = 0; i < 5; i++) await essayer('alice@lgi.test');
    const origine = pool.query.bind(pool);
    const espion = vi
      .spyOn(pool, 'query')
      .mockImplementation(((...args: unknown[]) =>
        typeof args[0] === 'string' && args[0].startsWith('SELECT 1 FROM utilisateur')
          ? Promise.reject(new Error('base indisponible'))
          : (origine as (...a: unknown[]) => unknown)(...args)) as typeof pool.query);
    try {
      const r = await essayer('alice@lgi.test');
      expect(r.statusCode).toBe(429);
      expect(r.headers['retry-after']).toBeDefined();
    } finally {
      espion.mockRestore();
    }
    const dernier = connexions().at(-1)!;
    expect(dernier).toMatchObject({ identifiant: 'identifiant inconnu', resultat: 'bloque' });
  });
});

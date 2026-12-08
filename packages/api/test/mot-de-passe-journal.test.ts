// Lot securite-4 (D-407), SEC-91 : événements de mot de passe au journal. MDJ-1 à MDJ-3.
import { Writable } from 'node:stream';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import {
  login,
  releve,
  resetDb,
  seedUser,
  testConfig,
  testDbUrl,
  MOT_DE_PASSE,
} from './helpers.js';

const NOUVEAU = 'NouveauSecretJamaisAuJournal-318';
const FAUX = 'FauxActuelJamaisAuJournal-552';

describe('Événements de mot de passe au journal (SEC-91)', () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  const lignes: string[] = [];
  const objets = () => lignes.map((l) => JSON.parse(l) as Record<string, unknown>);
  const evenements = () => objets().filter((o) => o.evenement === 'changement_mot_de_passe');
  const ctx = () => ({ pool, app });
  let aliceId: number;
  let bobId: number;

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
    aliceId = await seedUser(pool, { email: 'alice@mdj.test', role: 'administrateur' });
    bobId = await seedUser(pool, { email: 'bob@mdj.test', role: 'ressource' });
  });
  afterEach(async () => {
    await app.close();
  });
  afterAll(async () => {
    await pool.end();
  });

  const changer = (cookie: string, actuel: string, nouveau: string) =>
    app.inject({
      method: 'POST',
      url: '/api/auth/mot-de-passe',
      headers: { cookie },
      payload: { actuel, nouveau },
    });
  const sansSecret = () => {
    const tout = lignes.join('\n');
    for (const s of [NOUVEAU, FAUX, MOT_DE_PASSE]) expect(tout).not.toContain(s);
  };

  it('MDJ-1 : changement réussi : ligne info (utilisateur, IP, résultat), aucune valeur de mot de passe', async () => {
    const { cookie } = await login(app, 'bob@mdj.test');
    lignes.length = 0;
    expect((await changer(cookie!, MOT_DE_PASSE, NOUVEAU)).statusCode).toBe(204);
    const e = evenements();
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({
      level: 30,
      utilisateur: bobId,
      ip: '127.0.0.1',
      resultat: 'succes',
    });
    sansSecret();
  });

  it('MDJ-2 : mot de passe actuel faux : 400, ligne warn (échec), hachage inchangé, aucune valeur de mot de passe', async () => {
    const { cookie } = await login(app, 'bob@mdj.test');
    lignes.length = 0;
    const avant = await releve(ctx(), 'utilisateur');
    expect((await changer(cookie!, FAUX, NOUVEAU)).statusCode).toBe(400);
    expect(await releve(ctx(), 'utilisateur')).toEqual(avant);
    const e = evenements();
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({
      level: 40,
      utilisateur: bobId,
      ip: '127.0.0.1',
      resultat: 'echec',
    });
    sansSecret();
  });

  it('MDJ-3 : réinitialisation par un administrateur : ligne info (auteur, compte visé) ; refus : aucune ligne, base inchangée', async () => {
    const { cookie } = await login(app, 'alice@mdj.test');
    const bob = await login(app, 'bob@mdj.test');
    lignes.length = 0;
    const patch = (c: string, id: number | string, payload: object) =>
      app.inject({
        method: 'PATCH',
        url: `/api/utilisateurs/${id}`,
        headers: { cookie: c },
        payload,
      });
    const avant = await releve(ctx(), 'utilisateur');
    expect((await patch(bob.cookie!, aliceId, { mot_de_passe: NOUVEAU })).statusCode).toBe(403);
    expect((await patch(cookie!, 999999, { mot_de_passe: NOUVEAU })).statusCode).toBe(404);
    expect((await patch(cookie!, bobId, { mot_de_passe: '' })).statusCode).toBe(400);
    expect(await releve(ctx(), 'utilisateur')).toEqual(avant);
    expect(evenements()).toHaveLength(0);
    expect((await patch(cookie!, bobId, { mot_de_passe: NOUVEAU })).statusCode).toBe(200);
    const e = evenements();
    expect(e).toHaveLength(1);
    expect(e[0]).toMatchObject({
      level: 30,
      auteur: aliceId,
      cible: bobId,
      ip: '127.0.0.1',
      resultat: 'reinitialisation',
    });
    sansSecret();
  });
});

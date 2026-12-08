// Lot securite-3 (D-371), SEC-6 : journal (Pino) et erreurs 500 génériques. JRN-1 à JRN-7 (JRN-5-r1) ; JRN-10 (D-372).
import { Writable } from 'node:stream';
import type { FastifyInstance, InjectOptions } from 'fastify';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { creerLimiteur } from '../src/auth/limiteur.js';
import { avertissementsConfiguration, loadConfig } from '../src/config.js';
import { login, resetDb, seedUser, testConfig, testDbUrl } from './helpers.js';

interface Capture {
  flux: Writable;
  lignes: string[];
  objets: () => Record<string, unknown>[];
}

function capture(): Capture {
  const lignes: string[] = [];
  const flux = new Writable({
    write(morceau: Buffer, _enc, fin) {
      lignes.push(...morceau.toString().split('\n').filter(Boolean));
      fin();
    },
  });
  return {
    flux,
    lignes,
    objets: () => lignes.map((l) => JSON.parse(l) as Record<string, unknown>),
  };
}

const MDP_SECRET = 'MotDePasseQuiNeDoitJamaisSortir-42';
const MESSAGE_PG = 'message-brut-postgresql-de-test';

describe('Journal et erreurs 500 (SEC-6, D-371)', () => {
  let pool: pg.Pool;
  let app: FastifyInstance;
  let journal: Capture;

  const construire = async (deps: Partial<Parameters<typeof buildApp>[0]> = {}) => {
    journal = capture();
    app = buildApp({
      pool,
      config: { ...testConfig(), logLevel: 'info' },
      fluxJournal: journal.flux,
      ...deps,
    } as Parameters<typeof buildApp>[0]);
    await app.ready();
  };

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: testDbUrl() });
  });
  beforeEach(async () => {
    await resetDb(pool);
    await seedUser(pool, { email: 'alice@example.test', role: 'administrateur' });
  });
  afterEach(async () => {
    await app?.close();
  });
  afterAll(async () => {
    await pool.end();
  });

  async function provoquer500() {
    await pool.query(
      `CREATE FUNCTION test_echec_session() RETURNS trigger AS $$
       BEGIN RAISE EXCEPTION '${MESSAGE_PG}'; END; $$ LANGUAGE plpgsql`,
    );
    await pool.query(
      `CREATE TRIGGER test_echec_session BEFORE INSERT ON session
         FOR EACH ROW EXECUTE FUNCTION test_echec_session()`,
    );
    return login(app, 'alice@example.test');
  }

  it('JRN-1 : 500 provoquée par une erreur PostgreSQL → corps exact { erreur: « Erreur interne » }, sans le message brut', async () => {
    await construire();
    await provoquer500();
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'alice@example.test', mot_de_passe: 'motdepasse-de-test' },
    });
    expect(res.statusCode).toBe(500);
    expect(res.body).toBe('{"erreur":"Erreur interne"}');
    expect(res.body).not.toContain(MESSAGE_PG);
  });

  it('JRN-2 : le journal capturé contient la 500 (niveau erreur, statut, URL, message et pile)', async () => {
    await construire();
    await provoquer500();
    const erreurs = journal.objets().filter((o) => o.level === 50);
    expect(erreurs).toHaveLength(1);
    const e = erreurs[0]!;
    const err = e.err as { message: string; stack: string };
    expect(err.message).toBe(MESSAGE_PG);
    expect(err.stack).toContain(MESSAGE_PG);
    expect((e.req as { url: string }).url).toBe('/api/auth/login');
    const fin = journal
      .objets()
      .find((o) => o.msg === 'request completed' && o.reqId === e.reqId) as
      { res: { statusCode: number } } | undefined;
    expect(fin?.res.statusCode).toBe(500);
  });

  it('JRN-3 : connexion échouée puis réussie journalisées (identifiant, IP, résultat), mot de passe jamais écrit', async () => {
    await construire();
    expect((await login(app, 'alice@example.test', MDP_SECRET)).status).toBe(401);
    expect((await login(app, 'alice@example.test')).status).toBe(200);
    const connexions = journal.objets().filter((o) => o.evenement === 'connexion');
    expect(connexions.map((o) => [o.identifiant, o.ip, o.resultat])).toEqual([
      ['alice@example.test', '127.0.0.1', 'echec'],
      ['alice@example.test', '127.0.0.1', 'succes'],
    ]);
    expect(connexions[0]!.level).toBe(40);
    expect(connexions[1]!.level).toBe(30);
    const tout = journal.lignes.join('\n');
    expect(tout).not.toContain(MDP_SECRET);
    expect(tout).not.toContain('motdepasse-de-test');
  });

  it('JRN-4 : blocage du limiteur (429) journalisé, sans le mot de passe', async () => {
    await construire({ limiteurConnexion: creerLimiteur(() => 0) });
    for (let i = 0; i < 5; i++) await login(app, 'alice@example.test', MDP_SECRET);
    expect((await login(app, 'alice@example.test', MDP_SECRET)).status).toBe(429);
    const bloques = journal
      .objets()
      .filter((o) => o.evenement === 'connexion' && o.resultat === 'bloque');
    expect(bloques).toHaveLength(1);
    expect(bloques[0]).toMatchObject({ identifiant: 'alice@example.test', ip: '127.0.0.1' });
    expect(bloques[0]!.level).toBe(40);
    expect(journal.lignes.join('\n')).not.toContain(MDP_SECRET);
  });

  it('JRN-5-r1 : en-têtes absents du journal, aucun cookie ni jeton nulle part ; champs de mot de passe d’un corps journalisé masqués (D-372)', async () => {
    await construire();
    const res = await app.inject({
      method: 'GET',
      url: '/api/version',
      headers: { cookie: 'session=jeton-secret-cookie', authorization: 'Bearer jeton-secret-auth' },
    });
    expect(res.statusCode).toBe(200);
    const entree = journal
      .objets()
      .find(
        (o) => o.msg === 'incoming request' && (o.req as { url: string }).url === '/api/version',
      ) as { req: Record<string, unknown> } | undefined;
    expect(entree).toBeDefined();
    expect(entree!.req.headers).toBeUndefined();
    app.log.info(
      { body: { mot_de_passe: 'a1', password: 'b2', ancien_mot_de_passe: 'c3' } },
      'corps',
    );
    const corps = journal.objets().find((o) => o.msg === 'corps') as {
      body: Record<string, string>;
    };
    expect(corps.body).toEqual({
      mot_de_passe: '[Redacted]',
      password: '[Redacted]',
      ancien_mot_de_passe: '[Redacted]',
    });
    const tout = journal.lignes.join('\n');
    for (const secret of [
      'jeton-secret-cookie',
      'jeton-secret-auth',
      'session=',
      'Bearer',
      '"a1"',
      '"b2"',
      '"c3"',
    ])
      expect(tout).not.toContain(secret);
  });

  it('JRN-6 : réponses 4xx inchangées octet pour octet sur un échantillon de routes', async () => {
    await construire();
    await pool.query('UPDATE utilisateur SET doit_changer_mot_de_passe = true');
    const s = await login(app, 'alice@example.test');
    const json = { 'content-type': 'application/json' };
    const cas: [InjectOptions, number, string][] = [
      [
        { method: 'GET', url: '/api/inconnue' },
        404,
        '{"message":"Route GET:/api/inconnue not found","error":"Not Found","statusCode":404}',
      ],
      [
        { method: 'POST', url: '/api/auth/login', headers: json, payload: '{' },
        400,
        '{"statusCode":400,"code":"FST_ERR_CTP_INVALID_JSON_BODY","error":"Bad Request","message":"Body is not valid JSON but content-type is set to \'application/json\'"}',
      ],
      [
        {
          method: 'POST',
          url: '/api/auth/login',
          headers: { 'content-type': 'text/plain' },
          payload: 'x',
        },
        401,
        '{"erreur":"Identifiants invalides"}',
      ],
      [
        { method: 'POST', url: '/api/auth/login', headers: json, payload: '' },
        400,
        '{"statusCode":400,"code":"FST_ERR_CTP_EMPTY_JSON_BODY","error":"Bad Request","message":"Body cannot be empty when content-type is set to \'application/json\'"}',
      ],
      [
        { method: 'POST', url: '/api/auth/login', headers: json, payload: 'x'.repeat(1048577) },
        413,
        '{"statusCode":413,"code":"FST_ERR_CTP_BODY_TOO_LARGE","error":"Payload Too Large","message":"Request body is too large"}',
      ],
      [
        {
          method: 'POST',
          url: '/api/auth/login',
          payload: { identifiant: 'zz', mot_de_passe: 'y' },
        },
        401,
        '{"erreur":"Identifiants invalides"}',
      ],
      [
        { method: 'GET', url: '/api/projets', headers: { cookie: s.cookie! } },
        403,
        '{"erreur":"Changement de mot de passe requis"}',
      ],
      [
        {
          method: 'POST',
          url: '/api/auth/mot-de-passe',
          headers: { cookie: s.cookie! },
          payload: { actuel: 1 },
        },
        400,
        '{"erreur":"Données invalides"}',
      ],
    ];
    for (const [requete, statut, corps] of cas) {
      const res = await app.inject(requete);
      expect([res.statusCode, res.headers['content-type'], res.body], String(requete.url)).toEqual([
        statut,
        'application/json; charset=utf-8',
        corps,
      ]);
    }
  });

  it('JRN-7 : LOG_LEVEL (info par défaut, valeur inconnue → info et avertissement) ; application de test silencieuse', async () => {
    const base = { DATABASE_URL: 'postgres://x/y', SESSION_SECRET: 's' };
    expect(loadConfig(base).logLevel).toBe('info');
    expect(loadConfig({ ...base, LOG_LEVEL: 'warn' }).logLevel).toBe('warn');
    expect(loadConfig({ ...base, LOG_LEVEL: 'bavard' }).logLevel).toBe('info');
    const messages = avertissementsConfiguration({ LOG_LEVEL: 'bavard' });
    expect(messages).toHaveLength(1);
    expect(messages[0]).toContain('LOG_LEVEL');
    expect(avertissementsConfiguration({ LOG_LEVEL: 'debug' })).toEqual([]);
    // Sans niveau dans la configuration (tests) : silencieux, même avec un flux fourni.
    journal = capture();
    app = buildApp({ pool, config: testConfig(), fluxJournal: journal.flux } as Parameters<
      typeof buildApp
    >[0]);
    await app.ready();
    await login(app, 'alice@example.test', MDP_SECRET);
    expect(journal.lignes).toEqual([]);
  });

  it('JRN-8-r3 : erreur PostgreSQL avec detail et where : ces champs absents du journal, message, pile et code gardés (SEC-89)', async () => {
    await construire();
    await pool.query(
      `CREATE FUNCTION test_echec_detail() RETURNS trigger AS $$
       BEGIN RAISE EXCEPTION 'violation de test' USING DETAIL = 'ligne-secrete-detail', ERRCODE = '23502'; END;
       $$ LANGUAGE plpgsql`,
    );
    await pool.query(
      `CREATE TRIGGER test_echec_detail BEFORE INSERT ON session
         FOR EACH ROW EXECUTE FUNCTION test_echec_detail()`,
    );
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'alice@example.test', mot_de_passe: 'motdepasse-de-test' },
    });
    expect(res.body).toBe('{"erreur":"Erreur interne"}');
    const e = journal.objets().find((o) => o.level === 50) as { err: Record<string, unknown> };
    expect(e.err).toMatchObject({ message: 'violation de test', code: '23502' });
    expect(e.err.stack).toContain('violation de test');
    expect(e.err).not.toHaveProperty('detail');
    expect(e.err).not.toHaveProperty('where');
    const tout = journal.lignes.join('\n');
    expect(tout).not.toContain('ligne-secrete-detail');
    expect(tout).not.toContain('test_echec_detail');
  });

  it('JRN-11 : erreur PostgreSQL levée par une instruction interne d’une fonction (internalQuery renseigné) : texte de l’instruction absent du journal, message, pile et code gardés (SEC-89, D-411)', async () => {
    await construire();
    await pool.query(
      `CREATE FUNCTION test_echec_interne() RETURNS trigger AS $$
       BEGIN EXECUTE 'SELEC instruction_secrete_interne'; RETURN NEW; END;
       $$ LANGUAGE plpgsql`,
    );
    await pool.query(
      `CREATE TRIGGER test_echec_interne BEFORE INSERT ON session
         FOR EACH ROW EXECUTE FUNCTION test_echec_interne()`,
    );
    // Preuve que le cas existe : PostgreSQL renseigne bien internalQuery pour cette fonction.
    const brute = await pool.query('INSERT INTO session DEFAULT VALUES').then(
      (): Record<string, unknown> => ({}),
      (e: unknown) => e as Record<string, unknown>,
    );
    expect(brute.internalQuery).toContain('instruction_secrete_interne');
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'alice@example.test', mot_de_passe: 'motdepasse-de-test' },
    });
    expect(res.body).toBe('{"erreur":"Erreur interne"}');
    const e = journal.objets().find((o) => o.level === 50) as { err: Record<string, unknown> };
    expect(e.err).toMatchObject({ code: '42601' });
    expect(e.err.stack).toContain('syntax error');
    expect(e.err).not.toHaveProperty('internalQuery');
    const tout = journal.lignes.join('\n');
    expect(tout).not.toContain('instruction_secrete_interne');
    expect(tout).not.toContain('internalQuery');
  });

  it('JRN-9-r1 : identifiant journalisé tronqué à 64 caractères (compte connu, échec et blocage) ; au-delà de 254 caractères ou sans compte : « identifiant inconnu » (SEC-90, D-407)', async () => {
    await construire({ limiteurConnexion: creerLimiteur(() => 0) });
    const connu = 'x'.repeat(100);
    await pool.query("UPDATE utilisateur SET login = $1 WHERE email = 'alice@example.test'", [
      connu,
    ]);
    for (let i = 0; i < 6; i++) await login(app, connu, MDP_SECRET);
    let connexions = journal.objets().filter((o) => o.evenement === 'connexion');
    expect(connexions.map((o) => o.resultat)).toEqual([
      'echec',
      'echec',
      'echec',
      'echec',
      'echec',
      'bloque',
    ]);
    for (const c of connexions) expect(c.identifiant).toBe('x'.repeat(64));
    journal.lignes.length = 0;
    const long = 'y'.repeat(5000);
    for (let i = 0; i < 6; i++) expect((await login(app, long, MDP_SECRET)).status).toBe(401);
    connexions = journal.objets().filter((o) => o.evenement === 'connexion');
    expect(connexions).toHaveLength(6);
    for (const c of connexions) expect(c.identifiant).toBe('identifiant inconnu');
    expect(journal.lignes.join('\n')).not.toContain('x'.repeat(65));
    expect(journal.lignes.join('\n')).not.toContain('yyyyyyyy');
    expect(journal.lignes.join('\n')).not.toContain(MDP_SECRET);
  });

  it('JRN-10 : ligne « incoming request » sans clé headers ; méthode, URL et IP gardées (D-372)', async () => {
    await construire();
    const res = await app.inject({
      method: 'GET',
      url: '/api/version',
      headers: { cookie: 'session=jeton-cookie-10', authorization: 'Bearer jeton-auth-10' },
    });
    expect(res.statusCode).toBe(200);
    const entree = journal
      .objets()
      .find(
        (o) => o.msg === 'incoming request' && (o.req as { url: string }).url === '/api/version',
      ) as { req: Record<string, unknown> } | undefined;
    expect(entree).toBeDefined();
    expect(Object.keys(entree!.req)).not.toContain('headers');
    expect(entree!.req).toMatchObject({
      method: 'GET',
      url: '/api/version',
      remoteAddress: '127.0.0.1',
    });
  });
});

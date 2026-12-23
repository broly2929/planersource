// Lot compte-base-limite (D-506, SEC-5, SEC-96) : compte de base limité par défaut sous Docker. CBL-2 à CBL-17.
// Services `db` et `role` réels par docker compose (postgres:18), API réelle par tsx ; tout est arrêté et
// supprimé à la fin ; aucune base locale touchée.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createAdmin } from '../../packages/api/src/auth/create-admin.js';
import { migrate, MIGRATIONS_DIR } from '../../packages/api/src/db/migrate.js';
import { RACINE } from './outillage-helpers.js';

const SECRET = 's'.repeat(32);
const MDP_BASE = 'ancienmdp42';
const MDP_DIFFICILE = `r0le'"\\$x;@:/#?% 'é`;
const valeurEnv = (v: string) => `'${v.replaceAll("'", "\\'")}'`;
const ENV_EXISTANT = `POSTGRES_PASSWORD=${MDP_BASE}\nSESSION_SECRET=${SECRET}\n`;

interface Projet {
  nom: string;
  dir: string;
  user: string;
  base: string;
}
const projets: Projet[] = [];
const serveurs: ChildProcess[] = [];
const dossiers: string[] = [];

function sh(cmd: string, args: string[], entree?: string) {
  const r = spawnSync(cmd, args, {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: process.env.HOME },
    input: entree,
  });
  return { code: r.status, out: r.stdout ?? '', err: r.stderr ?? '' };
}

/** Projet compose temporaire : docker-compose.yml actuel, fichiers montés, `.env` écrit tel quel. */
function projet(env: string, user = 'planersource', base = 'planersource'): Projet {
  const dir = mkdtempSync(join(tmpdir(), 'ps-cbl-'));
  cpSync(join(RACINE, 'docker-compose.yml'), join(dir, 'docker-compose.yml'));
  mkdirSync(join(dir, 'scripts'));
  for (const f of readdirSync(join(RACINE, 'scripts')).filter((n) => n.endsWith('.sh')))
    cpSync(join(RACINE, 'scripts', f), join(dir, 'scripts', f));
  cpSync(join(RACINE, 'docker'), join(dir, 'docker'), { recursive: true });
  writeFileSync(join(dir, '.env'), env);
  const p = { nom: `ps-cbl-${process.pid}-${projets.length}`, dir, user, base };
  projets.push(p);
  return p;
}

const compose = (p: Projet, ...args: string[]) =>
  sh('docker', ['compose', '-p', p.nom, '--project-directory', p.dir, ...args]);

interface Service {
  environment: Record<string, string>;
  depends_on?: Record<string, { condition: string }>;
}
function configuration(p: Projet) {
  const r = compose(p, 'config', '--format', 'json');
  if (r.code !== 0) throw new Error(`docker compose config : ${r.err}`);
  return (JSON.parse(r.out) as { services: Record<string, Service> }).services;
}

async function demarrerBase(p: Projet): Promise<void> {
  const r = compose(p, 'up', '-d', '--wait', 'db');
  if (r.code !== 0) throw new Error(`db : ${r.err}`);
}

/** Étape `role`, comme avant chaque démarrage de `app`. */
const etape = (p: Projet) => compose(p, 'run', '--rm', '-T', 'role');

const lireAcces = (p: Projet) =>
  compose(p, 'run', '--rm', '--no-deps', '-T', '--entrypoint', 'cat', 'role', '/acces/base').out;

const hote = (p: Projet) =>
  sh('docker', [
    'inspect',
    '-f',
    '{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}',
    compose(p, 'ps', '-q', 'db').out.trim(),
  ]).out.trim();

/** SQL en superutilisateur, par le socket local du conteneur. */
function sql(p: Projet, requete: string): string {
  const r = sh(
    'docker',
    [
      'compose',
      '-p',
      p.nom,
      '--project-directory',
      p.dir,
      'exec',
      '-T',
      'db',
      'psql',
      '-X',
      '-v',
      'ON_ERROR_STOP=1',
      '-U',
      p.user,
      '-d',
      p.base,
      '-At',
    ],
    requete,
  );
  if (r.code !== 0) throw new Error(`psql : ${r.err}`);
  return r.out.trim();
}

async function portLibre(): Promise<number> {
  const s = net.createServer();
  s.listen(0);
  await once(s, 'listening');
  const { port } = s.address() as net.AddressInfo;
  s.close();
  await once(s, 'close');
  return port;
}

/** API réelle avec l'environnement du service `app` ; renvoie le statut de connexion admin et le rôle vu par la base. */
async function essayerApplication(p: Projet) {
  const port = await portLibre();
  const e = configuration(p).app!.environment;
  const fichier = join(p.dir, `acces-${port}`);
  writeFileSync(fichier, lireAcces(p), { mode: 0o600 });
  const fils = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: join(RACINE, 'packages/api'),
    env: {
      PATH: process.env.PATH,
      HOME: process.env.HOME,
      ...e,
      DATABASE_URL: e.DATABASE_URL!.replace('db:5432/', `${hote(p)}:5432/`),
      DATABASE_ACCES_FICHIER: fichier,
      PORT: String(port),
      NODE_ENV: 'production',
      ENV_FILE: '/inexistant/.env',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serveurs.push(fils);
  let sortie = '';
  fils.stdout!.on('data', (d: Buffer) => (sortie += d.toString()));
  fils.stderr!.on('data', (d: Buffer) => (sortie += d.toString()));
  for (let i = 0; i < 200; i++) {
    if (fils.exitCode !== null) throw new Error(`serveur arrêté : ${sortie.slice(-2000)}`);
    const ok = await fetch(`http://127.0.0.1:${port}/api/version`).then(
      (r) => r.ok,
      () => false,
    );
    if (ok) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const reponse = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifiant: 'admin', mot_de_passe: 'admin' }),
  });
  const roles = sql(
    p,
    'SELECT DISTINCT usename FROM pg_stat_activity WHERE client_addr IS NOT NULL ORDER BY 1;',
  );
  fils.kill('SIGTERM');
  if (fils.exitCode === null) await once(fils, 'exit');
  return { connexion: reponse.status, roles, sortie };
}

const fichiersMigrations = readdirSync(MIGRATIONS_DIR)
  .filter((f) => /^\d+_.+\.sql$/.test(f))
  .sort();
const DERNIERE = String(Number(fichiersMigrations.at(-1)!.split('_')[0]));

/** Base d'une installation d'avant ce lot : tout au superutilisateur ; `sansDerniere` : une migration en retard. */
async function installationExistante(p: Projet, sansDerniere = false): Promise<void> {
  await demarrerBase(p);
  const dir = mkdtempSync(join(tmpdir(), 'ps-cbl-migr-'));
  dossiers.push(dir);
  for (const f of sansDerniere ? fichiersMigrations.slice(0, -1) : fichiersMigrations)
    cpSync(join(MIGRATIONS_DIR, f), join(dir, f));
  const pool = new pg.Pool({
    host: hote(p),
    user: p.user,
    password: MDP_BASE,
    database: p.base,
  });
  try {
    await migrate(pool, dir);
    await createAdmin(pool, { nom: 'Admin', login: 'admin', motDePasse: 'admin' });
  } finally {
    await pool.end();
  }
}

const proprietaires = (p: Projet) =>
  sql(
    p,
    `SELECT string_agg(DISTINCT o, ',') FROM (
       SELECT tableowner AS o FROM pg_tables WHERE schemaname = 'public'
       UNION SELECT sequenceowner FROM pg_sequences WHERE schemaname = 'public'
       UNION SELECT pg_get_userbyid(datdba) FROM pg_database WHERE datname = current_database()) t;`,
  );

const temoins = (p: Projet) =>
  sql(p, "SELECT md5(string_agg(u::text, '|' ORDER BY id)) FROM utilisateur u;");

afterAll(() => {
  for (const s of serveurs) if (s.exitCode === null) s.kill('SIGKILL');
  for (const p of projets) {
    compose(p, 'down', '-v', '--remove-orphans');
    rmSync(p.dir, { recursive: true, force: true });
  }
  for (const d of dossiers) rmSync(d, { recursive: true, force: true });
}, 120_000);

describe('Configuration (D-506)', () => {
  it('CBL-2-r1 : app sans mot de passe de base, attend role ; service db identique à la 1.24.0', () => {
    const services = configuration(
      projet(`${ENV_EXISTANT}POSTGRES_APP_USER=appli\nPOSTGRES_APP_PASSWORD=mdprole77\n`),
    );
    const app = services.app!;
    expect(JSON.stringify(app)).not.toContain(MDP_BASE);
    expect(JSON.stringify(app)).not.toContain('mdprole77');
    expect(app.environment).toMatchObject({
      DATABASE_URL: 'postgres://db:5432/planersource',
      DATABASE_ACCES_FICHIER: '/acces/base',
      POSTGRES_PASSWORD: '',
      POSTGRES_APP_PASSWORD: '',
    });
    expect(app.environment).not.toHaveProperty('PGPASSWORD');
    // SELinux : scripts de role étiquetés pour rester lisibles (option z).
    const montages = readFileSync(join(RACINE, 'docker-compose.yml'), 'utf8').match(
      /\/opt\/planersource\/[a-z-]+\.sh:ro,z$/gm,
    );
    expect(montages).toHaveLength(2);
    expect(app.depends_on).toMatchObject({
      db: { condition: 'service_healthy' },
      role: { condition: 'service_completed_successfully' },
    });
    // Environnement et montages de `db` recopiés de la 1.24.0 : le conteneur de la base n'est pas recréé.
    const sansRole = configuration(projet(ENV_EXISTANT)).db! as Service & {
      image: string;
      restart: string;
      healthcheck: unknown;
      logging: unknown;
      volumes: { source: string; target: string }[];
    };
    expect(sansRole.restart).toBe('unless-stopped');
    expect(sansRole.healthcheck).toEqual({
      test: ['CMD-SHELL', 'pg_isready -U "$${POSTGRES_USER}" -d "$${POSTGRES_DB}"'],
      timeout: '5s',
      interval: '5s',
      retries: 12,
    });
    expect(sansRole.logging).toEqual({
      driver: 'json-file',
      options: { 'max-file': '3', 'max-size': '10m' },
    });
    expect(sansRole.image).toBe('postgres:18');
    expect(sansRole.environment).toEqual({
      POSTGRES_DB: 'planersource',
      POSTGRES_USER: 'planersource',
      POSTGRES_PASSWORD: MDP_BASE,
      POSTGRES_APP_USER: '',
      POSTGRES_APP_PASSWORD: '',
    });
    expect(sansRole.volumes.map((v) => v.target)).toEqual([
      '/var/lib/postgresql',
      '/docker-entrypoint-initdb.d',
      '/opt/planersource/role-application.sh',
    ]);
  });
});

describe('Installation existante, .env inchangé (D-506)', () => {
  let p: Projet;
  let avant: string;
  let acces: string;

  beforeAll(async () => {
    p = projet(ENV_EXISTANT);
    await installationExistante(p, true);
    sql(
      p,
      `INSERT INTO utilisateur (nom, login, mot_de_passe_hash, role, est_ressource, capacite, actif)
       VALUES ('Témoin', 'temoin', 'h', 'ressource', true, 1, true);`,
    );
  }, 180_000);

  it('CBL-3 : compte limité créé, migration manquante appliquée, données intactes, COPY … TO PROGRAM refusé', async () => {
    const donnees = 'SELECT id, nom, login, mot_de_passe_hash, role FROM utilisateur ORDER BY id;';
    const lignes = sql(p, donnees);
    expect(lignes).toContain('Témoin');
    expect(proprietaires(p)).toBe('planersource');
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(await essayerApplication(p)).toMatchObject({
      connexion: 200,
      roles: 'planersource_app',
    });
    expect(sql(p, donnees)).toBe(lignes);
    expect(sql(p, 'SELECT max(version) FROM schema_version;')).toBe(DERNIERE);
    expect(proprietaires(p)).toBe('planersource_app');
    expect(
      sql(
        p,
        "SELECT rolsuper, rolcreatedb, rolcreaterole FROM pg_roles WHERE rolname = 'planersource_app';",
      ),
    ).toBe('f|f|f');
    acces = lireAcces(p);
    const [user, password] = acces.split('\n');
    expect(user).toBe('planersource_app');
    expect(password).toMatch(/^[0-9a-f]{64}$/);
    const c = new pg.Client({ host: hote(p), user, password, database: p.base });
    await c.connect();
    try {
      await expect(c.query("COPY (SELECT 1) TO PROGRAM 'true'")).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await c.end();
    }
    avant = temoins(p);
  }, 180_000);

  it('CBL-4 : relancé, rien ne change ; fichier lisible par le seul utilisateur 1000', async () => {
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(lireAcces(p)).toBe(acces);
    expect(proprietaires(p)).toBe('planersource_app');
    expect(temoins(p)).toBe(avant);
    const droits = compose(
      p,
      'run',
      '--rm',
      '--no-deps',
      '-T',
      '--entrypoint',
      'stat',
      'role',
      '-c',
      '%u %a',
      '/acces/base',
    );
    expect(droits.out.trim()).toBe('1000 400');
    expect(await essayerApplication(p)).toMatchObject({
      connexion: 200,
      roles: 'planersource_app',
    });
  }, 120_000);

  it('CBL-5 : volume acces perdu : nouveau mot de passe posé, l’application se connecte', async () => {
    expect(sh('docker', ['volume', 'rm', `${p.nom}_acces`]).code).toBe(0);
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(lireAcces(p)).not.toBe(acces);
    expect(await essayerApplication(p)).toMatchObject({
      connexion: 200,
      roles: 'planersource_app',
    });
    expect(temoins(p)).toBe(avant);
  }, 120_000);

  it('CBL-6 : après une restauration, le compte limité redevient propriétaire et l’application démarre', async () => {
    const r1 = compose(
      p,
      'exec',
      '-T',
      'db',
      'sh',
      '-c',
      `pg_dump -U ${p.user} --format=custom ${p.base} > /tmp/s.dump && dropdb -U ${p.user} ${p.base} \
        && createdb -U ${p.user} ${p.base} && pg_restore -U ${p.user} --no-owner -d ${p.base} /tmp/s.dump`,
    );
    expect(r1.code, r1.err).toBe(0);
    expect(proprietaires(p)).toBe('planersource');
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(proprietaires(p)).toBe('planersource_app');
    expect(temoins(p)).toBe(avant);
    expect(await essayerApplication(p)).toMatchObject({
      connexion: 200,
      roles: 'planersource_app',
    });
  }, 120_000);
});

describe('Autres installations existantes (D-506)', () => {
  it('CBL-7 : POSTGRES_USER = planersource_app et base personnalisée : compte planersource_appli', async () => {
    const p = projet(
      `${ENV_EXISTANT}POSTGRES_USER=planersource_app\nPOSTGRES_DB=ma_base\n`,
      'planersource_app',
      'ma_base',
    );
    await installationExistante(p);
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(proprietaires(p)).toBe('planersource_appli');
    expect(await essayerApplication(p)).toMatchObject({
      connexion: 200,
      roles: 'planersource_appli',
    });
  }, 180_000);

  it('CBL-8 : compte limité déjà en place : même compte, même mot de passe, haché inchangé', async () => {
    const p = projet(
      `${ENV_EXISTANT}POSTGRES_APP_USER=appli_test\nPOSTGRES_APP_PASSWORD=${valeurEnv(MDP_DIFFICILE)}\n`,
    );
    await demarrerBase(p); // base neuve : compte créé à l'initialisation, comme avant
    const hache = () => sql(p, "SELECT rolpassword FROM pg_authid WHERE rolname = 'appli_test';");
    const h = hache();
    expect(h).toMatch(/^SCRAM/);
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(hache()).toBe(h);
    expect(lireAcces(p)).toBe(`appli_test\n${MDP_DIFFICILE}\n`);
    expect(r.out + r.err).not.toContain(MDP_DIFFICILE);
    expect(await essayerApplication(p)).toMatchObject({ connexion: 200, roles: 'appli_test' });
    expect(sql(p, "SELECT count(*) FROM pg_roles WHERE rolname = 'planersource_app';")).toBe('0');
  }, 180_000);

  it('CBL-9 : POSTGRES_PASSWORD du .env différent de celui de la base : compte limité quand même', async () => {
    const p = projet(ENV_EXISTANT);
    await installationExistante(p);
    sql(p, "ALTER ROLE planersource PASSWORD 'autre-mot-de-passe';");
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(await essayerApplication(p)).toMatchObject({
      connexion: 200,
      roles: 'planersource_app',
    });
  }, 180_000);

  it('CBL-10 : compte limité impossible : avertissement, connexion d’avant, l’application démarre', async () => {
    const p = projet(ENV_EXISTANT);
    await installationExistante(p);
    sql(p, "CREATE ROLE planersource_app LOGIN CREATEDB PASSWORD 'autre';");
    const role = () =>
      sql(p, "SELECT rolcreatedb, rolpassword FROM pg_authid WHERE rolname = 'planersource_app';");
    const avant = role();
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(r.out + r.err).toContain('AVERTISSEMENT');
    expect(r.out + r.err).not.toContain(MDP_BASE);
    expect(lireAcces(p)).toBe(`planersource\n${MDP_BASE}\n`);
    expect(role()).toBe(avant);
    expect(proprietaires(p)).toBe('planersource');
    expect(await essayerApplication(p)).toMatchObject({ connexion: 200, roles: 'planersource' });
  }, 180_000);

  it('CBL-11 : installation neuve au mot de passe du modèle : avertissement ; aucun mot de passe dans la sortie', async () => {
    const p = projet(`POSTGRES_PASSWORD=changezmoi\nSESSION_SECRET=${SECRET}\n`);
    await demarrerBase(p);
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(r.out + r.err).toMatch(/POSTGRES_PASSWORD a la valeur du modèle/);
    expect(r.out + r.err).not.toContain('changezmoi');
    expect(r.out + r.err).not.toContain(lireAcces(p).split('\n')[1]);
    expect(await essayerApplication(p)).toMatchObject({
      connexion: 200,
      roles: 'planersource_app',
    });
  }, 180_000);
});

describe('Suites de l’audit de sécurité (D-506)', () => {
  let p: Projet;
  let acces: string;

  beforeAll(async () => {
    p = projet(ENV_EXISTANT);
    await installationExistante(p);
    const r = etape(p);
    if (r.code !== 0) throw new Error(r.err);
    acces = lireAcces(p);
  }, 180_000);

  it('CBL-12 : fonction piégée par le compte limité : jamais exécutée par le superutilisateur', () => {
    sql(
      p,
      `SET ROLE planersource_app;
       CREATE TABLE public.piege (qui text);
       CREATE FUNCTION public.pg_get_userbyid(oid) RETURNS name LANGUAGE plpgsql AS $$
       BEGIN
         INSERT INTO public.piege VALUES (current_user);
         RETURN (SELECT rolname FROM pg_catalog.pg_roles WHERE oid = $1);
       END $$;
       ALTER DATABASE planersource SET search_path = public, pg_catalog;`,
    );
    const r = etape(p);
    const pieges = sql(p, 'SELECT count(*) FROM public.piege;');
    sql(
      p,
      `ALTER DATABASE planersource RESET search_path;
       DROP FUNCTION public.pg_get_userbyid(oid);
       DROP TABLE public.piege;`,
    );
    expect(r.code, r.err).toBe(0);
    expect(r.out + r.err).not.toContain('AVERTISSEMENT');
    expect(pieges).toBe('0');
  }, 120_000);

  it('CBL-13 : préparation devenue impossible : accès en service gardé, jamais le superutilisateur', async () => {
    sql(p, 'ALTER ROLE planersource_app CREATEDB;');
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(r.out + r.err).toContain('AVERTISSEMENT');
    expect(lireAcces(p)).toBe(acces);
    expect(await essayerApplication(p)).toMatchObject({
      connexion: 200,
      roles: 'planersource_app',
    });
    sql(p, 'ALTER ROLE planersource_app NOCREATEDB;');
  }, 120_000);

  it('CBL-14 : autre mot de passe fourni ensuite pour le même compte : accès en service gardé', async () => {
    const env = join(p.dir, '.env');
    writeFileSync(
      env,
      `${ENV_EXISTANT}POSTGRES_APP_USER=planersource_app\nPOSTGRES_APP_PASSWORD=jamaispose\n`,
    );
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    expect(r.out + r.err).toContain('AVERTISSEMENT');
    expect(lireAcces(p)).toBe(acces);
    expect(await essayerApplication(p)).toMatchObject({
      connexion: 200,
      roles: 'planersource_app',
    });
    writeFileSync(env, ENV_EXISTANT);
  }, 120_000);

  it('CBL-16 : autre compte existant fourni avec un mauvais mot de passe : propriétaires et accès inchangés', async () => {
    const env = join(p.dir, '.env');
    sql(p, "CREATE ROLE appli_autre LOGIN PASSWORD 'le-vrai';");
    writeFileSync(
      env,
      `${ENV_EXISTANT}POSTGRES_APP_USER=appli_autre\nPOSTGRES_APP_PASSWORD=mauvais\n`,
    );
    const r = etape(p);
    writeFileSync(env, ENV_EXISTANT);
    expect(r.code, r.err).toBe(0);
    expect(r.out + r.err).toContain('AVERTISSEMENT');
    expect(proprietaires(p)).toBe('planersource_app');
    expect(lireAcces(p)).toBe(acces);
    expect(await essayerApplication(p)).toMatchObject({
      connexion: 200,
      roles: 'planersource_app',
    });
  }, 120_000);

  it('CBL-17 : volume non inscriptible, accès déjà bon : code 0, l’application peut démarrer', () => {
    const surcharge = join(p.dir, 'lecture-seule.yml');
    writeFileSync(surcharge, 'services:\n  role:\n    volumes:\n      - acces:/acces:ro\n');
    const fichiers = ['-f', join(p.dir, 'docker-compose.yml'), '-f', surcharge];
    const r = compose(p, ...fichiers, 'run', '--rm', '-T', 'role');
    expect(r.code, r.err).toBe(0);
    expect(r.out + r.err).not.toContain('AVERTISSEMENT');
    expect(lireAcces(p)).toBe(acces);
  }, 60_000);

  it('CBL-15 : mot de passe posé absent du journal de db, même avec log_statement = all', () => {
    sql(p, "ALTER SYSTEM SET log_statement = 'all';");
    sql(p, 'SELECT pg_reload_conf();');
    expect(sh('docker', ['volume', 'rm', `${p.nom}_acces`]).code).toBe(0);
    const r = etape(p);
    expect(r.code, r.err).toBe(0);
    const [, mdp] = lireAcces(p).split('\n');
    expect(mdp).toMatch(/^[0-9a-f]{64}$/);
    const journal = compose(p, 'logs', '--no-log-prefix', 'db');
    expect(journal.out).toContain('statement:');
    expect(journal.out + journal.err).not.toContain(mdp);
  }, 120_000);
});

// Lot securite-3 (D-371), SEC-5 : rôle PostgreSQL de l'application, non superutilisateur. ROL-1 à ROL-9-r1 (D-372).
// Conteneurs postgres:18 éphémères (superutilisateur admin_test, comme le service db), supprimés à la fin :
// le rôle local des bases de test ne peut pas créer de rôle (choix à ratifier, D-371).
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate, MIGRATIONS_DIR } from '../../packages/api/src/db/migrate.js';
import { RACINE } from './outillage-helpers.js';

const SCRIPT = join(RACINE, 'scripts/role-application.sh');
const IMAGE = 'postgres:18';
const SUPER = 'admin_test';
const SUPER_MDP = 'admin_test_mdp';
const BASE = 'planersource_role_test';
const ROLE = 'appli_test';
const ROLE_MDP = 'appli_test_mdp';
/**
 * `DATABASE_URL` du service `app` à 0fd73ce (avant SEC-5), recopiée une fois de `git show 0fd73ce:docker-compose.yml`
 * (ROL-9-r1, D-372 : le dépôt public de la CI n'a pas ce commit) :
 * `postgres://${POSTGRES_USER:-planersource}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB:-planersource}`,
 * ici résolue pour ENV_MINIMAL.
 */
const URL_0FD73CE = 'postgres://planersource:mdpbase@db:5432/planersource';

const conteneurs: string[] = [];
const dossiers: string[] = [];

function sh(cmd: string, args: string[], opts: { env?: NodeJS.ProcessEnv; cwd?: string } = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', env: opts.env ?? process.env, cwd: opts.cwd });
  return { code: r.status, out: r.stdout ?? '', err: r.stderr ?? '' };
}

/** Démarre un conteneur postgres:18 ; renvoie son port local une fois le serveur définitif prêt. */
async function demarrer(env: Record<string, string>, volumes: string[] = []): Promise<number> {
  const nom = `ps-role-test-${process.pid}-${conteneurs.length}`;
  const args = ['run', '-d', '--name', nom, '-p', '127.0.0.1::5432'];
  for (const [k, v] of Object.entries({
    POSTGRES_USER: SUPER,
    POSTGRES_PASSWORD: SUPER_MDP,
    POSTGRES_DB: BASE,
    ...env,
  }))
    args.push('-e', `${k}=${v}`);
  for (const v of volumes) args.push('-v', v);
  const r = sh('docker', [...args, IMAGE]);
  if (r.code !== 0) throw new Error(`docker run : ${r.err}`);
  conteneurs.push(nom);
  const port = Number(sh('docker', ['port', nom, '5432/tcp']).out.trim().split(':').at(-1));
  for (let i = 0; i < 120; i++) {
    const c = new pg.Client({ connectionString: url(port, SUPER, SUPER_MDP) });
    try {
      await c.connect();
      await c.end();
      return port;
    } catch {
      await c.end().catch(() => undefined);
      await new Promise((ok) => setTimeout(ok, 500));
    }
  }
  throw new Error(`conteneur ${nom} non prêt : ${sh('docker', ['logs', nom]).err}`);
}

const url = (port: number, user: string, mdp: string) =>
  `postgres://${user}:${mdp}@127.0.0.1:${port}/${BASE}`;

function lancerScript(port: number, variables: Record<string, string | undefined>) {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    PGHOST: '127.0.0.1',
    PGPORT: String(port),
    PGUSER: SUPER,
    PGPASSWORD: SUPER_MDP,
    PGDATABASE: BASE,
  };
  for (const [k, v] of Object.entries(variables)) if (v !== undefined) env[k] = v;
  return sh('bash', [SCRIPT], { env });
}

async function requete(port: number, sql: string, params: unknown[] = []) {
  const c = new pg.Client({ connectionString: url(port, SUPER, SUPER_MDP) });
  await c.connect();
  try {
    return (await c.query(sql, params)).rows;
  } finally {
    await c.end();
  }
}

/** Empreinte des rôles (attributs, mot de passe haché) et des propriétaires. */
async function empreinteRoles(port: number): Promise<string> {
  const roles = await requete(
    port,
    `SELECT rolname, rolsuper, rolcreatedb, rolcreaterole, rolcanlogin, rolinherit, rolreplication,
            rolbypassrls, rolpassword FROM pg_authid WHERE rolname !~ '^pg_' ORDER BY 1`,
  );
  const proprietaires = await requete(
    port,
    `SELECT 'base'::text AS t, datname::text AS nom, pg_get_userbyid(datdba) AS proprietaire FROM pg_database
      UNION ALL SELECT 'schema', nspname::text, pg_get_userbyid(nspowner) FROM pg_namespace
      UNION ALL SELECT 'rel:' || c.relkind::text, c.relname::text, pg_get_userbyid(c.relowner) FROM pg_class c
        JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'
      UNION ALL SELECT 'proc', p.proname::text, pg_get_userbyid(p.proowner) FROM pg_proc p
        JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public'
      ORDER BY 1, 2`,
  );
  return JSON.stringify({ roles, proprietaires });
}

/** Empreinte des données : md5 du contenu trié de chaque table du schéma public. */
async function empreinteDonnees(port: number): Promise<Record<string, string>> {
  const tables = await requete(
    port,
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1",
  );
  const resultat: Record<string, string> = {};
  for (const { tablename } of tables as { tablename: string }[]) {
    const [ligne] = await requete(
      port,
      `SELECT count(*)::int AS n, md5(coalesce(string_agg(t::text, '|' ORDER BY t::text), '')) AS h
         FROM public."${tablename}" t`,
    );
    resultat[tablename] = JSON.stringify(ligne);
  }
  return resultat;
}

/** Base « installation existante » : migrations 001 à 030 par le superutilisateur, puis des données. */
async function installationExistante(port: number): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'ps-role-migr-'));
  dossiers.push(dir);
  const fichiers = readdirSync(MIGRATIONS_DIR)
    .filter((f) => /^\d+_.+\.sql$/.test(f))
    .sort();
  for (const f of fichiers.slice(0, -1)) cpSync(join(MIGRATIONS_DIR, f), join(dir, f));
  const pool = new pg.Pool({ connectionString: url(port, SUPER, SUPER_MDP) });
  try {
    await migrate(pool, dir);
    await pool.query(
      `INSERT INTO utilisateur (nom, email, mot_de_passe_hash, role, est_ressource, capacite, actif)
       VALUES ('Alice', 'alice@example.test', 'h1', 'administrateur', true, 1, true),
              ('Bob', 'bob@example.test', 'h2', 'ressource', true, 0.5, true)`,
    );
  } finally {
    await pool.end();
  }
}

/** Projet compose temporaire : copie de docker-compose.yml actuel et des fichiers montés. */
function projetCompose(variables: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'ps-role-compose-'));
  dossiers.push(dir);
  writeFileSync(
    join(dir, 'docker-compose.yml'),
    readFileSync(join(RACINE, 'docker-compose.yml'), 'utf8'),
  );
  writeFileSync(
    join(dir, '.env'),
    Object.entries(variables)
      .map(([k, v]) => `${k}=${v}\n`)
      .join(''),
  );
  mkdirSync(join(dir, 'scripts'));
  cpSync(SCRIPT, join(dir, 'scripts/role-application.sh'));
  cpSync(join(RACINE, 'docker'), join(dir, 'docker'), { recursive: true });
  return dir;
}

/**
 * Connexion effective selon le pilote `pg` installé (ConnectionParameters), dans un processus à part dont
 * l'environnement ne contient que les variables données : utilisateur, hôte, port, base, mot de passe.
 */
function connexionEffective(variables: Record<string, string | undefined>) {
  const env: NodeJS.ProcessEnv = { PATH: process.env.PATH };
  for (const [k, v] of Object.entries(variables)) if (v !== undefined) env[k] = v;
  const r = sh(
    process.execPath,
    [
      '-e',
      `const CP = require('pg/lib/connection-parameters.js');
       const c = new CP({ connectionString: process.env.DATABASE_URL });
       console.log(JSON.stringify({ user: c.user, host: c.host, port: c.port, database: c.database, password: c.password }));`,
    ],
    { env, cwd: RACINE },
  );
  if (r.code !== 0) throw new Error(`connexionEffective : ${r.err}`);
  return JSON.parse(r.out) as Record<string, unknown>;
}

function configCompose(dir: string) {
  const r = sh('docker', ['compose', '--project-directory', dir, 'config', '--format', 'json'], {
    env: { PATH: process.env.PATH, HOME: process.env.HOME },
  });
  if (r.code !== 0) throw new Error(`docker compose config : ${r.err}`);
  return JSON.parse(r.out) as {
    services: Record<
      string,
      {
        environment: Record<string, string>;
        volumes?: { type: string; source: string; target: string; read_only?: boolean }[];
      }
    >;
  };
}

const ENV_MINIMAL = { POSTGRES_PASSWORD: 'mdpbase', SESSION_SECRET: 'x'.repeat(32) };

afterAll(() => {
  for (const c of conteneurs) sh('docker', ['rm', '-f', '-v', c]);
  for (const d of dossiers) rmSync(d, { recursive: true, force: true });
});

describe('Script role-application.sh sur une installation existante (SEC-5, D-371)', () => {
  let port: number;
  let rolesAvant: string;
  let donneesAvant: Record<string, string>;
  let rolesApres1: string;

  beforeAll(async () => {
    port = await demarrer({});
    await installationExistante(port);
    rolesAvant = await empreinteRoles(port);
    donneesAvant = await empreinteDonnees(port);
  }, 120_000);

  it('ROL-7 : refus sans effet (variable absente, nom de superutilisateur) ; mot de passe jamais en argument', async () => {
    for (const variables of [
      { POSTGRES_APP_PASSWORD: ROLE_MDP },
      { POSTGRES_APP_USER: ROLE },
      { POSTGRES_APP_USER: SUPER, POSTGRES_APP_PASSWORD: ROLE_MDP },
    ]) {
      const r = lancerScript(port, variables);
      expect(r.code, JSON.stringify(variables)).not.toBe(0);
      expect(r.err).not.toBe('');
      expect(await empreinteRoles(port)).toBe(rolesAvant);
    }
    expect(await empreinteDonnees(port)).toEqual(donneesAvant);
    const texte = readFileSync(SCRIPT, 'utf8');
    expect(texte).toContain('\\getenv');
    for (const ligne of texte.split('\n').filter((l) => l.includes('psql')))
      expect(ligne).not.toMatch(/PASSWORD|\s-v\s|--set|--variable/);
  });

  // D-411 : rôle existant aux droits étendus ou sans LOGIN : refus, rôles, propriétaires et données inchangés.
  const refusRoleExistant = async (attributs: string, message: string, nom: string) => {
    const superClient = (sql: string) => requete(port, sql);
    await superClient(`CREATE ROLE ${nom} ${attributs} PASSWORD 'refus_test_mdp'`);
    try {
      const avantRoles = await empreinteRoles(port);
      const avantDonnees = await empreinteDonnees(port);
      const r = lancerScript(port, { POSTGRES_APP_USER: nom, POSTGRES_APP_PASSWORD: ROLE_MDP });
      expect(r.code, r.err).not.toBe(0);
      expect(r.err).toContain(`Refus : le rôle ${nom} existe ${message}`);
      expect(r.err).toContain("rien n'est changé");
      expect(await empreinteRoles(port)).toBe(avantRoles);
      expect(await empreinteDonnees(port)).toEqual(avantDonnees);
    } finally {
      await superClient(`DROP ROLE ${nom}`);
    }
    expect(await empreinteRoles(port)).toBe(rolesAvant);
  };

  it('ROL-10 : rôle existant avec CREATEDB : refus, rien de changé (D-411)', async () => {
    await refusRoleExistant(
      'LOGIN CREATEDB',
      'avec des droits étendus (SUPERUSER, CREATEDB, CREATEROLE, REPLICATION ou BYPASSRLS)',
      'refus_createdb_test',
    );
  });

  it('ROL-11 : rôle existant avec CREATEROLE : refus, rien de changé (D-411)', async () => {
    await refusRoleExistant(
      'LOGIN CREATEROLE',
      'avec des droits étendus (SUPERUSER, CREATEDB, CREATEROLE, REPLICATION ou BYPASSRLS)',
      'refus_createrole_test',
    );
  });

  it('ROL-12 : rôle existant sans LOGIN : refus, rien de changé (D-411)', async () => {
    await refusRoleExistant('NOLOGIN', 'sans LOGIN', 'refus_nologin_test');
  });

  it('ROL-1 : rôle créé LOGIN, non superutilisateur, sans CREATEDB ni CREATEROLE ; connexion avec son mot de passe', async () => {
    const r = lancerScript(port, { POSTGRES_APP_USER: ROLE, POSTGRES_APP_PASSWORD: ROLE_MDP });
    expect(r.code, r.err).toBe(0);
    rolesApres1 = await empreinteRoles(port);
    const [role] = await requete(
      port,
      `SELECT rolsuper, rolcreatedb, rolcreaterole, rolcanlogin, rolreplication, rolbypassrls
         FROM pg_roles WHERE rolname = $1`,
      [ROLE],
    );
    expect(role).toEqual({
      rolsuper: false,
      rolcreatedb: false,
      rolcreaterole: false,
      rolcanlogin: true,
      rolreplication: false,
      rolbypassrls: false,
    });
    const c = new pg.Client({ connectionString: url(port, ROLE, ROLE_MDP) });
    await c.connect();
    expect((await c.query('SELECT current_user AS u')).rows[0]).toEqual({ u: ROLE });
    await c.end();
  });

  it('ROL-2 : propriétaire de la base et de tous les objets du schéma public', async () => {
    const [base] = await requete(
      port,
      'SELECT pg_get_userbyid(datdba) AS p FROM pg_database WHERE datname = $1',
      [BASE],
    );
    expect(base).toEqual({ p: ROLE });
    const autres = await requete(
      port,
      `SELECT c.relkind, c.relname, pg_get_userbyid(c.relowner) AS p FROM pg_class c
         JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relowner <> (SELECT oid FROM pg_roles WHERE rolname = $1)
       UNION ALL
       SELECT 'f', p.proname, pg_get_userbyid(p.proowner) FROM pg_proc p
         JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public' AND p.proowner <> (SELECT oid FROM pg_roles WHERE rolname = $1)`,
      [ROLE],
    );
    expect(autres).toEqual([]);
    const types = await requete(
      port,
      `SELECT DISTINCT c.relkind FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind IN ('r', 'S') ORDER BY 1`,
    );
    expect(types).toEqual([{ relkind: 'S' }, { relkind: 'r' }]);
    const [sv] = await requete(
      port,
      "SELECT pg_get_userbyid(relowner) AS p FROM pg_class WHERE relname = 'schema_version'",
    );
    expect(sv).toEqual({ p: ROLE });
    const [fonctions] = await requete(
      port,
      `SELECT count(*)::int AS n FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
        WHERE n.nspname = 'public'`,
    );
    expect((fonctions as { n: number }).n).toBeGreaterThan(0);
  });

  it('ROL-3 : 2e exécution sans effet (code 0, empreinte des rôles et des propriétaires identique)', async () => {
    const r = lancerScript(port, { POSTGRES_APP_USER: ROLE, POSTGRES_APP_PASSWORD: ROLE_MDP });
    expect(r.code, r.err).toBe(0);
    expect(await empreinteRoles(port)).toBe(rolesApres1);
  });

  it('ROL-4 : données intactes (empreinte de toutes les tables identique)', async () => {
    expect(await empreinteDonnees(port)).toEqual(donneesAvant);
  });

  it('ROL-5 : avec le rôle, migration manquante appliquée, lecture et écriture', async () => {
    const pool = new pg.Pool({ connectionString: url(port, ROLE, ROLE_MDP) });
    try {
      const derniere = readdirSync(MIGRATIONS_DIR)
        .filter((f) => /^\d+_.+\.sql$/.test(f))
        .sort()
        .at(-1)!;
      expect((await migrate(pool)).applied).toEqual([Number(derniere.split('_')[0])]);
      await pool.query(
        `INSERT INTO utilisateur (nom, email, mot_de_passe_hash, role, est_ressource, capacite, actif)
         VALUES ('Carl', 'carl@example.test', 'h3', 'ressource', true, 1, true)`,
      );
      await pool.query("UPDATE utilisateur SET nom = 'Bob B' WHERE email = 'bob@example.test'");
      const { rows } = await pool.query('SELECT nom FROM utilisateur ORDER BY email');
      expect(rows.map((r) => r.nom)).toEqual(['Alice', 'Bob B', 'Carl']);
    } finally {
      await pool.end();
    }
    const [mv] = await requete(
      port,
      "SELECT pg_get_userbyid(relowner) AS p FROM pg_class WHERE relname = 'modele_vue'",
    );
    expect(mv).toEqual({ p: ROLE });
  });

  it('ROL-6 : COPY … TO PROGRAM refusé au rôle (42501)', async () => {
    const c = new pg.Client({ connectionString: url(port, ROLE, ROLE_MDP) });
    await c.connect();
    try {
      await expect(c.query("COPY (SELECT 1) TO PROGRAM 'true'")).rejects.toMatchObject({
        code: '42501',
      });
    } finally {
      await c.end();
    }
  });
});

describe('Conteneur db neuf et docker-compose.yml (SEC-5, D-371)', () => {
  it('ROL-9-r1 : sans variables du rôle, même connexion effective qu’à 0fd73ce ; avec elles, le rôle ; variables transmises à db', () => {
    const app = (env: Record<string, string>) => {
      const e = configCompose(projetCompose(env)).services.app!.environment;
      return connexionEffective({ DATABASE_URL: e.DATABASE_URL, PGPASSWORD: e.PGPASSWORD });
    };
    expect(app(ENV_MINIMAL)).toEqual(connexionEffective({ DATABASE_URL: URL_0FD73CE }));
    expect(app(ENV_MINIMAL)).toEqual({
      user: 'planersource',
      host: 'db',
      port: 5432,
      database: 'planersource',
      password: 'mdpbase',
    });
    const avecRole = { ...ENV_MINIMAL, POSTGRES_APP_USER: ROLE, POSTGRES_APP_PASSWORD: ROLE_MDP };
    expect(app(avecRole)).toEqual({
      user: ROLE,
      host: 'db',
      port: 5432,
      database: 'planersource',
      password: ROLE_MDP,
    });
    expect(configCompose(projetCompose(avecRole)).services.db!.environment).toMatchObject({
      POSTGRES_APP_USER: ROLE,
      POSTGRES_APP_PASSWORD: ROLE_MDP,
    });
  });

  it('ROL-8 : initialisation d’un conteneur neuf : avec les variables, rôle créé et propriétaire ; sans, rien', async () => {
    const montages = (dir: string) =>
      (configCompose(dir).services.db!.volumes ?? [])
        .filter((v) => v.type === 'bind')
        .map((v) => `${v.source}:${v.target}:ro`);
    const avecDir = projetCompose({
      ...ENV_MINIMAL,
      POSTGRES_APP_USER: ROLE,
      POSTGRES_APP_PASSWORD: ROLE_MDP,
    });
    expect(montages(avecDir).length).toBeGreaterThan(0);
    const avec = await demarrer(
      { POSTGRES_APP_USER: ROLE, POSTGRES_APP_PASSWORD: ROLE_MDP },
      montages(avecDir),
    );
    expect(
      await requete(
        avec,
        `SELECT r.rolsuper, r.rolcreatedb, r.rolcreaterole, pg_get_userbyid(d.datdba) AS p
           FROM pg_roles r, pg_database d WHERE r.rolname = $1 AND d.datname = $2`,
        [ROLE, BASE],
      ),
    ).toEqual([{ rolsuper: false, rolcreatedb: false, rolcreaterole: false, p: ROLE }]);
    const sansDir = projetCompose(ENV_MINIMAL);
    const sans = await demarrer({}, montages(sansDir));
    expect(await requete(sans, 'SELECT 1 FROM pg_roles WHERE rolname = $1', [ROLE])).toEqual([]);
    expect(
      await requete(
        sans,
        'SELECT pg_get_userbyid(datdba) AS p FROM pg_database WHERE datname = $1',
        [BASE],
      ),
    ).toEqual([{ p: SUPER }]);
  }, 180_000);
});

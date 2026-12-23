// Lot securite-3b (D-372) : mot de passe de base libre (tout caractère imprimable). MPB-1 à MPB-7.
// Révisions D-506 : accès de l'application par le fichier du service `role`, plus aucun mot de passe dans `app`.
// docker-compose.yml : DATABASE_URL sans mot de passe, PGPASSWORD lu par le pilote pg. Conteneurs postgres:18
// éphémères et serveur réel de l'API (tsx), supprimés et arrêtés à la fin ; aucune base locale touchée.
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { RACINE } from './outillage-helpers.js';

const IMAGE = 'postgres:18';
const RACINE_API = join(RACINE, 'packages/api');
const SCRIPT_ROLE = join(RACINE, 'scripts/role-application.sh');
const SECRET = 's'.repeat(32);
const ROLE = 'appli_test';
/** Mot de passe de base du prompt du lot (D-372) : `@ : / # ? % $ ' " \`, espace, `;` et un accent. */
const MDP_DIFFICILE = `p@ss:w/rd#?%$'"\\ ;é`;
/** Mot de passe du rôle, aussi difficile : `'`, `\`, `$`, `;`, `"`, `@`, `:`, `/`, `#`, `?`, `%`, espace. */
const MDP_ROLE_DIFFICILE = `r0le'"\\$x;@:/#?% 'é`;
/**
 * `DATABASE_URL` du service `app` à 0fd73ce, recopiée une fois de `git show 0fd73ce:docker-compose.yml` :
 * `postgres://${POSTGRES_USER:-planersource}:${POSTGRES_PASSWORD}@db:5432/${POSTGRES_DB:-planersource}`.
 */
const urlAvant = (mdp: string) => `postgres://planersource:${mdp}@db:5432/planersource`;

/**
 * Règle documentée (.env.production.example, docs/installation.md) : valeur entre apostrophes simples,
 * apostrophe interne écrite `\'` (règle de Compose, vérifiée par `docker compose config`).
 */
function valeurEnv(v: string): string {
  if (v.endsWith('\\')) throw new Error('mot de passe terminé par \\ : non représentable');
  return `'${v.replaceAll("'", "\\'")}'`;
}

const conteneurs: string[] = [];
const volumes: string[] = [];
const projets: { nom: string; dir: string }[] = [];
const serveurs: ChildProcess[] = [];

function sh(cmd: string, args: string[], opts: { env?: NodeJS.ProcessEnv; cwd?: string } = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', env: opts.env ?? process.env, cwd: opts.cwd });
  return { code: r.status, out: r.stdout ?? '', err: r.stderr ?? '' };
}

/** Projet compose temporaire : docker-compose.yml actuel, fichiers montés et `.env` écrit tel quel. */
function projetCompose(env: string): { nom: string; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'ps-mpb-compose-'));
  writeFileSync(
    join(dir, 'docker-compose.yml'),
    readFileSync(join(RACINE, 'docker-compose.yml'), 'utf8'),
  );
  writeFileSync(join(dir, '.env'), env);
  mkdirSync(join(dir, 'scripts'));
  for (const f of ['role-application.sh', 'acces-base.sh'])
    cpSync(join(RACINE, 'scripts', f), join(dir, 'scripts', f));
  cpSync(join(RACINE, 'docker'), join(dir, 'docker'), { recursive: true });
  const p = { nom: `ps-mpb-${process.pid}-${projets.length}`, dir };
  projets.push(p);
  return p;
}

const envDocker = () => ({ PATH: process.env.PATH, HOME: process.env.HOME });

function compose(p: { nom: string; dir: string }, args: string[]) {
  return sh('docker', ['compose', '-p', p.nom, '--project-directory', p.dir, ...args], {
    env: envDocker(),
  });
}

interface Service {
  environment: Record<string, string>;
  volumes?: { type: string; source: string; target: string }[];
}

/** `docker compose config` : sortie brute et services, `$$` (échappement de la sortie) rendu en `$`. */
function configCompose(p: { nom: string; dir: string }) {
  const r = compose(p, ['config', '--format', 'json']);
  if (r.code !== 0) throw new Error(`docker compose config : ${r.err}`);
  const brut = JSON.parse(r.out) as { services: Record<string, Service> };
  for (const s of Object.values(brut.services))
    for (const [k, v] of Object.entries(s.environment ?? {}))
      s.environment[k] = v.replaceAll('$$', '$');
  return { brut: r.out, services: brut.services };
}

/** Connexion effective selon le pilote pg installé, dans un processus aux seules variables données. */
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

/** Démarre postgres:18 avec l'environnement et les montages du service db ; renvoie le port local. */
async function demarrerDb(
  db: Service,
  opts: { volume?: string; montages?: boolean } = {},
): Promise<number> {
  const nom = `ps-mpb-db-${process.pid}-${conteneurs.length}`;
  const args = ['run', '-d', '--name', nom, '-p', '127.0.0.1::5432'];
  for (const [k, v] of Object.entries(db.environment)) args.push('-e', `${k}=${v}`);
  if (opts.volume) args.push('-v', `${opts.volume}:/var/lib/postgresql`);
  if (opts.montages !== false)
    for (const v of db.volumes ?? [])
      if (v.type === 'bind') args.push('-v', `${v.source}:${v.target}:ro`);
  const r = sh('docker', [...args, IMAGE], { env: envDocker() });
  if (r.code !== 0) throw new Error(`docker run : ${r.err}`);
  conteneurs.push(nom);
  const port = Number(sh('docker', ['port', nom, '5432/tcp']).out.trim().split(':').at(-1));
  const superUser = {
    user: db.environment.POSTGRES_USER,
    password: db.environment.POSTGRES_PASSWORD,
  };
  for (let i = 0; i < 120; i++) {
    const c = new pg.Client({
      host: '127.0.0.1',
      port,
      database: db.environment.POSTGRES_DB,
      ...superUser,
    });
    try {
      await c.connect();
      await c.end();
      // Le serveur provisoire de l'initialisation n'écoute pas en TCP : connecté, c'est le serveur définitif.
      return port;
    } catch {
      await c.end().catch(() => undefined);
    }
    await new Promise((ok) => setTimeout(ok, 500));
  }
  throw new Error(`conteneur ${nom} non prêt`);
}

function arreterDb(nom: string) {
  sh('docker', ['rm', '-f', nom]);
}

async function requete(port: number, db: Service, sql: string, params: unknown[] = []) {
  const c = new pg.Client({
    host: '127.0.0.1',
    port,
    database: db.environment.POSTGRES_DB,
    user: db.environment.POSTGRES_USER,
    password: db.environment.POSTGRES_PASSWORD,
  });
  await c.connect();
  try {
    return (await c.query(sql, params)).rows;
  } finally {
    await c.end();
  }
}

/** Service `role` (D-506) joué contre le conteneur `db` donné ; renvoie le fichier d'accès, copié localement. */
function preparerAcces(p: { dir: string }, role: Service, conteneurDb: string): string {
  const volume = `${conteneurDb}-acces`;
  volumes.push(volume);
  const communs = ['run', '--rm', '-v', `${volume}:/acces`];
  const args = [...communs, '--network', `container:${conteneurDb}`];
  for (const [k, v] of Object.entries(role.environment)) args.push('-e', `${k}=${v}`);
  args.push('-v', `${join(p.dir, 'scripts')}:/opt/planersource:ro`, '--entrypoint', 'bash');
  const r = sh('docker', [...args, IMAGE, '/opt/planersource/acces-base.sh'], { env: envDocker() });
  if (r.code !== 0) throw new Error(`service role : ${r.err}`);
  const lu = sh('docker', [...communs, '--entrypoint', 'cat', IMAGE, '/acces/base'], {
    env: envDocker(),
  });
  const fichier = join(p.dir, 'acces-base');
  writeFileSync(fichier, lu.out, { mode: 0o600 });
  return fichier;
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

/**
 * Serveur réel de l'API (src/server.ts) avec l'environnement donné ; l'hôte `db` du réseau compose
 * remplacé par le port local du conteneur. Renvoie le port HTTP, la sortie lue et l'arrêt.
 */
async function demarrerServeur(env: Record<string, string>, portDb: number) {
  const port = await portLibre();
  const variables: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    ...env,
    DATABASE_URL: env.DATABASE_URL!.replace('db:5432/', `127.0.0.1:${portDb}/`),
    PORT: String(port),
    NODE_ENV: 'production',
    ENV_FILE: '/inexistant/.env',
  };
  const fils = spawn(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: RACINE_API,
    env: variables,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  serveurs.push(fils);
  const sortie = { texte: '' };
  fils.stdout!.on('data', (d: Buffer) => (sortie.texte += d.toString()));
  fils.stderr!.on('data', (d: Buffer) => (sortie.texte += d.toString()));
  for (let i = 0; i < 200; i++) {
    if (fils.exitCode !== null)
      throw new Error(`serveur arrêté (${fils.exitCode}) : ${sortie.texte.slice(-2000)}`);
    const ok = await fetch(`http://127.0.0.1:${port}/api/version`)
      .then((r) => r.ok)
      .catch(() => false);
    if (ok) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  if (fils.exitCode !== null) throw new Error(`serveur arrêté : ${sortie.texte.slice(-2000)}`);
  const arreter = async () => {
    if (fils.exitCode === null) {
      fils.kill('SIGTERM');
      await once(fils, 'exit');
    }
  };
  return { port, sortie, arreter };
}

async function connexionAdmin(port: number) {
  const r = await fetch(`http://127.0.0.1:${port}/api/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ identifiant: 'admin', mot_de_passe: 'admin' }),
  });
  return r.status;
}

afterAll(async () => {
  for (const s of serveurs) if (s.exitCode === null) s.kill('SIGKILL');
  for (const c of conteneurs) sh('docker', ['rm', '-f', '-v', c]);
  for (const v of volumes) sh('docker', ['volume', 'rm', '-f', v]);
  for (const p of projets) {
    compose(p, ['down', '-v', '--remove-orphans']);
    rmSync(p.dir, { recursive: true, force: true });
  }
});

describe('Mot de passe de base libre (D-372)', () => {
  let journalMpb2 = '';

  it('MPB-1-r1 : avec ou sans variables du rôle, DATABASE_URL sans compte ni mot de passe, fichier d’accès, pas de PGPASSWORD', () => {
    for (const role of ['', `POSTGRES_APP_USER=${ROLE}\nPOSTGRES_APP_PASSWORD=mdprole\n`]) {
      const app = configCompose(
        projetCompose(`POSTGRES_PASSWORD=mdpbase\nSESSION_SECRET=${SECRET}\n${role}`),
      ).services.app!.environment;
      expect(app.DATABASE_URL).toBe('postgres://db:5432/planersource');
      expect(app.DATABASE_ACCES_FICHIER).toBe('/acces/base');
      expect(app).not.toHaveProperty('PGPASSWORD');
    }
  });

  it('MPB-2-r1 : mot de passe de gestionnaire écrit selon la règle documentée : Compose le transmet intact, l’application se connecte', async () => {
    const p = projetCompose(
      `POSTGRES_PASSWORD=${valeurEnv(MDP_DIFFICILE)}\nSESSION_SECRET=${SECRET}\n`,
    );
    const { services } = configCompose(p);
    expect(services.db!.environment.POSTGRES_PASSWORD).toBe(MDP_DIFFICILE);
    expect(services.role!.environment.POSTGRES_PASSWORD).toBe(MDP_DIFFICILE);
    const reel = compose(p, [
      'run',
      '--rm',
      '--no-deps',
      '-T',
      '--entrypoint',
      'printenv',
      'db',
      'POSTGRES_PASSWORD',
    ]);
    expect(reel.code, reel.err).toBe(0);
    expect(reel.out).toBe(`${MDP_DIFFICILE}\n`);
    const portDb = await demarrerDb(services.db!);
    const DATABASE_ACCES_FICHIER = preparerAcces(p, services.role!, conteneurs.at(-1)!);
    const serveur = await demarrerServeur(
      { ...services.app!.environment, DATABASE_ACCES_FICHIER },
      portDb,
    );
    expect(await connexionAdmin(serveur.port)).toBe(200);
    await serveur.arreter();
    journalMpb2 = serveur.sortie.texte;
    expect(journalMpb2).toContain('incoming request');
  }, 180_000);

  it('MPB-3-r1 : rôle d’application au mot de passe difficile, créé à l’initialisation ; l’application s’y connecte', async () => {
    const p = projetCompose(
      [
        `POSTGRES_PASSWORD=${valeurEnv(MDP_DIFFICILE)}`,
        `SESSION_SECRET=${SECRET}`,
        `POSTGRES_APP_USER=${ROLE}`,
        `POSTGRES_APP_PASSWORD=${valeurEnv(MDP_ROLE_DIFFICILE)}`,
        '',
      ].join('\n'),
    );
    const { services } = configCompose(p);
    expect(services.db!.environment.POSTGRES_APP_PASSWORD).toBe(MDP_ROLE_DIFFICILE);
    expect(services.role!.environment.POSTGRES_APP_PASSWORD).toBe(MDP_ROLE_DIFFICILE);
    const portDb = await demarrerDb(services.db!);
    const DATABASE_ACCES_FICHIER = preparerAcces(p, services.role!, conteneurs.at(-1)!);
    const serveur = await demarrerServeur(
      { ...services.app!.environment, DATABASE_ACCES_FICHIER },
      portDb,
    );
    expect(await connexionAdmin(serveur.port)).toBe(200);
    expect(
      await requete(
        portDb,
        services.db!,
        `SELECT DISTINCT usename FROM pg_stat_activity WHERE datname = current_database()
            AND usename <> current_user`,
      ),
    ).toEqual([{ usename: ROLE }]);
    await serveur.arreter();
    expect(serveur.sortie.texte).not.toContain(MDP_ROLE_DIFFICILE);
  }, 180_000);

  it('MPB-4 : role-application.sh avec un mot de passe à apostrophe, barre oblique inverse, dollar, point-virgule et guillemet ; relancé avec un autre, mot de passe inchangé', async () => {
    const db: Service = {
      environment: {
        POSTGRES_USER: 'admin_test',
        POSTGRES_PASSWORD: 'admin_test_mdp',
        POSTGRES_DB: 'planersource_mpb_test',
      },
    };
    const portDb = await demarrerDb(db, { montages: false });
    const lancer = (mdp: string) =>
      sh('bash', [SCRIPT_ROLE], {
        env: {
          PATH: process.env.PATH,
          PGHOST: '127.0.0.1',
          PGPORT: String(portDb),
          PGUSER: 'admin_test',
          PGPASSWORD: 'admin_test_mdp',
          PGDATABASE: 'planersource_mpb_test',
          POSTGRES_APP_USER: ROLE,
          POSTGRES_APP_PASSWORD: mdp,
        },
      });
    const connecter = async (mdp: string) => {
      const c = new pg.Client({
        host: '127.0.0.1',
        port: portDb,
        database: 'planersource_mpb_test',
        user: ROLE,
        password: mdp,
      });
      try {
        await c.connect();
        return (await c.query('SELECT current_user AS u')).rows[0] as { u: string };
      } finally {
        await c.end().catch(() => undefined);
      }
    };
    const mdp = `a'b\\c$d;e"f`;
    const r1 = lancer(mdp);
    expect(r1.code, r1.err).toBe(0);
    expect(await connecter(mdp)).toEqual({ u: ROLE });
    const r2 = lancer(`autre'\\$;"`);
    expect(r2.code, r2.err).toBe(0);
    expect(await connecter(mdp)).toEqual({ u: ROLE });
    await expect(connecter(`autre'\\$;"`)).rejects.toMatchObject({ code: '28P01' });
    expect(r1.out + r1.err + r2.out + r2.err).not.toContain(mdp);
  }, 120_000);

  it('MPB-5-r2 : mot de passe absent du journal de l’application et de docker compose config hors de ses variables', () => {
    expect(journalMpb2).not.toBe('');
    for (const forme of [MDP_DIFFICILE, encodeURIComponent(MDP_DIFFICILE)])
      expect(journalMpb2).not.toContain(forme);
    const p = projetCompose(
      [
        `POSTGRES_PASSWORD=${valeurEnv(MDP_DIFFICILE)}`,
        `SESSION_SECRET=${SECRET}`,
        `POSTGRES_APP_USER=${ROLE}`,
        `POSTGRES_APP_PASSWORD=${valeurEnv(MDP_ROLE_DIFFICILE)}`,
        '',
      ].join('\n'),
    );
    const brut = JSON.parse(configCompose(p).brut) as { services: Record<string, Service> };
    for (const s of Object.values(brut.services))
      for (const k of ['POSTGRES_PASSWORD', 'PGPASSWORD', 'POSTGRES_APP_PASSWORD'])
        delete s.environment?.[k];
    const reste = JSON.stringify(brut);
    // Formes cherchées : brute et `$` doublé (échappement de la sortie de Compose), chacune telle quelle,
    // échappée en JSON et encodée en URL (MPB-5-r1).
    for (const mdp of [MDP_DIFFICILE, MDP_ROLE_DIFFICILE])
      for (const base of [mdp, mdp.replaceAll('$', () => '$$')])
        for (const forme of [base, JSON.stringify(base).slice(1, -1), encodeURIComponent(base)])
          expect(reste).not.toContain(forme);
  });

  it('MPB-6-r1 : installation existante (ancien compose, mot de passe alphanumérique) mise à jour sans changer .env : démarre et lit ses données', async () => {
    const env = `POSTGRES_PASSWORD=ancienmdp42\nSESSION_SECRET=${SECRET}\n`;
    const volume = `ps-mpb-vol-${process.pid}`;
    volumes.push(volume);
    const p = projetCompose(env);
    const { services } = configCompose(p);
    // Ancien compose (0fd73ce) : mêmes variables du service db, sans montage ; app avec le mot de passe dans l'URL.
    const dbAvant: Service = {
      environment: {
        POSTGRES_DB: 'planersource',
        POSTGRES_USER: 'planersource',
        POSTGRES_PASSWORD: 'ancienmdp42',
      },
    };
    const portAvant = await demarrerDb(dbAvant, { volume, montages: false });
    const appAvant: Record<string, string> = {
      ...services.app!.environment,
      DATABASE_URL: urlAvant('ancienmdp42'),
    };
    delete appAvant.DATABASE_ACCES_FICHIER;
    const avant = await demarrerServeur(appAvant, portAvant);
    expect(await connexionAdmin(avant.port)).toBe(200);
    await avant.arreter();
    await requete(
      portAvant,
      dbAvant,
      `INSERT INTO utilisateur (nom, login, mot_de_passe_hash, role, est_ressource, capacite, actif)
       VALUES ('Témoin', 'temoin', 'h', 'ressource', true, 1, true)`,
    );
    arreterDb(conteneurs.at(-1)!);
    const portApres = await demarrerDb(services.db!, { volume });
    const DATABASE_ACCES_FICHIER = preparerAcces(p, services.role!, conteneurs.at(-1)!);
    const apres = await demarrerServeur(
      { ...services.app!.environment, DATABASE_ACCES_FICHIER },
      portApres,
    );
    expect(await connexionAdmin(apres.port)).toBe(200);
    expect(
      await requete(portApres, services.db!, "SELECT nom FROM utilisateur WHERE login = 'temoin'"),
    ).toEqual([{ nom: 'Témoin' }]);
    await apres.arreter();
  }, 240_000);

  it('MPB-7 : sans Docker, DATABASE_URL avec mot de passe et PGPASSWORD absent : connexion inchangée ; PGPASSWORD faux ignoré', async () => {
    const db: Service = {
      environment: {
        POSTGRES_USER: 'planersource',
        POSTGRES_PASSWORD: 'sansdocker42',
        POSTGRES_DB: 'planersource',
      },
    };
    const portDb = await demarrerDb(db, { montages: false });
    const url = 'postgres://planersource:sansdocker42@db:5432/planersource';
    const env = { DATABASE_URL: url, SESSION_SECRET: SECRET };
    expect(connexionEffective({ DATABASE_URL: url })).toMatchObject({ password: 'sansdocker42' });
    expect(connexionEffective({ DATABASE_URL: url, PGPASSWORD: 'faux' })).toMatchObject({
      password: 'sansdocker42',
    });
    const s1 = await demarrerServeur(env, portDb);
    expect(await connexionAdmin(s1.port)).toBe(200);
    await s1.arreter();
    const s2 = await demarrerServeur({ ...env, PGPASSWORD: 'faux' }, portDb);
    expect(await connexionAdmin(s2.port)).toBe(200);
    await s2.arreter();
  }, 180_000);
});

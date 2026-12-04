// Base par worker de vitest (D-196). Base de maintenance = base de l'URL de test : seule base à
// laquelle la préparation se connecte pour créer ou supprimer les autres. Chaque nom dérivé repasse
// par le garde-fou (D-193) avant toute connexion.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import pg from 'pg';
import { exigerBaseTest, verifierBaseTest } from './garde-base-test.mjs';

/** Version du mécanisme, comprise dans l'empreinte du modèle. */
export const VERSION_MECANISME = '1';
const LONGUEUR_MAX = 63; // octets ; PostgreSQL tronquerait au-delà, suffixe _test compris
const NOM_VALIDE = /^[a-z0-9_]+$/;
const VERROU = 196_001; // clé du verrou consultatif (D-196)
const VERROU_EXECUTION = 345_001; // clé du verrou d'exécution, tenu pendant toute une exécution (D-345)

function nomDeBase(url) {
  return decodeURIComponent(new URL(url).pathname.slice(1));
}

function urlDeBase(url, nom) {
  const u = new URL(url);
  u.pathname = `/${nom}`;
  return u.toString();
}

function controlerNom(nom) {
  if (!NOM_VALIDE.test(nom)) {
    throw new Error(`Base par worker : nom « ${nom} » hors [a-z0-9_] (D-196 (1)).`);
  }
  if (Buffer.byteLength(nom) > LONGUEUR_MAX) {
    throw new Error(
      `Base par worker : nom « ${nom} » de plus de ${LONGUEUR_MAX} octets (D-196 (1)).`,
    );
  }
}

function base(url, nom) {
  controlerNom(nom);
  const u = urlDeBase(url, nom);
  verifierBaseTest(u, `base dérivée ${nom}`);
  return { nom, url: u };
}

/** Noms et URL du modèle et, si `worker` est fourni, de la base du worker. */
export function nomsBases(urlMaintenance, opts = {}) {
  const maintenance = nomDeBase(verifierBaseTest(urlMaintenance));
  controlerNom(maintenance);
  const famille = opts.famille ?? 'vitest';
  const prefixe = `${maintenance.slice(0, -'_test'.length)}_${famille}`;
  const r = { modele: base(urlMaintenance, `${prefixe}_modele_test`) };
  if ('worker' in opts) {
    const w = opts.worker;
    if (typeof w !== 'string' || !/^[1-9]\d*$/.test(w)) {
      throw new Error(
        `Base par worker : identifiant de worker invalide (« ${w} »), D-196 (1) ; la variable VITEST_POOL_ID doit valoir un entier à partir de 1.`,
      );
    }
    r.worker = base(urlMaintenance, `${prefixe}_w${w}_test`);
  }
  return r;
}

/**
 * URL de la base de maintenance : `TEST_DATABASE_MAINTENANCE_URL` si elle est posée (un processus
 * qui a déjà remplacé `TEST_DATABASE_URL` par la base de son worker), sinon `TEST_DATABASE_URL`.
 * Garde-fou D-193 appliqué dans les deux cas (D-345).
 */
export function urlMaintenance(env) {
  return exigerBaseTest({
    TEST_DATABASE_URL: env.TEST_DATABASE_MAINTENANCE_URL ?? env.TEST_DATABASE_URL,
  });
}

/**
 * sha256 des noms et contenus des fichiers .sql du dossier, triés, de la version du mécanisme et des
 * `fichiers` supplémentaires (le code qui applique les migrations, D-345).
 */
export function empreinte(dossier, fichiers = []) {
  const h = createHash('sha256').update(`mecanisme:${VERSION_MECANISME}\n`);
  for (const f of fichiers) {
    const contenu = readFileSync(f);
    h.update(`fichier:${basename(f)}\n${contenu.length}\n`).update(contenu);
  }
  for (const f of readdirSync(dossier)
    .filter((n) => n.endsWith('.sql'))
    .sort()) {
    const contenu = readFileSync(join(dossier, f));
    h.update(`${f}\n${contenu.length}\n`).update(contenu);
  }
  return h.digest('hex');
}

async function connecterParDefaut(url) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  return c;
}

/**
 * Verrou d'exécution (D-345) : une seule exécution de vitest à la fois sur la même base de
 * maintenance (sinon la seconde supprime les bases de worker de la première, D-179). Tenu par une
 * connexion ouverte jusqu'à la libération ; refus immédiat si déjà tenu. Renvoie la fonction de libération.
 */
export async function prendreVerrouExecution(urlBase, opts = {}) {
  const connecter = opts.connecter ?? connecterParDefaut;
  const c = await connecter(verifierBaseTest(urlBase));
  try {
    const r = await c.query('SELECT pg_try_advisory_lock($1) AS pris', [
      opts.cle ?? VERROU_EXECUTION,
    ]);
    if (!r.rows[0].pris) {
      throw new Error(
        'Une autre exécution de vitest utilise déjà cette base de test (D-179, D-345) : attendre sa fin.',
      );
    }
  } catch (e) {
    await c.end();
    throw e;
  }
  return () => c.end();
}

/** Ouvre la base de maintenance, prend le verrou, exécute `f`, rend le verrou. */
async function sousVerrou(urlMaintenance, opts, f) {
  const connecter = opts.connecter ?? connecterParDefaut;
  const c = await connecter(verifierBaseTest(urlMaintenance));
  try {
    await c.query('SELECT pg_advisory_lock($1)', [VERROU]);
    return await f(c);
  } finally {
    await c.end();
  }
}

async function existe(c, nom) {
  const r = await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [nom]);
  return r.rowCount > 0;
}

/** Construit le modèle si son empreinte est absente ou différente ; sinon le réutilise. */
export async function preparerModele(urlMaintenance, opts) {
  const { modele } = nomsBases(urlMaintenance, { famille: opts.famille });
  const attendu = `empreinte:${opts.empreinte}`;
  return sousVerrou(urlMaintenance, opts, async (c) => {
    const r = await c.query(
      "SELECT shobj_description(oid, 'pg_database') AS e FROM pg_database WHERE datname = $1",
      [modele.nom],
    );
    if (r.rows[0]?.e === attendu) return 'reutilise';
    await supprimerBase(c, modele.nom, opts.attente ?? attendreParDefaut, { exiger: true });
    await c.query(`CREATE DATABASE ${modele.nom} TEMPLATE template0`);
    await opts.migrer(modele.url);
    await c.query(`COMMENT ON DATABASE ${modele.nom} IS ${pg.escapeLiteral(attendu)}`);
    return 'construit';
  });
}

/**
 * Crée la base du worker depuis le modèle si elle n'existe pas ; renvoie son URL.
 * `familleModele` : modèle d'une autre famille (e2e clonées du modèle de vitest, D-199 (1)) ;
 * `neuve` : base supprimée puis recréée.
 */
export async function creerBaseWorker(urlMaintenance, opts) {
  const { worker } = nomsBases(urlMaintenance, { famille: opts.famille, worker: opts.worker });
  const { modele } = nomsBases(urlMaintenance, { famille: opts.familleModele ?? opts.famille });
  return sousVerrou(urlMaintenance, opts, async (c) => {
    if (opts.neuve) {
      await supprimerBase(c, worker.nom, opts.attente ?? attendreParDefaut, { exiger: true });
    }
    if (!(await existe(c, worker.nom))) {
      await c.query(`CREATE DATABASE ${worker.nom} TEMPLATE ${modele.nom}`);
    }
    return worker.url;
  });
}

/**
 * Supprime toutes les bases de worker de la famille ; garde le modèle. Renvoie les noms supprimés.
 * `attente(ms)` : temporisation entre deux DROP refusés (42501), injectable pour les tests.
 */
export async function nettoyerBasesWorker(urlMaintenance, opts = {}) {
  const { modele } = nomsBases(urlMaintenance, { famille: opts.famille });
  const prefixe = modele.nom.slice(0, -'_modele_test'.length);
  const motif = `${prefixe.replaceAll('_', '\\_')}\\_w%\\_test`;
  const attente = opts.attente ?? attendreParDefaut;
  return sousVerrou(urlMaintenance, opts, async (c) => {
    const r = await c.query('SELECT datname FROM pg_database WHERE datname LIKE $1 ORDER BY 1', [
      motif,
    ]);
    const supprimees = [];
    for (const { datname } of r.rows) {
      const n = /_w([1-9]\d*)_test$/.exec(datname)?.[1];
      if (!n) continue;
      // Nom recalculé et revérifié : seule une base de worker exacte de la famille est supprimée.
      const { worker } = nomsBases(urlMaintenance, { famille: opts.famille, worker: n });
      if (worker.nom !== datname) continue;
      if (await supprimerBase(c, worker.nom, attente)) supprimees.push(worker.nom);
    }
    return supprimees;
  });
}

const TENTATIVES_DROP = 3;
const ATTENTE_DROP_MS = 500;

const attendreParDefaut = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * DROP repris sur SQLSTATE 42501 (D-262, RCI-2) : 3 tentatives, 500 ms entre elles. Un refus 42501 de
 * `WITH (FORCE)` vient d'un processus que le rôle de test ne peut pas terminer, en pratique un worker
 * autovacuum (D-315 (c)) : la tentative suivante est un DROP sans FORCE, que PostgreSQL fait aboutir en
 * arrêtant lui-même l'autovacuum ; elle peut échouer en 55006 (autre session connectée), et la suivante
 * reprend FORCE. Après le dernier refus : avertissement sur stderr et `false`, ou l'erreur relancée si
 * `exiger` (préparation). Toute autre erreur est relancée.
 */
async function supprimerBase(c, nom, attente, { exiger = false } = {}) {
  for (let i = 1; ; i++) {
    const force = i % 2 === 1;
    try {
      await c.query(`DROP DATABASE IF EXISTS ${nom}${force ? ' WITH (FORCE)' : ''}`);
      return true;
    } catch (e) {
      if (e?.code !== '42501' && (force || e?.code !== '55006')) throw e;
      if (i === TENTATIVES_DROP) {
        if (exiger) throw e;
        process.stderr.write(
          `Avertissement : base ${nom} non supprimée après ${i} tentatives (SQLSTATE ${e.code}).\n`,
        );
        return false;
      }
      await attente(ATTENTE_DROP_MS);
    }
  }
}

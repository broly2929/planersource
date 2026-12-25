import type pg from 'pg';
import type { Db } from '../db/erreurs.js';
import { enregistrer } from '../planning/historique.js';
import { verrouillerAuteur } from '../planning/projets.js';
import { chiffrer, dechiffrer } from './chiffre.js';
import type { ErreurLecture, LecteurInstance, Lecture } from './client.js';
import type { ProjetV1 } from './planning-v1.js';

/** Instances distantes et leur dernière copie (SPEC §14 points 3 et 4, D-534). Le jeton n'est jamais renvoyé. */
export interface InstanceDistante {
  id: number;
  nom: string;
  adresse: string;
  lue_le: string | null;
  tentee_le: string | null;
  erreur: ErreurLecture | null;
  projets: number;
  liens: number;
}

export async function lireInstances(db: Db, id?: number): Promise<InstanceDistante[]> {
  const { rows } = await db.query<InstanceDistante>(
    `SELECT i.id, i.nom, i.adresse, i.lue_le, i.tentee_le, i.erreur,
            COALESCE(jsonb_array_length(i.copie->'projets'), 0) AS projets,
            (SELECT count(*)::int FROM lien_distant l WHERE l.instance_id = i.id) AS liens
       FROM instance_distante i
      WHERE $1::int IS NULL OR i.id = $1
      ORDER BY lower(i.nom), i.id`,
    [id ?? null],
  );
  return rows;
}

/** Copies lues, pour qui lit les projets : sans adresse. */
export async function lireCatalogue(db: Db) {
  const { rows } = await db.query<{
    id: number;
    nom: string;
    lue_le: string;
    erreur: ErreurLecture | null;
    projets: ProjetV1[];
  }>(
    `SELECT id, nom, lue_le, erreur, copie->'projets' AS projets
       FROM instance_distante WHERE copie IS NOT NULL ORDER BY lower(nom), id`,
  );
  return rows;
}

const trace = (i: { id: number; nom: string; adresse: string }) => ({
  id: i.id,
  nom: i.nom,
  adresse: i.adresse,
});

/** Dans une transaction ; nom déjà pris : erreur 23505. */
export async function creerInstance(
  db: Db,
  par: number,
  secret: string,
  d: { nom: string; adresse: string; jeton: string },
): Promise<number> {
  await verrouillerAuteur(db, par);
  const { rows } = await db.query<{ id: number }>(
    'INSERT INTO instance_distante (nom, adresse, jeton_chiffre) VALUES ($1, $2, $3) RETURNING id',
    [d.nom, d.adresse, chiffrer(secret, d.jeton)],
  );
  const id = rows[0]!.id;
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'instance_distante',
    avant: null,
    apres: trace({ id, ...d }),
  });
  return id;
}

/** Dans une transaction. Une autre adresse sans jeton : refus, le jeton gardé partirait vers un autre serveur. */
export async function modifierInstance(
  db: Db,
  par: number,
  secret: string,
  id: number,
  d: { nom?: string | undefined; adresse?: string | undefined; jeton?: string | undefined },
): Promise<'introuvable' | 'jeton_requis' | 'fait'> {
  await verrouillerAuteur(db, par);
  await db.query('SELECT 1 FROM instance_distante WHERE id = $1 FOR UPDATE', [id]);
  const avant = (await lireInstances(db, id))[0];
  if (!avant) return 'introuvable';
  const apres = { id, nom: d.nom ?? avant.nom, adresse: d.adresse ?? avant.adresse };
  if (apres.adresse !== avant.adresse && d.jeton === undefined) return 'jeton_requis';
  await db.query(
    `UPDATE instance_distante SET nom = $2, adresse = $3, jeton_chiffre = COALESCE($4, jeton_chiffre)
      WHERE id = $1`,
    [id, apres.nom, apres.adresse, d.jeton === undefined ? null : chiffrer(secret, d.jeton)],
  );
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'instance_distante',
    avant: trace(avant),
    apres,
  });
  return 'fait';
}

/** Dans une transaction. Refusée tant qu'un lien l'utilise ; le verrou écarte un lien posé entre-temps. */
export async function supprimerInstance(
  db: Db,
  par: number,
  id: number,
): Promise<'introuvable' | 'utilisee' | 'faite'> {
  await verrouillerAuteur(db, par);
  await db.query('SELECT 1 FROM instance_distante WHERE id = $1 FOR UPDATE', [id]);
  const avant = (await lireInstances(db, id))[0];
  if (!avant) return 'introuvable';
  if (avant.liens > 0) return 'utilisee';
  await db.query('DELETE FROM instance_distante WHERE id = $1', [id]);
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'instance_distante',
    avant: trace(avant),
    apres: null,
  });
  return 'faite';
}

/**
 * Lit l'instance et garde le résultat, hors transaction : aucun verrou n'attend le réseau. Un échec garde la dernière
 * copie. Rien n'est gardé si l'adresse ou le jeton ont changé pendant la lecture. Faux si l'instance n'existe pas.
 */
export async function actualiserInstance(
  db: Db,
  secret: string,
  id: number,
  lire: LecteurInstance,
): Promise<boolean> {
  const { rows } = await db.query<{ adresse: string; jeton_chiffre: string }>(
    'UPDATE instance_distante SET tentee_le = now() WHERE id = $1 RETURNING adresse, jeton_chiffre',
    [id],
  );
  const i = rows[0];
  if (!i) return false;
  const jeton = dechiffrer(secret, i.jeton_chiffre);
  let lecture: Lecture;
  try {
    lecture =
      jeton === null ? { ok: false, erreur: 'jeton_illisible' } : await lire(i.adresse, jeton);
  } catch {
    lecture = { ok: false, erreur: 'injoignable' };
  }
  await db.query(
    `UPDATE instance_distante
        SET erreur = $4, copie = COALESCE($5::jsonb, copie),
            lue_le = CASE WHEN $5::jsonb IS NULL THEN lue_le ELSE now() END
      WHERE id = $1 AND adresse = $2 AND jeton_chiffre = $3`,
    [
      id,
      i.adresse,
      i.jeton_chiffre,
      lecture.ok ? null : lecture.erreur,
      lecture.ok ? JSON.stringify(lecture.copie) : null,
    ],
  );
  return true;
}

const HEURE_MS = 3_600_000;
/** Heure UTC de la relecture de nuit, et attente avant un nouvel essai (SPEC §14 point 4). */
const HEURE_NUIT = 2;
const ATTENTE_MS = 3 * HEURE_MS;

/** Vrai si la copie est antérieure au dernier 02:00 UTC et si la dernière tentative a plus de 3 heures. */
export function aRelire(lueLe: Date | null, tenteeLe: Date | null, maintenant: Date): boolean {
  const nuit = new Date(maintenant);
  nuit.setUTCHours(HEURE_NUIT, 0, 0, 0);
  if (nuit > maintenant) nuit.setUTCDate(nuit.getUTCDate() - 1);
  if (lueLe !== null && lueLe >= nuit) return false;
  return tenteeLe === null || maintenant.getTime() - tenteeLe.getTime() > ATTENTE_MS;
}

/** Relit, l'une après l'autre, les instances dont la copie n'est pas de la nuit. */
export async function relireInstances(
  pool: pg.Pool,
  secret: string,
  maintenant: Date,
  lire: LecteurInstance,
): Promise<void> {
  const { rows } = await pool.query<{ id: number; lue: number | null; tentee: number | null }>(
    `SELECT id, (extract(epoch FROM lue_le) * 1000)::float8 AS lue,
            (extract(epoch FROM tentee_le) * 1000)::float8 AS tentee
       FROM instance_distante ORDER BY id`,
  );
  const date = (ms: number | null) => (ms === null ? null : new Date(ms));
  for (const i of rows) {
    if (aRelire(date(i.lue), date(i.tentee), maintenant)) {
      await actualiserInstance(pool, secret, i.id, lire);
    }
  }
}

/** Relecture de nuit : un passage au démarrage, puis un par heure ; jamais deux à la fois. Renvoie la fonction d'arrêt. */
export function demarrerRelecture(
  relire: () => Promise<void>,
  journal: { error: (o: unknown, message: string) => void },
): () => void {
  let enCours = false;
  const passer = async () => {
    if (enCours) return;
    enCours = true;
    try {
      await relire();
    } catch (err) {
      journal.error({ err }, 'relecture des autres instances en échec');
    } finally {
      enCours = false;
    }
  };
  void passer();
  const minuterie = setInterval(() => void passer(), HEURE_MS);
  minuterie.unref();
  return () => clearInterval(minuterie);
}

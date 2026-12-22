import type { Db } from '../db/erreurs.js';
import { NON_SUPPRIME } from '../db/utilisateurs.js';
import { enregistrer } from './historique.js';
import { verrouillerAuteur } from './projets.js';

/** Champs libres d'une personne (SPEC §3 « Champs libres d'une personne », D-497). Valeurs jamais historisées. */
export interface ChampLibre {
  id: number;
  nom: string;
}

export interface ValeurChamp {
  champ_id: number;
  nom: string;
  valeur: string | null;
}

export const MAX_CHAMPS = 30;

const TRI = 'lower(c.nom), c.id';

/** `valeurs` : nombre de personnes non supprimées qui ont une valeur. */
export async function lireChamps(db: Db): Promise<(ChampLibre & { valeurs: number })[]> {
  const { rows } = await db.query<ChampLibre & { valeurs: number }>(
    `SELECT c.id, c.nom, count(u.id)::int AS valeurs
       FROM champ_libre c
       LEFT JOIN valeur_champ_libre v ON v.champ_id = c.id
       LEFT JOIN utilisateur u ON u.id = v.utilisateur_id AND u.supprime_le IS NULL
      GROUP BY c.id ORDER BY ${TRI}`,
  );
  return rows;
}

export async function champExiste(db: Db, id: number): Promise<boolean> {
  return !!(await db.query('SELECT 1 FROM champ_libre WHERE id = $1', [id])).rowCount;
}

export async function personneExiste(db: Db, id: number, verrou = false): Promise<boolean> {
  const { rowCount } = await db.query(
    `SELECT 1 FROM utilisateur WHERE id = $1 AND ${NON_SUPPRIME}${verrou ? ' FOR UPDATE' : ''}`,
    [id],
  );
  return !!rowCount;
}

/** Dans une transaction. null si la limite de champs est atteinte ; doublon : erreur 23505. */
export async function creerChamp(db: Db, par: number, nom: string): Promise<ChampLibre | null> {
  await verrouillerAuteur(db, par);
  // Sérialise les créations : le nombre de champs lu reste vrai jusqu'à l'écriture.
  await db.query('LOCK TABLE champ_libre IN SHARE ROW EXCLUSIVE MODE');
  const { rows: compte } = await db.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM champ_libre',
  );
  if (compte[0]!.n >= MAX_CHAMPS) return null;
  const { rows } = await db.query<ChampLibre>(
    'INSERT INTO champ_libre (nom) VALUES ($1) RETURNING id, nom',
    [nom],
  );
  const apres = rows[0]!;
  await enregistrer(db, { utilisateurId: par, entite: 'champ_libre', avant: null, apres });
  return apres;
}

/** Dans une transaction. null si le champ n'existe pas ; doublon : erreur 23505. */
export async function renommerChamp(
  db: Db,
  par: number,
  id: number,
  nom: string,
): Promise<ChampLibre | null> {
  await verrouillerAuteur(db, par);
  const lu = await db.query<ChampLibre>(
    'SELECT id, nom FROM champ_libre WHERE id = $1 FOR UPDATE',
    [id],
  );
  const avant = lu.rows[0];
  if (!avant) return null;
  await db.query('UPDATE champ_libre SET nom = $2 WHERE id = $1', [id, nom]);
  const apres = { id, nom };
  await enregistrer(db, { utilisateurId: par, entite: 'champ_libre', avant, apres });
  return apres;
}

/** Dans une transaction ; les valeurs partent avec le champ (cascade). Faux si le champ n'existe pas. */
export async function supprimerChamp(db: Db, par: number, id: number): Promise<boolean> {
  await verrouillerAuteur(db, par);
  const { rows } = await db.query<ChampLibre>(
    'DELETE FROM champ_libre WHERE id = $1 RETURNING id, nom',
    [id],
  );
  const avant = rows[0];
  if (!avant) return false;
  await enregistrer(db, { utilisateurId: par, entite: 'champ_libre', avant, apres: null });
  return true;
}

/** Tous les champs, avec la valeur de la personne ou null. */
export async function lireValeurs(db: Db, utilisateurId: number): Promise<ValeurChamp[]> {
  const { rows } = await db.query<ValeurChamp>(
    `SELECT c.id AS champ_id, c.nom, v.valeur
       FROM champ_libre c
       LEFT JOIN valeur_champ_libre v ON v.champ_id = c.id AND v.utilisateur_id = $1
      ORDER BY ${TRI}`,
    [utilisateurId],
  );
  return rows;
}

/** Dans une transaction ; valeur null : effacée. Rien n'est écrit si la personne ou un champ manque. */
export async function ecrireValeurs(
  db: Db,
  utilisateurId: number,
  valeurs: readonly { champ_id: number; valeur: string | null }[],
): Promise<ValeurChamp[] | 'personne_inconnue' | 'champ_inconnu'> {
  if (!(await personneExiste(db, utilisateurId, true))) return 'personne_inconnue';
  const ids = valeurs.map((v) => v.champ_id);
  const connus = await db.query(
    'SELECT 1 FROM champ_libre WHERE id = ANY($1::int[]) ORDER BY id FOR KEY SHARE',
    [ids],
  );
  if (connus.rowCount !== ids.length) return 'champ_inconnu';
  const posees = valeurs.filter((v) => v.valeur !== null);
  await db.query(
    'DELETE FROM valeur_champ_libre WHERE utilisateur_id = $1 AND champ_id = ANY($2::int[])',
    [utilisateurId, ids],
  );
  await db.query(
    `INSERT INTO valeur_champ_libre (utilisateur_id, champ_id, valeur)
     SELECT $1, * FROM unnest($2::int[], $3::text[])`,
    [utilisateurId, posees.map((v) => v.champ_id), posees.map((v) => v.valeur)],
  );
  return lireValeurs(db, utilisateurId);
}

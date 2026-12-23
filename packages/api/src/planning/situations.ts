import type { Db } from '../db/erreurs.js';
import { enregistrer } from './historique.js';
import { verrouillerAuteur } from './projets.js';
import { chevauche, lireRessource } from './taux.js';

/** Période de situation d'une ressource (SPEC §3 « Situation datée d'une personne », D-495). */
export interface Situation {
  id: number;
  utilisateur_id: number;
  debut: string;
  /** null = période ouverte. */
  fin: string | null;
  statut: 'interne' | 'externe' | null;
  poste: string | null;
  /** null : l'équipe de la fiche s'applique. */
  equipe_id: number | null;
  /** Site d'origine (D-509). */
  site: string | null;
}

export type ChampsSituation = Omit<Situation, 'id' | 'utilisateur_id'>;

const COLONNES = 'id, utilisateur_id, debut, fin, statut, poste, equipe_id, site';

export async function lireSituations(db: Db, utilisateurId: number): Promise<Situation[]> {
  const { rows } = await db.query<Situation>(
    `SELECT ${COLONNES} FROM situation WHERE utilisateur_id = $1 ORDER BY debut, id`,
    [utilisateurId],
  );
  return rows;
}

export async function lireUneSituation(db: Db, id: number): Promise<Situation | null> {
  const { rows } = await db.query<Situation>(`SELECT ${COLONNES} FROM situation WHERE id = $1`, [
    id,
  ]);
  return rows[0] ?? null;
}

/** Refus métier d'une écriture de situation, traduit par la route. */
export class RefusSituation extends Error {
  constructor(
    readonly motif: 'non_ressource' | 'dates' | 'vide' | 'equipe_inconnue' | 'chevauchement',
  ) {
    super(motif);
    this.name = 'RefusSituation';
  }
}

/**
 * Verrous dans l'ordre des autres écritures (SEC-172) : l'auteur, puis l'équipe nommée, puis la personne (par l'appelant).
 * Une équipe inconnue est refusée plus loin, à son rang.
 */
async function verrouiller(db: Db, par: number, equipeId: number | null): Promise<void> {
  await verrouillerAuteur(db, par);
  if (equipeId !== null) {
    await db.query('SELECT 1 FROM equipe WHERE id = $1 FOR KEY SHARE', [equipeId]);
  }
}

/** Contrôles communs (dans la transaction, ligne utilisateur verrouillée) ; l'équipe est gardée jusqu'à l'écriture. */
async function controler(db: Db, utilisateurId: number, p: ChampsSituation, exclure?: number) {
  if (p.fin !== null && p.fin < p.debut) throw new RefusSituation('dates');
  if (p.statut === null && p.poste === null && p.equipe_id === null && p.site === null) {
    throw new RefusSituation('vide');
  }
  if (p.equipe_id !== null) {
    const { rowCount } = await db.query('SELECT 1 FROM equipe WHERE id = $1 FOR KEY SHARE', [
      p.equipe_id,
    ]);
    if (!rowCount) throw new RefusSituation('equipe_inconnue');
  }
  if (chevauche(await lireSituations(db, utilisateurId), p, exclure)) {
    throw new RefusSituation('chevauchement');
  }
}

/** Dans une transaction. null si l'utilisateur n'existe pas. */
export async function creerSituation(
  db: Db,
  par: number,
  utilisateurId: number,
  d: ChampsSituation,
): Promise<Situation | null> {
  await verrouiller(db, par, d.equipe_id);
  const ressource = await lireRessource(db, utilisateurId, true);
  if (!ressource) return null;
  if (!ressource.est_ressource) throw new RefusSituation('non_ressource');
  await controler(db, utilisateurId, d);
  const { rows } = await db.query<Situation>(
    `INSERT INTO situation (utilisateur_id, debut, fin, statut, poste, equipe_id, site)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLONNES}`,
    [utilisateurId, d.debut, d.fin, d.statut, d.poste, d.equipe_id, d.site],
  );
  const s = rows[0]!;
  await enregistrer(db, { utilisateurId: par, entite: 'situation', avant: null, apres: s });
  return s;
}

/** Dans une transaction. null si la période n'existe pas. */
export async function modifierSituation(
  db: Db,
  par: number,
  id: number,
  champs: Partial<ChampsSituation>,
): Promise<Situation | null> {
  const lu = await lireUneSituation(db, id);
  if (!lu) return null;
  await verrouiller(db, par, champs.equipe_id === undefined ? lu.equipe_id : champs.equipe_id);
  const ressource = await lireRessource(db, lu.utilisateur_id, true);
  if (!ressource) return null;
  if (!ressource.est_ressource) throw new RefusSituation('non_ressource');
  const avant = await lireUneSituation(db, id);
  if (!avant) return null;
  const voulu = { ...avant, ...champs };
  await controler(db, avant.utilisateur_id, voulu, id);
  const { rows } = await db.query<Situation>(
    `UPDATE situation SET debut = $2, fin = $3, statut = $4, poste = $5, equipe_id = $6, site = $7 WHERE id = $1
     RETURNING ${COLONNES}`,
    [id, voulu.debut, voulu.fin, voulu.statut, voulu.poste, voulu.equipe_id, voulu.site],
  );
  const apres = rows[0]!;
  await enregistrer(db, { utilisateurId: par, entite: 'situation', avant, apres });
  return apres;
}

/** Dans une transaction. Faux si la période n'existe pas, ou si la personne est supprimée. */
export async function supprimerSituation(db: Db, par: number, id: number): Promise<boolean> {
  await verrouillerAuteur(db, par);
  const lu = await lireUneSituation(db, id);
  if (!lu || !(await lireRessource(db, lu.utilisateur_id, true))) return false;
  const { rows } = await db.query<Situation>(
    `DELETE FROM situation WHERE id = $1 RETURNING ${COLONNES}`,
    [id],
  );
  const avant = rows[0];
  if (!avant) return false;
  await enregistrer(db, { utilisateurId: par, entite: 'situation', avant, apres: null });
  return true;
}

/**
 * Suppression d'une équipe (point 5), dans la transaction de l'appelant : faux si la situation d'une personne non
 * supprimée la nomme ; sinon l'équipe est effacée des situations des personnes supprimées, historisée.
 */
export async function detacherSituations(db: Db, par: number, equipeId: number): Promise<boolean> {
  const { rows } = await db.query<{ id: number; supprime: boolean }>(
    `SELECT s.id, u.supprime_le IS NOT NULL AS supprime
       FROM situation s JOIN utilisateur u ON u.id = s.utilisateur_id
      WHERE s.equipe_id = $1 ORDER BY s.id FOR UPDATE OF s`,
    [equipeId],
  );
  if (rows.some((r) => !r.supprime)) return false;
  for (const { id } of rows) {
    const avant = (await lireUneSituation(db, id))!;
    await db.query('UPDATE situation SET equipe_id = NULL WHERE id = $1', [id]);
    const apres = { ...avant, equipe_id: null };
    await enregistrer(db, { utilisateurId: par, entite: 'situation', avant, apres });
  }
  return true;
}

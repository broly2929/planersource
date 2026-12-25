import type { Db } from '../db/erreurs.js';
import { enregistrer } from './historique.js';
import { verrouillerAuteur } from './projets.js';
import { chevauche, lireRessource } from './taux.js';

/** Période d'efficacité d'une ressource (SPEC §5.6 « EQUIPE, API et stockage », D-446). */
export interface Efficacite {
  id: number;
  utilisateur_id: number;
  debut: string;
  /** null = période ouverte. */
  fin: string | null;
  valeur: number;
}

const COLONNES = 'id, utilisateur_id, debut, fin, valeur';

export async function lireEfficacites(db: Db, utilisateurId: number): Promise<Efficacite[]> {
  const { rows } = await db.query<Efficacite>(
    `SELECT ${COLONNES} FROM efficacite WHERE utilisateur_id = $1 ORDER BY debut, id`,
    [utilisateurId],
  );
  return rows;
}

export async function lireUneEfficacite(db: Db, id: number): Promise<Efficacite | null> {
  const { rows } = await db.query<Efficacite>(`SELECT ${COLONNES} FROM efficacite WHERE id = $1`, [
    id,
  ]);
  return rows[0] ?? null;
}

/** Refus métier d'une écriture d'efficacité, traduit par la route. */
export class RefusEfficacite extends Error {
  constructor(readonly motif: 'non_ressource' | 'chevauchement' | 'dates') {
    super(motif);
    this.name = 'RefusEfficacite';
  }
}

type Champs = { debut: string; fin: string | null; valeur: number };

/** Contrôles communs (dans la transaction, ligne utilisateur verrouillée). */
async function controler(db: Db, utilisateurId: number, p: Champs, exclure?: number) {
  if (p.fin !== null && p.fin < p.debut) throw new RefusEfficacite('dates');
  if (chevauche(await lireEfficacites(db, utilisateurId), p, exclure)) {
    throw new RefusEfficacite('chevauchement');
  }
}

/** Dans une transaction. null si l'utilisateur n'existe pas. */
export async function creerEfficacite(
  db: Db,
  par: number,
  utilisateurId: number,
  d: Champs,
): Promise<Efficacite | null> {
  await verrouillerAuteur(db, par); // avant la personne (SEC-172)
  const ressource = await lireRessource(db, utilisateurId, true);
  if (!ressource) return null;
  if (!ressource.est_ressource) throw new RefusEfficacite('non_ressource');
  await controler(db, utilisateurId, d);
  const { rows } = await db.query<Efficacite>(
    `INSERT INTO efficacite (utilisateur_id, debut, fin, valeur) VALUES ($1, $2, $3, $4)
     RETURNING ${COLONNES}`,
    [utilisateurId, d.debut, d.fin, d.valeur],
  );
  const e = rows[0]!;
  await enregistrer(db, { utilisateurId: par, entite: 'efficacite', avant: null, apres: e });
  return e;
}

/** Dans une transaction. null si la période n'existe pas. */
export async function modifierEfficacite(
  db: Db,
  par: number,
  id: number,
  champs: Partial<Champs>,
): Promise<Efficacite | null> {
  await verrouillerAuteur(db, par);
  const lu = await lireUneEfficacite(db, id);
  if (!lu) return null;
  await lireRessource(db, lu.utilisateur_id, true);
  const avant = await lireUneEfficacite(db, id);
  if (!avant) return null;
  const voulu = { ...avant, ...champs };
  await controler(db, avant.utilisateur_id, voulu, id);
  const { rows } = await db.query<Efficacite>(
    `UPDATE efficacite SET debut = $2, fin = $3, valeur = $4 WHERE id = $1 RETURNING ${COLONNES}`,
    [id, voulu.debut, voulu.fin, voulu.valeur],
  );
  const apres = rows[0]!;
  await enregistrer(db, { utilisateurId: par, entite: 'efficacite', avant, apres });
  return apres;
}

/** Dans une transaction. Faux si la période n'existe pas. */
export async function supprimerEfficacite(db: Db, par: number, id: number): Promise<boolean> {
  await verrouillerAuteur(db, par);
  const { rows } = await db.query<Efficacite>(
    `DELETE FROM efficacite WHERE id = $1 RETURNING ${COLONNES}`,
    [id],
  );
  const avant = rows[0];
  if (!avant) return false;
  await enregistrer(db, { utilisateurId: par, entite: 'efficacite', avant, apres: null });
  return true;
}

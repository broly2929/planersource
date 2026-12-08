import type { Db } from '../db/erreurs.js';
import { enregistrer, verrouiller } from './historique.js';
import { verrouillerGraphe } from './verrou-graphe.js';

export interface Dependance {
  id: number;
  projet_id: number;
  predecesseur_id: number;
  successeur_id: number;
  type: string;
  delai: number;
}

const COLONNES = 'id, projet_id, predecesseur_id, successeur_id, type, delai';
const COLONNES_D = 'd.id, d.projet_id, d.predecesseur_id, d.successeur_id, d.type, d.delai';

/** Dépendances internes au projet (les deux extrémités dans le projet ; D-303 : pas les liens vers un autre projet). */
export async function lireDependances(db: Db, projetId: number): Promise<Dependance[]> {
  const { rows } = await db.query<Dependance>(
    `SELECT ${COLONNES_D}
       FROM dependance d JOIN element ep ON ep.id = d.predecesseur_id
      WHERE d.projet_id = $1 AND ep.projet_id = $1 ORDER BY d.id`,
    [projetId],
  );
  return rows;
}

/**
 * Extrémités d'une dépendance entre projets (§3, D-303 (5) (viii)) : aucun des projets n'est un modèle, clos,
 * ni sous un ancêtre clos (ou modèle).
 */
export async function extremitesOuvertes(db: Db, projets: readonly number[]): Promise<boolean> {
  const { rows } = await db.query<{ ok: boolean }>(
    `WITH RECURSIVE chaine (id, parent_id, clos, est_modele) AS (
       SELECT id, parent_id, clos, est_modele FROM projet WHERE id = ANY($1::int[])
       UNION ALL
       SELECT p.id, p.parent_id, p.clos, p.est_modele FROM projet p JOIN chaine c ON p.id = c.parent_id
     )
     SELECT NOT EXISTS (SELECT 1 FROM chaine WHERE clos OR est_modele) AS ok`,
    [projets],
  );
  return rows[0]?.ok === true;
}

/** Projet d'un élément, null s'il n'existe pas. */
export async function projetDeElement(db: Db, id: number): Promise<number | null> {
  const { rows } = await db.query<{ projet_id: number }>(
    'SELECT projet_id FROM element WHERE id = $1',
    [id],
  );
  return rows[0]?.projet_id ?? null;
}

/**
 * Historique de la suppression d'une dépendance (§3, D-303 (d)) : une entrée dans son projet (celui du
 * successeur) et, pour une dépendance entre projets, une autre dans le projet du prédécesseur.
 */
async function historiserSuppression(
  db: Db,
  par: number,
  avant: Dependance,
  projetPredecesseur: number | null,
): Promise<void> {
  const projets = [avant.projet_id];
  if (projetPredecesseur !== null && projetPredecesseur !== avant.projet_id) {
    projets.push(projetPredecesseur);
  }
  for (const projetId of projets) {
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'dependance',
      avant,
      apres: null,
      projetId,
    });
  }
}

/**
 * Avant la suppression d'éléments (et la cascade de leurs dépendances) : historise la suppression de chaque
 * dépendance entre projets qui touche l'un d'eux, dans les deux projets (§3, D-303 (d)). Les dépendances
 * internes disparaissent sans entrée (une seule entrée par suppression, D-034). Dans une transaction.
 */
export async function historiserLiensExternesSupprimes(
  db: Db,
  par: number,
  elements: readonly number[],
): Promise<void> {
  const { rows } = await db.query<Dependance & { projet_predecesseur: number }>(
    `SELECT ${COLONNES_D}, ep.projet_id AS projet_predecesseur
       FROM dependance d JOIN element ep ON ep.id = d.predecesseur_id
      WHERE ep.projet_id <> d.projet_id
        AND (d.predecesseur_id = ANY($1::int[]) OR d.successeur_id = ANY($1::int[]))
      ORDER BY d.id`,
    [elements],
  );
  for (const { projet_predecesseur: projetPredecesseur, ...avant } of rows) {
    await historiserSuppression(db, par, avant, projetPredecesseur);
  }
}

export async function lireDependance(db: Db, id: number): Promise<Dependance | null> {
  const { rows } = await db.query<Dependance>(`SELECT ${COLONNES} FROM dependance WHERE id = $1`, [
    id,
  ]);
  return rows[0] ?? null;
}

export interface NouvelleDependance {
  predecesseur_id: number;
  successeur_id: number;
  type: string;
  delai: number;
}

/** Sans transaction interne (l'appelant l'ouvre) : écriture et historique, atomiques. */
export async function creerDependance(
  db: Db,
  par: number,
  projetId: number,
  d: NouvelleDependance,
): Promise<Dependance> {
  // Le déclencheur `dependance_controles` prend le verrou du graphe : pris ici d'abord, avec un délai (SEC-41,
  // D-412 (4)).
  await verrouillerGraphe(db);
  const { rows } = await db.query<Dependance>(
    `INSERT INTO dependance (projet_id, predecesseur_id, successeur_id, type, delai)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${COLONNES}`,
    [projetId, d.predecesseur_id, d.successeur_id, d.type, d.delai],
  );
  const dependance = rows[0]!;
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'dependance',
    avant: null,
    apres: dependance,
    projetId,
  });
  return dependance;
}

/** Dans une transaction : l'historique et la modification sont atomiques. */
export async function modifierDependance(
  db: Db,
  par: number,
  id: number,
  d: Pick<Dependance, 'type' | 'delai'>,
): Promise<Dependance | null> {
  await verrouiller(db, 'dependance', id);
  const avant = await lireDependance(db, id);
  const { rows } = await db.query<Dependance>(
    `UPDATE dependance SET type = $2, delai = $3 WHERE id = $1 RETURNING ${COLONNES}`,
    [id, d.type, d.delai],
  );
  const apres = rows[0] ?? null;
  if (avant && apres) {
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'dependance',
      avant,
      apres,
      projetId: apres.projet_id,
    });
  }
  return apres;
}

/** Dans une transaction. Dépendance entre projets : entrée dans les deux projets (D-303 (d)). */
export async function supprimerDependance(db: Db, par: number, id: number): Promise<void> {
  const avant = await lireDependance(db, id);
  const projetPredecesseur = avant ? await projetDeElement(db, avant.predecesseur_id) : null;
  await db.query('DELETE FROM dependance WHERE id = $1', [id]);
  if (avant) await historiserSuppression(db, par, avant, projetPredecesseur);
}

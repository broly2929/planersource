import type { Db } from '../db/erreurs.js';

/**
 * Lignes sans ressource (SPEC « Lignes sans ressource (rex-accueil, D-316) »). Règle unique, calculée en SQL et lue par toutes
 * les routes qui portent `sans_ressource` : lecture seule, aucun montant.
 *
 * Un élément est « avec ressource » si une assignation existe sur lui ou sur un de ses descendants ; un projet l'est si
 * une assignation existe sur un de ses éléments ou sur ceux d'un de ses sous-projets, à toute profondeur. Le complément,
 * `sans_ressource`, vaut toujours `false` pour un jalon (une assignation ne porte que sur une activité).
 */

/** Identifiants des éléments des projets donnés dont la sous-arborescence (eux compris) porte une assignation. */
export async function elementsAvecRessource(db: Db, projetIds: number[]): Promise<Set<number>> {
  if (projetIds.length === 0) return new Set();
  const { rows } = await db.query<{ id: number }>(
    `WITH RECURSIVE montee (id) AS (
       SELECT s.activite_id FROM assignation s JOIN element e ON e.id = s.activite_id
        WHERE e.projet_id = ANY($1)
       UNION
       SELECT e.parent_id FROM element e JOIN montee m ON e.id = m.id WHERE e.parent_id IS NOT NULL)
     SELECT id FROM montee`,
    [projetIds],
  );
  return new Set(rows.map((r) => r.id));
}

/** Identifiants des projets (modèles compris) dont un élément, ou un élément d'un sous-projet, porte une assignation. */
export async function projetsAvecRessource(db: Db): Promise<Set<number>> {
  const { rows } = await db.query<{ id: number }>(
    `WITH RECURSIVE montee (id) AS (
       SELECT DISTINCT e.projet_id FROM assignation s JOIN element e ON e.id = s.activite_id
       UNION
       SELECT p.parent_id FROM projet p JOIN montee m ON p.id = m.id WHERE p.parent_id IS NOT NULL)
     SELECT id FROM montee`,
  );
  return new Set(rows.map((r) => r.id));
}

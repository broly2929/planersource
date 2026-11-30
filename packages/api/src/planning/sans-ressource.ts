import type { Db } from '../db/erreurs.js';

/**
 * Lignes sans ressource (SPEC « Lignes sans ressource », D-316, règle modifiée par D-320). Règle unique, calculée en SQL et
 * lue par toutes les routes qui portent `sans_ressource` : lecture seule, aucun montant.
 *
 * Une ligne est grisée quand sa colonne Ressources est vide : une activité est « avec ressource » si elle porte elle-même une
 * assignation (sous-activités ignorées). Un projet ne porte jamais d'assignation propre : `sans_ressource` vaut toujours
 * `true` (aucune requête). Un jalon n'est jamais sans ressource (une assignation ne porte que sur une activité).
 */

/** Identifiants des éléments des projets donnés qui portent eux-mêmes une assignation (pas de montée vers les parents). */
export async function elementsAvecRessource(db: Db, projetIds: number[]): Promise<Set<number>> {
  if (projetIds.length === 0) return new Set();
  const { rows } = await db.query<{ id: number }>(
    `SELECT DISTINCT s.activite_id AS id FROM assignation s JOIN element e ON e.id = s.activite_id
      WHERE e.projet_id = ANY($1)`,
    [projetIds],
  );
  return new Set(rows.map((r) => r.id));
}

/**
 * Arbre des éléments d'un projet avec WBS et chemin des parents (SPEC « Imputations … », point 6 de D-342, et
 * « Chemin des parents : Accueil et Pilotage », D-343) : un seul calcul, partagé par la Feuille de temps, le planning
 * d'une ressource de l'Accueil et les données fines de Pilotage.
 */
import type { Db } from '../db/erreurs.js';
import type { Parent } from '../charge/chemin.js';

/**
 * Fragment SQL `classes AS (…), arbre AS (…)` d'une requête `WITH RECURSIVE` : `arbre (id, projet_id, wbs, chemin,
 * parents)` pour les projets de `selectionProjets` (une sous-requête qui renvoie `projet_id`). WBS = rang parmi les
 * frères (par `rang`), `chemin` = clé de tri, `parents` = activités parentes `{ id, wbs, nom }` de la racine au parent.
 */
export const sqlArbreAvecParents = (selectionProjets: string): string => `
       classes AS (
         SELECT id, parent_id, projet_id,
                row_number() OVER (PARTITION BY projet_id, parent_id ORDER BY rang) AS pos
           FROM element WHERE projet_id IN (${selectionProjets})),
       arbre AS (
         SELECT id, projet_id, pos::text AS wbs, lpad(pos::text, 9, '0') AS chemin,
                '[]'::jsonb AS parents
           FROM classes WHERE parent_id IS NULL
         UNION ALL
         SELECT c.id, c.projet_id, a.wbs || '.' || c.pos, a.chemin || '.' || lpad(c.pos::text, 9, '0'),
                a.parents || jsonb_build_array(
                  jsonb_build_object('id', a.id, 'wbs', a.wbs, 'nom', ea.nom))
           FROM classes c JOIN arbre a ON c.parent_id = a.id JOIN element ea ON ea.id = a.id)`;

/** Activités parentes (de la racine vers le parent direct) de chaque activité demandée ; vide sans parent. */
export async function lireParentsActivites(
  db: Db,
  idsActivites: number[],
): Promise<Map<number, Parent[]>> {
  const resultat = new Map<number, Parent[]>();
  if (idsActivites.length === 0) return resultat;
  const { rows } = await db.query<{ id: number; parents: Parent[] }>(
    `WITH RECURSIVE ${sqlArbreAvecParents('SELECT projet_id FROM element WHERE id = ANY($1::int[])')}
     SELECT id, parents FROM arbre WHERE id = ANY($1::int[])`,
    [idsActivites],
  );
  for (const r of rows) resultat.set(r.id, r.parents);
  return resultat;
}

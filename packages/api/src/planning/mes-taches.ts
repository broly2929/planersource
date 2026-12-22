import type { Db } from '../db/erreurs.js';
import { lireWbsProjets } from './arbre-wbs.js';

/** Mes tâches (lot 6b, D-148 (3), (10)) : lecture seule des assignations ouvertes d'un utilisateur. */
export interface MaTache {
  assignation_id: number;
  projet: { code: string; nom: string };
  activite: { nom: string; wbs: string };
  charge_assignee: number;
  charge_reelle: number;
  reste_a_faire: number;
  debut_planifie: string | null;
  fin_planifiee: string | null;
}

export interface Ligne {
  assignation_id: number;
  projet_id: number;
  activite_id: number;
  code: string;
  projet_nom: string;
  activite_nom: string;
  charge_assignee: number;
  charge_reelle: number;
  reste_a_faire: number;
  debut_planifie: string | null;
  fin_planifiee: string | null;
  drapeaux: string[];
}

/** Numéro WBS et rang dans l'ordre WBS d'une ligne retenue. */
export type InfoWbs = (r: Ligne) => { wbs: string; ordre: number };

/** Ordre des dates planifiées : null en dernier. */
export function comparerDates(x: string | null, y: string | null): number {
  if (x === y) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  return x < y ? -1 : 1;
}

/** Ordre « projet lisible » : code sans casse, puis projet, puis rang WBS. */
export function comparerProjetWbs(x: Ligne, y: Ligne, info: InfoWbs): number {
  const cx = x.code.toLowerCase();
  const cy = y.code.toLowerCase();
  if (cx !== cy) return cx < cy ? -1 : 1;
  if (x.projet_id !== y.projet_id) return x.projet_id - y.projet_id;
  return info(x).ordre - info(y).ordre;
}

/**
 * Assignations de l'utilisateur sur des activités ouvertes de projets ordinaires ouverts ; sont exclues
 * celles dont une activité ancêtre est close ou dont le projet a un projet ancêtre clos (D-148 (10)).
 * Tri : début planifié (null en dernier), code du projet sans tenir compte de la casse, numéro WBS.
 */
export async function lireLignesRetenues(
  db: Db,
  utilisateurId: number,
): Promise<{ rows: Ligne[]; info: InfoWbs }> {
  const { rows } = await db.query<Ligne>(
    // Projets fermés et ancêtres clos calculés une fois pour toutes les lignes (D-480, même méthode que Priorités).
    `WITH RECURSIVE
       ouvertes AS MATERIALIZED (
         SELECT s.id AS assignation_id, p.id AS projet_id, a.id AS activite_id, p.code,
                p.nom AS projet_nom, e.nom AS activite_nom, s.charge_assignee, s.charge_reelle,
                s.reste_a_faire, a.debut_planifie, a.fin_planifiee, a.drapeaux, e.parent_id
           FROM assignation s
           JOIN activite a ON a.id = s.activite_id
           JOIN element e ON e.id = a.id
           JOIN projet p ON p.id = e.projet_id
          WHERE s.ressource_id = $1 AND NOT a.close AND NOT p.est_modele),
       chaine (projet_id, ancetre_id) AS (
         SELECT DISTINCT projet_id, projet_id FROM ouvertes
         UNION
         SELECT c.projet_id, p.parent_id FROM chaine c JOIN projet p ON p.id = c.ancetre_id
          WHERE p.parent_id IS NOT NULL),
       fermes AS (
         SELECT c.projet_id FROM chaine c JOIN projet p ON p.id = c.ancetre_id WHERE p.clos),
       ascendance (parent_id, ancetre_id) AS (
         SELECT DISTINCT parent_id, parent_id FROM ouvertes WHERE parent_id IS NOT NULL
         UNION
         SELECT c.parent_id, x.parent_id FROM ascendance c JOIN element x ON x.id = c.ancetre_id
          WHERE x.parent_id IS NOT NULL),
       sous_close AS (
         SELECT c.parent_id FROM ascendance c JOIN activite a ON a.id = c.ancetre_id WHERE a.close)
     SELECT assignation_id, projet_id, activite_id, code, projet_nom, activite_nom, charge_assignee,
            charge_reelle, reste_a_faire, debut_planifie, fin_planifiee, drapeaux
       FROM ouvertes o
      WHERE NOT EXISTS (SELECT 1 FROM fermes f WHERE f.projet_id = o.projet_id)
        AND NOT EXISTS (SELECT 1 FROM sous_close c WHERE c.parent_id = o.parent_id)`,
    [utilisateurId],
  );
  // Numéro WBS et rang dans l'ordre WBS des seuls projets des lignes, en une requête (même calcul que le
  // planning ; SEC-46, D-412 (2)).
  const wbs = await lireWbsProjets(db, [...new Set(rows.map((r) => r.projet_id))]);
  const info: InfoWbs = (r) => wbs.get(r.activite_id)!;
  return { rows, info };
}

/** Mes tâches : lignes retenues, triées début planifié (null en dernier), code du projet, WBS. */
export async function lireMesTaches(db: Db, utilisateurId: number): Promise<MaTache[]> {
  const { rows, info } = await lireLignesRetenues(db, utilisateurId);
  rows.sort(
    (x, y) => comparerDates(x.debut_planifie, y.debut_planifie) || comparerProjetWbs(x, y, info),
  );
  return rows.map((r) => ({
    assignation_id: r.assignation_id,
    projet: { code: r.code, nom: r.projet_nom },
    activite: { nom: r.activite_nom, wbs: info(r).wbs },
    charge_assignee: r.charge_assignee,
    charge_reelle: r.charge_reelle,
    reste_a_faire: r.reste_a_faire,
    debut_planifie: r.debut_planifie,
    fin_planifiee: r.fin_planifiee,
  }));
}

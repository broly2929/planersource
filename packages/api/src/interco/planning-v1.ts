import type { Db } from '../db/erreurs.js';

/** Version du format échangé entre instances (SPEC §14 point 2) ; toute évolution incompatible change aussi l'adresse. */
export const VERSION_INTERCO = 1;

export interface JalonV1 {
  id: number;
  nom: string;
  date: string | null;
}

export interface ProjetV1 {
  id: number;
  code: string;
  nom: string;
  parent_id: number | null;
  debut: string | null;
  fin: string | null;
  clos: boolean;
  charge: number;
  reel: number;
  reste: number;
  jalons: JalonV1[];
}

/**
 * Projets ouverts par un jeton : ses racines et leurs sous-projets, modèles exclus. Ni montant, ni personne, ni activité.
 * Un projet donné devenu un sous-projet reste donné, avec ses propres sous-projets.
 */
export async function lirePlanningV1(db: Db, jetonId: number): Promise<ProjetV1[]> {
  const { rows } = await db.query<ProjetV1>(
    `WITH RECURSIVE donnes (id) AS (
       SELECT p.id FROM jeton_instance_projet l JOIN projet p ON p.id = l.projet_id
        WHERE l.jeton_id = $1 AND NOT p.est_modele
       UNION
       SELECT p.id FROM projet p JOIN donnes d ON p.parent_id = d.id WHERE NOT p.est_modele),
     charges AS (
       SELECT s.projet_id, sum(s.charge_assignee) AS charge, sum(s.charge_reelle) AS reel,
              sum(s.reste_a_faire) AS reste
         FROM assignation s JOIN donnes d ON d.id = s.projet_id GROUP BY s.projet_id),
     jalons AS (
       SELECT e.projet_id,
              jsonb_agg(jsonb_build_object('id', e.id, 'nom', e.nom,
                                           'date', COALESCE(j.date_planifiee, j.date_validee))
                        ORDER BY e.id) AS liste
         FROM jalon j JOIN element e ON e.id = j.id JOIN donnes d ON d.id = e.projet_id
        GROUP BY e.projet_id)
     SELECT p.id, p.code, p.nom,
            CASE WHEN p.parent_id IN (SELECT id FROM donnes) THEN p.parent_id END AS parent_id,
            p.debut_planifie AS debut, p.fin_planifiee AS fin, p.clos,
            COALESCE(c.charge, 0) AS charge, COALESCE(c.reel, 0) AS reel, COALESCE(c.reste, 0) AS reste,
            COALESCE(j.liste, '[]') AS jalons
       FROM donnes d JOIN projet p ON p.id = d.id
       LEFT JOIN charges c ON c.projet_id = p.id
       LEFT JOIN jalons j ON j.projet_id = p.id
      ORDER BY p.id`,
    [jetonId],
  );
  return rows;
}

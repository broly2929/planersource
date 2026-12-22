// Anciens calculs (commit 2078b502, `charge/donnees.ts`, `charge/lecture-mesures.ts`, `arretes/photo.ts`,
// `planning/mes-taches.ts`), requêtes recopiées telles quelles comme référence de VOL-4 à VOL-9 (D-480) : les nouvelles
// lectures doivent donner les mêmes valeurs. Ne pas modifier.
import type { Db } from '../src/db/erreurs.js';
import type { JourMesure } from '../src/charge/mesures.js';

export interface PaireAncienne {
  ressource_id: number;
  projet_id: number;
  element_id: number;
  jours: JourMesure[];
}

/** Un jour par ligne, pour toutes les paires (ressource, activité), triées par activité puis ressource. */
export async function lireJoursAncien(db: Db): Promise<PaireAncienne[]> {
  const { rows } = await db.query<{
    ressource_id: number;
    element_id: number;
    projet_id: number;
    jour: string;
    charge: string;
    nature: 'imputation' | 'planifie';
    non_valide: boolean;
  }>(
    `SELECT s.ressource_id, s.activite_id AS element_id, s.projet_id, i.jour::text AS jour,
            i.charge::text AS charge, 'imputation' AS nature,
            NOT EXISTS (SELECT 1 FROM feuille_temps f
                          JOIN validation_feuille v ON v.feuille_id = f.id AND v.projet_id = s.projet_id
                         WHERE f.ressource_id = s.ressource_id
                           AND i.jour BETWEEN f.lundi AND f.lundi + 6) AS non_valide
       FROM imputation i
       JOIN assignation s ON s.id = i.assignation_id
     UNION ALL
     SELECT s.ressource_id, s.activite_id, s.projet_id, t.jour::text, t.charge::text, 'planifie', false
       FROM travail_planifie t
       JOIN assignation s ON s.id = t.assignation_id`,
  );
  const paires = new Map<string, PaireAncienne>();
  for (const r of rows) {
    const cle = `${r.ressource_id}:${r.element_id}`;
    let p = paires.get(cle);
    if (!p) {
      p = {
        ressource_id: r.ressource_id,
        projet_id: r.projet_id,
        element_id: r.element_id,
        jours: [],
      };
      paires.set(cle, p);
    }
    p.jours.push({
      jour: r.jour,
      charge: Number(r.charge),
      nature: r.nature,
      non_valide: r.non_valide,
    });
  }
  return [...paires.values()].sort(
    (x, y) => x.element_id - y.element_id || x.ressource_id - y.ressource_id,
  );
}

/** Ancienne requête des données fines : `$1` et `$2`, bornes de la période (fin exclue). */
export const SQL_CHARGE_ANCIENNE = `WITH brut AS (
       SELECT s.ressource_id, s.activite_id, to_char(t.jour, 'YYYY-MM') AS mois,
              0::numeric AS reel, t.charge AS planifie
         FROM travail_planifie t
         JOIN assignation s ON s.id = t.assignation_id
        WHERE t.jour >= $1::date AND t.jour < $2::date
       UNION ALL
       SELECT s.ressource_id, s.activite_id, to_char(i.jour, 'YYYY-MM'), i.charge, 0::numeric
         FROM imputation i
         JOIN assignation s ON s.id = i.assignation_id
        WHERE i.jour >= $1::date AND i.jour < $2::date)
     SELECT b.ressource_id, e.projet_id, e.id AS element_id, b.mois,
            sum(b.planifie)::float8 AS planifie, sum(b.reel)::float8 AS reel
       FROM brut b
       JOIN element e ON e.id = b.activite_id
       JOIN projet p ON p.id = e.projet_id
      WHERE NOT p.est_modele
      GROUP BY b.ressource_id, e.projet_id, e.id, b.mois`;

/** Ancienne requête des lignes ouvertes d'une ressource (`$1`) : Mes tâches et planning d'une ressource. */
export const SQL_LIGNES_ANCIENNES = `SELECT s.id AS assignation_id, p.id AS projet_id, a.id AS activite_id, p.code,
            p.nom AS projet_nom, e.nom AS activite_nom, s.charge_assignee, s.charge_reelle,
            s.reste_a_faire, a.debut_planifie, a.fin_planifiee, a.drapeaux
       FROM assignation s
       JOIN activite a ON a.id = s.activite_id
       JOIN element e ON e.id = a.id
       JOIN projet p ON p.id = e.projet_id
      WHERE s.ressource_id = $1 AND NOT a.close AND NOT p.est_modele
        AND NOT EXISTS (
          WITH RECURSIVE chaine (id, parent_id, clos) AS (
            SELECT id, parent_id, clos FROM projet WHERE id = p.id
            UNION ALL
            SELECT q.id, q.parent_id, q.clos FROM projet q JOIN chaine c ON q.id = c.parent_id)
          SELECT 1 FROM chaine WHERE clos)
        AND NOT EXISTS (
          WITH RECURSIVE ancetres (id, parent_id) AS (
            SELECT id, parent_id FROM element WHERE id = e.parent_id
            UNION ALL
            SELECT x.id, x.parent_id FROM element x JOIN ancetres c ON x.id = c.parent_id)
          SELECT 1 FROM ancetres JOIN activite ac ON ac.id = ancetres.id WHERE ac.close)`;

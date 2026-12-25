import type { Db } from '../db/erreurs.js';
import { lireChargesDistantes } from '../interco/liens.js';

/**
 * Enveloppe (SPEC §5.6 « Enveloppe : charge globale et détail », D-516, D-517) : activité parente EQUIPE qui porte une
 * charge commune ou des assignations, la plus haute de sa branche. Lecture seule, rien n'est stocké.
 */

/** Condition SQL : l'activité `a` est une activité parente EQUIPE garnie. */
const GARNIE = `a.mode = 'EQUIPE'
  AND EXISTS (SELECT 1 FROM element c WHERE c.parent_id = a.id)
  AND (a.charge_commune IS NOT NULL OR EXISTS (SELECT 1 FROM assignation g WHERE g.activite_id = a.id))`;

/**
 * Charge commune restante des activités EQUIPE des projets donnés, en centièmes (D-446 point 4) : charge commune moins la
 * somme des imputations × efficacité de la ressource le jour imputé (1 hors période), au centième supérieur, ≥ 0. Charge
 * commune absente : 0 pour une feuille, activité omise pour une parente (D-517 point 3). La charge d'un projet d'une autre
 * instance relié à l'activité en est retirée, comme un détail (SPEC §14 point 6).
 */
export async function lireRestesCommuns(
  db: Db,
  projetIds: readonly number[],
  /** Ces activités seulement. */
  ids: readonly number[] | null = null,
): Promise<Map<number, number>> {
  const { rows } = await db.query<{ id: number; reste: number }>(
    `SELECT a.id, GREATEST(0, CEIL((COALESCE(a.charge_commune, 0) - COALESCE((
              SELECT SUM(i.charge * COALESCE((
                       SELECT f.valeur FROM efficacite f
                        WHERE f.utilisateur_id = s.ressource_id AND f.debut <= i.jour
                          AND (f.fin IS NULL OR i.jour <= f.fin)
                        ORDER BY f.debut LIMIT 1), 1))
                FROM assignation s JOIN imputation i ON i.assignation_id = s.id
               WHERE s.activite_id = a.id), 0)) * 100))::int AS reste
       FROM activite a JOIN element e ON e.id = a.id
      WHERE e.projet_id = ANY($1) AND a.mode = 'EQUIPE' AND ($2::int[] IS NULL OR a.id = ANY($2))
        AND (a.charge_commune IS NOT NULL
             OR NOT EXISTS (SELECT 1 FROM element c WHERE c.parent_id = a.id))
      ORDER BY a.id`,
    [projetIds, ids],
  );
  const distantes = await lireChargesDistantes(db, projetIds);
  return new Map(rows.map((r) => [r.id, Math.max(0, r.reste - (distantes.get(r.id) ?? 0))]));
}

export interface Enveloppe {
  charge_commune: number | null;
  /** Réel + reste enregistrés de toutes les assignations sous elle. */
  charge_detail: number;
  /** Sommes de ses propres assignations. */
  charge_propre: number;
  charge_reelle: number;
  reste_a_faire: number;
  /** Premier et dernier jour planifié ou imputé de ses propres assignations. */
  debut: string | null;
  fin: string | null;
  /** Avec le suivi du projet seulement : ces valeurs dépendent de l'efficacité (SEC-156). */
  reste_a_detailler?: number | null;
  depassement?: number | null;
}

/** Enveloppes d'un projet, par activité. */
export async function lireEnveloppes(
  db: Db,
  projetId: number,
  suivi: boolean,
): Promise<Map<number, Enveloppe>> {
  const { rows } = await db.query<Required<Enveloppe> & { id: number; close: boolean }>(
    `WITH RECURSIVE garnies AS MATERIALIZED (
       SELECT a.id FROM activite a JOIN element e ON e.id = a.id
        WHERE e.projet_id = $1 AND ${GARNIE}),
     sous (racine, id) AS (
       SELECT g.id, e.id FROM garnies g JOIN element e ON e.parent_id = g.id
       UNION ALL
       SELECT s.racine, e.id FROM sous s JOIN element e ON e.parent_id = s.id),
     details AS (
       SELECT d.racine, sum(s.charge_reelle + s.reste_a_faire) AS charge
         FROM sous d JOIN assignation s ON s.activite_id = d.id GROUP BY d.racine),
     propres AS (
       SELECT s.activite_id, sum(s.charge_assignee) AS charge, sum(s.charge_reelle) AS reelle,
              sum(s.reste_a_faire) AS reste
         FROM assignation s JOIN garnies g ON g.id = s.activite_id GROUP BY s.activite_id),
     jours AS (
       SELECT s.activite_id, min(t.jour) AS debut, max(t.jour) AS fin
         FROM assignation s JOIN garnies g ON g.id = s.activite_id
         JOIN (SELECT assignation_id, jour FROM travail_planifie
               UNION ALL SELECT assignation_id, jour FROM imputation) t ON t.assignation_id = s.id
        GROUP BY s.activite_id)
     SELECT a.id, a.close, a.charge_commune,
            COALESCE(d.charge, 0) AS charge_detail,
            COALESCE(p.charge, 0) AS charge_propre, COALESCE(p.reelle, 0) AS charge_reelle,
            COALESCE(p.reste, 0) AS reste_a_faire, j.debut::text AS debut, j.fin::text AS fin
       FROM garnies g JOIN activite a ON a.id = g.id
       LEFT JOIN details d ON d.racine = a.id
       LEFT JOIN propres p ON p.activite_id = a.id
       LEFT JOIN jours j ON j.activite_id = a.id
      WHERE a.id NOT IN (SELECT id FROM sous)`,
    [projetId],
  );
  const restes =
    suivi && rows.length > 0
      ? await lireRestesCommuns(
          db,
          [projetId],
          rows.map((r) => r.id),
        )
      : new Map<number, number>();
  return new Map(
    rows.map(({ id, close, ...e }) => {
      const reste = restes.get(id);
      const ecart = reste === undefined ? null : reste - Math.round(e.charge_detail * 100);
      const cote = (v: number | null): number | null =>
        v === null ? null : close ? 0 : Math.max(0, v) / 100;
      return [
        id,
        {
          ...e,
          ...(suivi
            ? {
                reste_a_detailler: cote(ecart),
                depassement: cote(ecart === null ? null : -ecart),
              }
            : {}),
        },
      ];
    }),
  );
}

/**
 * Fragment SQL (LATERAL) : `debut` et `fin` du travail, planifié ou imputé, des assignations de l'activité `id`. Sert aux
 * agrégats de dates hors calcul (D-517 point 7) : une enveloppe a un travail à elle, en plus de son détail.
 */
export const sqlTravailPropre = (id: string): string => `(
  SELECT min(z.jour) AS debut, max(z.jour) AS fin FROM (
    SELECT t.jour FROM assignation x JOIN travail_planifie t ON t.assignation_id = x.id WHERE x.activite_id = ${id}
    UNION ALL
    SELECT i.jour FROM assignation x JOIN imputation i ON i.assignation_id = x.id WHERE x.activite_id = ${id}) z)`;

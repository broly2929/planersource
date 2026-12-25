import type { Enveloppe } from './enveloppes.js';
import type { Db } from '../db/erreurs.js';
import type { Activite, Jalon } from './elements.js';

/** Charge vendue, marge et écart client (lot 6c, D-149 (4), (5)) : calculés à la lecture, jamais stockés. */

const JOUR = 86_400_000;

/** Jours calendaires entre deux dates AAAA-MM-JJ (entier signé), null si l'une manque. */
export function ecartClient(planifiee: string | null, client: string | null): number | null {
  if (planifiee === null || client === null) return null;
  return Math.round((Date.parse(planifiee) - Date.parse(client)) / JOUR);
}

export interface Vendu {
  charge_vendue: number | null;
  marge: number | null;
  /** Vrai si la vente est portée par des sous-activités ; clé absente sinon (D-523). */
  vendu_des_enfants?: true;
}

/**
 * Charge vendue et marge de chaque activité du projet qui en a une (SPEC §3 « Vente d'une activité détaillée ») :
 * activité vendue = sa valeur et vendue − assignée de toute sa branche ; au-dessus = sommes des ventes de sa
 * descendance et de leurs marges. Absent = null.
 */
export async function lireVendu(db: Db, projetId: number): Promise<Map<number, Vendu>> {
  const { rows } = await db.query<{
    id: number;
    charge_vendue: number;
    marge: number;
    des_enfants: boolean;
  }>(
    `WITH RECURSIVE lignee (racine, descendant) AS (
       SELECT id, id FROM element WHERE projet_id = $1 AND type = 'activite'
       UNION ALL
       SELECT l.racine, e.id FROM lignee l JOIN element e ON e.parent_id = l.descendant
     ), ventes AS (
       SELECT a.id, a.charge_vendue, COALESCE(sum(s.charge_assignee), 0) AS assignee
         FROM lignee l
         JOIN activite a ON a.id = l.racine AND a.charge_vendue IS NOT NULL
         LEFT JOIN assignation s ON s.activite_id = l.descendant
        GROUP BY a.id
     )
     SELECT l.racine AS id, sum(v.charge_vendue) AS charge_vendue,
            sum(v.charge_vendue - v.assignee) AS marge, bool_and(v.id <> l.racine) AS des_enfants
       FROM lignee l JOIN ventes v ON v.id = l.descendant
      GROUP BY l.racine`,
    [projetId],
  );
  return new Map(
    rows.map((r) => [
      r.id,
      {
        charge_vendue: r.charge_vendue,
        marge: r.marge,
        ...(r.des_enfants ? { vendu_des_enfants: true as const } : {}),
      },
    ]),
  );
}

/** Sommes des assignations d'une activité (D-220 (6), D-323) : charge assignée, réel et reste à faire. */
export interface SommesAssignations {
  charge_assignee: number;
  charge_reelle: number;
  reste_a_faire: number;
}

/**
 * Sommes des assignations de chaque activité du projet (D-220 (6), D-323) : feuille = somme de ses assignations,
 * parent = somme des feuilles descendantes. Absent = 0. Calculées à la lecture, jamais stockées.
 */
export async function lireAssignees(
  db: Db,
  projetId: number,
): Promise<Map<number, SommesAssignations>> {
  const { rows } = await db.query<{ id: number } & SommesAssignations>(
    `WITH RECURSIVE lignee (racine, descendant) AS (
       SELECT id, id FROM element WHERE projet_id = $1 AND type = 'activite'
       UNION ALL
       SELECT l.racine, e.id FROM lignee l JOIN element e ON e.parent_id = l.descendant
     )
     SELECT l.racine AS id, sum(s.charge_assignee) AS charge_assignee,
            sum(s.charge_reelle) AS charge_reelle, sum(s.reste_a_faire) AS reste_a_faire
       FROM lignee l JOIN assignation s ON s.activite_id = l.descendant
      GROUP BY l.racine`,
    [projetId],
  );
  return new Map(
    rows.map((r) => [
      r.id,
      {
        charge_assignee: r.charge_assignee,
        charge_reelle: r.charge_reelle,
        reste_a_faire: r.reste_a_faire,
      },
    ]),
  );
}

const AUCUNE_SOMME: SommesAssignations = { charge_assignee: 0, charge_reelle: 0, reste_a_faire: 0 };

export const AUCUN: Vendu = { charge_vendue: null, marge: null };

/** Champs de 6c d'une activité, pour qui écrit sur le projet. */
export const champsActivite = (vendu: Map<number, Vendu>, id: number): Vendu =>
  vendu.get(id) ?? AUCUN;

/** Champs de 6c d'un jalon, pour qui écrit sur le projet. */
export function champsJalon(j: { date_planifiee: string | null; date_client: string | null }) {
  const ecart = ecartClient(j.date_planifiee, j.date_client);
  return {
    date_client: j.date_client,
    ecart_client: ecart,
    engagement_depasse: ecart !== null && ecart > 0,
  };
}

/**
 * Activité telle que renvoyée par l'API : sans les champs de 6c si `suivi` est faux (`voitSuivi`) ;
 * sans charge vendue ni marge s'il ne voit pas les finances (D-265 (3)).
 */
export function vueActivite(
  a: Activite,
  vendu: Map<number, Vendu>,
  suivi: boolean,
  assignees: Map<number, SommesAssignations> = new Map(),
  finances = false,
  notes = true,
  enveloppes: Map<number, Enveloppe> = new Map(),
): Record<string, unknown> {
  const enveloppe = enveloppes.get(a.id);
  const reste: Record<string, unknown> = { ...a, ...(enveloppe ? { enveloppe } : {}) };
  delete reste.charge_vendue;
  if (!notes) delete reste.notes;
  if (!suivi) return reste;
  return {
    ...reste,
    ...(finances ? champsActivite(vendu, a.id) : {}),
    ...(assignees.get(a.id) ?? AUCUNE_SOMME),
  };
}

/** Jalon tel que renvoyé par l'API : sans les champs de 6c si `suivi` est faux (`voitSuivi`). */
export function vueJalon(j: Jalon, suivi: boolean) {
  const reste: Record<string, unknown> = { ...j };
  delete reste.date_client;
  return suivi ? { ...reste, ...champsJalon(j) } : reste;
}

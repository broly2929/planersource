/**
 * Planning de référence (D-325, SPEC §7 « Planning de référence et écarts », points 1, 3 et 4) : écriture d'une
 * version et lecture des deux côtés de l'écart, en SQL. Les droits sont appliqués par les routes, une seule fois.
 */
import type { Db } from '../db/erreurs.js';
import { libelleSql } from '../db/utilisateurs.js';
import type { Calendrier, Cote } from './calcul.js';

export interface Version {
  id: number;
  nom: string;
  cree_le: string;
  auteur: string;
}

interface LigneVersion {
  id: number;
  nom: string;
  cree_le: Date;
  auteur_nom: string;
}

const version = (l: LigneVersion): Version => ({
  id: l.id,
  nom: l.nom,
  cree_le: l.cree_le.toISOString(),
  auteur: l.auteur_nom,
});

/**
 * Projets couverts (le projet et ses sous-projets à toute profondeur), rangés par un parcours en profondeur de
 * l'arborescence (rang dans la fratrie), puis éléments de ces projets avec leur WBS (calculé comme dans le Gantt).
 * Fragment de requête commun à l'enregistrement et à la lecture de l'état actuel ; `$1` = projet.
 */
const ARBRE = `
  arbre_p AS (
    SELECT id, code, nom, ARRAY[rang] AS chemin FROM projet WHERE id = $1
    UNION ALL
    SELECT p.id, p.code, p.nom, a.chemin || p.rang FROM projet p JOIN arbre_p a ON p.parent_id = a.id
  ), projets AS (
    SELECT id, code, nom, row_number() OVER (ORDER BY chemin)::int AS rang FROM arbre_p
  ), classes AS (
    SELECT e.id, e.projet_id, e.parent_id, e.nom, e.type,
           row_number() OVER (PARTITION BY e.projet_id, e.parent_id ORDER BY e.rang) AS pos
      FROM element e WHERE e.projet_id IN (SELECT id FROM projets)
  ), arbre AS (
    SELECT id, projet_id, parent_id, nom, type, pos::text AS wbs FROM classes WHERE parent_id IS NULL
    UNION ALL
    SELECT c.id, c.projet_id, c.parent_id, c.nom, c.type, a.wbs || '.' || c.pos
      FROM classes c JOIN arbre a ON c.parent_id = a.id
  ), dates AS (
    SELECT a.*, COALESCE(act.debut_planifie, j.date_planifiee) AS debut,
           COALESCE(act.fin_planifiee, j.date_planifiee) AS fin
      FROM arbre a LEFT JOIN activite act ON act.id = a.id LEFT JOIN jalon j ON j.id = a.id
  )`;

/** Auteur d'une version : nom copié, libellé « (supprimé) » si l'utilisateur est supprimé (D-326, SEC-54). */
const LIBELLE_AUTEUR = libelleSql('r.auteur_nom', 'u.supprime_le');

/**
 * Enregistre une version en une seule instruction (un seul instantané, atomique) : la version, ses éléments et les
 * assignations de ses feuilles. Nom déjà utilisé dans le projet (casse ignorée) : erreur 23505 de l'index unique.
 */
export async function enregistrerVersion(
  db: Db,
  projetId: number,
  nom: string,
  auteurId: number,
): Promise<Version> {
  const { rows } = await db.query<LigneVersion>(
    `WITH RECURSIVE ${ARBRE},
     ref AS (
       INSERT INTO reference (projet_id, nom, auteur_id, auteur_nom)
       SELECT $1, $2, u.id, u.nom FROM utilisateur u WHERE u.id = $3
       RETURNING id, nom, cree_le, auteur_nom
     ), ins_el AS (
       INSERT INTO reference_element (reference_id, element_id, parent_id, projet_id, projet_code, projet_nom,
                                      projet_rang, wbs, nom, type, debut, fin)
       SELECT ref.id, d.id, d.parent_id, d.projet_id, p.code, p.nom, p.rang, d.wbs, d.nom, d.type, d.debut, d.fin
         FROM dates d CROSS JOIN ref JOIN projets p ON p.id = d.projet_id
     ), ins_as AS (
       INSERT INTO reference_assignation (reference_id, element_id, ressource_id, ressource_nom, charge)
       SELECT ref.id, s.activite_id, s.ressource_id, u.nom, s.charge_assignee
         FROM assignation s CROSS JOIN ref JOIN utilisateur u ON u.id = s.ressource_id
        WHERE s.projet_id IN (SELECT id FROM projets)
     )
     SELECT id, nom, cree_le, auteur_nom FROM ref`,
    [projetId, nom, auteurId],
  );
  return version(rows[0]!);
}

/** Versions d'un projet, plus récente d'abord. */
export async function listerVersions(db: Db, projetId: number): Promise<Version[]> {
  const { rows } = await db.query<LigneVersion>(
    `SELECT r.id, r.nom, r.cree_le, ${LIBELLE_AUTEUR} AS auteur_nom
       FROM reference r LEFT JOIN utilisateur u ON u.id = r.auteur_id WHERE r.projet_id = $1
      ORDER BY r.cree_le DESC, r.id DESC`,
    [projetId],
  );
  return rows.map(version);
}

/** Version d'un projet donné, ou null (inconnue ou d'un autre projet). */
export async function lireVersion(
  db: Db,
  projetId: number,
  referenceId: number,
): Promise<Version | null> {
  const { rows } = await db.query<LigneVersion>(
    `SELECT r.id, r.nom, r.cree_le, ${LIBELLE_AUTEUR} AS auteur_nom
       FROM reference r LEFT JOIN utilisateur u ON u.id = r.auteur_id WHERE r.id = $1 AND r.projet_id = $2`,
    [referenceId, projetId],
  );
  return rows[0] ? version(rows[0]) : null;
}

/** Supprime une version et son contenu (cascade) ; faux si elle n'existe pas. */
export async function supprimerVersion(db: Db, referenceId: number): Promise<boolean> {
  const { rowCount } = await db.query('DELETE FROM reference WHERE id = $1', [referenceId]);
  return (rowCount ?? 0) > 0;
}

interface LigneElement {
  element_id: number;
  parent_id: number | null;
  projet_id: number;
  type: 'activite' | 'jalon';
  wbs: string;
  nom: string;
  fin: string | null;
}

/** Côté « référence » : contenu de la version. */
export async function lireCoteReference(db: Db, referenceId: number): Promise<Cote> {
  const { rows: projets } = await db.query<{ projet_id: number; code: string; nom: string }>(
    `SELECT DISTINCT projet_id, projet_code AS code, projet_nom AS nom, projet_rang
       FROM reference_element WHERE reference_id = $1 ORDER BY projet_rang`,
    [referenceId],
  );
  const { rows: elements } = await db.query<LigneElement>(
    `SELECT element_id, parent_id, projet_id, type, wbs, nom, fin
       FROM reference_element WHERE reference_id = $1`,
    [referenceId],
  );
  const { rows: assignations } = await db.query<{ element_id: number; charge: number }>(
    'SELECT element_id, charge FROM reference_assignation WHERE reference_id = $1',
    [referenceId],
  );
  return {
    projets: projets.map((p) => ({ projet_id: p.projet_id, code: p.code, nom: p.nom })),
    elements,
    assignations,
  };
}

/** Côté « actuel » : le projet et ses sous-projets au moment de la lecture. */
export async function lireCoteActuel(db: Db, projetId: number): Promise<Cote> {
  const { rows: projets } = await db.query<{ projet_id: number; code: string; nom: string }>(
    `WITH RECURSIVE ${ARBRE}
     SELECT id AS projet_id, code, nom FROM projets ORDER BY rang`,
    [projetId],
  );
  const { rows: elements } = await db.query<LigneElement>(
    `WITH RECURSIVE ${ARBRE}
     SELECT id AS element_id, parent_id, projet_id, type, wbs, nom, fin FROM dates`,
    [projetId],
  );
  const { rows: assignations } = await db.query<{ element_id: number; charge: number }>(
    `SELECT activite_id AS element_id, charge_assignee AS charge FROM assignation
      WHERE projet_id = ANY($1::int[])`,
    [projets.map((p) => p.projet_id)],
  );
  return { projets, elements, assignations };
}

/** Calendrier par défaut : jours travaillés et fériés. */
export async function lireCalendrierDefaut(db: Db): Promise<Calendrier> {
  const { rows } = await db.query<{ id: number; jours_travailles: number[] }>(
    'SELECT id, jours_travailles FROM calendrier WHERE est_defaut',
  );
  const c = rows[0];
  if (!c) return { travailles: [1, 2, 3, 4, 5], feries: [] };
  const { rows: feries } = await db.query<{ jour: string }>(
    'SELECT jour FROM calendrier_ferie WHERE calendrier_id = $1',
    [c.id],
  );
  return { travailles: c.jours_travailles, feries: feries.map((f) => f.jour) };
}

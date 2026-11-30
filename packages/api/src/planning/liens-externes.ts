import type { Db } from '../db/erreurs.js';
import { idsEcrits, idsVisibles, type Acteur } from './projets.js';

/**
 * Dépendances entre projets, lecture et droits (SPEC §2 « Dépendances entre projets », §6 « Dépendances
 * entre projets (dep-projets, D-303) » point 1 ; D-303, D-304).
 */

/** Projets que l'utilisateur lit. Remplaçable par `AppDeps.lectureProjets`, pour les tests seulement (D-304 (3)). */
export type LectureProjets = (db: Db, user: Acteur) => Promise<Set<number>>;

export const lectureParDefaut: LectureProjets = idsVisibles;

export interface Droits {
  lus: ReadonlySet<number>;
  /** Projets écrits et lus. */
  ecrits: ReadonlySet<number>;
}

export async function droitsProjets(
  db: Db,
  user: Acteur,
  lecture: LectureProjets,
): Promise<Droits> {
  const lus = await lecture(db, user);
  const ecrits = new Set([...(await idsEcrits(db, user))].filter((id) => lus.has(id)));
  return { lus, ecrits };
}

/** Extrémité d'un autre projet, telle qu'un lecteur de cet autre projet la voit. */
export interface AutreExtremite {
  projet_id: number;
  projet_code: string;
  element_id: number;
  nom: string;
  type_element: 'activite' | 'jalon';
  debut_planifie: string | null;
  fin_planifiee: string | null;
}

export interface LienBrut {
  id: number;
  type: string;
  delai: number;
  drapeaux: string[];
  element_id: number;
  sens: 'apres' | 'avant';
  projet_successeur: number;
  projet_predecesseur: number;
  autre: AutreExtremite;
}

export interface LienExterne {
  id: number;
  type: string;
  delai: number;
  drapeaux: string[];
  element_id: number;
  sens: 'apres' | 'avant';
  peut_modifier: boolean;
  autre: AutreExtremite | null;
}

/**
 * Masquage (§2 Lecture, D-303 (5) (iii)) : une extrémité dans un projet que l'utilisateur ne lit pas donne
 * `autre` null, `drapeaux` [] et `peut_modifier` faux. `peut_modifier` : écriture sur le projet du successeur
 * et lecture de celui du prédécesseur.
 */
export function masquerLiens(
  bruts: readonly LienBrut[],
  lus: ReadonlySet<number>,
  ecrits: ReadonlySet<number>,
): LienExterne[] {
  return bruts.map((b) => {
    const lisible = lus.has(b.autre.projet_id);
    return {
      id: b.id,
      type: b.type,
      delai: b.delai,
      drapeaux: lisible ? b.drapeaux : [],
      element_id: b.element_id,
      sens: b.sens,
      peut_modifier: lisible && ecrits.has(b.projet_successeur) && lus.has(b.projet_predecesseur),
      autre: lisible ? b.autre : null,
    };
  });
}

interface Ligne {
  id: number;
  type: string;
  delai: number;
  drapeaux: string[];
  sens: 'apres' | 'avant';
  element_id: number;
  projet_successeur: number;
  projet_predecesseur: number;
  autre_projet_id: number;
  autre_projet_code: string;
  autre_element_id: number;
  autre_nom: string;
  autre_type: 'activite' | 'jalon';
  autre_debut: string | null;
  autre_fin: string | null;
}

/** Dépendances dont une extrémité est un élément du projet et l'autre un élément d'un autre projet, par id. */
export async function lireLiensBruts(db: Db, projetId: number): Promise<LienBrut[]> {
  const { rows } = await db.query<Ligne>(
    `SELECT d.id, d.type, d.delai, d.drapeaux,
            CASE WHEN es.projet_id = $1 THEN 'apres' ELSE 'avant' END AS sens,
            CASE WHEN es.projet_id = $1 THEN es.id ELSE ep.id END AS element_id,
            es.projet_id AS projet_successeur, ep.projet_id AS projet_predecesseur,
            o.projet_id AS autre_projet_id, pr.code AS autre_projet_code, o.id AS autre_element_id,
            o.nom AS autre_nom, o.type AS autre_type,
            COALESCE(a.debut_planifie, j.date_planifiee) AS autre_debut,
            COALESCE(a.fin_planifiee, j.date_planifiee) AS autre_fin
       FROM dependance d
       JOIN element ep ON ep.id = d.predecesseur_id
       JOIN element es ON es.id = d.successeur_id
       JOIN element o ON o.id = CASE WHEN es.projet_id = $1 THEN ep.id ELSE es.id END
       JOIN projet pr ON pr.id = o.projet_id
       LEFT JOIN activite a ON a.id = o.id
       LEFT JOIN jalon j ON j.id = o.id
      WHERE (es.projet_id = $1) <> (ep.projet_id = $1)
        AND (es.projet_id = $1 OR ep.projet_id = $1)
      ORDER BY d.id`,
    [projetId],
  );
  return rows.map((l) => ({
    id: l.id,
    type: l.type,
    delai: l.delai,
    drapeaux: l.drapeaux,
    element_id: l.element_id,
    sens: l.sens,
    projet_successeur: l.projet_successeur,
    projet_predecesseur: l.projet_predecesseur,
    autre: {
      projet_id: l.autre_projet_id,
      projet_code: l.autre_projet_code,
      element_id: l.autre_element_id,
      nom: l.autre_nom,
      type_element: l.autre_type,
      debut_planifie: l.autre_debut,
      fin_planifiee: l.autre_fin,
    },
  }));
}

/** `liens_externes` d'un projet lu par l'utilisateur (§6 dep-projets point 1). Aucune écriture. */
export async function lireLiensExternes(
  db: Db,
  user: Acteur,
  projetId: number,
  lecture: LectureProjets,
): Promise<LienExterne[]> {
  const { lus, ecrits } = await droitsProjets(db, user, lecture);
  return masquerLiens(await lireLiensBruts(db, projetId), lus, ecrits);
}

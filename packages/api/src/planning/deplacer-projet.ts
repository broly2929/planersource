// Déplacer un élément et ses descendants vers un autre projet (SPEC §6 « Déplacer vers un autre projet », D-503).
import type { Db } from '../db/erreurs.js';
import { verdictProjet } from './acces.js';
import { creerAffectationSiAbsente, type NouvelleAffectation } from './affectations.js';
import { controlerDeplacement } from './bornes.js';
import { controlerDestination, projetOuAncetreClos } from './cloture.js';
import {
  faireDeLaPlace,
  lireActivite,
  lireJalon,
  nombreDeFreres,
  recompacter,
  verrouillerRangs,
  type ElementLu,
} from './elements.js';
import { enregistrer, verrouiller } from './historique.js';
import type { Acteur } from './projets.js';

/** Refus d'un déplacement (points 1 et 2) : réponse exacte ; la transaction est annulée, rien n'est écrit. */
export class RefusDeplacement extends Error {
  constructor(
    readonly statut: 403 | 404 | 409 | 422,
    message: string,
    readonly code?: 'projet_modele' | 'projet_clos' | 'borne_coupee',
  ) {
    super(message);
  }
  corps(): { erreur: string; code?: string } {
    return this.code ? { erreur: this.message, code: this.code } : { erreur: this.message };
  }
}

/**
 * Écriture sur un élément, une assignation ou une dépendance dont le droit a été lu sur `lu.projet_id` : ligne
 * verrouillée puis relue ; passée entre-temps dans un autre projet, 409 (SEC-176). Une ligne supprimée ne refuse rien
 * ici : l'appelant la relit.
 */
export async function verrouillerDansProjet(
  db: Db,
  table: 'element' | 'assignation' | 'dependance',
  lu: { id: number; projet_id: number },
): Promise<void> {
  await verrouiller(db, table, lu.id);
  const { rows } = await db.query<{ projet_id: number }>(
    `SELECT projet_id FROM ${table} WHERE id = $1`,
    [lu.id],
  );
  if (rows[0] && rows[0].projet_id !== lu.projet_id) {
    throw new RefusDeplacement(409, 'Élément déplacé entre-temps');
  }
}

/** Droit d'écriture relu dans la transaction ; renvoie le projet. */
async function projetEcrit(db: Db, user: Acteur, projetId: number) {
  const acces = await verdictProjet(db, user, projetId, true);
  if (acces.verdict) {
    throw acces.verdict === 'introuvable'
      ? new RefusDeplacement(404, 'Introuvable')
      : new RefusDeplacement(403, 'Interdit');
  }
  return acces.projet;
}

/** L'élément et tous ses descendants. */
async function sousArbre(db: Db, id: number): Promise<number[]> {
  const { rows } = await db.query<{ id: number }>(
    `WITH RECURSIVE sous (id) AS (
       SELECT $1::integer
       UNION
       SELECT e.id FROM element e JOIN sous s ON e.parent_id = s.id
     )
     SELECT id FROM sous ORDER BY id`,
    [id],
  );
  return rows.map((r) => r.id);
}

/** Une activité étalée du projet et l'une de ses bornes seraient dans deux projets (point 2). */
async function borneCoupee(db: Db, projetId: number, sous: number[]): Promise<boolean> {
  const { rowCount } = await db.query(
    `SELECT 1 FROM activite a JOIN element e ON e.id = a.id
       CROSS JOIN LATERAL (VALUES (a.borne_apres_id), (a.borne_avant_id)) AS b (borne)
      WHERE e.projet_id = $1 AND b.borne IS NOT NULL
        AND (a.id = ANY($2::int[])) <> (b.borne = ANY($2::int[]))
      LIMIT 1`,
    [projetId, sous],
  );
  return (rowCount ?? 0) > 0;
}

/** Affecte à Q les ressources assignées dans le sous-arbre qui n'y sont pas, comme elles le sont à P (point 4). */
async function affecterLesManquantes(
  db: Db,
  par: number,
  depart: number,
  arrivee: number,
  sous: number[],
): Promise<void> {
  // ressources verrouillées par identifiant, avant les feuilles (même ordre que la saisie d'une feuille)
  const { rows: ressources } = await db.query<{ id: number }>(
    `SELECT id FROM utilisateur
      WHERE id IN (SELECT ressource_id FROM assignation WHERE activite_id = ANY($1::int[]))
      ORDER BY id FOR KEY SHARE`,
    [sous],
  );
  const { rows: manquantes } = await db.query<Omit<NouvelleAffectation, 'projet_id'>>(
    `SELECT p.ressource_id, p.taux, p.date_debut, p.date_fin FROM affectation_projet p
      WHERE p.projet_id = $1 AND p.ressource_id = ANY($3::int[])
        AND NOT EXISTS (SELECT 1 FROM affectation_projet q
                         WHERE q.projet_id = $2 AND q.ressource_id = p.ressource_id)
      ORDER BY p.ressource_id`,
    [depart, arrivee, ressources.map((r) => r.id)],
  );
  for (const a of manquantes) {
    await creerAffectationSiAbsente(db, par, { ...a, projet_id: arrivee });
  }
}

/** Feuilles des semaines qui portent une imputation du sous-arbre, verrouillées par identifiant. */
async function verrouillerFeuilles(db: Db, sous: number[]): Promise<number[]> {
  const { rows } = await db.query<{ id: number }>(
    `SELECT f.id FROM feuille_temps f
      WHERE f.id IN (
        SELECT g.id FROM assignation s
          JOIN imputation i ON i.assignation_id = s.id AND i.charge > 0
          JOIN feuille_temps g ON g.ressource_id = s.ressource_id
                              AND g.lundi = date_trunc('week', i.jour)::date
         WHERE s.activite_id = ANY($1::int[]))
      ORDER BY f.id FOR UPDATE`,
    [sous],
  );
  return rows.map((r) => r.id);
}

/** Validations de ces feuilles (point 6), après le changement de projet ; leur statut ne change jamais. */
async function reporterValidations(
  db: Db,
  depart: number,
  arrivee: number,
  feuilles: number[],
): Promise<void> {
  if (feuilles.length === 0) return;
  const params = [depart, arrivee, feuilles];
  // feuille validée : la validation de P vaut pour Q
  await db.query(
    `INSERT INTO validation_feuille (feuille_id, projet_id, validateur_id, date)
     SELECT v.feuille_id, $2::integer, v.validateur_id, v.date
       FROM validation_feuille v JOIN feuille_temps f ON f.id = v.feuille_id
      WHERE v.projet_id = $1 AND f.statut = 'validee' AND f.id = ANY($3::int[])
     ON CONFLICT (feuille_id, projet_id) DO NOTHING`,
    params,
  );
  // feuille soumise, P non validé : la ligne arrivée n'a été validée par personne
  await db.query(
    `DELETE FROM validation_feuille v USING feuille_temps f
      WHERE f.id = v.feuille_id AND f.id = ANY($3::int[]) AND f.statut = 'soumise'
        AND v.projet_id = $2
        AND NOT EXISTS (SELECT 1 FROM validation_feuille p
                         WHERE p.feuille_id = f.id AND p.projet_id = $1)`,
    params,
  );
  // plus d'imputation dans P cette semaine-là : P n'est plus concerné
  await db.query(
    `DELETE FROM validation_feuille v USING feuille_temps f
      WHERE f.id = v.feuille_id AND f.id = ANY($2::int[]) AND v.projet_id = $1
        AND NOT EXISTS (
          SELECT 1 FROM assignation s JOIN imputation i ON i.assignation_id = s.id
           WHERE s.projet_id = $1 AND s.ressource_id = f.ressource_id AND i.charge > 0
             AND i.jour BETWEEN f.lundi AND f.lundi + 6)`,
    [depart, feuilles],
  );
}

/**
 * Déplace l'élément et ses descendants dans `arrivee`, sous `parentId` (null = racine) à `rang` (fin de fratrie par
 * défaut). L'appelant ouvre la transaction, tient les racines des deux projets et le verrou du graphe, et a relu
 * l'élément sous ces verrous. Renvoie les identifiants déplacés.
 */
export async function deplacerVersProjet(
  db: Db,
  user: Acteur,
  element: ElementLu,
  arrivee: number,
  parentId: number | null,
  rang: number | undefined,
): Promise<number[]> {
  const depart = element.projet_id;
  const projets = [await projetEcrit(db, user, depart), await projetEcrit(db, user, arrivee)];
  if (projets.some((p) => p.est_modele)) {
    throw new RefusDeplacement(
      422,
      'Un modèle ne peut ni donner ni recevoir d’élément d’un autre projet',
      'projet_modele',
    );
  }
  for (const p of [depart, arrivee]) {
    if (await projetOuAncetreClos(db, p, true)) {
      throw new RefusDeplacement(
        422,
        'L’un des deux projets, ou un projet parent, est clos',
        'projet_clos',
      );
    }
  }
  for (const p of [depart, arrivee].sort((a, b) => a - b)) await verrouillerRangs(db, p);
  const sous = await sousArbre(db, element.id);
  if (await borneCoupee(db, depart, sous)) {
    throw new RefusDeplacement(
      422,
      'Une activité étalée et ses bornes doivent rester dans le même projet',
      'borne_coupee',
    );
  }
  const lire = element.type === 'activite' ? lireActivite : lireJalon;
  const avant = (await lire(db, element.id))!;
  await affecterLesManquantes(db, user.id, depart, arrivee, sous);
  // par identifiant, comme le rattrapage des imputations automatiques (SEC-178)
  await db.query(
    'SELECT id FROM assignation WHERE activite_id = ANY($1::int[]) ORDER BY id FOR UPDATE',
    [sous],
  );
  const feuilles = await verrouillerFeuilles(db, sous);

  const freres = await nombreDeFreres(db, arrivee, parentId, null);
  const position = Math.min(Math.max(rang ?? freres + 1, 1), freres + 1);
  await faireDeLaPlace(db, arrivee, parentId, position, null);
  // une seule instruction : parent et enfants restent dans le même projet (`element_parent_fk`) ; assignations et
  // dépendances des successeurs suivent par leurs clés étrangères (migration 053)
  await db.query(
    `UPDATE element SET projet_id = $2,
            parent_id = CASE WHEN id = $3 THEN $4::integer ELSE parent_id END,
            rang = CASE WHEN id = $3 THEN $5::integer ELSE rang END
      WHERE id = ANY($1::int[])`,
    [sous, arrivee, element.id, parentId, position],
  );
  await recompacter(db, depart, element.parent_id);
  await controlerDestination(db, arrivee, parentId);
  await controlerDeplacement(db, arrivee, true);
  await reporterValidations(db, depart, arrivee, feuilles);

  const apres = (await lire(db, element.id))!;
  for (const projetId of [depart, arrivee]) {
    await enregistrer(db, {
      utilisateurId: user.id,
      entite: element.type,
      avant,
      apres,
      projetId,
    });
  }
  return sous;
}

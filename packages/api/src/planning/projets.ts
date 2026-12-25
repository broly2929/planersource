import type { Db } from '../db/erreurs.js';
import type { Role } from '../auth/user.js';
import { enregistrer, verrouiller } from './historique.js';
import { verrouillerBorne, verrouillerRacines } from './cloture.js';
import { supprimerLiensDistants } from '../interco/liens.js';
import { historiserLiensExternesSupprimes } from './dependances.js';
import { litProjets } from '../droits/roles.js';

export interface Acteur {
  id: number;
  role: Role;
}

export interface Projet {
  id: number;
  code: string;
  nom: string;
  parent_id: number | null;
  est_modele: boolean;
  priorite: number;
  chef_id: number;
  date_debut: string;
  clos: boolean;
  /** OTP propre (D-225, SPEC §12.2) ; la valeur héritée est calculée à la lecture (otp.ts). */
  otp: string | null;
  /**
   * Rang dans la fratrie (D-287, SPEC §5.10). Posé en base (migration 023, fin de fratrie à la
   * création et au changement de parent) ; modifié seulement par `ordonnerFratrie`.
   */
  rang: number;
}

const COLONNES =
  'id, code, nom, parent_id, est_modele, priorite, chef_id, date_debut, clos, otp, rang';

/** Lecture seule (D-078 5) : jamais écrits par une route, jamais historisés, absents de COLONNES. */
const COLONNES_LECTURE = `${COLONNES}, debut_planifie, fin_planifiee`;

type Ligne = Projet & {
  peut_ecrire: boolean;
  debut_planifie: string | null;
  fin_planifiee: string | null;
};

/**
 * Lit les projets et modèles visibles avec le droit d'écriture (seul endroit où se décident les
 * droits, modèles compris, SPEC §11.1). Administrateur : tout, en écriture. Chef de projet : tous
 * les projets et modèles (D-265) ; écriture sur ses projets et leurs sous-projets, modèles exclus.
 * Leader métier : tous les projets et modèles, écriture sur tout projet ordinaire (D-265). Rôle
 * ressource : rien (D-148).
 */
async function lireVisibles(db: Db, user: Acteur, id?: number): Promise<Ligne[]> {
  // Rôle ressource et tout rôle non nommé : portée de lecture vide (lot 6b, D-148 (2) ; liste blanche, D-432).
  if (!litProjets(user.role)) return [];
  if (user.role === 'administrateur') {
    const params: unknown[] = id === undefined ? [] : [id];
    const filtre = id === undefined ? '' : ' AND id = $1';
    const { rows } = await db.query<Ligne>(
      `SELECT ${COLONNES_LECTURE}, true AS peut_ecrire FROM projet WHERE true${filtre} ORDER BY id`,
      params,
    );
    return rows;
  }
  if (user.role === 'leader_metier') {
    const params: unknown[] = id === undefined ? [] : [id];
    const filtre = id === undefined ? '' : ' AND id = $1';
    const { rows } = await db.query<Ligne>(
      `SELECT ${COLONNES_LECTURE}, NOT est_modele AS peut_ecrire FROM projet WHERE true${filtre}
        ORDER BY id`,
      params,
    );
    return rows;
  }
  // Contrôleur de gestion (D-433 point 3) : tous les projets et modèles, en lecture seule.
  if (user.role === 'controleur_gestion') {
    const params: unknown[] = id === undefined ? [] : [id];
    const filtre = id === undefined ? '' : ' AND id = $1';
    const { rows } = await db.query<Ligne>(
      `SELECT ${COLONNES_LECTURE}, false AS peut_ecrire FROM projet WHERE true${filtre} ORDER BY id`,
      params,
    );
    return rows;
  }
  // Chef de projet nommé (liste blanche, D-432) : aucun autre rôle ne reçoit sa portée.
  if (user.role !== 'chef_de_projet') return [];
  const params: unknown[] = [user.id];
  if (id !== undefined) params.push(id);
  const filtre = id === undefined ? '' : ' AND id = $2';
  const { rows } = await db.query<Ligne>(
    `WITH RECURSIVE portee (id) AS (
       SELECT id FROM projet WHERE chef_id = $1 AND NOT est_modele
       UNION
       SELECT p.id FROM projet p JOIN portee ON p.parent_id = portee.id)
     SELECT ${COLONNES_LECTURE}, (id IN (SELECT id FROM portee)) AS peut_ecrire FROM projet
      WHERE true${filtre}
      ORDER BY id`,
    params,
  );
  return rows;
}

/**
 * Projets visibles. Sans `id` : la liste des projets ordinaires (les modèles ont leur liste).
 * Avec `id` : ce projet ou ce modèle s'il est visible.
 */
export async function projetsVisibles(db: Db, user: Acteur, id?: number): Promise<Ligne[]> {
  const lignes = await lireVisibles(db, user, id);
  return id === undefined ? lignes.filter((l) => !l.est_modele) : lignes;
}

/** Identifiants des projets et modèles que l'utilisateur lit (héritage de l'OTP, D-225 (F) (2)). */
export async function idsVisibles(db: Db, user: Acteur): Promise<Set<number>> {
  return new Set((await lireVisibles(db, user)).map((l) => l.id));
}

/** Identifiants des projets et modèles sur lesquels l'utilisateur écrit (dépendances entre projets, D-303). */
export async function idsEcrits(db: Db, user: Acteur): Promise<Set<number>> {
  return new Set((await lireVisibles(db, user)).filter((l) => l.peut_ecrire).map((l) => l.id));
}

/** Liste des modèles visibles ; vide pour une ressource. */
export async function modelesVisibles(db: Db, user: Acteur): Promise<Ligne[]> {
  return (await lireVisibles(db, user)).filter((l) => l.est_modele);
}

/** `notes` (D-270) : renvoyées à qui lit le projet, sauf au rôle ressource. */
export function voitNotes(user: Acteur): boolean {
  return litProjets(user.role);
}

export interface AccesProjet {
  projet: Projet;
  peutEcrire: boolean;
}

/** Le projet s'il est visible (sinon null) et le droit d'écriture de l'utilisateur dessus. */
export async function accesProjet(db: Db, user: Acteur, id: number): Promise<AccesProjet | null> {
  const [ligne] = await lireVisibles(db, user, id);
  if (!ligne) return null;
  // Les dates planifiées ne passent pas dans `Projet` (copie, historique, droits : D-078 5).
  const { peut_ecrire: peutEcrire, ...complet } = ligne;
  const projet: Projet = {
    id: complet.id,
    code: complet.code,
    nom: complet.nom,
    parent_id: complet.parent_id,
    est_modele: complet.est_modele,
    priorite: complet.priorite,
    chef_id: complet.chef_id,
    date_debut: complet.date_debut,
    clos: complet.clos,
    otp: complet.otp,
    rang: complet.rang,
  };
  return { projet, peutEcrire };
}

export interface NouveauProjet {
  /** Absent : tiré du nom (SPEC §11.1 bis). */
  code?: string | undefined;
  nom: string;
  parent_id: number | null;
  priorite: number;
  chef_id: number;
  date_debut: string;
  /** Fixé à la création : faux par défaut. */
  est_modele?: boolean;
  /** OTP propre, null = aucun (D-225). */
  otp?: string | null;
}

async function lireProjet(db: Db, id: number): Promise<Projet | null> {
  const { rows } = await db.query<Projet>(`SELECT ${COLONNES} FROM projet WHERE id = $1`, [id]);
  return rows[0] ?? null;
}

const CODE_MAX = 20;

/** Code tiré d'un nom (SPEC §11.1 bis point 2) : majuscules sans accent, chiffres et « - ». */
function codeDuNom(nom: string): string {
  const code = nom
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '-')
    .replace(/^-/, '');
  return code.slice(0, CODE_MAX).replace(/-$/, '') || 'PROJET';
}

/**
 * Premier code libre tiré du nom, dans la transaction de la création : les créations sans code se suivent (verrou).
 * `prefixe` : les codes des sous-projets copiés commenceront par lui, aucun code existant ne doit le faire.
 */
export async function codeLibre(db: Db, nom: string, prefixe = false): Promise<string> {
  await verrouillerBorne(db, `SELECT pg_advisory_xact_lock(hashtext('projet_code'))`);
  const base = codeDuNom(nom);
  for (let n = 1; ; n += 1) {
    const suffixe = n === 1 ? '' : `-${n}`;
    const code = base.slice(0, CODE_MAX - suffixe.length).replace(/-$/, '') + suffixe;
    const { rows } = await db.query(
      `SELECT 1 FROM projet WHERE upper(code) = $1 OR ($2 AND starts_with(upper(code), $1 || '-')) LIMIT 1`,
      [code, prefixe],
    );
    if (rows.length === 0) return code;
  }
}

/** Sans transaction interne (l'appelant l'ouvre) : réutilisable par la copie de projet (lot 1b). */
export async function creerProjet(db: Db, par: number, d: NouveauProjet): Promise<Projet> {
  const { rows } = await db.query<Projet>(
    `INSERT INTO projet (code, nom, parent_id, priorite, chef_id, date_debut, est_modele, otp)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING ${COLONNES}`,
    [
      d.code ?? (await codeLibre(db, d.nom)),
      d.nom,
      d.parent_id,
      d.priorite,
      d.chef_id,
      d.date_debut,
      d.est_modele ?? false,
      d.otp ?? null,
    ],
  );
  const projet = rows[0]!;
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'projet',
    avant: null,
    apres: projet,
    projetId: projet.id,
  });
  return projet;
}

/** Dans une transaction : l'historique et la modification sont atomiques. */
export async function modifierProjet(
  db: Db,
  par: number,
  id: number,
  champs: Partial<Omit<NouveauProjet, 'est_modele'>> & { clos?: boolean },
): Promise<Projet | null> {
  const cles = Object.keys(champs) as (keyof typeof champs)[];
  if (cles.length === 0) return lireProjet(db, id);
  await verrouiller(db, 'projet', id);
  const avant = await lireProjet(db, id);
  const { rows } = await db.query<Projet>(
    `UPDATE projet SET ${cles.map((k, i) => `${k} = $${i + 2}`).join(', ')}
      WHERE id = $1 RETURNING ${COLONNES}`,
    [id, ...cles.map((k) => champs[k])],
  );
  const apres = rows[0] ?? null;
  if (avant && apres) {
    await enregistrer(db, { utilisateurId: par, entite: 'projet', avant, apres, projetId: id });
  }
  return apres;
}

/**
 * Dans une transaction. Entrée du projet ; dépendances internes supprimées sans entrée ; chaque dépendance
 * vers un autre projet historisée dans les deux projets (D-303 (d)).
 */
export async function supprimerProjet(db: Db, par: number, id: number): Promise<void> {
  // D-289 (1) (d), SPEC §5.10 point 10 : même verrou que `ordonnerFratrie` (ligne de la racine, puis rangs).
  await verrouillerRacines(db, [id]);
  await db.query("SELECT pg_advisory_xact_lock(hashtext('projet_rang'))");
  const avant = await lireProjet(db, id);
  // bornes d'activités étalées (D-297) : clé étrangère RESTRICT, vidées avant la cascade du projet
  // (un refus 409 annule la transaction, les bornes restent)
  await db.query(
    `UPDATE activite SET borne_apres_id = NULL, borne_avant_id = NULL
      WHERE id IN (SELECT id FROM element WHERE projet_id = $1)
        AND (borne_apres_id IS NOT NULL OR borne_avant_id IS NOT NULL)`,
    [id],
  );
  // dépendances vers d'autres projets : suppression historisée dans les deux projets (§3, D-303 (d))
  const { rows: elements } = await db.query<{ id: number }>(
    'SELECT id FROM element WHERE projet_id = $1',
    [id],
  );
  const ids = elements.map((e) => e.id);
  await historiserLiensExternesSupprimes(db, par, ids);
  await supprimerLiensDistants(db, par, { elements: ids });
  await db.query('DELETE FROM projet WHERE id = $1', [id]);
  if (avant) {
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'projet',
      avant,
      apres: null,
      projetId: id,
    });
  }
}

/**
 * Le chef d'un projet est un administrateur, un chef de projet ou un leader métier actif (D-265) ; celui d'un modèle
 * est un administrateur actif (D-327 (2c)). Un utilisateur supprimé n'est jamais actif. `verrou` : relecture dans la
 * transaction d'écriture (SEC-55, SEC-57, D-420) ; la ligne de l'utilisateur reste verrouillée jusqu'à la validation.
 * `FOR KEY SHARE` suffit : modification et suppression d'un utilisateur prennent sa ligne en `FOR UPDATE` (D-521).
 */
export async function chefValide(
  db: Db,
  chefId: number,
  modele = false,
  verrou: '' | 'FOR KEY SHARE' = '',
): Promise<boolean> {
  const roles = modele ? ['administrateur'] : ['administrateur', 'chef_de_projet', 'leader_metier'];
  const { rowCount } = await db.query(
    `SELECT 1 FROM utilisateur
      WHERE id = $1 AND actif AND supprime_le IS NULL AND role = ANY($2::text[]) ${verrou}`,
    [chefId, roles],
  );
  return (rowCount ?? 0) > 0;
}

/**
 * Verrou de l'auteur d'une écriture (`FOR KEY SHARE`), pris avant la relecture sous verrou d'un autre utilisateur (SEC-55,
 * SEC-57, D-420). La suppression et la modification d'un utilisateur verrouillent d'abord tous les administrateurs, puis
 * leur cible ; l'écriture, elle, tient la cible puis demande l'auteur (clé étrangère de l'historique). Prendre l'auteur
 * en premier évite l'interblocage.
 */
export async function verrouillerAuteur(db: Db, auteur: number): Promise<void> {
  await db.query('SELECT 1 FROM utilisateur WHERE id = $1 FOR KEY SHARE', [auteur]);
}

/** Refus de `ordonnerFratrie` : `ids` n'est pas exactement la fratrie de `parent_id` (422). */
export class FratrieInvalide extends Error {
  constructor() {
    super('Ordre invalide : la liste doit contenir exactement les projets de la fratrie');
  }
}

/**
 * Ordre complet d'une fratrie (D-287, SPEC §5.10 point 6), dans une transaction. `parentId` null :
 * les racines ordinaires (les modèles racines forment une autre fratrie, D-287 (5) (ii)). Verrous :
 * lignes d'abord (racines de l'arbre, par identifiant croissant), puis le verrou consultatif des
 * rangs, dans le même ordre que le déclencheur `projet_rang_fin`. Une ligne d'historique par rang
 * réellement changé. Renvoie la fratrie `{ id, rang }` triée par rang.
 */
export async function ordonnerFratrie(
  db: Db,
  par: number,
  parentId: number | null,
  ids: number[],
): Promise<{ id: number; rang: number }[]> {
  if (parentId === null) {
    await db.query(
      'SELECT id FROM projet WHERE parent_id IS NULL AND NOT est_modele ORDER BY id FOR UPDATE',
    );
  } else {
    const { rowCount } = await db.query('SELECT 1 FROM projet WHERE id = $1', [parentId]);
    if (!rowCount) throw new FratrieInvalide();
    await verrouillerRacines(db, [parentId]);
  }
  await db.query("SELECT pg_advisory_xact_lock(hashtext('projet_rang'))");
  const { rows: fratrie } = await db.query<Projet>(
    parentId === null
      ? `SELECT ${COLONNES} FROM projet WHERE parent_id IS NULL AND NOT est_modele`
      : `SELECT ${COLONNES} FROM projet WHERE parent_id = $1`,
    parentId === null ? [] : [parentId],
  );
  const parId = new Map(fratrie.map((p) => [p.id, p]));
  if (
    ids.length !== fratrie.length ||
    new Set(ids).size !== ids.length ||
    ids.some((id) => !parId.has(id))
  ) {
    throw new FratrieInvalide();
  }
  for (const [i, id] of ids.entries()) {
    const avant = parId.get(id)!;
    if (avant.rang === i + 1) continue;
    const { rows } = await db.query<Projet>(
      `UPDATE projet SET rang = $2 WHERE id = $1 RETURNING ${COLONNES}`,
      [id, i + 1],
    );
    // SEC-28 : projet supprimé par une autre transaction pendant l'attente du verrou de ligne.
    const apres = rows[0];
    if (!apres) throw new FratrieInvalide();
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'projet',
      avant,
      apres,
      projetId: id,
    });
  }
  return ids.map((id, i) => ({ id, rang: i + 1 }));
}

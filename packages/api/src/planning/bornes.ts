import type { Db } from '../db/erreurs.js';
import { WBS_CTE } from './elements.js';

/**
 * Bornes d'une activité étalée (SPEC §3 « Activité étalée », §5.2, D-296, D-297). Les contrôles lisent
 * l'état de la transaction en cours : l'élément créé ou modifié y est déjà écrit, ses bornes non.
 */

export type CodeBorne = 'bornes_requises' | 'mode_incompatible' | 'borne_invalide' | 'cycle';

const MESSAGES: Record<CodeBorne, string> = {
  bornes_requises: 'Bornes requises',
  mode_incompatible: 'Mode incompatible',
  borne_invalide: 'Borne invalide',
  cycle: 'Règle de planning non respectée',
};

/** Refus 422 des bornes : la transaction est annulée, rien n'est écrit. */
export class RefusBorne extends Error {
  readonly code: CodeBorne;
  constructor(code: CodeBorne) {
    super(MESSAGES[code]);
    this.code = code;
  }
  /** Corps de la réponse : le cycle garde la réponse existante des dépendances, sans code. */
  corps(): { erreur: string; code?: string } {
    return this.code === 'cycle'
      ? { erreur: this.message }
      : { erreur: this.message, code: this.code };
  }
}

/**
 * Refus de suppression d'une borne (422 `borne_etalee`), nom de la première activité étalée concernée ; sans
 * nom retrouvé (borne retirée entre l'erreur 23001 et la relecture), message sans nom (SEC-34, D-304).
 */
export class RefusBorneEtalee extends Error {
  readonly code = 'borne_etalee';
  constructor(nom: string | null) {
    super(nom === null ? 'Borne d’une activité étalée' : `Borne de l'activité étalée « ${nom} »`);
  }
}

export interface Bornes {
  borne_apres_id: number | null;
  borne_avant_id: number | null;
}

type CleBorne = keyof Bornes;

/**
 * Bornes de l'état fusionné (§3) : valeur du corps si la clé y figure ; sinon, hors du mode ETAL, null
 * (un PATCH qui fait sortir du mode ETAL vide les bornes) ; sinon la valeur courante.
 */
export function bornesFusionnees(
  courant: Bornes | null,
  corps: Partial<Bornes>,
  mode: string,
): Bornes {
  const lire = (cle: CleBorne): number | null => {
    const v = corps[cle];
    if (v !== undefined) return v;
    return mode === 'ETAL' ? (courant?.[cle] ?? null) : null;
  };
  return { borne_apres_id: lire('borne_apres_id'), borne_avant_id: lire('borne_avant_id') };
}

/** Graphe d'un ou de plusieurs projets : parents, dépendances, bornes non nulles. */
interface Graphe {
  parents: Map<number, number | null>;
  dependances: { de: number; vers: number }[];
  bornes: { borne: number; activite: number }[];
}

async function lireGraphe(db: Db, projets: readonly number[]): Promise<Graphe> {
  const { rows: elements } = await db.query<{ id: number; parent_id: number | null }>(
    'SELECT id, parent_id FROM element WHERE projet_id = ANY($1::int[])',
    [projets],
  );
  // une dépendance appartient au projet de son successeur (D-303)
  const { rows: dependances } = await db.query<{ de: number; vers: number }>(
    `SELECT predecesseur_id AS de, successeur_id AS vers FROM dependance
      WHERE projet_id = ANY($1::int[])`,
    [projets],
  );
  const { rows: bornes } = await db.query<{ borne: number; activite: number }>(
    `SELECT b.borne, a.id AS activite
       FROM activite a JOIN element e ON e.id = a.id
       CROSS JOIN LATERAL (VALUES (a.borne_apres_id), (a.borne_avant_id)) AS b (borne)
      WHERE e.projet_id = ANY($1::int[]) AND b.borne IS NOT NULL`,
    [projets],
  );
  return { parents: new Map(elements.map((e) => [e.id, e.parent_id])), dependances, bornes };
}

/**
 * Projets reliés au projet par des dépendances entre projets, de proche en proche (lui compris) : le cycle
 * est cherché sur leur graphe commun (§3 Cycles, D-303 (1) (c)).
 */
async function projetsRelies(db: Db, projetId: number): Promise<number[]> {
  const vus = new Set([projetId]);
  let frontiere = [projetId];
  while (frontiere.length > 0) {
    const { rows } = await db.query<{ id: number }>(
      `SELECT ep.projet_id AS id FROM dependance d JOIN element ep ON ep.id = d.predecesseur_id
        WHERE d.projet_id = ANY($1::int[])
       UNION
       SELECT d.projet_id FROM dependance d JOIN element ep ON ep.id = d.predecesseur_id
        WHERE ep.projet_id = ANY($1::int[])`,
      [frontiere],
    );
    frontiere = rows.map((r) => r.id).filter((id) => !vus.has(id));
    for (const id of frontiere) vus.add(id);
  }
  return [...vus];
}

function ancetres(g: Graphe, id: number): number[] {
  const liste: number[] = [];
  for (let p = g.parents.get(id) ?? null; p !== null; p = g.parents.get(p) ?? null) liste.push(p);
  return liste;
}

/** a est un ancêtre ou un descendant de b. */
function lies(g: Graphe, a: number, b: number): boolean {
  return ancetres(g, b).includes(a) || ancetres(g, a).includes(b);
}

/**
 * Refus (1) à (3) de §3, dans cet ordre, sur l'état fusionné de l'activité `id` (déjà écrite, sauf ses
 * bornes) : bornes_requises, mode_incompatible, borne_invalide.
 */
export async function controlerBornes(
  db: Db,
  projetId: number,
  id: number,
  mode: string,
  b: Bornes,
): Promise<void> {
  const valeurs = [b.borne_apres_id, b.borne_avant_id];
  if (mode === 'ETAL' && valeurs.some((v) => v === null)) throw new RefusBorne('bornes_requises');
  if (mode !== 'ETAL') {
    if (valeurs.some((v) => v !== null)) throw new RefusBorne('mode_incompatible');
    return;
  }
  const g = await lireGraphe(db, [projetId]);
  for (const v of valeurs as number[]) {
    // élément inconnu ou d'un autre projet : absent du graphe du projet
    if (v === id || !g.parents.has(v) || lies(g, v, id)) throw new RefusBorne('borne_invalide');
  }
}

/**
 * Verrou global du graphe de planification (SEC-32, D-304 (2)) : pose de borne, dépendance, déplacement. Le
 * déclencheur `element_controles` le prend aussi pour tout rattachement à un parent ; une même transaction peut
 * le reprendre sans attendre.
 */
export async function verrouillerGraphe(db: Db): Promise<void> {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('planning_graphe'))");
}

/**
 * Déplacement (§3) : aucune borne ne devient un ancêtre ou un descendant de son activité étalée
 * (422 `borne_invalide`) ; puis aucun cycle (§5.2). Sous le verrou du graphe, comme la pose de borne (D-311) :
 * l'appelant le prend avant l'écriture du déplacement, il est repris ici pour tout appelant.
 */
export async function controlerDeplacement(db: Db, projetId: number): Promise<void> {
  await verrouillerGraphe(db);
  const g = await lireGraphe(db, [projetId]);
  if (g.bornes.some(({ borne, activite }) => lies(g, borne, activite))) {
    throw new RefusBorne('borne_invalide');
  }
  await chercherCycle(db, projetId, g.bornes.length > 0);
}

/**
 * Cycle sur le graphe des projets reliés (§3 Cycles, §5.3) : cherché si le projet a une borne ou des liens
 * vers d'autres projets (SEC-35, D-304 : un cycle entre projets peut passer par l'agrégation d'un parent,
 * que le déclencheur `dependance_controles` ne suit pas) ; sinon le déclencheur suffit (SEC-37 : rien
 * d'autre n'est lu).
 */
async function chercherCycle(db: Db, projetId: number, bornes: boolean): Promise<void> {
  const projets = await projetsRelies(db, projetId);
  if (!bornes && projets.length === 1) return;
  if (aUnCycle(await lireGraphe(db, projets))) throw new RefusBorne('cycle');
}

/**
 * Cycle formé par les arcs des bornes et les dépendances (§3 (4), §5.2) : arcs borne → activité,
 * prédécesseur → successeur et ses descendants, enfant → parent (un parent dépend de ses descendants).
 * Cherché si le projet a une borne ou des liens vers d'autres projets (`chercherCycle`) ; sinon le
 * déclencheur `dependance_controles` garde seul son contrôle existant.
 */
export async function controlerCycle(db: Db, projetId: number): Promise<void> {
  // verrou global gardé (SEC-32, D-304 (2)) : le graphe contrôlé traverse les projets (D-303 (1) (c))
  await verrouillerGraphe(db);
  const { rows } = await db.query<{ b: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM activite a JOIN element e ON e.id = a.id
                     WHERE e.projet_id = $1
                       AND (a.borne_apres_id IS NOT NULL OR a.borne_avant_id IS NOT NULL)) AS b`,
    [projetId],
  );
  await chercherCycle(db, projetId, rows[0]?.b === true);
}

function aUnCycle(g: Graphe): boolean {
  const enfants = new Map<number, number[]>();
  for (const [id, p] of g.parents) {
    if (p === null) continue;
    const liste = enfants.get(p);
    if (liste) liste.push(id);
    else enfants.set(p, [id]);
  }
  // SEC-32 et SEC-33 (D-304) : descendants mémoïsés, calculés par une pile explicite ; arcs ajoutés par push
  const memo = new Map<number, number[]>();
  const descendants = (id: number): number[] => {
    const connu = memo.get(id);
    if (connu) return connu;
    const liste: number[] = [];
    const pile = [...(enfants.get(id) ?? [])];
    while (pile.length > 0) {
      const c = pile.pop() as number;
      liste.push(c);
      for (const x of enfants.get(c) ?? []) pile.push(x);
    }
    memo.set(id, liste);
    return liste;
  };
  const succ = new Map<number, number[]>();
  const arc = (de: number, vers: number) => {
    const liste = succ.get(de);
    if (liste) liste.push(vers);
    else succ.set(de, [vers]);
  };
  for (const [id, p] of g.parents) if (p !== null) arc(id, p);
  for (const d of g.dependances) {
    arc(d.de, d.vers);
    for (const x of descendants(d.vers)) arc(d.de, x);
  }
  for (const b of g.bornes) arc(b.borne, b.activite);
  // parcours en profondeur itératif : 1 = en cours, 2 = terminé
  const etat = new Map<number, number>();
  for (const depart of g.parents.keys()) {
    if (etat.has(depart)) continue;
    etat.set(depart, 1);
    const pile: { v: number; i: number }[] = [{ v: depart, i: 0 }];
    while (pile.length > 0) {
      const cadre = pile[pile.length - 1]!;
      const suivants = succ.get(cadre.v) ?? [];
      if (cadre.i < suivants.length) {
        const w = suivants[cadre.i]!;
        cadre.i += 1;
        const e = etat.get(w);
        if (e === 1) return true;
        if (e === undefined) {
          etat.set(w, 1);
          pile.push({ v: w, i: 0 });
        }
        continue;
      }
      etat.set(cadre.v, 2);
      pile.pop();
    }
  }
  return false;
}

/** Nom de la première activité étalée (ordre WBS) dont l'élément est une borne ; null sinon. */
export async function etaleeBornee(
  db: Db,
  projetId: number,
  elementId: number,
): Promise<string | null> {
  const { rows } = await db.query<{ nom: string }>(
    `WITH RECURSIVE ${WBS_CTE}
     SELECT a.nom FROM arbre a JOIN activite act ON act.id = a.id
      WHERE act.borne_apres_id = $2 OR act.borne_avant_id = $2
      ORDER BY a.chemin LIMIT 1`,
    [projetId, elementId],
  );
  return rows[0]?.nom ?? null;
}

/** Écrit les bornes de l'activité (après les contrôles). */
export async function ecrireBornes(db: Db, id: number, b: Bornes): Promise<void> {
  await db.query('UPDATE activite SET borne_apres_id = $2, borne_avant_id = $3 WHERE id = $1', [
    id,
    b.borne_apres_id,
    b.borne_avant_id,
  ]);
}

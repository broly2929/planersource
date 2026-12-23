import type { Db } from '../db/erreurs.js';
import { WBS_CTE } from './elements.js';
import { verrouillerGraphe } from './verrou-graphe.js';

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
export interface Graphe {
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
 * est cherché sur leur graphe commun (§3 Cycles, D-303 (1) (c)). Coût borné (SEC-37, D-412 (4)) : une requête
 * indexée dit si le projet a un lien vers un autre projet ; sinon lui seul ; si oui, les liens entre projets sont
 * lus en une requête et parcourus en mémoire (au lieu d'une requête par niveau).
 */
async function projetsRelies(db: Db, projetId: number): Promise<number[]> {
  const { rows: lie } = await db.query<{ lie: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM dependance d JOIN element ep ON ep.id = d.predecesseur_id
                     WHERE d.projet_id = $1 AND ep.projet_id <> $1)
         OR EXISTS (SELECT 1 FROM element ep JOIN dependance d ON d.predecesseur_id = ep.id
                     WHERE ep.projet_id = $1 AND d.projet_id <> $1) AS lie`,
    [projetId],
  );
  if (lie[0]?.lie !== true) return [projetId];
  const { rows: liens } = await db.query<{ a: number; b: number }>(
    `SELECT DISTINCT d.projet_id AS a, ep.projet_id AS b
       FROM dependance d JOIN element ep ON ep.id = d.predecesseur_id
      WHERE ep.projet_id <> d.projet_id`,
  );
  const voisins = new Map<number, number[]>();
  const ajouter = (de: number, vers: number) => {
    const liste = voisins.get(de);
    if (liste) liste.push(vers);
    else voisins.set(de, [vers]);
  };
  // `push` et non recopie : coût linéaire en liens (SEC-121, D-412)
  for (const { a, b } of liens) {
    ajouter(a, b);
    ajouter(b, a);
  }
  const vus = new Set([projetId]);
  const pile = [projetId];
  while (pile.length > 0) {
    for (const v of voisins.get(pile.pop() as number) ?? []) {
      if (!vus.has(v)) {
        vus.add(v);
        pile.push(v);
      }
    }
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

export { verrouillerGraphe } from './verrou-graphe.js';

/**
 * Déplacement (§3) : aucune borne ne devient un ancêtre ou un descendant de son activité étalée
 * (422 `borne_invalide`) ; puis aucun cycle (§5.2). Sous le verrou du graphe, comme la pose de borne (D-311) :
 * l'appelant le prend avant l'écriture du déplacement, il est repris ici pour tout appelant. `cycleToujours` : cycle
 * cherché même sans borne ni lien vers un autre projet (déplacement entre projets, D-503).
 */
export async function controlerDeplacement(
  db: Db,
  projetId: number,
  cycleToujours = false,
): Promise<void> {
  await verrouillerGraphe(db);
  const g = await lireGraphe(db, [projetId]);
  if (g.bornes.some(({ borne, activite }) => lies(g, borne, activite))) {
    throw new RefusBorne('borne_invalide');
  }
  await chercherCycle(db, projetId, cycleToujours || g.bornes.length > 0, g);
}

/**
 * Cycle sur le graphe des projets reliés (§3 Cycles, §5.3) : cherché si le projet a une borne ou des liens
 * vers d'autres projets (SEC-35, D-304 : un cycle entre projets peut passer par l'agrégation d'un parent,
 * que le déclencheur `dependance_controles` ne suit pas) ; sinon le déclencheur suffit (SEC-37 : rien
 * d'autre n'est lu).
 */
async function chercherCycle(
  db: Db,
  projetId: number,
  bornes: boolean,
  dejaLu?: Graphe,
): Promise<void> {
  const projets = await projetsRelies(db, projetId);
  if (!bornes && projets.length === 1) return;
  // projet seul : son graphe déjà lu sous le verrou sert tel quel (D-412 (4))
  const g = projets.length === 1 && dejaLu ? dejaLu : await lireGraphe(db, projets);
  if (aUnCycle(g)) throw new RefusBorne('cycle');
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

/**
 * Arcs du contrôle de cycle, en nombre linéaire (SEC-32, SEC-37, D-412 (4)) : enfant → parent (un parent dépend de
 * ses descendants) ; borne → activité ; une dépendance vers une feuille la vise directement ; vers un parent, elle
 * vise son nœud d'entrée (identifiant opposé), qui mène au parent et à l'entrée (ou à la feuille) de chacun de ses
 * enfants : le prédécesseur atteint ainsi le successeur et chacun de ses descendants, comme avec un arc vers chacun
 * d'eux (ancien calcul), sans les recopier. Entrées construites une fois, par une pile explicite (SEC-33).
 */
function arcs(g: Graphe): Map<number, number[]> {
  const succ = new Map<number, number[]>();
  const arc = (de: number, vers: number) => {
    const liste = succ.get(de);
    if (liste) liste.push(vers);
    else succ.set(de, [vers]);
  };
  const enfants = new Map<number, number[]>();
  for (const [id, p] of g.parents) {
    if (p === null) continue;
    arc(id, p);
    const liste = enfants.get(p);
    if (liste) liste.push(id);
    else enfants.set(p, [id]);
  }
  const construites = new Set<number>();
  const cible = (v: number): number => {
    if (!enfants.has(v)) return v;
    const pile = [v];
    while (pile.length > 0) {
      const x = pile.pop() as number;
      if (construites.has(x)) continue;
      construites.add(x);
      arc(-x, x);
      for (const c of enfants.get(x)!) {
        if (enfants.has(c)) {
          arc(-x, -c);
          pile.push(c);
        } else arc(-x, c);
      }
    }
    return -v;
  };
  for (const d of g.dependances) arc(d.de, cible(d.vers));
  for (const b of g.bornes) arc(b.borne, b.activite);
  return succ;
}

/** Nombre d'arcs construits pour le contrôle (CYC-2) : au plus 3 × éléments + dépendances + bornes. */
export function nombreArcs(g: Graphe): number {
  let n = 0;
  for (const liste of arcs(g).values()) n += liste.length;
  return n;
}

/** Un cycle est-il atteignable depuis un élément du graphe ? Parcours en profondeur itératif (SEC-33). */
export function aUnCycle(g: Graphe): boolean {
  const succ = arcs(g);
  // 1 = en cours, 2 = terminé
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

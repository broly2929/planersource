import type { Dependance, Entree } from './types.js';

/** Lecture d'une clé qui doit exister (entrée validée). */
export function requis<K, V>(m: ReadonlyMap<K, V>, cle: K): V {
  const v = m.get(cle);
  if (v === undefined) throw new Error(`clé absente : ${String(cle)}`);
  return v;
}

export interface Arbre {
  enfants: ReadonlyMap<number, number[]>;
  parents: ReadonlyMap<number, number | null>;
  /** éléments sans enfant, dans l'ordre de l'entrée */
  feuilles: number[];
  /** `id` s'il est une feuille, sinon ses descendants qui sont des feuilles */
  feuillesDe(id: number): number[];
  descendants(id: number): number[];
  /** parent, grand-parent, … */
  ancetres(id: number): number[];
}

export function construireArbre(elements: Entree['elements']): Arbre {
  const enfants = new Map<number, number[]>();
  const parents = new Map<number, number | null>();
  for (const e of elements) {
    parents.set(e.id, e.parentId);
    if (e.parentId === null) continue;
    const liste = enfants.get(e.parentId);
    if (liste) liste.push(e.id);
    else enfants.set(e.parentId, [e.id]);
  }
  // SEC-33 (D-304) : parcours itératifs à pile explicite, ordre préfixe inchangé ; descendants mémoïsés (SEC-32)
  const memo = new Map<number, number[]>();
  const descendants = (id: number): number[] => {
    const connu = memo.get(id);
    if (connu) return connu;
    const liste: number[] = [];
    const pile = [...(enfants.get(id) ?? [])].reverse();
    while (pile.length > 0) {
      const c = pile.pop() as number;
      liste.push(c);
      const sous = enfants.get(c);
      if (sous) for (let i = sous.length - 1; i >= 0; i -= 1) pile.push(sous[i] as number);
    }
    memo.set(id, liste);
    return liste;
  };
  const feuillesDe = (id: number): number[] =>
    enfants.has(id) ? descendants(id).filter((d) => !enfants.has(d)) : [id];
  const ancetres = (id: number): number[] => {
    const liste: number[] = [];
    for (let p = parents.get(id) ?? null; p !== null; p = parents.get(p) ?? null) liste.push(p);
    return liste;
  };
  return {
    enfants,
    parents,
    feuilles: elements.filter((e) => !enfants.has(e.id)).map((e) => e.id),
    feuillesDe,
    descendants,
    ancetres,
  };
}

/**
 * Arêtes pour la détection des cycles : un parent dépend de ses descendants (enfant → parent) ;
 * une dépendance P → S vaut aussi pour chaque descendant de S.
 */
export function aretesDeCycle(
  elements: Entree['elements'],
  dependances: readonly Dependance[],
  arbre: Arbre,
): Map<number, number[]> {
  const a = new Map<number, number[]>();
  const ajouter = (de: number, vers: number): void => {
    const liste = a.get(de);
    if (liste) liste.push(vers);
    else a.set(de, [vers]);
  };
  for (const e of elements) if (e.parentId !== null) ajouter(e.id, e.parentId);
  for (const d of dependances) {
    ajouter(d.predecesseurId, d.successeurId);
    for (const x of arbre.descendants(d.successeurId)) ajouter(d.predecesseurId, x);
  }
  return a;
}

/** Ids des nœuds qui appartiennent à une composante fortement connexe de taille ≥ 2 ou à une boucle sur soi. */
export function idsEnCycle(
  noeuds: readonly number[],
  succ: ReadonlyMap<number, number[]>,
): number[] {
  const index = new Map<number, number>();
  const bas = new Map<number, number>();
  const pile: number[] = [];
  const surPile = new Set<number>();
  const enCycle = new Set<number>();
  let compteur = 0;
  // Tarjan itératif (SEC-33, D-304) : pile d'appels explicite, chaque cadre garde l'indice du prochain successeur
  const visiter = (racine: number): void => {
    const appels: { v: number; i: number }[] = [];
    const entrer = (v: number): void => {
      index.set(v, compteur);
      bas.set(v, compteur);
      compteur += 1;
      pile.push(v);
      surPile.add(v);
      appels.push({ v, i: 0 });
    };
    entrer(racine);
    while (appels.length > 0) {
      const cadre = appels[appels.length - 1] as { v: number; i: number };
      const { v } = cadre;
      const succs = succ.get(v) ?? [];
      if (cadre.i < succs.length) {
        const w = succs[cadre.i] as number;
        cadre.i += 1;
        if (!index.has(w)) entrer(w);
        else if (surPile.has(w)) bas.set(v, Math.min(requis(bas, v), requis(index, w)));
        continue;
      }
      appels.pop();
      const parent = appels[appels.length - 1];
      if (parent) bas.set(parent.v, Math.min(requis(bas, parent.v), requis(bas, v)));
      if (requis(bas, v) === requis(index, v)) {
        const composante: number[] = [];
        let w: number;
        do {
          w = pile.pop() as number;
          surPile.delete(w);
          composante.push(w);
        } while (w !== v);
        const boucle = composante.length === 1 && succs.includes(v);
        if (composante.length >= 2 || boucle) for (const x of composante) enCycle.add(x);
      }
    }
  };
  for (const n of noeuds) if (!index.has(n)) visiter(n);
  return [...enCycle].sort((x, y) => x - y);
}

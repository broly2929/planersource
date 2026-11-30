import type { Entree } from './types.js';
import { requis } from './graphe.js';

export interface CleTri {
  /** mode STARR : traité avant les autres éléments prêts */
  starr: boolean;
  /** jour du début validé (STARR), sinon 0 */
  debutValide: number;
  prioriteActivite: number;
  /** ordre de projet : rangs depuis la racine (SPEC §5.10) */
  ordreProjet: readonly number[];
  /** rangs depuis la racine */
  chemin: number[];
  projetId: number;
  id: number;
}

export function cheminWbs(
  id: number,
  elements: ReadonlyMap<number, Entree['elements'][number]>,
): number[] {
  // itératif (SEC-33, D-304) : rangs depuis la racine
  const chemin: number[] = [];
  for (let x: number | null = id; x !== null;) {
    const e: Entree['elements'][number] = requis(elements, x);
    chemin.push(e.rang);
    x = e.parentId;
  }
  return chemin.reverse();
}

function comparerChemins(a: readonly number[], b: readonly number[]): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i += 1) {
    const d = (a[i] as number) - (b[i] as number);
    if (d !== 0) return d;
  }
  return a.length - b.length;
}

/**
 * STARR d'abord (début validé croissant), puis priorité activité, ordre de projet, chemin WBS, id de
 * projet, id d'élément (SPEC §5.2, modifié par D-287).
 */
export function comparerCles(a: CleTri, b: CleTri): number {
  return (
    Number(b.starr) - Number(a.starr) ||
    (a.starr && b.starr ? a.debutValide - b.debutValide : 0) ||
    a.prioriteActivite - b.prioriteActivite ||
    comparerChemins(a.ordreProjet, b.ordreProjet) ||
    comparerChemins(a.chemin, b.chemin) ||
    a.projetId - b.projetId ||
    a.id - b.id
  );
}

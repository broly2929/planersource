import type { ElementGantt, LigneGantt } from './GanttSvg';

/** Repli des activités dans le Gantt d'un projet (D-504) : `deplies` = identifiants des activités dépliées. */

/** Activités qui ont au moins un enfant, activité ou jalon. */
export function parentes(elements: readonly ElementGantt[]): Set<number> {
  const ids = new Set<number>();
  for (const e of elements) if (e.parent_id !== null) ids.add(e.parent_id);
  return ids;
}

/** Parents d'un élément, du plus proche au plus haut. */
export function ancetres(elements: readonly ElementGantt[], id: number): number[] {
  const parentDe = new Map(elements.map((e) => [e.id, e.parent_id]));
  const ids: number[] = [];
  let parent = parentDe.get(id) ?? null;
  while (parent !== null && !ids.includes(parent)) {
    ids.push(parent);
    parent = parentDe.get(parent) ?? null;
  }
  return ids;
}

/** Éléments dont tous les parents sont dépliés, dans l'ordre reçu (un parent précède ses enfants). */
export function elementsVisibles(
  elements: readonly ElementGantt[],
  deplies: ReadonlySet<number>,
): ElementGantt[] {
  const visibles = new Set<number>();
  return elements.filter((e) => {
    const visible = e.parent_id === null || (deplies.has(e.parent_id) && visibles.has(e.parent_id));
    if (visible) visibles.add(e.id);
    return visible;
  });
}

/**
 * Lignes affichées des éléments (D-504, D-518) : une enveloppe dit si elle est repliée ; dépliée, sa ligne « Part non
 * détaillée » suit toute sa descendance affichée, si elle porte de la charge ou des dates à elle.
 */
export function lignesRepliables(
  elements: readonly ElementGantt[],
  deplies: ReadonlySet<number>,
): LigneGantt[] {
  const lignes: LigneGantt[] = [];
  const parentDe = new Map(elements.map((e) => [e.id, e.parent_id]));
  // Une seule enveloppe par branche (D-516) : au plus une ligne en attente.
  let enAttente: ElementGantt | null = null;
  const poser = () => {
    if (enAttente) lignes.push({ genre: 'part', element: enAttente });
    enAttente = null;
  };
  const sousEnAttente = (e: ElementGantt): boolean => {
    for (let p = e.parent_id; p !== null; p = parentDe.get(p) ?? null)
      if (p === enAttente?.id) return true;
    return false;
  };
  for (const e of elementsVisibles(elements, deplies)) {
    if (enAttente && !sousEnAttente(e)) poser();
    const repliee = e.enveloppe !== undefined && !deplies.has(e.id);
    lignes.push({ genre: 'element', element: e, ...(e.enveloppe ? { repliee } : {}) });
    if (e.enveloppe && !repliee && (e.enveloppe.charge_propre > 0 || e.enveloppe.debut !== null))
      enAttente = e;
  }
  poser();
  return lignes;
}

export const toutDeplie = (parentes: ReadonlySet<number>, deplies: ReadonlySet<number>) =>
  [...parentes].every((id) => deplies.has(id));

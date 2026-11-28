// Gestes d'ordre des projets (D-289, SPEC §5.10 point 8). Fonctions pures, sans accès réseau.

export interface ProjetOrdre {
  id: number;
  parent_id: number | null;
  est_modele: boolean;
  rang?: number;
}

/** Corps de `PUT /api/projets/ordre` : ordre complet d'une fratrie (`parent_id` null : racines ordinaires). */
export interface Ordre {
  parent_id: number | null;
  ids: number[];
}

/** Identifiants de la fratrie complète de `id` (même parent, même nature), par rang. */
function fratrie(projets: ProjetOrdre[], id: number): number[] | null {
  const p = projets.find((x) => x.id === id);
  if (!p) return null;
  return projets
    .filter((x) => x.parent_id === p.parent_id && x.est_modele === p.est_modele)
    .sort(
      (a, b) =>
        (a.rang ?? Number.POSITIVE_INFINITY) - (b.rang ?? Number.POSITIVE_INFINITY) || a.id - b.id,
    )
    .map((x) => x.id);
}

const parentDe = (projets: ProjetOrdre[], id: number) =>
  projets.find((x) => x.id === id)?.parent_id ?? null;

/** Place `id` avant ou après `voisin` dans `ids` (sans `id`). */
function placer(ids: number[], id: number, voisin: number, apres: boolean): number[] {
  const reste = ids.filter((x) => x !== id);
  reste.splice(reste.indexOf(voisin) + (apres ? 1 : 0), 0, id);
  return reste;
}

/**
 * Monter ou descendre : `id` passe devant (ou derrière) le frère visible voisin ; les frères masqués gardent leur
 * place relative. `null` : aux bornes.
 */
export function deplacer(
  projets: ProjetOrdre[],
  id: number,
  sens: 'monter' | 'descendre',
  visibles: ReadonlySet<number>,
): Ordre | null {
  const f = fratrie(projets, id);
  if (!f) return null;
  const vis = f.filter((x) => visibles.has(x));
  const i = vis.indexOf(id);
  const voisin = sens === 'monter' ? vis[i - 1] : vis[i + 1];
  if (i < 0 || voisin === undefined) return null;
  return { parent_id: parentDe(projets, id), ids: placer(f, id, voisin, sens === 'descendre') };
}

/**
 * Glisser `id` sur `cible` : inséré avant la cible si on vient d'en dessous, après si on vient d'au-dessus. `null` :
 * autre fratrie, ou même projet.
 */
export function inserer(projets: ProjetOrdre[], id: number, cible: number): Ordre | null {
  const f = fratrie(projets, id);
  if (!f || id === cible || !f.includes(cible)) return null;
  return {
    parent_id: parentDe(projets, id),
    ids: placer(f, id, cible, f.indexOf(id) < f.indexOf(cible)),
  };
}

/** Corps envoyé à l'API (la fratrie complète). */
export const corpsOrdre = (o: Ordre): Ordre => ({ parent_id: o.parent_id, ids: o.ids });

/** Premier et dernier frère visible : boutons « Monter » et « Descendre » désactivés. */
export function limites(
  projets: ProjetOrdre[],
  id: number,
  visibles: ReadonlySet<number>,
): { premier: boolean; dernier: boolean } {
  const vis = (fratrie(projets, id) ?? []).filter((x) => visibles.has(x));
  const i = vis.indexOf(id);
  return { premier: i <= 0, dernier: i === vis.length - 1 };
}

/** Lecture du travail planifié pour les jours rouges (lot 3g, D-114 ; Accueil : D-312). */

/** Ce que la décision de lire lit d'un élément du Gantt. */
interface ElementSurcharge {
  type: string;
  est_parent?: boolean | undefined;
  drapeaux: string[];
}

/** Vrai si au moins une activité feuille de la liste porte le drapeau `surcharge` (condition d'un GET /travail). */
export function porteSurcharge(elements: ElementSurcharge[]): boolean {
  return elements.some(
    (e) => e.type === 'activite' && !e.est_parent && e.drapeaux.includes('surcharge'),
  );
}

/**
 * Quels projets lire et quels projets effacer après un changement des listes d'éléments chargées. `vus` : liste déjà
 * traitée de chaque projet ; `sources` : liste chargée. Une liste de même référence n'est pas retraitée ; une liste
 * nouvelle (chargement ou rechargement) est lue si elle porte la surcharge, sinon effacée ; un projet absent de
 * `sources` est effacé. Résultats triés par identifiant.
 */
export function planifierLectures(
  vus: ReadonlyMap<number, unknown>,
  sources: ReadonlyMap<number, ElementSurcharge[]>,
): { lire: number[]; effacer: number[] } {
  const lire: number[] = [];
  const effacer: number[] = [];
  for (const [id, elements] of sources) {
    if (vus.get(id) === elements) continue;
    (porteSurcharge(elements) ? lire : effacer).push(id);
  }
  for (const id of vus.keys()) if (!sources.has(id)) effacer.push(id);
  const croissant = (a: number, b: number) => a - b;
  return { lire: lire.sort(croissant), effacer: effacer.sort(croissant) };
}

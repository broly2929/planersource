/**
 * Annuler et rétablir dans la rubrique « Couleurs » (SPEC §8 « Paramètres (param, D-374) » point 6, marque D-393).
 * Logique pure : la saisie reste dans l'écran, l'historique garde les valeurs d'avant (`passe`), les valeurs annulées
 * (`futur`) et la dernière valeur valide (`engage`). Une étape = une valeur valide différente de la précédente.
 */
export interface Historique<T> {
  passe: T[];
  futur: T[];
  engage: T;
}

const egal = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export const creerHistorique = <T>(initial: T): Historique<T> => ({
  passe: [],
  futur: [],
  engage: initial,
});

/** Nouvelle valeur saisie : une étape si elle est valide et différente de la dernière valide ; sinon inchangé. */
export function etape<T>(h: Historique<T>, valeur: T, valide: boolean): Historique<T> {
  if (!valide || egal(valeur, h.engage)) return h;
  return { passe: [...h.passe, h.engage], futur: [], engage: valeur };
}

/** Annule la dernière étape : valeur à remettre dans les champs, ou null sans étape. */
export function annuler<T>(h: Historique<T>): { historique: Historique<T>; valeur: T } | null {
  const valeur = h.passe[h.passe.length - 1];
  if (h.passe.length === 0) return null;
  return {
    historique: { passe: h.passe.slice(0, -1), futur: [...h.futur, h.engage], engage: valeur as T },
    valeur: valeur as T,
  };
}

/** Rétablit la dernière étape annulée : valeur à remettre dans les champs, ou null. */
export function retablir<T>(h: Historique<T>): { historique: Historique<T>; valeur: T } | null {
  if (h.futur.length === 0) return null;
  const valeur = h.futur[h.futur.length - 1] as T;
  return {
    historique: { passe: [...h.passe, h.engage], futur: h.futur.slice(0, -1), engage: valeur },
    valeur,
  };
}

/** Vide les deux piles (après un enregistrement réussi) ; `valeur` devient la valeur de départ. */
export const vider = <T>(_h: Historique<T>, valeur: T): Historique<T> => creerHistorique(valeur);

interface Touche {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey?: boolean;
}

/** Ctrl+Z ou Cmd+Z : annuler ; Ctrl+Y, Ctrl+Maj+Z ou Cmd+Maj+Z : rétablir ; autre : null. */
export function actionClavier(e: Touche): 'annuler' | 'retablir' | null {
  if ((!e.ctrlKey && !e.metaKey) || e.altKey) return null;
  const k = e.key.toLowerCase();
  if (k === 'z') return e.shiftKey ? 'retablir' : 'annuler';
  if (k === 'y' && !e.shiftKey) return 'retablir';
  return null;
}

// Stockage du navigateur, partagé par les écrans de Pilotage. Les anciennes fonctions de choix de la vue
// (lireVue, ecrireVue, VUES, lot plan-de-charge-detail D-317) sont retirées (D-345).

/** Stockage du navigateur, ou null s'il est inaccessible. */
export function stockageNavigateur(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

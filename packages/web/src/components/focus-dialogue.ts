// Fonctions pures du focus des dialogues et des onglets (D-309 B), sans accès au DOM : testables sous vitest `node`.

/**
 * Donne le focus à `cible` ; vrai si elle l'a pris (`actif()` la renvoie ensuite). Une cible désactivée ou invisible ne
 * le prend pas : le focus d'ouverture attendu ne doit pas rester armé (D-251, D-309 B1).
 */
export function focusPris(cible: { focus: () => void }, actif: () => unknown): boolean {
  cible.focus();
  return actif() === cible;
}

/** Demande de rendre le focus à l'onglet actif au prochain montage ; un état par instance (D-309 B2). */
export function creerDemandeFocus(): { demander: () => void; consommer: () => boolean } {
  let demande = false;
  return {
    demander: () => {
      demande = true;
    },
    consommer: () => {
      const v = demande;
      demande = false;
      return v;
    },
  };
}

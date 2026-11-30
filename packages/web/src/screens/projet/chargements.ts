/**
 * Suivi des chargements d'une liste (`useListe`) : seule la réponse du dernier chargement lancé est appliquée
 * (D-311, D-209 (7)) ; une mise à jour locale pendant un chargement le périme, qui est relancé (D-209 (3)).
 */
export function creerSuiviChargements() {
  let version = 0;
  let enCours = 0;
  return {
    /** Début d'un chargement ; la fonction rendue, appelée une fois à la réponse, dit si elle s'applique. */
    lancer(): () => boolean {
      const v = ++version;
      enCours++;
      return () => {
        enCours--;
        return v === version;
      };
    },
    /** Mise à jour locale : vrai si un chargement en cours devient périmé (il faut relancer). */
    modifier(): boolean {
      if (enCours === 0) return false;
      version++;
      return true;
    },
  };
}

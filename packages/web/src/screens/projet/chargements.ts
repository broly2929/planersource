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

/** Résultat d'un chargement appliqué : les données, ou l'erreur (jamais un abandon, D-331). */
export type Resultat<T> = { statut: 'ok'; donnees: T } | { statut: 'erreur' };

const estAbandon = (e: unknown) => (e as { name?: unknown } | null)?.name === 'AbortError';

/**
 * Chargements d'une liste avec abandon (D-331) : chaque chargement a son `AbortController`, `abandonner()` (nettoyage
 * de l'effet) abandonne ceux en cours, et un abandon n'est jamais appliqué (ni données, ni « erreur »). Le suivi
 * D-209 / D-311 reste celui de `creerSuiviChargements`.
 */
export function creerChargeur() {
  const suivi = creerSuiviChargements();
  const enCours = new Set<AbortController>();
  return {
    lancer<T>(
      lire: (signal: AbortSignal) => Promise<T>,
      appliquer: (r: Resultat<T>) => void,
    ): void {
      const controleur = new AbortController();
      enCours.add(controleur);
      const valide = suivi.lancer();
      lire(controleur.signal).then(
        (donnees) => {
          enCours.delete(controleur);
          if (valide()) appliquer({ statut: 'ok', donnees });
        },
        (erreur: unknown) => {
          enCours.delete(controleur);
          const courant = valide();
          if (courant && !controleur.signal.aborted && !estAbandon(erreur)) {
            appliquer({ statut: 'erreur' });
          }
        },
      );
    },
    /** Nettoyage de l'effet : abandonne les chargements en cours. */
    abandonner(): void {
      for (const c of enCours) c.abort();
      enCours.clear();
    },
    /** Mise à jour locale : vrai si un chargement en cours devient périmé (il faut relancer). */
    modifier: () => suivi.modifier(),
  };
}

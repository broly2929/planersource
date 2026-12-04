/**
 * Plan de charge (lot 6d, D-154) : filtre d'équipe et période de mois. Le calcul passe par les données fines
 * (`charge/donnees.ts`) ; les formes de réponse des anciennes routes sont retirées (D-345, D-361).
 */
export type FiltreEquipe =
  { genre: 'toutes' } | { genre: 'aucune' } | { genre: 'equipe'; id: number };

/** `n` mois consécutifs (12 par défaut, 1 à 36 avec `fin`, §12.7 point 28) à partir de `debut` (AAAA-MM). */
export function listerMois(debut: string, n = 12): string[] {
  const annee = Number(debut.slice(0, 4));
  const mois0 = Number(debut.slice(5, 7)) - 1;
  return Array.from({ length: n }, (_, i) => {
    const total = annee * 12 + mois0 + i;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
  });
}

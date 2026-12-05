/**
 * Date du jour du navigateur, AAAA-MM-JJ (composants locaux, jamais `toISOString`) (D-375).
 * Seule implémentation : `aujourdhui` (couts), `aujourdhuiLocal` (imputations) et `dateLocale` (gantt) la réexportent.
 */
export function dateDuJour(instant: Date = new Date()): string {
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${instant.getFullYear()}-${deux(instant.getMonth() + 1)}-${deux(instant.getDate())}`;
}

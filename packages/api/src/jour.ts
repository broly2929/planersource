/**
 * Date du jour du serveur, AAAA-MM-JJ, dans le fuseau du processus (variable `TZ` ; absente : UTC) (D-375).
 * Composants locaux de la date, jamais `toISOString` (toujours UTC). Seule source de la date du jour côté API :
 * les routes la passent en paramètre, aucune `CURRENT_DATE` en SQL.
 */
export function jourDuServeur(maintenant: Date = new Date()): string {
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${maintenant.getFullYear()}-${deux(maintenant.getMonth() + 1)}-${deux(maintenant.getDate())}`;
}

/** Jour situé `n` jours après `jour` (AAAA-MM-JJ). */
export function ajouterJours(jour: string, n: number): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

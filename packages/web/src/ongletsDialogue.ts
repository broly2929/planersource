/**
 * Onglet à ouvrir quand l'envoi d'un dialogue à onglets bute sur des champs invalides (SPEC §6 « Dialogue d'activité
 * à onglets », point 5). `invalides` : onglet de chaque champ invalide, dans l'ordre du formulaire. Aucun changement
 * (null) si rien n'est invalide ou si l'onglet affiché porte déjà un champ invalide ; sinon, l'onglet du premier.
 */
export function ongletACibler(actif: string, invalides: string[]): string | null {
  if (invalides.length === 0 || invalides.includes(actif)) return null;
  return invalides[0] ?? null;
}

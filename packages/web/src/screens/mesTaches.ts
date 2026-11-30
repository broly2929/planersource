/** Lot mes-taches (D-314) : groupes par projet et replis gardés par compte de l'écran « Mes tâches ». */

export interface GroupeProjet<T> {
  code: string;
  nom: string;
  taches: T[];
}

/**
 * Un groupe par projet (code), dans l'ordre de première apparition de la liste ; lignes dans l'ordre de la liste
 * (D-314 (c) : la liste vient de GET /api/mes-taches, triée par début planifié, code, WBS).
 */
export function grouperParProjet<T extends { projet: { code: string; nom: string } }>(
  taches: T[],
): GroupeProjet<T>[] {
  const groupes = new Map<string, GroupeProjet<T>>();
  for (const t of taches) {
    let g = groupes.get(t.projet.code);
    if (!g) {
      g = { code: t.projet.code, nom: t.projet.nom, taches: [] };
      groupes.set(t.projet.code, g);
    }
    g.taches.push(t);
  }
  return [...groupes.values()];
}

const cle = (utilisateurId: number | string) => `planersource.mes-taches.replis.${utilisateurId}`;

/**
 * Codes des projets repliés par ce compte (D-314 (d)) ; un code absent de `codes` est ignoré ; stockage absent,
 * en panne ou valeur illisible : aucun repli.
 */
export function lireReplis(
  stockage: Pick<Storage, 'getItem'> | null,
  utilisateurId: number | string,
  codes: readonly string[],
): Set<string> {
  try {
    const brut = stockage?.getItem(cle(utilisateurId));
    if (!brut) return new Set();
    const lu: unknown = JSON.parse(brut);
    if (!Array.isArray(lu)) return new Set();
    return new Set(codes.filter((c) => lu.includes(c)));
  } catch {
    return new Set();
  }
}

/** Écrit les codes des projets repliés par ce compte ; stockage absent ou en panne : ignoré. */
export function ecrireReplis(
  stockage: Pick<Storage, 'setItem'> | null,
  utilisateurId: number | string,
  replis: Iterable<string>,
): void {
  try {
    stockage?.setItem(cle(utilisateurId), JSON.stringify([...replis]));
  } catch {
    /* stockage indisponible */
  }
}

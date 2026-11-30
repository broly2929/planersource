// Lot plan-de-charge-detail (D-317, SPEC §7 « Vues de charge », point 5) : choix de la vue gardé par compte.
// Aucune dépendance au DOM.

export type VueCharge = 'synthese' | 'detail-activite';

export const VUES: { value: VueCharge; label: string }[] = [
  { value: 'synthese', label: 'Synthèse' },
  { value: 'detail-activite', label: 'Détail par activité' },
];

const cle = (utilisateurId: number | string) => `planersource.pilotage.vue.${utilisateurId}`;

const estVue = (v: unknown): v is VueCharge => v === 'synthese' || v === 'detail-activite';

/** Vue choisie par ce compte ; valeur inconnue, illisible, stockage absent ou en panne : « synthese ». */
export function lireVue(
  stockage: Pick<Storage, 'getItem'> | null,
  utilisateurId: number | string,
): VueCharge {
  try {
    const brut = stockage?.getItem(cle(utilisateurId));
    if (!brut) return 'synthese';
    const lu: unknown = JSON.parse(brut);
    return estVue(lu) ? lu : 'synthese';
  } catch {
    return 'synthese';
  }
}

/** Écrit la vue choisie par ce compte ; stockage absent ou en panne : ignoré. */
export function ecrireVue(
  stockage: Pick<Storage, 'setItem'> | null,
  utilisateurId: number | string,
  vue: VueCharge,
): void {
  try {
    stockage?.setItem(cle(utilisateurId), JSON.stringify(vue));
  } catch {
    /* stockage indisponible */
  }
}

/** Stockage du navigateur, ou null s'il est inaccessible. */
export function stockageNavigateur(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

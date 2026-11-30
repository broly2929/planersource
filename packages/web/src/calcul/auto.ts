/* Recalcul automatique retiré (D-318 point 8) : la préférence de D-101 est supprimée si elle est présente. */

export const CLE_RECALCUL_AUTO = 'planersource.recalculAuto';

export function supprimerPreferenceRecalculAuto(stockage: Pick<Storage, 'removeItem'>): void {
  try {
    stockage.removeItem(CLE_RECALCUL_AUTO);
  } catch {
    /* stockage indisponible : la préférence est de toute façon ignorée */
  }
}

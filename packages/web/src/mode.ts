/**
 * Mode clair et mode sombre (SPEC §8 « Paramètres (param, D-374) » point 7, lot param-3, D-382). Choix par utilisateur,
 * gardé dans le navigateur (`localStorage`) : aucune API. Lecture et écriture protégées par try/catch ; valeur absente,
 * illisible ou invalide = « Clair » (D-383 : deux choix, réglage du poste non suivi). Le script d'`index.html` répète la résolution (avant le premier rendu).
 */
export type ChoixMode = 'clair' | 'sombre';
export type ModeResolu = ChoixMode;

export const CLE_MODE = 'planersource-mode';
export const CHOIX_MODE: readonly ChoixMode[] = ['clair', 'sombre'];

interface Stockage {
  getItem(cle: string): string | null;
  setItem(cle: string, valeur: string): void;
}

export function lireChoix(stockage: Stockage | undefined | null): ChoixMode {
  try {
    const v = stockage?.getItem(CLE_MODE);
    return v === 'sombre' ? 'sombre' : 'clair';
  } catch {
    return 'clair';
  }
}

export function ecrireChoix(stockage: Stockage | undefined | null, choix: ChoixMode): void {
  try {
    stockage?.setItem(CLE_MODE, choix);
  } catch {
    // Stockage refusé ou plein : le choix vaut pour la session seulement.
  }
}

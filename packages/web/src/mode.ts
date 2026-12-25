import { t } from './langue';
/**
 * Choix d'affichage (SPEC §8 « Paramètres (param, D-374) » point 7, lot param-3, D-382 ; trois choix depuis le lot
 * param-5, D-393). Choix par utilisateur, gardé dans le navigateur (`localStorage`) et sur le compte (D-524). `origine` : palette
 * claire d'origine (couleurs de l'administrateur ignorées) ; `sombre` : palette sombre ; `organisation` : mode clair avec
 * les couleurs choisies par l'administrateur. Lecture et écriture protégées par try/catch ; toute autre valeur (l'ancienne
 * `clair` comprise), absente ou illisible = `organisation`. Le script d'`index.html` répète la résolution (avant le
 * premier rendu).
 */
export type ChoixMode = 'origine' | 'sombre' | 'organisation';
/** Mode de la palette (attribut `data-mode`) : « origine » et « organisation » sont deux façons du mode clair. */
export type ModeResolu = 'clair' | 'sombre';

export const CLE_MODE = 'planersource-mode';
export const CHOIX_MODE: readonly ChoixMode[] = ['origine', 'sombre', 'organisation'];

/** Options de la commande, dans l'ordre d'affichage ; le nom complet sert d'infobulle et de libellé accessible. */
export const OPTIONS_MODE: readonly { valeur: ChoixMode; libelle: string }[] = [
  { valeur: 'origine', libelle: t('Clair (couleurs PlanerSource)') },
  { valeur: 'sombre', libelle: t('Sombre') },
  { valeur: 'organisation', libelle: t('Couleurs de l’organisation') },
];

export const modeDe = (choix: ChoixMode): ModeResolu => (choix === 'sombre' ? 'sombre' : 'clair');

interface Stockage {
  getItem(cle: string): string | null;
  setItem(cle: string, valeur: string): void;
}

export function lireChoix(stockage: Stockage | undefined | null): ChoixMode {
  try {
    const v = stockage?.getItem(CLE_MODE);
    return v === 'origine' || v === 'sombre' ? v : 'organisation';
  } catch {
    return 'organisation';
  }
}

export function ecrireChoix(stockage: Stockage | undefined | null, choix: ChoixMode): void {
  try {
    stockage?.setItem(CLE_MODE, choix);
  } catch {
    // Stockage refusé ou plein : le choix vaut pour la session seulement.
  }
}

import { ApiError } from './api';
import { messageErreur } from './screens/projet/commun';

/** Charge depuis le taux (D-276, SPEC §4 « Absences et charge depuis le taux », point 15). */
export const CASE_CHARGE_TAUX = 'Charge depuis le taux';
export const AIDE_CHARGE_TAUX =
  'Recalculée à chaque calcul : taux × capacité × jours ouvrés restants, absences déduites.';
export const AIDE_CHARGE = 'Effet sur le planning : oui.';
/** Imputation automatique (D-418, SPEC §4 « Imputation automatique (imputation-auto, D-418) », point 41). */
export const CASE_IMPUTATION_AUTO = 'Imputation automatique';
export const AIDE_IMPUTATION_AUTO =
  'Le réalisé est imputé chaque jour : taux × capacité, absences déduites.';

/** Case « Imputation automatique » : visible en mode REGUL seulement (SPEC §4 point 41, D-419). */
export const imputationAutoPermise = (mode: string): boolean => mode === 'REGUL';

/** Modes où la case « Charge depuis le taux » est proposée (SPEC §4 point 15, D-299). */
export const chargeDepuisTauxPermise = (mode: string): boolean =>
  mode === 'REGUL' || mode === 'ETAL';

/** Texte d'un refus du dialogue d'assignation : codes de la charge depuis le taux, sinon texte commun. */
export function texteRefusAssignation(err: unknown): string {
  if (err instanceof ApiError && err.status === 422) {
    if (err.code === 'mode_incompatible') return "L'activité n'est pas en mode régulier.";
    if (err.code === 'charge_calculee') return 'La charge est calculée depuis le taux.';
    if (err.code === 'imputation_auto_impossible') {
      return "L'imputation automatique demande la charge depuis le taux, en mode régulier.";
    }
  }
  return messageErreur(err);
}

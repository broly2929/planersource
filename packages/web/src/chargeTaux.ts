import { t } from './langue';
import { ApiError } from './api';
import { ACTIVITE_CLOSE, ENVELOPPE_IMBRIQUEE, messageErreur } from './screens/projet/commun';

/** Charge depuis le taux (D-276, SPEC §4 « Absences et charge depuis le taux », point 15). */
export const CASE_CHARGE_TAUX = t('Charge depuis le taux');
export const AIDE_CHARGE_TAUX = t(
  'Recalculée à chaque calcul : taux × capacité × jours ouvrés restants, absences déduites.',
);
export const AIDE_CHARGE = t('Effet sur le planning : oui.');
/** Imputation automatique (D-418, SPEC §4 « Imputation automatique (imputation-auto, D-418) », point 41). */
export const CASE_IMPUTATION_AUTO = t('Imputation automatique');
export const AIDE_IMPUTATION_AUTO = t(
  'Le réalisé est imputé chaque jour : taux × capacité, absences déduites.',
);

/** Mode de l'imputation automatique (D-423, SPEC §4 « Imputation automatique au temps restant », point 52). */
export type ModeAuto = 'taux' | 'reste';
export const GROUPE_MODE_AUTO = t('Mode d’imputation automatique');
export const RADIO_TAUX_FIXE = t('Taux fixe');
export const AIDE_TAUX_FIXE = t('Taux × capacité chaque jour.');
export const RADIO_TEMPS_RESTANT = t('Temps restant');
export const AIDE_TEMPS_RESTANT = t(
  'Capacité du jour moins ce qui est saisi ailleurs, absences déduites.',
);
/** Aide du champ « Charge assignée (j) » au temps restant (D-423, choix à ratifier). */
export const AIDE_CHARGE_RESTE = t(
  'Recalculée à chaque calcul : capacité laissée libre, plafonnée par le taux.',
);

/** État des cases du dialogue d'assignation : charge depuis le taux, imputation automatique et son mode. */
export interface EtatAuto {
  depuisTaux: boolean;
  auto: boolean;
  mode: ModeAuto;
}

/** Imputation automatique effective : case cochée. */
const autoEffectif = (e: EtatAuto): boolean => e.auto;

/** Temps restant effectif : la charge et le reste sont calculés (D-423 point 46). */
export const tempsRestant = (e: EtatAuto): boolean => autoEffectif(e) && e.mode === 'reste';

/** « Taux fixe » coche la charge depuis le taux ; « Temps restant » la décoche (D-423 point 52). */
export function choisirModeAuto(e: EtatAuto, mode: ModeAuto): EtatAuto {
  return { ...e, mode, depuisTaux: mode === 'taux' };
}

/**
 * Case « Imputation automatique » (D-424, SPEC §4 point 41) : cochable seule ; la cocher choisit « Taux fixe » et coche
 * « Charge depuis le taux » ; la décocher ramène le mode à « Taux fixe » (la charge depuis le taux garde sa valeur).
 */
export const changerAuto = (e: EtatAuto, coche: boolean): EtatAuto =>
  coche ? { depuisTaux: true, auto: true, mode: 'taux' } : { ...e, auto: false, mode: 'taux' };

/** Case « Charge depuis le taux » : masquée quand « Temps restant » est choisi, la case cochée. */
export const caseChargeTauxVisible = (e: EtatAuto): boolean => !(e.auto && e.mode === 'reste');

/** Corps de création : imputation automatique et son mode, si la case est cochée. */
export function corpsAutoCreation(e: EtatAuto): Record<string, unknown> {
  return autoEffectif(e) ? { imputation_auto: true, imputation_auto_mode: e.mode } : {};
}

/** Corps de modification : champs changés seulement (le mode, s'il a changé avec la case cochée). */
export function corpsAutoModification(initial: EtatAuto, e: EtatAuto): Record<string, unknown> {
  const avant = autoEffectif(initial);
  const apres = autoEffectif(e);
  return {
    ...(avant !== apres ? { imputation_auto: apres } : {}),
    ...(apres && (!avant || e.mode !== initial.mode) ? { imputation_auto_mode: e.mode } : {}),
  };
}

/** Case « Imputation automatique » : visible en mode REGUL seulement (SPEC §4 point 41, D-419). */
export const imputationAutoPermise = (mode: string): boolean => mode === 'REGUL';

/** Modes où la case « Charge depuis le taux » est proposée (SPEC §4 point 15, D-299). */
export const chargeDepuisTauxPermise = (mode: string): boolean =>
  mode === 'REGUL' || mode === 'ETAL';

/** Texte d'un refus du dialogue d'assignation : codes de la charge depuis le taux, sinon texte commun. */
export function texteRefusAssignation(err: unknown): string {
  if (err instanceof ApiError && err.status === 422) {
    if (err.code === 'mode_incompatible') return t("L'activité n'est pas en mode régulier.");
    if (err.code === 'charge_calculee') return t('La charge est calculée depuis le taux.');
    if (err.code === 'imputation_auto_impossible') {
      return t("L'imputation automatique demande la charge depuis le taux, en mode régulier.");
    }
    if (err.code === 'enveloppe_imbriquee') return ENVELOPPE_IMBRIQUEE;
    if (err.code === 'activite_close') return ACTIVITE_CLOSE;
    if (err.code === 'temps_restant_unique') {
      return t('Cette ressource a déjà une activité au temps restant.');
    }
  }
  return messageErreur(err);
}

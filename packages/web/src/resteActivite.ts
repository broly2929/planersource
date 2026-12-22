import { t } from './langue';
import { ApiError } from './api';

/** Reste à faire par assignation (D-324, SPEC §6 « Reste à faire par assignation » point 8). */
export const MOTIF_RESTE_TAUX = t('Reste calculé depuis le taux à chaque calcul.');
/** Reste au temps restant (D-423, choix à ratifier). */
export const MOTIF_RESTE_TEMPS_RESTANT = t('Reste calculé à chaque calcul : temps restant.');
export const MOTIF_RESTE_MAN = t('Reste calculé depuis le planning manuel à chaque calcul.');
/** Charge d'équipe (D-447 point 3) : charge et reste des assignations écrits par le calcul. */
export const MOTIF_RESTE_EQUIPE = t(
  'Charge et reste calculés depuis la charge commune à chaque calcul.',
);
export const REFUS_CHARGE_INFERIEURE = t('La charge assignée ne peut pas être inférieure au réel.');
export const REFUS_RESTE_CALCULE = t('Le reste à faire est calculé à chaque calcul.');

/** Champ de saisie (virgule ou point) → centièmes ; null si ce n'est pas un nombre ≥ 0 à 2 décimales au plus. */
function centiemes(texte: string): number | null {
  const t = texte.trim().replace(',', '.');
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/** Valeur d'un champ numérique (point décimal, sans zéros inutiles). */
const texte = (cs: number): string => String(cs / 100);

/** Reste saisi → charge = réel + reste ; reste invalide : champ vide. */
export function lierCharge(reel: number, resteTexte: string): string {
  const r = centiemes(resteTexte);
  return r === null ? '' : texte(Math.round(reel * 100) + r);
}

/** Charge saisie → reste = charge − réel ; charge invalide ou inférieure au réel : champ vide. */
export function lierReste(reel: number, chargeTexte: string): string {
  const c = centiemes(chargeTexte);
  const reste = c === null ? -1 : c - Math.round(reel * 100);
  return reste < 0 ? '' : texte(reste);
}

/** Corps du PATCH : seul le dernier champ saisi (charge ou reste) est envoyé (D-324 (xi)). */
export function corpsModifAssignation(s: {
  dernier: 'charge' | 'reste';
  charge: string;
  reste: string;
  taux: string;
}): { charge_assignee?: number; reste_a_faire?: number; taux: number } {
  return s.dernier === 'reste'
    ? { reste_a_faire: Number(s.reste.replace(',', '.')), taux: Number(s.taux) }
    : { charge_assignee: Number(s.charge.replace(',', '.')), taux: Number(s.taux) };
}

/** Motif d'un reste non saisissable (le calcul l'écrit) ; null si le reste se saisit. */
export function motifResteCalcule(mode: string, depuisTaux: boolean): string | null {
  if (depuisTaux) return MOTIF_RESTE_TAUX;
  if (mode === 'MAN') return MOTIF_RESTE_MAN;
  if (mode === 'EQUIPE') return MOTIF_RESTE_EQUIPE;
  return null;
}

/** Texte des refus propres au reste (D-324) ; null pour les autres. */
export function texteRefusReste(err: unknown): string | null {
  if (err instanceof ApiError && err.status === 422) {
    if (err.code === 'charge_inferieure_au_reel') return REFUS_CHARGE_INFERIEURE;
    if (err.code === 'reste_calcule') return REFUS_RESTE_CALCULE;
  }
  return null;
}

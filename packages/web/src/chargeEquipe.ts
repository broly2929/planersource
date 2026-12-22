import { t } from './langue';
/** Charge commune d'une activité « Charge d'équipe » (D-447, SPEC §5.6 « EQUIPE, écrans » point 2). */
export const CHARGE_COMMUNE_INVALIDE = t('Charge commune invalide.');
export const AIDE_CHARGE_COMMUNE = t(
  "Travail total à produire par l'équipe. Le reste se recalcule à chaque calcul : charge commune moins le réalisé de chaque ressource multiplié par sa montée en compétence.",
);

export type AnalyseChargeCommune = { ok: true; valeur: number | null } | { ok: false };

/** Champ saisi → jours (virgule ou point, 0 à 999999,99, deux décimales au plus) ; vide : null. */
export function analyserChargeCommune(texte: string): AnalyseChargeCommune {
  const t = texte.trim().replace(',', '.');
  if (t === '') return { ok: true, valeur: null };
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(t)) return { ok: false };
  return { ok: true, valeur: Number(t) };
}

/**
 * Corps envoyé : en « Charge d'équipe » seulement ; à la création (`initiale` undefined) toujours, en modification
 * si la valeur a changé. Saisie invalide : rien (le formulaire est alors inactif).
 */
export function corpsChargeCommune(
  mode: string,
  texte: string,
  initiale: number | null | undefined,
): { charge_commune?: number | null } {
  if (mode !== 'EQUIPE') return {};
  const a = analyserChargeCommune(texte);
  if (!a.ok) return {};
  if (initiale !== undefined && a.valeur === initiale) return {};
  return { charge_commune: a.valeur };
}

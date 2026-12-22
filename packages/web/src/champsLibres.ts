import { t } from './langue';
import { ApiError } from './api';

/** Champ libre défini par l'administrateur (D-497, SPEC §3 « Champs libres d'une personne »). */
export interface ChampLibre {
  id: number;
  nom: string;
  /** nombre de personnes qui ont une valeur */
  valeurs: number;
}

/** Valeur d'une personne pour un champ ; null si vide. */
export interface ValeurChamp {
  champ_id: number;
  nom: string;
  valeur: string | null;
}

/** Corps envoyé : les seuls champs changés ; un champ vidé vaut null. */
export const corpsValeurs = (lus: readonly ValeurChamp[], saisie: Record<number, string>) => ({
  valeurs: lus
    .map((c) => ({ champ_id: c.champ_id, valeur: (saisie[c.champ_id] ?? c.valeur ?? '').trim() }))
    .map((v) => ({ ...v, valeur: v.valeur === '' ? null : v.valeur }))
    .filter((v, i) => v.valeur !== lus[i]!.valeur),
});

export function texteRefusChamp(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 400) return t('Données invalides : vérifiez les champs.');
    if (err.status === 404) return t('Cet élément n’existe plus.');
    if (err.status === 409) return t('Ce champ existe déjà.');
    if (err.status === 422 && err.erreur === 'Champ inconnu')
      return t('Cet élément n’existe plus.');
    if (err.status === 422) return t('30 champs au plus.');
  }
  return t('Opération impossible pour le moment. Réessayez.');
}

/** Texte de la confirmation de suppression d'un champ (point 5). */
export const texteSuppressionChamp = (valeurs: number): string => {
  if (valeurs === 0) return t('Cette action est définitive.');
  if (valeurs === 1) return t('1 valeur sera effacée. Cette action est définitive.');
  return t('{0} valeurs seront effacées. Cette action est définitive.', valeurs);
};

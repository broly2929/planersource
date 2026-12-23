import { t } from './langue';
import { ApiError } from './api';

/** Période de situation d'une personne (D-495, SPEC §3 « Situation datée d'une personne »). */
export interface Situation {
  id: number;
  utilisateur_id: number;
  debut: string;
  fin: string | null;
  statut: 'interne' | 'externe' | null;
  poste: string | null;
  equipe_id: number | null;
  /** Site d'origine (D-509). */
  site: string | null;
}

export const AIDE_SITUATION = t(
  'Facultatif. Interne ou externe, poste, site d’origine et équipe par périodes. L’équipe d’une période sert au taux d’équipe à ces dates ; ailleurs, celle de la fiche s’applique.',
);

export const STATUTS: readonly { value: string; label: string }[] = [
  { value: '', label: t('Non précisé') },
  { value: 'interne', label: t('Interne') },
  { value: 'externe', label: t('Externe') },
];

export interface SaisieSituation {
  debut: string;
  fin: string;
  statut: string;
  poste: string;
  /** identifiant de l'équipe, '' pour « Équipe de la fiche » */
  equipe: string;
  site: string;
}

/** Corps envoyé, en création comme en modification : un champ vide vaut null. */
export const corpsSituation = (s: SaisieSituation): Record<string, unknown> => ({
  debut: s.debut,
  fin: s.fin || null,
  statut: s.statut || null,
  poste: s.poste.trim() || null,
  equipe_id: s.equipe === '' ? null : Number(s.equipe),
  site: s.site.trim() || null,
});

export function texteRefusSituation(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 409) return t('Cette période chevauche une autre situation.');
    if (err.status === 422 && err.erreur === 'Situation vide') {
      return t(
        'Renseignez au moins un champ : interne ou externe, poste, site d’origine ou équipe.',
      );
    }
    if (err.status === 422 && err.erreur === 'Équipe inconnue') {
      return t("Cette équipe n'existe plus.");
    }
    if (err.status === 422 && err.erreur === 'La date de fin précède la date de début') {
      return t('La date de fin précède la date de début.');
    }
    if (err.status === 400) return t('Données invalides : vérifiez les champs.');
    if (err.status === 404) return t("Cette situation n'existe plus.");
  }
  return t('Opération impossible pour le moment. Réessayez.');
}

import { formaterJour } from './dates';
import { t } from './langue';
/**
 * Bornes de l'affectation au projet dans « Assigner une ressource » (D-449, SPEC §4 « Absences et charge depuis le
 * taux » point 15) : rien n'est planifié ni imputé hors de ces dates (§5.4, §4 point 33). Aucun blocage.
 */
export interface BornesAffectation {
  date_debut: string | null;
  date_fin: string | null;
}

export interface CandidatAssignation {
  value: string;
  label: string;
  bornes: BornesAffectation;
}

/** Texte sous la liste « Ressource » ; null sans affectation ou sans borne. */
export function texteBornesAffectation(b: BornesAffectation | undefined): string | null {
  if (!b || (!b.date_debut && !b.date_fin)) return null;
  const periode =
    b.date_debut && b.date_fin
      ? t('du {0} au {1}', formaterJour(b.date_debut), formaterJour(b.date_fin))
      : b.date_debut
        ? t('à partir du {0}', formaterJour(b.date_debut))
        : t("jusqu'au {0}", formaterJour(b.date_fin as string));
  return t(
    "Affectation au projet : {0}. Rien n'est planifié ni imputé hors de ces dates.",
    periode,
  );
}

/**
 * Candidats du formulaire : ressources affectées au projet, hors déjà assignées à l'activité et hors utilisateurs
 * supprimés (D-326 : absents de l'annuaire ; annuaire non chargé, `null` : aucun exclu à ce titre).
 */
export function candidatsAssignation(
  affectations: readonly (BornesAffectation & { ressource_id: number })[],
  deja: readonly number[],
  annuaire: readonly { id: number }[] | null,
  nom: (id: number) => string,
): CandidatAssignation[] {
  return affectations
    .filter((a) => !deja.includes(a.ressource_id))
    .filter((a) => annuaire === null || annuaire.some((u) => u.id === a.ressource_id))
    .map((a) => ({
      value: String(a.ressource_id),
      label: nom(a.ressource_id),
      bornes: { date_debut: a.date_debut, date_fin: a.date_fin },
    }));
}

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

const jjmmaaaa = (iso: string): string => {
  const [a, m, j] = iso.split('-');
  return `${j}/${m}/${a}`;
};

/** Texte sous la liste « Ressource » ; null sans affectation ou sans borne. */
export function texteBornesAffectation(b: BornesAffectation | undefined): string | null {
  if (!b || (!b.date_debut && !b.date_fin)) return null;
  const periode =
    b.date_debut && b.date_fin
      ? `du ${jjmmaaaa(b.date_debut)} au ${jjmmaaaa(b.date_fin)}`
      : b.date_debut
        ? `à partir du ${jjmmaaaa(b.date_debut)}`
        : `jusqu'au ${jjmmaaaa(b.date_fin as string)}`;
  return `Affectation au projet : ${periode}. Rien n'est planifié ni imputé hors de ces dates.`;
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

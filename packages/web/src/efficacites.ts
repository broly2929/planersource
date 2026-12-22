import { t } from './langue';
import { ApiError } from './api';
import { formaterDate, formaterNombre } from './gantt/libelles';

/** Efficacité d'une ressource (D-447, SPEC §5.6 « EQUIPE, écrans » point 4). */
export interface Efficacite {
  id: number;
  utilisateur_id: number;
  debut: string;
  fin: string | null;
  valeur: number;
}

export const AIDE_EFFICACITE = t(
  "Facultatif. 1 par défaut. Lue seulement par le mode « Charge d'équipe » : à 0,8, une journée occupée produit 0,8 j.",
);
export const VALEUR_INVALIDE = t('Valeur invalide (0,01 à 10).');

/** Champ saisi → valeur de 0,01 à 10, deux décimales au plus (virgule ou point) ; sinon null. */
export function analyserEfficacite(texte: string): number | null {
  const t = texte.trim().replace(',', '.');
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(t)) return null;
  const v = Number(t);
  return v > 0 && v <= 10 ? v : null;
}

/** Texte d'un refus de l'API sur une efficacité. */
export function texteRefusEfficacite(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 409) return t('Cette période chevauche une autre montée en compétence.');
    if (err.status === 422 && err.erreur === 'La date de fin précède la date de début') {
      return t('La date de fin précède la date de début.');
    }
    if (err.status === 400) return t('Données invalides : vérifiez les champs.');
    if (err.status === 404) return t("Cette montée en compétence n'existe plus.");
  }
  return t('Opération impossible pour le moment. Réessayez.');
}

/** Section « Mon efficacité » de « Mes tâches » (D-451, SEC-156, SPEC §5.6 « Efficacité lue par la personne » point 3). */
export const AIDE_MON_EFFICACITE = t(
  "Lue seulement par le mode « Charge d'équipe » : à 0,8, une journée occupée produit 0,8 j. 1 hors de ces périodes.",
);

/** Lignes du tableau, triées par début ; null sans période (section absente). */
export function lignesMonEfficacite(
  periodes: readonly Efficacite[],
): { id: number; du: string; au: string; valeur: string }[] | null {
  if (periodes.length === 0) return null;
  return [...periodes]
    .sort((a, b) => (a.debut < b.debut ? -1 : a.debut > b.debut ? 1 : a.id - b.id))
    .map((e) => ({
      id: e.id,
      du: formaterDate(e.debut),
      au: formaterDate(e.fin),
      valeur: formaterNombre(e.valeur),
    }));
}

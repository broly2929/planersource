import { ApiError } from './api';

/** Efficacité d'une ressource (D-447, SPEC §5.6 « EQUIPE, écrans » point 4). */
export interface Efficacite {
  id: number;
  utilisateur_id: number;
  debut: string;
  fin: string | null;
  valeur: number;
}

export const AIDE_EFFICACITE =
  "Facultatif. 1 par défaut. Lue seulement par le mode « Charge d'équipe » : à 0,8, une journée occupée produit 0,8 j.";
export const VALEUR_INVALIDE = 'Valeur invalide (0,01 à 10).';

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
    if (err.status === 409) return 'Cette période chevauche une autre efficacité.';
    if (err.status === 422 && err.erreur === 'La date de fin précède la date de début') {
      return 'La date de fin précède la date de début.';
    }
    if (err.status === 400) return 'Données invalides : vérifiez les champs.';
    if (err.status === 404) return "Cette efficacité n'existe plus.";
  }
  return 'Opération impossible pour le moment. Réessayez.';
}

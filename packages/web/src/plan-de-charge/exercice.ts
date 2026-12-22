import { t } from '../langue';
// Exercice fiscal du Pilotage et du Bilan à date (SPEC §12.7 points 43 à 46, §8 « Paramètres (param, D-374) » point 11 ;
// D-416). Fonctions pures, aucune dépendance au DOM. `d` : mois de début de l'exercice, 1 (janvier) à 12.

/** Noms des mois, de janvier (indice 0) à décembre. */
export const NOMS_MOIS = [
  t('janvier'),
  t('février'),
  t('mars'),
  t('avril'),
  t('mai'),
  t('juin'),
  t('juillet'),
  t('août'),
  t('septembre'),
  t('octobre'),
  t('novembre'),
  t('décembre'),
] as const;

const PREMIERE_ANNEE = 2000;
const DERNIERE_ANNEE = 2099;
/** Exercices proposés autour de l'exercice en cours (point 44). */
const AVANT = 5;
const APRES = 2;

const deuxChiffres = (n: number): string => String(n).padStart(2, '0');

/** Année A de l'exercice qui contient le mois `AAAA-MM` (point 43). */
export function exerciceContenant(mois: string, d: number): number {
  const annee = Number(mois.slice(0, 4));
  return Number(mois.slice(5, 7)) >= d ? annee : annee - 1;
}

/** Premier mois de l'exercice A. */
export const premierMoisExercice = (annee: number, d: number): string =>
  `${annee}-${deuxChiffres(d)}`;

/** Dernier mois de l'exercice A : le mois précédant `d`, l'année suivante sauf pour janvier. */
export const dernierMoisExercice = (annee: number, d: number): string =>
  d === 1 ? `${annee}-12` : `${annee + 1}-${deuxChiffres(d - 1)}`;

/** « Exercice A » (début en janvier), sinon « Exercice A-(A+1) ». */
export const libelleExercice = (annee: number, d: number): string =>
  d === 1 ? t('Exercice {0}', annee) : t('Exercice {0}-{1}', annee, annee + 1);

/** « Fin : <mois> » : le mois précédant le début (décembre pour janvier). */
export const libelleFin = (d: number): string => t('Fin : {0}', NOMS_MOIS[(d + 10) % 12]!);

/** Bornes du point 43 : année de début de 2000 à 2099. */
export const exerciceValide = (annee: number): boolean =>
  Number.isInteger(annee) && annee >= PREMIERE_ANNEE && annee <= DERNIERE_ANNEE;

export interface OptionExercice {
  annee: number;
  /** Premier mois, `AAAA-MM`. */
  debut: string;
  libelle: string;
}

/**
 * Liste « Exercice » (point 44) : de l'exercice en cours moins 5 à l'exercice en cours plus 2, dans les bornes ; un
 * exercice affiché hors de cette plage (adresse) y est ajouté à sa place.
 */
export function listeExercices(moisCourant: string, d: number, affiche?: number): OptionExercice[] {
  const enCours = exerciceContenant(moisCourant, d);
  const annees = new Set<number>();
  for (let a = enCours - AVANT; a <= enCours + APRES; a++) if (exerciceValide(a)) annees.add(a);
  if (affiche !== undefined && exerciceValide(affiche)) annees.add(affiche);
  return [...annees]
    .sort((x, y) => x - y)
    .map((annee) => ({
      annee,
      debut: premierMoisExercice(annee, d),
      libelle: libelleExercice(annee, d),
    }));
}

/** « Exercice précédent » (-1) ou « Exercice suivant » (+1) : l'exercice voisin, ou null hors des bornes. */
export function sauterExercice(annee: number, sens: -1 | 1): number | null {
  const voisin = annee + sens;
  return exerciceValide(voisin) ? voisin : null;
}

/** Exercice de départ au passage sur « Exercice » : celui qui contient `mois`, ramené dans les bornes. */
export function exerciceDeDepart(mois: string, d: number): number {
  const a = exerciceContenant(mois, d);
  return Math.min(DERNIERE_ANNEE, Math.max(PREMIERE_ANNEE, a));
}

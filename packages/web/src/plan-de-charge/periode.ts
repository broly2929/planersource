// Période du tableau de Pilotage (SPEC §12.7 points 28, 32 à 34, D-358). Fonctions pures, aucune dépendance au DOM.
import { t } from '../langue';
import type { ColonneDef } from '../../../api/src/charge/tableau';
import { decalerMois } from './logique';

export type ChoixPeriode = '12' | '24' | '36' | 'perso';

export interface PeriodeLue {
  /** `fin` canonique de l'adresse : null pour 12 mois. */
  fin: string | null;
  /** Nombre de mois de la période. */
  n: number;
  choix: ChoixPeriode;
  /** Vrai si l'adresse reçue n'est pas canonique (`fin` invalide ou égal à `debut` + 11). */
  corrige: boolean;
}

const MOIS = /^(\d{4})-(0[1-9]|1[0-2])$/;
const PREMIER = '2000-01';
const DERNIER = '2099-12';
const MAX_MOIS = 36;

const moisValide = (m: string): boolean => MOIS.test(m) && m >= PREMIER && m <= DERNIER;
const indice = (m: string): number => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1;

/**
 * Saisie du « Mois de départ » (D-405) : sous Firefox, `type="month"` est un champ de texte et chaque frappe donne une
 * valeur incomplète. `appliquer` : le mois complet valide (AAAA-MM, 2000-01 à 2099-12), sinon null ; `brouillon` : la
 * valeur à garder dans la case tant qu'elle n'est pas appliquée, sinon null.
 */
export const saisirMois = (
  valeur: string,
): { brouillon: string | null; appliquer: string | null } =>
  moisValide(valeur)
    ? { brouillon: null, appliquer: valeur }
    : { brouillon: valeur, appliquer: null };

/** Nombre de mois de `de` à `a` inclus si la période est valide (1 à 36 mois, bornes 2000-01 à 2099-12), sinon null. */
function nombreDeMois(de: string, a: string): number | null {
  if (!moisValide(de) || !moisValide(a)) return null;
  const n = indice(a) - indice(de) + 1;
  return n >= 1 && n <= MAX_MOIS ? n : null;
}

/** Lecture de l'adresse (point 33) : `fin` null = absent. */
export function lirePeriode(debut: string, fin: string | null): PeriodeLue {
  if (fin === null) return { fin: null, n: 12, choix: '12', corrige: false };
  const n = nombreDeMois(debut, fin);
  if (n === null) return { fin: null, n: 12, choix: '12', corrige: true };
  if (n === 12) return { fin: null, n: 12, choix: '12', corrige: true };
  const choix: ChoixPeriode = n === 24 ? '24' : n === 36 ? '36' : 'perso';
  return { fin, n, choix, corrige: false };
}

/** `fin` à écrire dans l'adresse pour 12, 24 ou 36 mois : null pour 12. */
export const finPourN = (debut: string, n: 12 | 24 | 36): string | null =>
  n === 12 ? null : decalerMois(debut, n - 1);

/** Saisie « Personnalisée » valide (point 32) : de 1 à 36 mois, dans les bornes. */
export const periodeValide = (de: string, a: string): boolean => nombreDeMois(de, a) !== null;

/** Décalage d'un mois de `debut` et de `fin` (N gardé). */
export const decalerPeriode = (
  debut: string,
  fin: string | null,
  sens: -1 | 1,
): { debut: string; fin: string | null } => ({
  debut: decalerMois(debut, sens),
  fin: fin === null ? null : decalerMois(fin, sens),
});

/** Boutons « Mois précédent » et « Mois suivant » permis : bornes appliquées à `debut` et, s'il est présent, à `fin`. */
export function peutDecalerPeriode(
  debut: string,
  fin: string | null,
): { precedent: boolean; suivant: boolean } {
  return {
    precedent: debut > PREMIER,
    suivant: fin === null ? debut < DERNIER : fin < DERNIER,
  };
}

/** Libellé du menu « Colonnes » et de l'en-tête pour une période de `n` mois (point 34). */
export function libelleMenuColonne(
  colonne: Pick<ColonneDef, 'id' | 'libelleMenu'>,
  n: number,
): string {
  if (colonne.id === 'ressource.disponible') return t('Disponible ({0} mois)', n);
  if (colonne.id === 'ressource.ecart') return t('Écart ({0} mois)', n);
  return colonne.libelleMenu;
}

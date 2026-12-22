import { formaterDate, formaterMois } from '../../api/src/export/csv';
import { t } from './langue';

/**
 * Écriture des dates à l'écran (SPEC §8 point 13, D-473) : de l'année au jour, dans les deux langues. Mêmes fonctions
 * que les exports CSV. L'API, la base et les adresses gardent AAAA-MM-JJ.
 */
export { formaterDate as formaterJour, formaterMois };

/** Mois abrégés, de janvier (indice 0) à décembre. */
export const MOIS_COURTS = [
  t('janv.'),
  t('févr.'),
  t('mars|court'),
  t('avr.'),
  t('mai|court'),
  t('juin|court'),
  t('juil.'),
  t('août|court'),
  t('sept.'),
  t('oct.'),
  t('nov.'),
  t('déc.'),
];

const deux = (n: number) => String(n).padStart(2, '0');

/** Jour sans son année, mois en lettres : AAAA-MM-JJ → « 11 janv. » (D-474). */
export const formaterJourCourt = (jour: string): string =>
  `${Number(jour.slice(8, 10))} ${MOIS_COURTS[Number(jour.slice(5, 7)) - 1]}`;

/** Jour local du navigateur : AAAA/MM/JJ. */
export const jourDeInstant = (d: Date): string =>
  `${d.getFullYear()}/${deux(d.getMonth() + 1)}/${deux(d.getDate())}`;

/** Heure locale du navigateur : HH:MM. */
export const heureDeInstant = (d: Date): string => `${deux(d.getHours())}:${deux(d.getMinutes())}`;

/** Texte dont les dates entières (seules, ou valeurs d'un objet JSON) sont écrites AAAA/MM/JJ. */
export const datesDansTexte = (texte: string): string =>
  texte.replace(/^\d{4}-\d{2}-\d{2}$|(?<=")\d{4}-\d{2}-\d{2}(?=")/g, formaterDate);

import type { CleLibelle } from '@planersource/engine';
import { nomDans, type Textes } from '../../../api/src/langue/textes';
import type { en } from './en';

/**
 * Langue de l'écran (SPEC §8 « Paramètres (param, D-374) » point 12, D-470). Le texte français est la clé : `t()` le rend
 * tel quel en français, ou sa traduction en anglais. Une clé absente de `en.ts` est une erreur de typage. Le
 * dictionnaire n'est importé ici que pour son type : il est chargé par `init.ts`, seulement pour un écran en anglais.
 * La langue est posée avant l'évaluation des autres modules : `t()` est permis dans une constante de module.
 */
export type Langue = 'fr' | 'en';
export type Cle = keyof typeof en;
export type Dictionnaire = Record<Cle, string>;

export const CLE_LANGUE = 'planersource-langue';

let langue: Langue = 'fr';
let dictionnaire: Dictionnaire | null = null;

export function definirLangue(l: Langue, d: Dictionnaire | null): void {
  langue = d === null ? 'fr' : l;
  dictionnaire = langue === 'fr' ? null : d;
}

export const langueCourante = (): Langue => langue;

/** Texte d'une clé : `{0}`, `{1}`… remplacés par les valeurs ; « texte|contexte » distingue deux textes français égaux. */
export function t(cle: Cle, ...valeurs: (string | number)[]): string {
  let texte: string = cle;
  if (dictionnaire !== null) texte = dictionnaire[cle] ?? cle;
  const barre = texte.indexOf('|');
  if (barre >= 0) texte = texte.slice(0, barre);
  if (valeurs.length === 0) return texte;
  return texte.replace(/\{(\d)\}/g, (brut, i: string) => {
    const v = valeurs[Number(i)];
    return v === undefined ? brut : String(v);
  });
}

/** Textes de l'écran pour les modules partagés avec l'API (tableau de Pilotage, D-472). */
export const textesEcran = (): Textes => ({ langue, t });

/** Nom d'un utilisateur reçu de l'API : la mention « (supprimé) » suit la langue de l'écran. */
export const nomUtilisateur = (nom: string): string => nomDans(nom, textesEcran());

/** Clé du dictionnaire de chaque libellé renommable laissé à son défaut (`LIBELLES_DEFAUT` du moteur). */
export const CLES_DEFAUT = {
  realise: 'Réalisé',
  reste: 'Reste',
  code_imputation: "Code d'imputation",
  terminaison: 'Terminaison',
} as const satisfies Record<CleLibelle, Cle>;

/** Refus de l'API affichés tels quels par un écran : textes à valeur, avec leur clé. */
const REFUS_A_VALEUR: [RegExp, Cle][] = [
  [/^Borne de l'activité étalée « (.*) »$/s, "Borne de l'activité étalée « {0} »"],
];

/** Texte d'un refus de l'API (`erreur`, toujours en français) dans la langue de l'écran ; inconnu : rendu tel quel. */
export function messageServeur(erreur: string): string {
  if (dictionnaire === null) return erreur;
  for (const [motif, cle] of REFUS_A_VALEUR) {
    const m = motif.exec(erreur);
    if (m) return t(cle, m[1] ?? '');
  }
  return Object.hasOwn(dictionnaire, erreur) ? t(erreur as Cle) : erreur;
}

/** Nombre déjà arrondi, au séparateur décimal de la langue : 2.5 → « 2,5 » ou « 2.5 ». */
export const nombreAffiche = (n: number): string =>
  langue === 'fr' ? String(n).replace('.', ',') : String(n);

/** Entier avec séparateur de milliers : « 1 000 » en français, « 1,000 » en anglais. */
export const milliers = (n: number): string =>
  langue === 'fr' ? n.toLocaleString('fr-FR').replace(/\s/g, ' ') : n.toLocaleString('en-GB');

/** Accord d'un nom compté : zéro est au singulier en français, au pluriel en anglais. */
export const pluriel = (n: number): boolean => (langue === 'fr' ? n > 1 : n !== 1);

/** Langue effective (point 12 b) : celle du compte, sinon celle de l'instance. */
export const langueEffective = (compte: Langue | null | undefined, instance: Langue): Langue =>
  compte ?? instance;

/** Dernière langue affichée sur le poste ; absente, inconnue ou illisible : null. */
export function lireLangue(stockage: Pick<Storage, 'getItem'> | null | undefined): Langue | null {
  try {
    const v = stockage?.getItem(CLE_LANGUE);
    return v === 'fr' || v === 'en' ? v : null;
  } catch {
    return null;
  }
}

/** Garde la langue du poste ; faux si le stockage la refuse : l'écran ne doit alors pas se recharger. */
export function memoriserLangue(
  stockage: Pick<Storage, 'getItem' | 'setItem'> | null | undefined,
  l: Langue,
): boolean {
  try {
    stockage?.setItem(CLE_LANGUE, l);
  } catch {
    return false;
  }
  return lireLangue(stockage) === l;
}

/** `localStorage`, ou null s'il est inaccessible. */
export function stockagePoste(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Passe l'écran dans la langue `l` : gardée sur le poste, puis page rechargée ; déjà affichée : elle remplace seulement
 * une autre langue gardée sur le poste (dictionnaire injoignable).
 */
export function afficherEn(l: Langue): void {
  const poste = stockagePoste();
  if (l !== langue) {
    if (memoriserLangue(poste, l)) window.location.reload();
  } else if ((lireLangue(poste) ?? l) !== l) {
    memoriserLangue(poste, l);
  }
}

let injoignable = false;

/** Le dictionnaire de cette page n'a pas pu être chargé (`init.ts`). */
export function dictionnaireInjoignable(): void {
  injoignable = true;
}

/**
 * Même effet que `afficherEn`, pour la synchronisation automatique : rien si le dictionnaire de cette page est
 * injoignable, sinon elle rechargerait en boucle (SEC-165). Un choix de la personne passe par `afficherEn` et retente.
 */
export function suivreLangue(l: Langue): void {
  if (l === 'en' && injoignable) return;
  afficherEn(l);
}

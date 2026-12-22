import type { en } from './en.js';
import type { Langue } from './index.js';

/**
 * Textes des modules partagés par l'API et l'écran (SPEC §8 « Paramètres (param, D-374) » point 12 e, D-472). Module pur :
 * il n'importe le dictionnaire anglais que pour son type, l'appelant fournit ses textes (`serveur.ts` pour l'API,
 * `langue` pour l'écran).
 */
export type CleServeur = keyof typeof en;

export interface Textes {
  langue: Langue;
  t: (cle: CleServeur, ...valeurs: (string | number)[]) => string;
}

/** `{0}`, `{1}`… remplacés par les valeurs ; les autres accolades (`{reste}`) sont gardées. */
export const remplacer = (texte: string, valeurs: (string | number)[]): string =>
  valeurs.length === 0
    ? texte
    : texte.replace(/\{(\d)\}/g, (brut, i: string) => String(valeurs[Number(i)] ?? brut));

/** Français : la clé est le texte. */
export const TEXTES_FR: Textes = {
  langue: 'fr',
  t: (cle, ...valeurs) => remplacer(cle, valeurs),
};

const SUPPRIME = ' (supprimé)';
export const estSupprime = (nom: string): boolean => nom.endsWith(SUPPRIME);

/** Nom d'un utilisateur : la mention « (supprimé) » lue en base ou dans une photo est traduite, le nom est gardé. */
export const nomDans = (nom: string, textes: Textes): string =>
  textes.langue !== 'fr' && estSupprime(nom)
    ? textes.t('{0} (supprimé)', nom.slice(0, -SUPPRIME.length))
    : nom;

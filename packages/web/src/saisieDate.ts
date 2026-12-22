import { formaterJour, formaterMois } from './dates';
import { t } from './langue';

/** Saisie d'une date ou d'un mois au clavier (SPEC §8 point 13 c, D-473). Fonctions pures, aucune dépendance au DOM. */
export type TypeDate = 'date' | 'month';

const JOUR = /^(\d{4})\/(\d{2})\/(\d{2})$/;
const MOIS = /^(\d{4})\/(0[1-9]|1[0-2])$/;

/** Texte de la case après une frappe ou un collage : barres ajoutées, tirets et JJ/MM/AAAA (MM/AAAA) compris. */
export function formaterFrappe(brut: string, type: TypeDate): string {
  const texte = brut.trim().replace(/[-.]/g, '/');
  const inverse =
    type === 'date'
      ? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texte)
      : /^()(\d{2})\/(\d{4})$/.exec(texte);
  if (inverse) return [inverse[3], inverse[2], inverse[1]].filter(Boolean).join('/');
  if (type === 'date') {
    const suite = /^(\d{4})\/?(\d{2})(\d{1,2})$/.exec(texte);
    if (suite) return `${suite[1]}/${suite[2]}/${suite[3]}`;
  }
  return texte.replace(/^(\d{4})(\d{1,2})$/, '$1/$2');
}

/** À la sortie de la case : « 2027/1/4 » → « 2027/01/04 ». */
export function completer(texte: string, type: TypeDate): string {
  const forme = type === 'date' ? /^\d{4}\/\d{1,2}\/\d{1,2}$/ : /^\d{4}\/\d{1,2}$/;
  if (!forme.test(texte)) return texte;
  return texte
    .split('/')
    .map((p) => p.padStart(2, '0'))
    .join('/');
}

/** Valeur AAAA-MM-JJ ou AAAA-MM d'un texte complet et réel ; sinon vide. */
export function lireSaisie(texte: string, type: TypeDate): string {
  if (type === 'month') return MOIS.test(texte) ? texte.replace('/', '-') : '';
  const m = JOUR.exec(texte);
  if (!m) return '';
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso ? iso : '';
}

/** Texte de la case pour une valeur AAAA-MM-JJ ou AAAA-MM ; vide sans valeur. */
export function texteDeValeur(valeur: string, type: TypeDate): string {
  if (valeur === '') return '';
  return type === 'date' ? formaterJour(valeur) : formaterMois(valeur);
}

/** Message d'une saisie refusée ; vide si la case est vide ou juste. */
export function messageSaisie(texte: string, type: TypeDate, min?: string, max?: string): string {
  if (texte === '') return '';
  const valeur = lireSaisie(texte, type);
  if (valeur === '')
    return type === 'date'
      ? t('Date attendue au format AAAA/MM/JJ.')
      : t('Mois attendu au format AAAA/MM.');
  if (min !== undefined && max !== undefined && (valeur < min || valeur > max))
    return t(
      'Valeur attendue entre {0} et {1}.',
      texteDeValeur(min, type),
      texteDeValeur(max, type),
    );
  return '';
}

/**
 * Format de monnaie (SPEC §8 « Paramètres (param, D-374) » point 4, D-376). Fonction pure partagée par l'API et le web.
 *
 * Symbole et place : partie `currency` de `Intl.NumberFormat('fr-FR', { style: 'currency', currency }).formatToParts`,
 * lus une seule fois par monnaie. Chiffres, séparateurs et signe : ceux du format actuel (deux décimales, virgule,
 * espace insécable U+00A0 pour les milliers et avant le symbole, jamais « -0,00 »). EUR : « 1 234,50 € » à l'octet.
 */

/** Liste fermée des monnaies à 2 décimales (D-374 (2)) ; EUR d'abord. */
export const MONNAIES = [
  'EUR',
  'USD',
  'GBP',
  'CHF',
  'CAD',
  'AUD',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
] as const;
export type Monnaie = (typeof MONNAIES)[number];
export const MONNAIE_DEFAUT: Monnaie = 'EUR';

export function estMonnaie(valeur: unknown): valeur is Monnaie {
  return typeof valeur === 'string' && (MONNAIES as readonly string[]).includes(valeur);
}

const NBSP = '\u00a0';

interface Format {
  symbole: string;
  /** Vrai si le symbole précède le nombre. */
  avant: boolean;
  /** Texte de zéro, le montant le plus fréquent d'un tableau (D-480). */
  zero: string;
}

// Un formateur Intl par monnaie, créé à la première utilisation (SPEC §8 point 0).
const formats = new Map<string, Format>();

const assembler = (nombre: string, symbole: string, avant: boolean): string =>
  avant ? `${symbole}${NBSP}${nombre}` : `${nombre}${NBSP}${symbole}`;

function formatDe(monnaie: string): Format {
  let f = formats.get(monnaie);
  if (!f) {
    const parties = new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: monnaie,
    }).formatToParts(1);
    const iSymbole = parties.findIndex((p) => p.type === 'currency');
    const iEntier = parties.findIndex((p) => p.type === 'integer');
    const symbole = parties[iSymbole]?.value ?? monnaie;
    const avant = iSymbole < iEntier;
    f = { symbole, avant, zero: assembler('0,00', symbole, avant) };
    formats.set(monnaie, f);
  }
  return f;
}

// Anglais (SPEC §8 point 12 f, D-471) : format en-GB entier de `Intl` (« €1,234.50 », « -US$2.00 »).
const formatsAnglais = new Map<string, Intl.NumberFormat>();
function formatAnglais(monnaie: string): Intl.NumberFormat {
  let f = formatsAnglais.get(monnaie);
  if (!f) {
    f = new Intl.NumberFormat('en-GB', { style: 'currency', currency: monnaie });
    formatsAnglais.set(monnaie, f);
  }
  return f;
}

/** Symbole de la monnaie (« € », « $US », « £GB », « CHF », …). */
export function symboleMonnaie(
  monnaie: string = MONNAIE_DEFAUT,
  langue: 'fr' | 'en' = 'fr',
): string {
  if (langue === 'en') {
    const parties = formatAnglais(monnaie).formatToParts(1);
    return parties.find((p) => p.type === 'currency')?.value ?? monnaie;
  }
  return formatDe(monnaie).symbole;
}

/** « 1 234,50 € » : deux décimales, virgule, espace insécable pour les milliers et entre le nombre et le symbole. */
export function formaterMonnaie(
  n: number,
  monnaie: string = MONNAIE_DEFAUT,
  langue: 'fr' | 'en' = 'fr',
): string {
  // `+ 0` après l'arrondi : jamais « -0.00 », comme en français.
  if (langue === 'en') return formatAnglais(monnaie).format(Number(n.toFixed(2)) + 0);
  const f = formatDe(monnaie);
  if (n === 0) return f.zero;
  const brut = n.toFixed(2);
  // Jamais « -0,00 » : un montant qui s'arrondit à zéro n'a pas de signe.
  if (brut === '0.00' || brut === '-0.00') return f.zero;
  const entier = brut.slice(0, -3);
  // Séparateur de milliers : aucun sous mille (le cas courant n'a pas à passer par l'expression régulière).
  const groupe = Math.abs(n) < 999 ? entier : entier.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  return assembler(`${groupe},${brut.slice(-2)}`, f.symbole, f.avant);
}

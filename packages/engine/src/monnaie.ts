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
}

// Un formateur Intl par monnaie, créé à la première utilisation (SPEC §8 point 0).
const formats = new Map<string, Format>();

function formatDe(monnaie: string): Format {
  let f = formats.get(monnaie);
  if (!f) {
    const parties = new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: monnaie,
    }).formatToParts(1);
    const iSymbole = parties.findIndex((p) => p.type === 'currency');
    const iEntier = parties.findIndex((p) => p.type === 'integer');
    f = { symbole: parties[iSymbole]?.value ?? monnaie, avant: iSymbole < iEntier };
    formats.set(monnaie, f);
  }
  return f;
}

/** Symbole de la monnaie (« € », « $US », « £GB », « CHF », …). */
export function symboleMonnaie(monnaie: string = MONNAIE_DEFAUT): string {
  return formatDe(monnaie).symbole;
}

/** « 1 234,50 € » : deux décimales, virgule, espace insécable pour les milliers et entre le nombre et le symbole. */
export function formaterMonnaie(n: number, monnaie: string = MONNAIE_DEFAUT): string {
  const f = formatDe(monnaie);
  const brut = n.toFixed(2);
  // Jamais « -0,00 » : un montant qui s'arrondit à zéro n'a pas de signe.
  const [entier, decimales] = (/^-0\.00$/.test(brut) ? '0.00' : brut).split('.') as [
    string,
    string,
  ];
  const nombre = `${entier.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)},${decimales}`;
  return f.avant ? `${f.symbole}${NBSP}${nombre}` : `${nombre}${NBSP}${f.symbole}`;
}

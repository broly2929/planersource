// Graphiques empilés de l'onglet « Sur mesure » (SPEC §12.8 point 15, D-511) : séries, empilement, échelle et tracés.
// Fonctions pures, aucune dépendance au DOM.

/** Au plus 8 séries nommées ; les autres lignes sont réunies dans « Autres ». */
export const MAX_SERIES = 8;

export interface Serie {
  /** null : « Autres ». */
  libelle: string | null;
  /** Nombre de lignes réunies, pour « Autres ». */
  autres: number;
  valeurs: number[];
  /** Couleur 1 à 8, dans l'ordre du tableau ; 0 : gris de « Autres ». */
  couleur: number;
}

const somme = (v: readonly number[]): number => v.reduce((a, b) => a + b, 0);
/** Centièmes exacts : une somme de décimales ne laisse pas de reste. */
const arrondi = (n: number): number => Math.round(n * 100) / 100;

/**
 * Une série par ligne, dans l'ordre du tableau. Au-delà de 8 lignes : les 8 plus fortes, puis « Autres ». null si
 * l'écran n'a pas reçu toutes les lignes (`nbLignes`) : les plus fortes ne sont alors pas connues.
 */
export function seriesGraphique(
  lignes: readonly { libelle: string; valeurs: number[] }[],
  nbLignes: number,
): Serie[] | null {
  if (nbLignes > lignes.length) return null;
  const gardees = new Set(
    lignes
      .map((l, i) => ({ i, poids: somme(l.valeurs) }))
      .sort((a, b) => b.poids - a.poids || a.i - b.i)
      .slice(0, MAX_SERIES)
      .map((x) => x.i),
  );
  const series: Serie[] = lignes
    .filter((_, i) => gardees.has(i))
    .map((l, i) => ({ ...l, autres: 0, couleur: i + 1 }));
  const reste = lignes.filter((_, i) => !gardees.has(i));
  if (reste.length === 0) return series;
  const valeurs = reste[0]!.valeurs.map((_, k) => arrondi(somme(reste.map((l) => l.valeurs[k]!))));
  return [...series, { libelle: null, autres: reste.length, valeurs, couleur: 0 }];
}

export interface Bande {
  bas: number[];
  haut: number[];
}

/** Bandes empilées depuis zéro, dans l'ordre des séries. */
export function empiler(series: readonly Pick<Serie, 'valeurs'>[]): Bande[] {
  let bas = (series[0]?.valeurs ?? []).map(() => 0);
  return series.map((s) => {
    const haut = bas.map((b, k) => arrondi(b + s.valeurs[k]!));
    const bande = { bas, haut };
    bas = haut;
    return bande;
  });
}

/** Vrai si une personne est empilée dans plusieurs séries : l'empilement dépasse alors le total du tableau. */
export const personnesEmpilees = (
  series: readonly Pick<Serie, 'valeurs'>[],
  totaux: readonly number[],
): boolean => (empiler(series).at(-1)?.haut ?? []).some((h, k) => h > totaux[k]!);

/** Graduations rondes (pas de 1, 2 ou 5 fois une puissance de 10), de zéro au premier pas qui couvre `max`. */
export function echelle(max: number, entiers: boolean): number[] {
  if (max <= 0) return [0, 1];
  const brut = max / 5;
  const puissance = 10 ** Math.floor(Math.log10(brut));
  let pas = [1, 2, 5, 10].map((m) => m * puissance).find((p) => p >= brut * 0.999999)!;
  if (entiers) pas = Math.max(1, Math.round(pas));
  const n = Math.ceil(max / pas - 1e-9);
  return Array.from({ length: n + 1 }, (_, i) => Number((i * pas).toPrecision(12)));
}

/**
 * Un titre de période sur combien, pour que deux titres ne se touchent pas : `pas` pixels entre deux périodes, 7 px par
 * caractère au plus. Au bord d'une aire, le titre est calé sur le bord : la moitié en plus.
 */
export function unTitreSur(titres: readonly string[], pas: number, aires: boolean): number {
  const place = Math.max(...titres.map((x) => x.length)) * 7 + 8;
  return Math.max(1, Math.ceil(((aires ? 1.5 : 1) * place) / Math.max(pas, 1)));
}

/** Points du contour d'une bande (`<polygon>`) : le haut de gauche à droite, puis le bas de droite à gauche. */
export function traceAire(
  b: Bande,
  x: (periode: number) => number,
  y: (valeur: number) => number,
): string {
  const points = [
    ...b.haut.map((v, i) => `${x(i)},${y(v)}`),
    ...b.bas.map((v, i) => `${x(i)},${y(v)}`).reverse(),
  ];
  return points.join(' ');
}

/** Segment d'une colonne, 4 px d'arrondi en haut si `sommet` ; `h` : hauteur dessinée, déjà réduite de l'écart. */
export function traceSegment(
  x: number,
  haut: number,
  l: number,
  h: number,
  sommet: boolean,
): string {
  const r = sommet ? Math.min(4, l / 2, h) : 0;
  return `m${x},${haut + h}v${r - h}q0,${-r},${r},${-r}h${l - 2 * r}q${r},0,${r},${r}v${h - r}z`;
}

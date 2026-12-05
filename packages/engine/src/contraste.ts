/**
 * Contraste des couleurs par zone (SPEC §8 « Paramètres (param, D-374) » point 6, lot param-2, D-378). Fonction pure
 * partagée par l'API (refus 422) et par l'écran (vérification en direct, texte calculé, variante du logo) : luminance
 * relative et rapport de contraste WCAG 2.x, texte calculé blanc ou quasi noir, règles `contraste_texte`,
 * `contraste_accent` et `contraste_barres`.
 */

export const ZONES_COULEUR = [
  'barre_laterale',
  'barre_active',
  'bandeau_titre',
  'accent',
  'barres_gantt',
  'lignes_groupe',
] as const;
export type ZoneCouleur = (typeof ZONES_COULEUR)[number];
export type Couleurs = Record<ZoneCouleur, string>;

/** Texte calculé : blanc ou quasi noir (`gray-900`). */
export const TEXTE_BLANC = '#FFFFFF';
export const TEXTE_NOIR = '#111827';

export const SEUIL_TEXTE = 4.5;
export const SEUIL_ACCENT = 4.5;
export const SEUIL_BARRES = 3;

const HEXA = /^#[0-9A-Fa-f]{6}$/;
export const estCouleurHexa = (v: unknown): v is string => typeof v === 'string' && HEXA.test(v);

/** Luminance relative WCAG 2.x d'une couleur `#RRGGBB`. */
function luminance(hexa: string): number {
  const canal = (i: number): number => {
    const c = parseInt(hexa.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * canal(0) + 0.7152 * canal(1) + 0.0722 * canal(2);
}

/** Rapport de contraste WCAG 2.x entre deux couleurs `#RRGGBB` (de 1 à 21), symétrique. */
export function rapportContraste(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Texte calculé sur un fond : blanc ou quasi noir, selon le rapport de contraste le plus haut. */
export function texteSur(fond: string): typeof TEXTE_BLANC | typeof TEXTE_NOIR {
  return rapportContraste(TEXTE_BLANC, fond) >= rapportContraste(TEXTE_NOIR, fond)
    ? TEXTE_BLANC
    : TEXTE_NOIR;
}

/** Part de l'accent dans le fond de survol `accent-bg` (6 % sur blanc, espace sRGB), D-380. */
export const PART_FOND_ACCENT = 0.06;

/** Fond de survol, de ligne déplacée et de cible de glisser : teinte très claire de la zone d (`#RRGGBB`, D-380). */
export function fondAccent(accent: string): string {
  const canal = (i: number): string => {
    const c = parseInt(accent.slice(1 + 2 * i, 3 + 2 * i), 16);
    return Math.round(PART_FOND_ACCENT * c + (1 - PART_FOND_ACCENT) * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${canal(0)}${canal(1)}${canal(2)}`.toUpperCase();
}

export type CodeContraste = 'contraste_texte' | 'contraste_accent' | 'contraste_barres';
/** Ce à quoi la couleur d'une règle d'accent ou de barres est comparée : le blanc ou les lignes de groupe (f). */
export type FondContraste = 'blanc' | 'lignes_groupe' | 'fond_accent';

export interface EchecContraste {
  code: CodeContraste;
  /** Zone en faute : le fond du texte (a, b, c, d), l'accent (d) ou les barres (e). */
  zone: ZoneCouleur;
  rapport: number;
  seuil: number;
  /** Accent et barres seulement. */
  sur?: FondContraste;
}

const ZONES_TEXTE: readonly ZoneCouleur[] = [
  'barre_laterale',
  'barre_active',
  'bandeau_titre',
  'accent',
];

/**
 * Règles violées, au plus une par règle (la première paire en faute), dans l'ordre `contraste_texte`,
 * `contraste_accent`, `contraste_barres`. Tableau vide : toutes les règles passent.
 */
export function violationsCouleurs(c: Couleurs): EchecContraste[] {
  const echecs: EchecContraste[] = [];
  for (const zone of ZONES_TEXTE) {
    const rapport = Math.max(
      rapportContraste(TEXTE_BLANC, c[zone]),
      rapportContraste(TEXTE_NOIR, c[zone]),
    );
    if (rapport < SEUIL_TEXTE) {
      echecs.push({ code: 'contraste_texte', zone, rapport, seuil: SEUIL_TEXTE });
      break;
    }
  }
  const paires: [FondContraste, string][] = [
    ['blanc', TEXTE_BLANC],
    ['lignes_groupe', c.lignes_groupe],
  ];
  // L'accent doit aussi rester lisible sur son propre fond de survol (D-380).
  for (const [sur, fond] of [...paires, ['fond_accent', fondAccent(c.accent)] as const]) {
    const rapport = rapportContraste(c.accent, fond);
    if (rapport < SEUIL_ACCENT) {
      echecs.push({ code: 'contraste_accent', zone: 'accent', rapport, seuil: SEUIL_ACCENT, sur });
      break;
    }
  }
  for (const [sur, fond] of paires) {
    const rapport = rapportContraste(c.barres_gantt, fond);
    if (rapport < SEUIL_BARRES) {
      echecs.push({
        code: 'contraste_barres',
        zone: 'barres_gantt',
        rapport,
        seuil: SEUIL_BARRES,
        sur,
      });
      break;
    }
  }
  return echecs;
}

/** Première règle violée dans l'ordre de la SPEC, ou null. */
export function verifierCouleurs(c: Couleurs): EchecContraste | null {
  return violationsCouleurs(c)[0] ?? null;
}

/** Thèmes prêts (D-374 (4)) ; « PlanerSource » est le défaut (rendu actuel), enregistré comme null. */
export const THEMES: readonly { nom: string; couleurs: Couleurs }[] = [
  {
    nom: 'PlanerSource',
    couleurs: {
      barre_laterale: '#FFFFFF',
      barre_active: '#E5E7EB',
      bandeau_titre: '#FFFFFF',
      accent: '#1D4ED8',
      barres_gantt: '#1D4ED8',
      lignes_groupe: '#FFFFFF',
    },
  },
  {
    nom: 'Bleu nuit',
    couleurs: {
      barre_laterale: '#1E293B',
      barre_active: '#334155',
      bandeau_titre: '#1E293B',
      accent: '#1D4ED8',
      barres_gantt: '#1E40AF',
      lignes_groupe: '#EFF6FF',
    },
  },
  {
    nom: 'Vert',
    couleurs: {
      barre_laterale: '#14532D',
      barre_active: '#166534',
      bandeau_titre: '#14532D',
      accent: '#15803D',
      barres_gantt: '#166534',
      lignes_groupe: '#F0FDF4',
    },
  },
];

export const COULEURS_DEFAUT: Couleurs = THEMES[0]!.couleurs;

/** Rangement en majuscules (casse libre à la saisie). */
export function normaliserCouleurs(c: Couleurs): Couleurs {
  return Object.fromEntries(ZONES_COULEUR.map((z) => [z, c[z].toUpperCase()])) as Couleurs;
}

/** Vrai si les six couleurs sont celles du défaut « PlanerSource » (casse libre). */
export function estCouleursParDefaut(c: Couleurs): boolean {
  return ZONES_COULEUR.every((z) => c[z].toUpperCase() === COULEURS_DEFAUT[z]);
}

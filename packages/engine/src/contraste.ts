/**
 * Contraste des couleurs par zone (SPEC §8 « Paramètres (param, D-374) » point 6, lot param-2, D-378). Fonction pure
 * partagée par l'API (refus 422) et par l'écran (vérification en direct, texte calculé, variante du logo) : luminance
 * relative et rapport de contraste WCAG 2.x, texte calculé blanc ou quasi noir, règles `contraste_texte`,
 * `contraste_accent` et `contraste_barres`. Lot param-4 (D-388) : teinte du centre (clé facultative `teinte_centre`),
 * `fondsCentre` et règle `contraste_centre` sur les paires réelles de D-387 (1).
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
/** Six zones requises, et la teinte du centre facultative (absente = centre inchangé, D-386). */
export type Couleurs = Record<ZoneCouleur, string> & { teinte_centre?: string };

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

export type CodeContraste =
  'contraste_texte' | 'contraste_accent' | 'contraste_barres' | 'contraste_centre';
/** Ce à quoi la couleur d'une règle d'accent ou de barres est comparée : le blanc ou les lignes de groupe (f). */
export type FondContraste = 'blanc' | 'lignes_groupe' | 'fond_accent';

/** Fonds du centre de l'écran dérivés de la teinte (D-386) : page, cadres, lignes alternées et survol, en-têtes. */
export const ROLES_FONDS_CENTRE = ['fond', 'surface', 'surface-alt', 'surface-entete'] as const;
export type RoleFondCentre = (typeof ROLES_FONDS_CENTRE)[number];

/** Part de la teinte dans chaque fond, sur blanc (espace sRGB), D-386 (taux fixes). */
export const TAUX_CENTRE: Readonly<Record<RoleFondCentre, number>> = {
  fond: 0.5,
  surface: 0.2,
  'surface-alt': 0.5,
  'surface-entete': 1,
};

/** Fonds du centre pour une teinte `#RRGGBB` : mélange canal par canal sur blanc, arrondi à l'entier, majuscules. */
export function fondsCentre(teinte: string): Record<RoleFondCentre, string> {
  const fond = (part: number): string => {
    const canal = (i: number): string => {
      const c = parseInt(teinte.slice(1 + 2 * i, 3 + 2 * i), 16);
      return Math.round(part * c + (1 - part) * 255)
        .toString(16)
        .padStart(2, '0');
    };
    return `#${canal(0)}${canal(1)}${canal(2)}`.toUpperCase();
  };
  return Object.fromEntries(ROLES_FONDS_CENTRE.map((r) => [r, fond(TAUX_CENTRE[r])])) as Record<
    RoleFondCentre,
    string
  >;
}

/** Paire réelle d'un rôle sur un fond teinté (relevé de D-387 (1)) ; `couleur` : valeur claire fixe, ou zone d / e choisie. */
export interface PaireCentre {
  fond: RoleFondCentre;
  role: string;
  couleur: string;
  seuil: 4.5 | 3;
}

const TEXTES = ['texte', 'texte-fort', 'texte-second', 'texte-aide'] as const;
/** Valeurs claires des rôles de texte, d'état et de trait (index.css, D-387 (2), D-388). */
const COULEURS_CLAIRES: Readonly<Record<string, string>> = {
  texte: '#111827',
  'texte-fort': '#1F2937',
  'texte-second': '#374151',
  'texte-aide': '#4B5563',
  'texte-discret': '#5B606C',
  danger: '#B91C1C',
  flag: '#AC1036',
  warning: '#A16207',
  'trait-warning': '#A16207',
  'gantt-sous-projet': '#6B7280',
  'gantt-jalon': '#1F2937',
  'gantt-lien': '#4B5563',
  'gantt-close-trait': '#6B7280',
};
const TRAITS = [
  'barres_gantt',
  'trait-accent',
  'trait-warning',
  'gantt-sous-projet',
  'gantt-jalon',
  'gantt-lien',
  'gantt-close-trait',
] as const;
const TEXTES_PAR_FOND: Readonly<Record<RoleFondCentre, readonly string[]>> = {
  fond: [...TEXTES, 'accent', 'danger', 'flag'],
  surface: [...TEXTES, 'texte-discret', 'accent', 'danger', 'flag', 'warning'],
  'surface-alt': [...TEXTES, 'texte-discret', 'accent', 'danger', 'flag'],
  'surface-entete': [...TEXTES, 'texte-discret', 'flag'],
};

/** Paires réelles texte et fond teinté (D-387 (1)) : 4,5:1 pour les textes, 3:1 pour les traits ; `success` et `info` absents. */
export const PAIRES_CENTRE: readonly PaireCentre[] = ROLES_FONDS_CENTRE.flatMap((fond) => [
  ...TEXTES_PAR_FOND[fond].map((role) => ({
    fond,
    role,
    couleur: COULEURS_CLAIRES[role] ?? role,
    seuil: 4.5 as const,
  })),
  ...(fond === 'fond'
    ? []
    : TRAITS.map((role) => ({
        fond,
        role,
        couleur:
          role === 'barres_gantt'
            ? role
            : role === 'trait-accent'
              ? 'accent'
              : COULEURS_CLAIRES[role]!,
        seuil: 3 as const,
      }))),
]);

/**
 * Seuils de visibilité de la sélection et du survol sous une teinte (D-409 (2)) : rapport WCAG 2.x entre le fond de la
 * ligne et `surface` (fond réel sous les lignes), égal au rendu sans teinte tronqué au centième (#DBEAFE sur #FFFFFF
 * 1,2201 ; #F9FAFB sur #FFFFFF 1,0450).
 */
export const SEUIL_SELECTION = 1.22;
export const SEUIL_SURVOL = 1.04;

/** Fonds de sélection et de survol sous une teinte ; `survol` null : `surface-alt` gardé (déjà assez visible). */
export interface FondsSelection {
  selection: string;
  partSelection: number;
  /** Aucune part n'atteint le seuil en restant lisible : bordure d'accent de 2 px sur la ligne sélectionnée. */
  bordureSelection: boolean;
  survol: string | null;
  partSurvol: number | null;
}

/** Mélange de `a` à `part` % avec `b`, canal par canal, arrondi à l'entier (méthode de `fondAccent`), majuscules. */
function melanger(a: string, b: string, part: number): string {
  const canal = (i: number): string => {
    const x = parseInt(a.slice(1 + 2 * i, 3 + 2 * i), 16);
    const y = parseInt(b.slice(1 + 2 * i, 3 + 2 * i), 16);
    return Math.round((part / 100) * x + (1 - part / 100) * y)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${canal(0)}${canal(1)}${canal(2)}`.toUpperCase();
}

/**
 * Fonds de sélection (`accent-bg`) et de survol sous une teinte du centre (D-409 (2), BKL-D18) : mélange de l'accent
 * avec `surface`, plus petite part qui atteint le seuil en gardant l'accent et les textes des lignes (paires de
 * `surface-alt`, D-387 (1)) à 4,5:1 ; sinon la plus grande part lisible, et bordure. Null sans teinte valide.
 */
export function fondsSelection(c: Couleurs): FondsSelection | null {
  if (!estCouleurHexa(c.teinte_centre)) return null;
  const fonds = fondsCentre(c.teinte_centre);
  const base = fonds.surface;
  const textes = PAIRES_CENTRE.filter((p) => p.fond === 'surface-alt' && p.seuil === 4.5).map(
    (p) => (p.couleur === 'accent' ? c.accent : p.couleur),
  );
  const lisible = (x: string): boolean => textes.every((t) => rapportContraste(t, x) >= 4.5);
  const chercher = (seuil: number): { fond: string; part: number; bordure: boolean } => {
    let derniere = 0;
    for (let p = 1; p <= 100; p++) {
      const x = melanger(c.accent, base, p);
      if (!lisible(x)) break;
      derniere = p;
      if (rapportContraste(x, base) >= seuil) return { fond: x, part: p, bordure: false };
    }
    return { fond: melanger(c.accent, base, derniere), part: derniere, bordure: true };
  };
  const selection = chercher(SEUIL_SELECTION);
  const survolGarde =
    rapportContraste(fonds['surface-alt'], base) >= SEUIL_SURVOL && lisible(fonds['surface-alt']);
  const survol = survolGarde ? null : chercher(SEUIL_SURVOL);
  return {
    selection: selection.fond,
    partSelection: selection.part,
    bordureSelection: selection.bordure,
    survol: survol?.fond ?? null,
    partSurvol: survol?.part ?? null,
  };
}

export interface EchecContraste {
  code: CodeContraste;
  /** Zone en faute : le fond du texte (a, b, c, d), l'accent (d), les barres (e) ou la teinte du centre. */
  zone: ZoneCouleur | 'teinte_centre';
  rapport: number;
  seuil: number;
  /** Accent et barres : le fond comparé ; teinte du centre : le rôle du fond dérivé. */
  sur?: FondContraste | RoleFondCentre;
  /** Teinte du centre seulement : le rôle en faute (non renvoyé par l'API, l'écran le nomme). */
  role?: string;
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
  if (c.teinte_centre) {
    const fonds = fondsCentre(c.teinte_centre);
    for (const p of PAIRES_CENTRE) {
      const couleur =
        p.couleur === 'accent'
          ? c.accent
          : p.couleur === 'barres_gantt'
            ? c.barres_gantt
            : p.couleur;
      const rapport = rapportContraste(couleur, fonds[p.fond]);
      if (rapport < p.seuil) {
        echecs.push({
          code: 'contraste_centre',
          zone: 'teinte_centre',
          rapport,
          seuil: p.seuil,
          sur: p.fond,
          role: p.role,
        });
        break;
      }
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
      teinte_centre: '#DBEAFE',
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
      teinte_centre: '#D5F5E0',
    },
  },
];

export const COULEURS_DEFAUT: Couleurs = THEMES[0]!.couleurs;

/** Rangement en majuscules (casse libre à la saisie). */
export function normaliserCouleurs(c: Couleurs): Couleurs {
  const zones = Object.fromEntries(ZONES_COULEUR.map((z) => [z, c[z].toUpperCase()])) as Couleurs;
  return c.teinte_centre ? { ...zones, teinte_centre: c.teinte_centre.toUpperCase() } : zones;
}

/** Vrai si les six couleurs sont celles du défaut « PlanerSource » (casse libre) et qu'aucune teinte n'est choisie. */
export function estCouleursParDefaut(c: Couleurs): boolean {
  return !c.teinte_centre && ZONES_COULEUR.every((z) => c[z].toUpperCase() === COULEURS_DEFAUT[z]);
}

// Onglet « Sur mesure » de Pilotage (SPEC §12.8 point 10, D-508) : adresse, dimensions, exemples. Fonctions pures, aucune
// dépendance au DOM.
import {
  lireDefinition,
  MAX_DIMENSIONS,
  parametresDefinition,
  parJalons,
  parPeriode,
  type Decoupage,
  type Definition,
  type Dimension,
  type Graphique,
} from '../../../api/src/charge/sur-mesure';
import { t } from '../langue';

/** Vue de l'API (`GET /api/vues-sur-mesure`). */
export interface VueSurMesure {
  id: number;
  nom: string;
  definition: Definition;
}

export const DEFINITION_DEFAUT: Definition = {
  lignes: ['projet', 'equipe', 'activite', 'sous-activite'],
  valeur: 'impute',
  colonnes: 'aucun',
};

export const adresseSurMesure = (d: Definition): string =>
  `/pilotage?onglet=sur-mesure&${parametresDefinition(d)}`;

/** Définition de l'adresse ; `corrige` : adresse invalide (défaut appliqué) ou non canonique, à réécrire. */
export function parametresSurMesure(search: URLSearchParams): {
  definition: Definition;
  corrige: boolean;
} {
  const q = Object.fromEntries(
    [...new Set(search.keys())].map((c) => {
      const v = search.getAll(c);
      return [c, v.length === 1 ? v[0] : v];
    }),
  );
  const definition = lireDefinition(q) ?? DEFINITION_DEFAUT;
  const lue = [...search]
    .map(([c, v]) => `${c}=${c === 'maturite' ? encodeURIComponent(v) : v}`)
    .join('&');
  return { definition, corrige: adresseSurMesure(definition) !== `/pilotage?${lue}` };
}

export const ajouterDimension = (lignes: Dimension[], d: Dimension): Dimension[] =>
  lignes.includes(d) || lignes.length >= MAX_DIMENSIONS ? lignes : [...lignes, d];

/** Une vue garde au moins une dimension. */
export const retirerDimension = (lignes: Dimension[], d: Dimension): Dimension[] =>
  lignes.length === 1 ? lignes : lignes.filter((x) => x !== d);

export function deplacerDimension(lignes: Dimension[], d: Dimension, sens: -1 | 1): Dimension[] {
  const i = lignes.indexOf(d);
  const j = i + sens;
  if (i < 0 || j < 0 || j >= lignes.length) return lignes;
  const suite = [...lignes];
  [suite[i], suite[j]] = [suite[j]!, suite[i]!];
  return suite;
}

/** Change le découpage ; le filtre des jalons (point 14) et le graphique (point 15) ne valent que pour certains. */
export function avecDecoupage(d: Definition, colonnes: Decoupage): Definition {
  const suite = { ...d, colonnes };
  if (!parJalons(colonnes)) delete suite.maturite;
  if (!parPeriode(colonnes)) delete suite.graphique;
  return suite;
}

/** Ajoute ou retire le graphique ; il demande un découpage en périodes : par mois, à défaut (point 15). */
export function avecGraphique(d: Definition, graphique: Graphique | null): Definition {
  if (graphique === null) {
    const suite = { ...d };
    delete suite.graphique;
    return suite;
  }
  return { ...(parPeriode(d.colonnes) ? d : avecDecoupage(d, 'mois')), graphique };
}

/** Jalons qui comptent (point 14), triés : l'ordre des clics ne change pas la vue ; aucun choix : tous. */
export function avecMaturites(d: Definition, choix: readonly string[]): Definition {
  const suite = { ...d };
  delete suite.maturite;
  if (choix.length === 0) return suite;
  const cle = (m: string) => m.toLowerCase();
  return { ...suite, maturite: [...choix].sort((a, b) => (cle(a) < cle(b) ? -1 : 1)) };
}

/** Vrai pour un libellé identique à celui de la ligne du dessus, à dimensions précédentes égales. */
export function libellesRepetes(lignes: (string | null)[][]): boolean[][] {
  return lignes.map((l, i) => {
    const dessus = lignes[i - 1];
    let egales = dessus !== undefined;
    return l.map((libelle, j) => (egales = egales && dessus![j] === libelle));
  });
}

export const memeDefinition = (a: Definition, b: Definition): boolean =>
  parametresDefinition(a) === parametresDefinition(b);

export interface Exemple {
  id: string;
  nom: string;
  definition: Definition;
}

/** Vues prêtes à l'emploi : ni modifiables ni supprimables, à enregistrer sous un nom pour les adapter. */
export const EXEMPLES: Exemple[] = [
  { id: 'activite', nom: t('Temps imputé par activité'), definition: DEFINITION_DEFAUT },
  {
    id: 'equipe-projet',
    nom: t('Temps imputé par équipe et par projet'),
    definition: { lignes: ['equipe'], valeur: 'impute', colonnes: 'projet' },
  },
  {
    id: 'reste-exercice',
    nom: t('Reste à faire par exercice'),
    definition: {
      lignes: ['projet', 'equipe', 'activite', 'sous-activite'],
      valeur: 'restant',
      colonnes: 'exercice',
    },
  },
  {
    id: 'code-mois',
    nom: t("Temps imputé par code d'imputation et par mois"),
    definition: {
      lignes: ['otp', 'activite'],
      valeur: 'impute',
      colonnes: 'mois',
      periode: 'exercice',
    },
  },
  {
    id: 'statut-projet',
    nom: t('Temps imputé par équipe, interne ou externe, et par projet'),
    definition: { lignes: ['equipe', 'statut'], valeur: 'impute', colonnes: 'projet' },
  },
  {
    id: 'site-mois',
    nom: t("Reste à faire par site d'origine et par mois"),
    definition: { lignes: ['site', 'otp', 'activite'], valeur: 'restant', colonnes: 'mois' },
  },
  {
    id: 'jalon',
    nom: t('Temps imputé par jalon'),
    definition: { ...DEFINITION_DEFAUT, colonnes: 'jalon' },
  },
  {
    id: 'maturite-projet',
    nom: t('Temps imputé par maturité et par projet'),
    definition: { lignes: ['projet'], valeur: 'impute', colonnes: 'maturite' },
  },
  {
    id: 'personnes-projet',
    nom: t('Personnes par projet et par mois'),
    definition: {
      lignes: ['projet'],
      valeur: 'personnes',
      colonnes: 'mois',
      periode: 'exercice',
      graphique: 'aires',
    },
  },
  {
    id: 'personnes-equipe',
    nom: t('Personnes par équipe et par mois'),
    definition: {
      lignes: ['equipe'],
      valeur: 'personnes',
      colonnes: 'mois',
      periode: 'exercice',
      graphique: 'histogramme',
    },
  },
  {
    id: 'personnes-poste',
    nom: t('Personnes par poste et par mois'),
    definition: {
      lignes: ['poste'],
      valeur: 'personnes',
      colonnes: 'mois',
      periode: 'exercice',
      graphique: 'histogramme',
    },
  },
];

/**
 * Pilotage sur mesure (SPEC §12.8, D-508) : définition d'une vue, agrégation et textes. Module pur, partagé par l'API et
 * l'écran : aucun accès base, réseau ni horloge.
 */
import type { Textes } from '../langue/textes.js';

/** Dimensions lues dans la situation datée des personnes (point 13). */
export const DIMENSIONS_SITUATION = ['statut', 'poste', 'site'] as const;
/** Projet racine, et projet placé juste sous lui, qui contiennent la charge (point 3, D-527). */
export const DIMENSIONS_NIVEAU = ['projet-1', 'projet-2'] as const;
export const DIMENSIONS = [
  'projet',
  ...DIMENSIONS_NIVEAU,
  'equipe',
  'activite',
  'sous-activite',
  'otp',
  ...DIMENSIONS_SITUATION,
] as const;
export type Dimension = (typeof DIMENSIONS)[number];
/** `personnes` : personnes différentes qui ont de la charge (point 15). */
export const VALEURS = ['impute', 'restant', 'personnes'] as const;
export type Valeur = (typeof VALEURS)[number];
export const DECOUPAGES = [
  'aucun',
  'mois',
  'exercice',
  'projet',
  'activite',
  'jalon',
  'maturite',
] as const;
export type Decoupage = (typeof DECOUPAGES)[number];

/** Graphiques empilés, au-dessus du tableau (point 15). */
export const GRAPHIQUES = ['aires', 'histogramme'] as const;
export type Graphique = (typeof GRAPHIQUES)[number];

/** Au plus 6 dimensions en ligne (point 1), 60 colonnes et 1 000 lignes à l'écran (point 5). */
export const MAX_DIMENSIONS = 6;
export const MAX_COLONNES = 60;
export const MAX_LIGNES = 1000;
/** Maturités retenues par une vue (point 14). */
export const MAX_MATURITES = 20;

/** Définition d'une vue sur mesure (point 1) ; une clé facultative absente : sans filtre, toute la durée. */
export interface Definition {
  lignes: Dimension[];
  valeur: Valeur;
  colonnes: Decoupage;
  periode?: 'exercice';
  /** Bornes AAAA-MM, chacune facultative, jamais avec `periode`. */
  debut?: string;
  fin?: string;
  equipe?: number | 'aucune';
  projet?: number;
  /** Maturités des jalons qui comptent (point 14), avec un découpage par jalon ou par maturité ; absent : toutes. */
  maturite?: string[];
  /** Avec un découpage par mois ou par exercice seulement ; sans effet sur la réponse. */
  graphique?: Graphique;
}

const CLES = new Set([
  'lignes',
  'valeur',
  'colonnes',
  'periode',
  'debut',
  'fin',
  'equipe',
  'projet',
  'maturite',
  'graphique',
]);
const MOIS = /^20\d\d-(0[1-9]|1[0-2])$/;
const parmi = <T extends string>(liste: readonly T[], x: unknown): x is T =>
  typeof x === 'string' && (liste as readonly string[]).includes(x);
const estId = (x: unknown): x is number =>
  typeof x === 'number' && Number.isSafeInteger(x) && x >= 1;

/** Vrai pour un découpage en périodes : seul un tel tableau a un graphique (point 15). */
export const parPeriode = (d: Decoupage): d is 'mois' | 'exercice' =>
  d === 'mois' || d === 'exercice';

/** Vrai pour un découpage par les dates des jalons (point 14). */
export const parJalons = (d: Decoupage): d is 'jalon' | 'maturite' =>
  d === 'jalon' || d === 'maturite';

/** Longueur utile d'un nom de jalon, et d'une maturité du filtre (point 14). */
const MAX_MATURITE = 200;
/** Mot fait d'un numéro, d'une version ou d'une date : « 2 », « v1.4 », « n°3 », « 1/2 ». */
const NUMERO = /^(?:n°)?v?\.?\d+(?:[._/-]\d+)*$/i;
const BORDS = /^[\s\-–_.:,;/#()[\]]+|[\s\-–_.:,;/#()[\]]+$/g;

/** Maturité d'un jalon (point 14) : son nom sans numéros ni versions ; le nom entier s'il n'est fait que de cela. */
export function maturiteDe(nom: string): string {
  const propre = nom
    .slice(0, MAX_MATURITE)
    .replace(/[\p{Cc}\p{Cs}]/gu, ' ')
    .trim();
  const mots = propre.split(/\s+/).flatMap((mot) => {
    const nu = mot.replace(BORDS, '');
    if (nu === '' || /^n°$/i.test(nu) || NUMERO.test(nu)) return [];
    // « V1.4-Beta » : version en tête ; « RC1 », « Beta-3 » : numéro en fin de mot.
    return [
      mot.replace(/^v\d+(?:[._]\d+)*[-_]/i, '').replace(/[-_.(#]*\d+(?:[._/-]\d+)*[)\]]?$/, ''),
    ];
  });
  return (
    mots
      .filter((m) => m !== '')
      .join(' ')
      .replace(/^[\s\-–_.:,;/]+|[\s\-–_.:,;/]+$/g, '') || propre
  );
}

/** Liste de maturités : 1 à 20 textes de 1 à 200 caractères, sans caractère de contrôle ni doublon (casse ignorée). */
const maturitesValides = (x: unknown): x is string[] =>
  Array.isArray(x) &&
  x.length >= 1 &&
  x.length <= MAX_MATURITES &&
  x.every(
    (m) =>
      typeof m === 'string' &&
      m.trim() !== '' &&
      m.length <= MAX_MATURITE &&
      !/[\p{Cc}\p{Cs}]/u.test(m),
  ) &&
  new Set(x.map((m) => (m as string).toLowerCase())).size === x.length;

/** Définition valide, réduite à ses clés ; null sinon. */
export function definitionValide(x: unknown): Definition | null {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (Object.keys(o).some((c) => !CLES.has(c))) return null;
  const { lignes, valeur, colonnes, periode, debut, fin, equipe, projet, maturite, graphique } = o;
  if (!Array.isArray(lignes) || lignes.length < 1 || lignes.length > MAX_DIMENSIONS) return null;
  if (!lignes.every((d) => parmi(DIMENSIONS, d)) || new Set(lignes).size !== lignes.length) {
    return null;
  }
  if (!parmi(VALEURS, valeur) || !parmi(DECOUPAGES, colonnes)) return null;
  if (periode !== undefined && periode !== 'exercice') return null;
  if (periode !== undefined && (debut !== undefined || fin !== undefined)) return null;
  for (const m of [debut, fin]) {
    if (m !== undefined && (typeof m !== 'string' || !MOIS.test(m))) return null;
  }
  if (debut !== undefined && fin !== undefined && (fin as string) < (debut as string)) return null;
  if (equipe !== undefined && equipe !== 'aucune' && !estId(equipe)) return null;
  if (projet !== undefined && !estId(projet)) return null;
  if (maturite !== undefined && !(parJalons(colonnes) && maturitesValides(maturite))) return null;
  if (graphique !== undefined && !(parPeriode(colonnes) && parmi(GRAPHIQUES, graphique))) {
    return null;
  }
  return {
    lignes: [...lignes] as Dimension[],
    valeur,
    colonnes,
    ...(periode === undefined ? {} : { periode: 'exercice' as const }),
    ...(debut === undefined ? {} : { debut: debut as string }),
    ...(fin === undefined ? {} : { fin: fin as string }),
    ...(equipe === undefined ? {} : { equipe: equipe as number | 'aucune' }),
    ...(projet === undefined ? {} : { projet }),
    ...(maturite === undefined ? {} : { maturite: [...maturite] }),
    ...(graphique === undefined ? {} : { graphique }),
  };
}

const deSituation = (d: Dimension): boolean =>
  (DIMENSIONS_SITUATION as readonly Dimension[]).includes(d);

/** Vrai si la définition lit les projets parents (point 3). */
export const litNiveaux = (d: Definition): boolean =>
  d.lignes.some((l) => (DIMENSIONS_NIVEAU as readonly Dimension[]).includes(l));

/** Vrai si la définition lit la situation des personnes (point 13). */
export const litSituation = (d: Definition): boolean => d.lignes.some(deSituation);

/** Identifiant écrit dans une adresse : 1 à 15 chiffres, sans zéro de tête ; sinon la valeur telle quelle (refusée). */
const id = (v: unknown): unknown =>
  typeof v === 'string' && /^[1-9]\d{0,14}$/.test(v) ? Number(v) : v;

/** Identifiant valide d'un filtre d'adresse ; null sinon. */
export const idFiltre = (v: unknown): number | null => {
  const n = id(v);
  return estId(n) ? n : null;
};

/** Paramètres d'adresse (point 7) → définition ; null si l'un d'eux est invalide. Les autres paramètres sont ignorés. */
export function lireDefinition(q: Record<string, unknown>): Definition | null {
  const o: Record<string, unknown> = {
    lignes: typeof q.lignes === 'string' ? q.lignes.split(',') : null,
    valeur: q.valeur,
    colonnes: q.colonnes ?? 'aucun',
  };
  for (const c of ['periode', 'debut', 'fin', 'graphique'] as const)
    if (q[c] !== undefined) o[c] = q[c];
  for (const c of ['equipe', 'projet'] as const) if (q[c] !== undefined) o[c] = id(q[c]);
  if (q.maturite !== undefined) {
    o.maturite = Array.isArray(q.maturite) ? q.maturite : [q.maturite];
  }
  return definitionValide(o);
}

/** Paramètres d'adresse canoniques d'une définition (sans « ? »). */
export function parametresDefinition(d: Definition): string {
  return [
    `lignes=${d.lignes.join(',')}`,
    `valeur=${d.valeur}`,
    `colonnes=${d.colonnes}`,
    ...(['periode', 'debut', 'fin', 'equipe', 'projet', 'graphique'] as const).flatMap((c) =>
      d[c] === undefined ? [] : [`${c}=${d[c]}`],
    ),
    ...(d.maturite ?? []).map((m) => `maturite=${encodeURIComponent(m)}`),
  ].join('&');
}

/** Charge d'une activité sur un mois, en centièmes de jour ; par personne pour les compter (point 15). */
export interface Fait {
  projet_id: number;
  element_id: number;
  equipe_id: number | null;
  mois: string;
  centi: number;
  /** Situation de la personne ces jours-là (point 13) ; null : non précisé, ou non demandé. */
  statut: 'interne' | 'externe' | null;
  poste: string | null;
  site: string | null;
  /** Clé de colonne du découpage par jalon ou par maturité (point 14) ; null : sans jalon, ou non demandé. */
  jalon: string | null;
  /** Personne, seulement pour la valeur `personnes` ; ne sort jamais du calcul. */
  personne: number | null;
}

export interface Activite {
  projet_id: number;
  wbs: string;
  nom: string;
  /** Activité de premier niveau qui la contient (elle-même au premier niveau). */
  racine: number;
  otp: string | null;
  /** Place dans l'ordre du planning, projets confondus. */
  rang: number;
}

export interface Referentiel {
  projets: Map<number, { code: string; nom: string }>;
  /** Projet racine et projet de niveau 2 de chaque projet qui porte une charge ; vide si non demandé (point 3). */
  niveaux: Map<number, [number, number]>;
  activites: Map<number, Activite>;
  equipes: Map<number, string>;
  /** Écriture retenue de chaque poste et de chaque site, par texte en minuscules (point 13). */
  postes: Map<string, string>;
  sites: Map<string, string>;
  /** Colonnes du découpage par jalon ou par maturité : texte et première date (point 14). */
  jalons: Map<string, { libelle: string; date: string }>;
  /** Mois de début de l'exercice (§12.7 point 43). */
  exerciceDebut: number;
}

export interface ColonneSurMesure {
  cle: string;
  /** null pour un mois ou un exercice : le texte se déduit de `cle`. */
  libelle: string | null;
}

export interface LigneSurMesure {
  libelles: (string | null)[];
  valeurs: number[];
  total: number;
}

export interface TableauSurMesure {
  dimensions: Dimension[];
  colonnes: ColonneSurMesure[];
  lignes: LigneSurMesure[];
  totaux: number[];
  total: number;
}

const comparerTexte = (x: string, y: string): number => {
  const a = x.toLowerCase();
  const b = y.toLowerCase();
  return a < b ? -1 : a > b ? 1 : 0;
};

/** Rang de chaque clé d'une table, dans l'ordre du texte donné (casse ignorée) puis de l'identifiant. */
function rangs<V>(table: Map<number, V>, texte: (v: V) => string): Map<number, number> {
  const tries = [...table].sort(([i, x], [j, y]) => comparerTexte(texte(x), texte(y)) || i - j);
  return new Map(tries.map(([cle], i) => [cle, i]));
}

/** Année de l'exercice qui contient un mois (§12.7 point 43). */
export const exerciceDe = (mois: string, debut: number): number =>
  Number(mois.slice(0, 4)) - (Number(mois.slice(5, 7)) >= debut ? 0 : 1);

const moisSuivant = (m: string): string => {
  const n = Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, '0')}`;
};

/** Une valeur de dimension : `cle` la distingue des autres, `rang` la trie ; valeur absente : `libelle` null, en dernier. */
interface Membre {
  cle: string;
  libelle: string | null;
  rang: number | string;
}
const ABSENT: Membre = { cle: '', libelle: null, rang: 0 };

const comparerMembres = (x: Membre, y: Membre): number => {
  if (x.cle === y.cle) return 0;
  if (x.cle === '') return 1;
  if (y.cle === '') return -1;
  if (typeof x.rang === 'number' && typeof y.rang === 'number') return x.rang - y.rang;
  const [a, b] = [String(x.rang), String(y.rang)];
  return comparerTexte(a, b) || (a < b ? -1 : 1);
};

/** Lecteurs de membres, un par dimension et par découpage ; chaque membre n'est construit qu'une fois. */
function lecteurs(ref: Referentiel, lignes: readonly Dimension[]) {
  const rangProjet = rangs(ref.projets, (p) => p.code);
  const rangEquipe = rangs(ref.equipes, (n) => n);
  const garder = (f: (cle: number) => Membre): ((cle: number) => Membre) => {
    const vus = new Map<number, Membre>();
    return (cle) => {
      let m = vus.get(cle);
      if (!m) vus.set(cle, (m = f(cle)));
      return m;
    };
  };
  const projet = garder((p) => ({
    cle: String(p),
    libelle: `${ref.projets.get(p)!.code} · ${ref.projets.get(p)!.nom}`,
    rang: rangProjet.get(p)!,
  }));
  const equipe = garder((e) => ({
    cle: String(e),
    libelle: ref.equipes.get(e)!,
    rang: rangEquipe.get(e)!,
  }));
  /** `prefixe` : code du projet devant l'activité, quand le projet n'est pas une ligne (point 3). */
  const activite = (prefixe: boolean) =>
    garder((a) => {
      const { projet_id: p, wbs, nom, rang } = ref.activites.get(a)!;
      return {
        cle: String(a),
        libelle: `${prefixe ? `${ref.projets.get(p)!.code} · ` : ''}${wbs} ${nom}`,
        // Projet d'abord, puis ordre du planning.
        rang: rangProjet.get(p)! * 1e7 + rang,
      };
    });
  const enLigne = activite(!lignes.includes('projet'));
  const enColonne = activite(true);
  const texteLibre = (s: string | null, ecritures: Map<string, string>): Membre => {
    if (s === null) return ABSENT;
    const cle = s.toLowerCase();
    const libelle = ecritures.get(cle) ?? s;
    return { cle, libelle, rang: libelle };
  };
  const avecActivite = lignes.includes('activite');
  const dimensions: Record<Dimension, (f: Fait) => Membre> = {
    projet: (f) => projet(f.projet_id),
    'projet-1': (f) => projet(ref.niveaux.get(f.projet_id)![0]),
    'projet-2': (f) => projet(ref.niveaux.get(f.projet_id)![1]),
    equipe: (f) => (f.equipe_id === null ? ABSENT : equipe(f.equipe_id)),
    activite: (f) => enLigne(ref.activites.get(f.element_id)!.racine),
    'sous-activite': (f) =>
      avecActivite && ref.activites.get(f.element_id)!.racine === f.element_id
        ? ABSENT
        : enLigne(f.element_id),
    otp: (f) => {
      const { otp } = ref.activites.get(f.element_id)!;
      return otp === null ? ABSENT : { cle: otp, libelle: otp, rang: otp };
    },
    statut: (f) =>
      f.statut === null
        ? ABSENT
        : { cle: f.statut, libelle: f.statut, rang: f.statut === 'interne' ? 0 : 1 },
    poste: (f) => texteLibre(f.poste, ref.postes),
    site: (f) => texteLibre(f.site, ref.sites),
  };
  const temps = (cle: string): Membre => ({ cle, libelle: null, rang: cle });
  /** Colonnes par date, puis nom ; « Après le dernier jalon » et « Sans jalon » en dernier, textes traduits à part. */
  const parJalon = (f: Fait): Membre => {
    if (f.jalon === null) return { cle: 'sans', libelle: null, rang: '9999' };
    const j = ref.jalons.get(f.jalon);
    return j
      ? { cle: f.jalon, libelle: j.libelle, rang: `${j.date} ${j.libelle}` }
      : { cle: 'apres', libelle: null, rang: '9998' };
  };
  const decoupages: Record<Decoupage, ((f: Fait) => Membre) | null> = {
    aucun: null,
    mois: (f) => temps(f.mois),
    exercice: (f) => temps(String(exerciceDe(f.mois, ref.exerciceDebut))),
    projet: (f) => projet(f.projet_id),
    activite: (f) => enColonne(ref.activites.get(f.element_id)!.racine),
    jalon: parJalon,
    maturite: parJalon,
  };
  return { dimensions, decoupages };
}

/** Suite sans trou de la première à la dernière période (point 4). */
function periodes(cles: string[], decoupage: 'mois' | 'exercice'): string[] {
  if (cles.length === 0) return [];
  const tries = [...cles].sort();
  const suite: string[] = [];
  const fin = tries.at(-1)!;
  const suivant = decoupage === 'mois' ? moisSuivant : (a: string) => String(Number(a) + 1);
  for (let c = tries[0]!; c <= fin; c = suivant(c)) suite.push(c);
  return suite;
}

/** Valeur d'une case : somme de charges, ou personnes différentes (point 15). */
class Cumul {
  private centi = 0;
  private readonly personnes = new Set<number>();
  ajouter(f: Fait): void {
    if (f.personne === null) this.centi += f.centi;
    else this.personnes.add(f.personne);
  }
  get valeur(): number {
    return this.personnes.size > 0 ? this.personnes.size : this.centi / 100;
  }
}

/** Tableau d'une définition (points 3 et 4), toutes lignes comprises ; 'trop_de_colonnes' au-delà du point 5. */
export function construireSurMesure(
  faits: Iterable<Fait>,
  ref: Referentiel,
  d: Definition,
): TableauSurMesure | 'trop_de_colonnes' {
  const { dimensions, decoupages } = lecteurs(ref, d.lignes);
  const lire = d.lignes.map((l) => dimensions[l]);
  const lireColonne = decoupages[d.colonnes];
  const lignes = new Map<
    string,
    { membres: Membre[]; valeurs: Map<string, Cumul>; total: Cumul }
  >();
  const colonnes = new Map<string, Membre>();
  const totaux = new Map<string, Cumul>();
  const total = new Cumul();
  const cumuler = (cases: Map<string, Cumul>, cle: string, f: Fait): void => {
    let c = cases.get(cle);
    if (!c) cases.set(cle, (c = new Cumul()));
    c.ajouter(f);
  };
  for (const f of faits) {
    if (f.centi === 0) continue;
    const membres = lire.map((g) => g(f));
    const cle = JSON.stringify(membres.map((m) => m.cle));
    let l = lignes.get(cle);
    if (!l) lignes.set(cle, (l = { membres, valeurs: new Map(), total: new Cumul() }));
    l.total.ajouter(f);
    total.ajouter(f);
    if (lireColonne) {
      const c = lireColonne(f);
      colonnes.set(c.cle, c);
      cumuler(l.valeurs, c.cle, f);
      cumuler(totaux, c.cle, f);
    }
  }
  const suite =
    d.colonnes === 'mois' || d.colonnes === 'exercice'
      ? periodes([...colonnes.keys()], d.colonnes).map((cle) => ({ cle, libelle: null }))
      : [...colonnes.values()].sort(comparerMembres).map(({ cle, libelle }) => ({ cle, libelle }));
  if (suite.length > MAX_COLONNES) return 'trop_de_colonnes';
  const triees = [...lignes.values()].sort((x, y) => {
    for (let i = 0; i < x.membres.length; i += 1) {
      const c = comparerMembres(x.membres[i]!, y.membres[i]!);
      if (c !== 0) return c;
    }
    return 0;
  });
  return {
    dimensions: d.lignes,
    colonnes: suite,
    lignes: triees.map((l) => ({
      libelles: l.membres.map((m) => m.libelle),
      valeurs: suite.map((c) => l.valeurs.get(c.cle)?.valeur ?? 0),
      total: l.total.valeur,
    })),
    totaux: suite.map((c) => totaux.get(c.cle)?.valeur ?? 0),
    total: total.valeur,
  };
}

/** Titre d'une dimension (point 3) ; `codeImputation` : libellé renommable de l'instance. */
export function titreDimension(d: Dimension, x: Textes, codeImputation: string): string {
  switch (d) {
    case 'projet':
      return x.t('Projet');
    case 'projet-1':
      return x.t('Projet de niveau 1');
    case 'projet-2':
      return x.t('Projet de niveau 2');
    case 'equipe':
      return x.t('Équipe');
    case 'activite':
      return x.t('Activité');
    case 'sous-activite':
      return x.t('Sous-activité');
    case 'otp':
      return codeImputation;
    case 'statut':
      return x.t('Interne ou externe');
    case 'poste':
      return x.t('Poste');
    case 'site':
      return x.t('Site d’origine');
  }
}

/** Texte d'une valeur de dimension : « Interne » et « Externe » traduits, les autres telles quelles. */
export function texteMembre(d: Dimension, libelle: string | null, x: Textes): string | null {
  if (libelle === null) return texteAbsent(d, x);
  if (d !== 'statut') return libelle;
  return libelle === 'interne' ? x.t('Interne') : x.t('Externe');
}

export function titreValeur(v: Valeur, x: Textes): string {
  if (v === 'personnes') return x.t('Nombre de personnes');
  return v === 'impute' ? x.t('Charge imputée à date') : x.t('Charge restante');
}

/** Texte d'une valeur de dimension absente : « Sans équipe », « Non précisé » ; null ailleurs (« — » à l'écran, vide à l'export). */
export const texteAbsent = (d: Dimension, x: Textes): string | null =>
  d === 'equipe' ? x.t('Sans équipe') : deSituation(d) ? x.t('Non précisé') : null;

/** Titre d'une colonne du découpage : AAAA/MM, « Exercice A » ou « Exercice A-(A+1) », « Après le dernier jalon » ou « Sans jalon », sinon son libellé. */
export function titreColonne(
  c: ColonneSurMesure,
  decoupage: Decoupage,
  exerciceDebut: number,
  x: Textes,
): string {
  if (decoupage === 'mois') return c.cle.replace('-', '/');
  if (decoupage === 'exercice') {
    const a = Number(c.cle);
    return exerciceDebut === 1 ? x.t('Exercice {0}', a) : x.t('Exercice {0}-{1}', a, a + 1);
  }
  if (parJalons(decoupage) && c.libelle === null) {
    return c.cle === 'apres' ? x.t('Après le dernier jalon') : x.t('Sans jalon');
  }
  return c.libelle ?? '';
}

const titreExport = (v: Valeur, x: Textes): string => {
  if (v === 'personnes') return titreValeur(v, x);
  return v === 'impute' ? x.t('Charge imputée à date (j)') : x.t('Charge restante (j)');
};

/** Contenu de l'export (point 8) : libellés répétés, « Total » à la fin. */
export function exportSurMesure(
  t: TableauSurMesure,
  d: Definition,
  exerciceDebut: number,
  x: Textes,
  codeImputation: string,
): { entetes: string[]; lignes: (string | number | null)[][] } {
  const valeurs = (v: number[], total: number): number[] =>
    d.colonnes === 'aucun' ? [total] : [...v, total];
  return {
    entetes: [
      ...t.dimensions.map((l) => titreDimension(l, x, codeImputation)),
      ...(d.colonnes === 'aucun'
        ? [titreExport(d.valeur, x)]
        : [...t.colonnes.map((c) => titreColonne(c, d.colonnes, exerciceDebut, x)), x.t('Total')]),
    ],
    lignes: [
      ...t.lignes.map((l) => [
        ...l.libelles.map((s, i) => texteMembre(t.dimensions[i]!, s, x)),
        ...valeurs(l.valeurs, l.total),
      ]),
      [x.t('Total'), ...t.dimensions.slice(1).map(() => null), ...valeurs(t.totaux, t.total)],
    ],
  };
}

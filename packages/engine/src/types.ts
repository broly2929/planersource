/** Jour calendaire 'AAAA-MM-JJ'. */
export type Jour = string;
/** Entier en centièmes (100 = 1 j) ; un taux est en centièmes de % (10000 = 100 %). */
export type Cs = number;

export interface Calendrier {
  id: number;
  /** 1 = lundi … 7 = dimanche */
  joursTravailles: number[];
  feries: Jour[];
}

/** Jour d'absence d'une ressource (SPEC §4, absences, D-276). */
export interface AbsenceRessource {
  jour: Jour;
  portion: 'journee' | 'matin' | 'apres_midi';
}

export interface Ressource {
  id: number;
  capacite: Cs;
  calendrierId: number;
  /**
   * Absences, une entrée par jour (D-276) : journée entière = jour férié de la ressource ; demi-journée =
   * capacité du jour divisée par deux ; matin et après-midi le même jour = journée. Absent ou vide : aucun effet.
   */
  absences?: AbsenceRessource[];
  /**
   * Périodes d'efficacité (SPEC §5.6 « EQUIPE », D-445), lues par le seul mode EQUIPE ; hors période : 1 (100).
   */
  efficacites?: PeriodeEfficacite[];
  /**
   * Congés prévisionnels (SPEC §4 « Congés prévisionnels dans le calcul », D-455) : capacité à retirer par période,
   * répartie sur les jours de présence de la période ; périodes sans chevauchement. Absent ou vide : aucun effet.
   */
  abattements?: Abattement[];
}

/** Capacité à retirer d'une ressource sur une période, bornes incluses (D-455). */
export interface Abattement {
  debut: Jour;
  fin: Jour;
  charge: Cs;
}

/** Période d'efficacité d'une ressource (D-445) : bornes facultatives, valeur en centièmes (100 = 1), 1 à 1000. */
export interface PeriodeEfficacite {
  debut?: Jour;
  fin?: Jour;
  valeur: Cs;
}

export interface AffectationProjet {
  ressourceId: number;
  taux: Cs;
  debut?: Jour;
  fin?: Jour;
}

export interface Projet {
  id: number;
  parentId: number | null;
  /** Ignorée par le moteur depuis D-287 (SPEC §5.10) : gardée pour la compatibilité des entrées. */
  priorite?: number;
  /**
   * Ordre de projet (SPEC §5.10, D-287) : suite des rangs depuis la racine, comparée élément par
   * élément, préfixe d'abord. Absent : vide (ordre égal à celui de tout autre projet sans ordre).
   */
  ordre?: number[];
  debut: Jour;
  affectations: AffectationProjet[];
}

export type Mode =
  'ASAP' | 'START' | 'STARR' | 'ALAP' | 'FDUR' | 'DDUR' | 'REGUL' | 'MAN' | 'ETAL' | 'EQUIPE';

export interface Activite {
  type: 'activite';
  id: number;
  projetId: number;
  parentId: number | null;
  rang: number;
  mode: Mode;
  priorite: number;
  close: boolean;
  debutValide?: Jour;
  finValide?: Jour;
  dureeValidee?: number;
  /**
   * Bornes « Après » et « Avant » d'une feuille ouverte ETAL (SPEC §5.6 « ETAL », D-296) : identifiants
   * d'éléments de l'entrée. Ignorées sur un parent, une activité close ou hors ETAL.
   */
  borneApres?: number;
  borneAvant?: number;
  /**
   * Charge commune restante d'une feuille ouverte EQUIPE (SPEC §5.6 « EQUIPE », D-445), en centièmes de jour
   * produit, entier ≥ 0. Sur une activité parente EQUIPE ouverte, elle fait une enveloppe (D-516) ; facultative
   * alors. Ignorée ailleurs.
   */
  resteCommun?: Cs;
}

export interface Jalon {
  type: 'jalon';
  id: number;
  projetId: number;
  parentId: number | null;
  rang: number;
  nature: 'flottant' | 'fixe';
  dateValidee?: Jour;
}

export interface Dependance {
  predecesseurId: number;
  successeurId: number;
  type: 'FD' | 'DD' | 'FF';
  delai: number;
}

export interface Assignation {
  id: number;
  activiteId: number;
  ressourceId: number;
  taux: Cs;
  /** charge assignée */
  charge: Cs;
  chargeReelle: Cs;
  resteAFaire: Cs;
  /**
   * Charge calculée depuis le taux (D-276, SPEC §4 point 12) : sur une feuille REGUL ouverte, la charge et le
   * reste d'entrée sont remplacés avant la passe A. Ignoré ailleurs.
   */
  chargeDepuisTaux?: boolean;
  /**
   * Temps restant (D-423, SPEC §5.2 point 3) : sur une feuille REGUL ouverte, l'assignation sort de la passe A et
   * prend en passe C la capacité laissée libre, plafonnée par son taux. Ignoré ailleurs.
   */
  tempsRestant?: boolean;
}

export interface TravailReel {
  assignationId: number;
  jour: Jour;
  charge: Cs;
}

export interface TravailExterne {
  ressourceId: number;
  jour: Jour;
  charge: Cs;
}

export interface Saisie {
  assignationId: number;
  jour: Jour;
  demiJournee: 'matin' | 'apres_midi';
  charge: Cs;
}

/**
 * Prédécesseur externe (SPEC §5.1, §5.3, D-303) : élément hors de l'entrée, prédécesseur d'une dépendance dont
 * le successeur est un élément de l'entrée ; dates planifiées enregistrées, toutes deux présentes ou absentes.
 */
export interface PredecesseurExterne {
  id: number;
  debut?: Jour;
  fin?: Jour;
}

export interface Entree {
  d0: Jour;
  /** dernier jour posable */
  horizon: Jour;
  calendriers: Calendrier[];
  calendrierDefautId: number;
  ressources: Ressource[];
  projets: Projet[];
  elements: (Activite | Jalon)[];
  dependances: Dependance[];
  assignations: Assignation[];
  travailReel: TravailReel[];
  travailExterne: TravailExterne[];
  saisies: Saisie[];
  /** Prédécesseurs hors de l'entrée (D-303) ; absent : aucun. */
  predecesseursExternes?: PredecesseurExterne[];
}

export type Drapeau =
  | 'retard'
  | 'debut_non_respecte'
  | 'surcharge'
  | 'dependance_non_respectee'
  | 'depassement_enveloppe';

export interface TravailPose {
  assignationId: number;
  jour: Jour;
  charge: Cs;
  surcharge: Cs;
}

export interface SortieActivite {
  id: number;
  debut: Jour | null;
  fin: Jour | null;
  charge: Cs;
  reel: Cs;
  reste: Cs;
  drapeaux: string[];
}

export interface SortieJalon {
  id: number;
  date: Jour;
  drapeaux: string[];
}

export interface SortieProjet {
  id: number;
  debut: Jour | null;
  fin: Jour | null;
  charge: Cs;
  reel: Cs;
  reste: Cs;
  avancement: Cs | null;
}

export interface Avertissement {
  code: 'reste_non_pose';
  assignationId?: number;
  /** mode EQUIPE (D-445) : activité dont la charge commune n'est pas épuisée */
  activiteId?: number;
  reste?: Cs;
}

/** Une entrée par dépendance de l'entrée, marquée ou non (SPEC 5.3). */
export interface SortieDependance {
  predecesseurId: number;
  successeurId: number;
  drapeaux: string[];
}

/** Reste à faire d'une assignation après le calcul (D-057). */
export interface SortieAssignation {
  id: number;
  reste: Cs;
  /** charge assignée calculée depuis le taux (D-276) ; présente pour ces seules assignations */
  charge?: Cs;
}

export interface Sortie {
  /** charge > 0 seulement, trié par assignationId puis jour */
  travail: TravailPose[];
  /** parents agrégés, trié par id */
  activites: SortieActivite[];
  jalons: SortieJalon[];
  projets: SortieProjet[];
  avertissements: Avertissement[];
  /** triée par prédécesseur puis successeur */
  dependances: SortieDependance[];
  /**
   * une entrée par assignation de l'entrée, triée par id : feuille MAN ouverte, somme des saisies à
   * partir de D0 ; activité close, 0 ; autres, reste à faire d'entrée (D-057)
   */
  assignations: SortieAssignation[];
}

export type CodeErreur = 'cycle_dependances' | 'mode_non_calcule' | 'entree_invalide';

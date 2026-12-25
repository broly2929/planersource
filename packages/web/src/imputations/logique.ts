// Logique pure de l'écran Feuille de temps (lot 4b, D-120, D-121). Aucune dépendance au DOM.
import { formaterJour, formaterJourCourt } from '../dates';
import { nombreAffiche, t } from '../langue';
import type { EntreeAnnuaire } from '../annuaire';
import { dateDuJour } from '../dateDuJour';

export type Statut = 'brouillon' | 'soumise' | 'validee' | 'rejetee';

export interface ImputationJour {
  jour: string;
  charge: number;
}

/** Ligne de GET /api/feuilles (D-118 (5)). */
export interface LigneFeuille {
  assignation_id: number;
  projet_id: number;
  projet_code: string;
  activite_id: number;
  activite_nom: string;
  wbs: string;
  /** Nom du projet et activités parentes (racine vers parent direct), pour les lignes de chemin (D-342). */
  projet_nom: string;
  parents: { id: number; wbs: string; nom: string }[];
  assignee: number;
  /** Travail planifié par le dernier calcul sur les 7 jours affichés (D-342). */
  planifie_semaine: number;
  reel_cumule: number;
  reste: number;
  modifiable: boolean;
  /** Assignation d'une enveloppe : temps passé sur ce qui n'est pas encore détaillé (D-518 point 6). */
  part_non_detaillee?: boolean;
  /** Code d'imputation de l'activité, propre ou hérité (§12.2 point 9, D-526). */
  otp_effectif?: string | null;
  /** Ligne imputée par le serveur (D-418) : lecture seule, jamais envoyée. */
  automatique?: boolean;
  /** Mode de l'imputation automatique (D-423 point 52) */
  imputation_auto_mode?: 'taux' | 'reste';
  imputations: ImputationJour[];
}

export interface JourFeuille {
  jour: string;
  capacite: number;
  total: number;
  depassement: boolean;
}

/** Texte saisi des charges d'une ligne, par jour (le reste à faire ne se saisit plus ici, D-324). */
export interface SaisieLigne {
  charges: Record<string, string>;
}
export type Saisie = Record<number, SaisieLigne>;

export type Analyse = { ok: true; valeur: number } | { ok: false; message: string };

export const CHARGE_INVALIDE = t(
  'Saisir un nombre de jours entre 0 et 10, avec 2 décimales au plus.',
);

const GENERIQUE = t('Action impossible pour le moment. Réessayez.');
const JOURS_ABREGES = [t('dim.'), t('lun.'), t('mar.'), t('mer.'), t('jeu.'), t('ven.'), t('sam.')];
const FORMAT_JOUR = /^(\d{4})-(\d{2})-(\d{2})$/;
const NOMBRE = /^\d+(?:[.,]\d{1,2})?$/;

const deuxChiffres = (n: number) => String(n).padStart(2, '0');
const versUtc = (jour: string) => new Date(`${jour}T00:00:00Z`);
const depuisUtc = (d: Date) =>
  `${d.getUTCFullYear()}-${deuxChiffres(d.getUTCMonth() + 1)}-${deuxChiffres(d.getUTCDate())}`;

/** Lundi de la semaine ISO du jour (AAAA-MM-JJ). */
export function lundiDe(jour: string): string {
  const d = versUtc(jour);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return depuisUtc(d);
}

function lundiValide(param: string): boolean {
  const m = FORMAT_JOUR.exec(param);
  if (!m) return false;
  const annee = Number(m[1]);
  if (annee < 2000 || annee > 2099) return false;
  const d = versUtc(param);
  return !Number.isNaN(d.getTime()) && depuisUtc(d) === param && d.getUTCDay() === 1;
}

/** Semaine à afficher : le paramètre s'il est un lundi valide, sinon le lundi d'aujourd'hui (corrigée). */
export function semaineAffichee(
  param: string | null,
  aujourdhui: string,
): { semaine: string; corrigee: boolean } {
  if (param !== null && lundiValide(param)) return { semaine: param, corrigee: false };
  return { semaine: lundiDe(aujourdhui), corrigee: true };
}

/** Ressources que l'administrateur peut choisir : actives, triées par nom (ordre français, D-181 (5)). */
export function ressourcesChoisissables(annuaire: EntreeAnnuaire[]): EntreeAnnuaire[] {
  return annuaire
    .filter((e) => e.actif && e.est_ressource)
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr') || a.id - b.id);
}

/**
 * Ressource affichée : le paramètre `ressource` s'il désigne une entrée de `choix`, sinon le défaut (soi si
 * ressource, sinon aucune). Paramètre présent mais invalide : corrigee = true (D-181 (5)).
 */
export function ressourceAffichee(
  param: string | null,
  choix: EntreeAnnuaire[],
  utilisateur: { id: number; est_ressource: boolean },
): { ressource: number | null; corrigee: boolean } {
  const defaut = utilisateur.est_ressource ? utilisateur.id : null;
  if (param === null) return { ressource: defaut, corrigee: false };
  if (/^\d+$/.test(param)) {
    const id = Number(param);
    if (choix.some((e) => e.id === id)) return { ressource: id, corrigee: false };
  }
  return { ressource: defaut, corrigee: true };
}

export interface OptionListe {
  value: string;
  label: string;
  disabled?: boolean;
}

/**
 * Options de la liste « Ressource » (D-186 (1), (2)) : « Chargement… » seule tant que l'annuaire n'est pas lu ;
 * ensuite « Choisir… » (sélectionnable, toujours présente ; la choisir rétablit l'état initial, D-310) puis une option par ressource. La ressource choisie
 * ne change pas la liste.
 */
export function optionsListeRessource(
  choix: EntreeAnnuaire[],
  _ressource: number | null,
  prete: boolean,
): OptionListe[] {
  if (!prete) return [{ value: '', label: t('Chargement…'), disabled: true }];
  return [
    { value: '', label: t('Choisir…') },
    ...choix.map((e) => ({ value: String(e.id), label: e.nom })),
  ];
}

export function adresseImputations(semaine: string, ressource: number | null): string {
  const base = `/imputations?semaine=${semaine}`;
  return ressource === null ? base : `${base}&ressource=${ressource}`;
}

export function titreFeuille(nomRessource: string, estSoi: boolean): string {
  return estSoi ? t('Feuille de temps') : t('Feuille de temps de {0}', nomRessource);
}

function ajouterJours(jour: string, n: number): string {
  const d = versUtc(jour);
  d.setUTCDate(d.getUTCDate() + n);
  return depuisUtc(d);
}

export function decalerSemaine(lundi: string, delta: number): string {
  const d = versUtc(lundi);
  d.setUTCDate(d.getUTCDate() + 7 * delta);
  return depuisUtc(d);
}

/** Mention de l'en-tête d'un jour futur saisissable (D-294 (2)). */
export const MENTION_A_VENIR = t('à venir');
/** `title` des cases d'un jour au-delà de la borne (D-294 (2)). */
export const TITRE_AU_DELA = t('Au-delà de 52 semaines');

/** Borne d'imputation (D-294 (2)) : dimanche de la semaine de la date du navigateur + 364 jours. */
export function borneImputation(aujourdhui: string): string {
  return ajouterJours(joursSemaine(lundiDe(aujourdhui))[6]!, 364);
}

export type EtatJour = 'courant' | 'a_venir' | 'au_dela';

/** Jour ≤ date du navigateur : courant ; au plus la borne : à venir ; au-delà de la borne : au_dela. */
export function etatJour(jour: string, aujourdhui: string): EtatJour {
  if (jour <= aujourdhui) return 'courant';
  return jour <= borneImputation(aujourdhui) ? 'a_venir' : 'au_dela';
}

/** « Semaine suivante » est désactivé quand le lundi suivant est après la borne (D-294 (2)). */
export function semaineSuivanteDesactivee(semaine: string, aujourdhui: string): boolean {
  return decalerSemaine(semaine, 1) > borneImputation(aujourdhui);
}

/**
 * Date à partir de laquelle la feuille enregistrée est soumissible (D-294 (3)) : lendemain du dernier jour,
 * postérieur à la date du navigateur, qui porte une charge > 0 ; null s'il n'y en a pas.
 */
export function soumissionPossibleA(lignes: LigneFeuille[], aujourdhui: string): string | null {
  let dernier: string | null = null;
  for (const l of lignes) {
    for (const i of l.imputations) {
      if (i.charge > 0 && i.jour > aujourdhui && (dernier === null || i.jour > dernier)) {
        dernier = i.jour;
      }
    }
  }
  return dernier === null ? null : ajouterJours(dernier, 1);
}

export const texteSoumissionPossible = (jour: string): string =>
  t('Soumission possible à partir du {0}.', formaterJour(jour));

export function joursSemaine(lundi: string): string[] {
  return Array.from({ length: 7 }, (_, i) => {
    const d = versUtc(lundi);
    d.setUTCDate(d.getUTCDate() + i);
    return depuisUtc(d);
  });
}

export function libelleSemaine(lundi: string): string {
  const dimanche = joursSemaine(lundi)[6]!;
  return t('Semaine du {0} au {1}', formaterJour(lundi), formaterJour(dimanche));
}

/** « lun. ». */
export const jourAbrege = (jour: string): string => JOURS_ABREGES[versUtc(jour).getUTCDay()]!;

/** « lun. 11 janv. ». */
export const libelleJour = (jour: string): string =>
  `${jourAbrege(jour)} ${formaterJourCourt(jour)}`;

/** Date locale du navigateur, AAAA-MM-JJ. */
export const aujourdhuiLocal = (date: Date = new Date()): string => dateDuJour(date);

/** Jours à la virgule décimale. */
export function formaterJours(n: number): string {
  return nombreAffiche(n);
}

function analyser(texte: string, max: number | null, message: string): Analyse {
  const t = texte.trim();
  if (t === '') return { ok: true, valeur: 0 };
  if (!NOMBRE.test(t)) return { ok: false, message };
  const valeur = Math.round(Number(t.replace(',', '.')) * 100) / 100;
  if (max !== null && valeur > max) return { ok: false, message };
  return { ok: true, valeur };
}

/** Charge d'un jour : vide = 0, virgule ou point, de 0 à 10, 2 décimales au plus. */
export const analyserCharge = (texte: string): Analyse => analyser(texte, 10, CHARGE_INVALIDE);

export function saisieInitiale(lignes: LigneFeuille[], jours: string[]): Saisie {
  const saisie: Saisie = {};
  for (const l of lignes) {
    const parJour = new Map(l.imputations.map((i) => [i.jour, i.charge]));
    saisie[l.assignation_id] = {
      charges: Object.fromEntries(
        jours.map((j) => [j, parJour.has(j) ? formaterJours(parJour.get(j)!) : '']),
      ),
    };
  }
  return saisie;
}

export function saisieValide(saisie: Saisie): boolean {
  return Object.values(saisie).every((l) =>
    Object.values(l.charges).every((c) => analyserCharge(c).ok),
  );
}

const centimes = (n: number) => Math.round(n * 100);
const valeurOuZero = (a: Analyse) => (a.ok ? a.valeur : 0);

/** Total par jour (valeurs invalides comptées 0) et dépassement de la capacité. */
export function totauxJours(
  saisie: Saisie,
  jours: JourFeuille[],
): { jour: string; total: number; depassement: boolean }[] {
  return jours.map(({ jour, capacite }) => {
    const somme = Object.values(saisie).reduce(
      (s, l) => s + centimes(valeurOuZero(analyserCharge(l.charges[jour] ?? ''))),
      0,
    );
    const total = somme / 100;
    return { jour, total, depassement: total > capacite };
  });
}

/**
 * Corps `lignes` du PUT : seules les lignes modifiables dont des charges ont changé. Le reste n'est jamais envoyé
 * (D-324 : la ressource ne le modifie plus ; la clé `reste` est refusée par l'API).
 */
export function lignesModifiees(
  lignes: LigneFeuille[],
  saisie: Saisie,
): { assignation_id: number; imputations: ImputationJour[] }[] {
  const resultat: { assignation_id: number; imputations: ImputationJour[] }[] = [];
  for (const l of lignes) {
    const s = saisie[l.assignation_id];
    if (!l.modifiable || l.automatique || !s) continue;
    const avant = new Map(l.imputations.map((i) => [i.jour, centimes(i.charge)]));
    const imputations: ImputationJour[] = [];
    let chargesModifiees = false;
    for (const jour of Object.keys(s.charges).sort()) {
      const charge = valeurOuZero(analyserCharge(s.charges[jour]!));
      if (centimes(charge) !== (avant.get(jour) ?? 0)) chargesModifiees = true;
      if (charge > 0) imputations.push({ jour, charge });
    }
    if (!chargesModifiees) continue;
    resultat.push({ assignation_id: l.assignation_id, imputations });
  }
  return resultat;
}

const STATUTS: Record<Statut, string> = {
  brouillon: t('Brouillon'),
  soumise: t('Soumise'),
  validee: t('Validée'),
  rejetee: t('Rejetée'),
};
/** Variante de `Badge` du statut d'une feuille (4b, 4c). */
export const VARIANTE_STATUT: Record<Statut, 'warning' | 'info' | 'success' | 'danger'> = {
  brouillon: 'warning',
  soumise: 'info',
  validee: 'success',
  rejetee: 'danger',
};
export const libelleStatut = (statut: Statut): string => STATUTS[statut];

const REFUS: Record<string, string> = {
  assignation_invalide: t('Cette ligne n’est plus disponible.'),
  ligne_fermee: t('Cette activité ou ce projet est clos : la ligne n’est plus modifiable.'),
  jour_trop_lointain: t('Impossible d’imputer plus de 52 semaines à l’avance.'),
  imputation_future: t('Impossible de soumettre : la semaine contient des imputations futures.'),
  feuille_verrouillee: t('La feuille est soumise ou validée : elle n’est plus modifiable.'),
  feuille_vide: t('Aucune imputation : rien à soumettre.'),
  deja_validee: t('La feuille est déjà validée en partie.'),
  jour_absence: t("Ce jour est un jour d'absence."),
  ligne_automatique: t('Cette ligne est imputée automatiquement.'),
};
/** `title` des cases d'une ligne automatique (D-418, SPEC §4 point 41). */
export const TITRE_AUTOMATIQUE = t('Imputation automatique');

/** `title` des cases d'une ligne automatique selon son mode (D-423 point 52). */
export function titreAutomatique(mode: 'taux' | 'reste' | undefined): string {
  return mode === 'reste' ? t('{0} (temps restant)', TITRE_AUTOMATIQUE) : TITRE_AUTOMATIQUE;
}

export function messageRefusFeuille(statut: number, code: string | undefined): string {
  if (statut === 400) return t('Données invalides.');
  if (statut === 422 && code && REFUS[code]) return REFUS[code]!;
  return GENERIQUE;
}

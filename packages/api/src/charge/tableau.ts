/**
 * Tableau unique de Pilotage (SPEC §12.7 points 6 à 9, D-339) : regroupements, colonnes, cellules et lignes d'export.
 * Module PUR : importé par l'API (export du tableau) et par le front (écran), pour que l'écran et le fichier partagent
 * les mêmes lignes, dans le même ordre (point 9). Aucun accès base, réseau, horloge ni DOM ; les textes d'une autre
 * langue sont fournis par l'appelant (D-472).
 * Les sommes se font en entiers (centièmes de jour, centimes) : un montant agrégé est la somme des montants de ses
 * lignes, chacune arrondie au centime (D-339 (0)).
 */

import { formaterDate, formaterMois } from '../export/csv.js';
import {
  formaterMonnaie,
  libelleDerive,
  type CleLibelle,
  LIBELLES_DEFAUT,
  type Libelles,
} from '@planersource/engine';
import { estSupprime, nomDans, TEXTES_FR, type CleServeur, type Textes } from '../langue/textes.js';
import type { Langue } from '../langue/index.js';
import type { Parent } from './chemin.js';

/** Mode du tableau : `realise-reste` (D-399, §12.7 point 41) : jours, deux cases par mois (réalisé, reste). */
export type Affichage = 'charge' | 'cout' | 'realise-reste';
/** `equipe` (D-415, §12.7 point 42) : équipe → ressource → projet → activité ; jamais pour un arrêté. */
export type Regroupement = 'ressource' | 'projet' | 'equipe';
export type Champ = string | number | null;

/** Vente portée par une activité détaillée, sur toute sa branche (SPEC §3 « Vente d'une activité détaillée », D-523). */
export interface VenteBranche {
  /** Activité qui porte la vente. */
  element_id: number;
  charge_vendue: number;
  /** Jours, toute la vie et toutes les ressources de la branche. */
  terminaison: number;
}

/** Réponse de `GET /api/charge?mesures=oui` (§12.7 point 4), clés utilisées. */
export interface EntreeCharge {
  mois: string[];
  date_lecture: string;
  ressources: { ressource_id: number; nom: string; actif: boolean; equipe_id: number | null }[];
  projets: {
    projet_id: number;
    code: string;
    nom: string;
    parent_id: number | null;
    otp_effectif: string | null;
    chef: string | null;
    debut_planifie: string | null;
    fin_planifiee: string | null;
    clos: boolean;
    /** Arrêté seulement (§12.7 point 11) : planning non recalculé à la date d'arrêté. */
    non_recalcule?: boolean | undefined;
  }[];
  activites: {
    element_id: number;
    projet_id: number;
    wbs: string;
    nom: string;
    otp_effectif: string | null;
    debut_planifie: string | null;
    fin_planifiee: string | null;
    charge_vendue?: number | null | undefined;
    /** Vente de la branche d'une activité vendue et détaillée (D-523) ; absente sinon. */
    vente_branche?: VenteBranche | undefined;
    /** Chemin des parents (D-343) : absent d'un arrêté (la photo n'en garde pas la hiérarchie). */
    parents?: Parent[] | undefined;
  }[];
  disponibles: { ressource_id: number; mois: string; disponible: number }[];
  lignes: {
    ressource_id: number;
    projet_id: number;
    element_id: number;
    mois: string;
    planifie: number;
    reel: number;
  }[];
  mesures: {
    ressource_id: number;
    projet_id: number;
    element_id: number;
    realise: number;
    realise_non_valide: number;
    reste: number;
    terminaison: number;
  }[];
  /**
   * Mode « Réalisé / Reste » (§12.7 point 41 h) : réalisé et reste de chaque paire et de chaque mois non nul, en jours.
   * Absent : les cases du mode sont vides (`reel` et `planifie` ne séparent pas le réalisé du reste).
   */
  mois_jours?:
    | {
        ressource_id: number;
        projet_id: number;
        element_id: number;
        mois: string;
        realise: number;
        reste: number;
      }[]
    | undefined;
}

/** Réponse de `GET /api/charge/couts` (§12.7 point 5), clés utilisées. */
export interface EntreeCouts {
  lignes: {
    ressource_id: number;
    projet_id: number;
    element_id: number;
    mois: string;
    realise: number;
    realise_non_valide: number;
    reste: number;
    cout: number;
    taux_manquant: boolean;
  }[];
  mesures: {
    ressource_id: number;
    projet_id: number;
    element_id: number;
    realise: number;
    realise_non_valide: number;
    reste: number;
    terminaison: number;
    taux_manquant: boolean;
  }[];
  taux_du_jour: {
    ressource_id: number;
    montant: number | null;
    source: 'propre' | 'equipe' | null;
  }[];
}

export interface EntreeTableau {
  affichage: Affichage;
  regroupement: Regroupement;
  charge: EntreeCharge;
  /** Requis en mode Coût ; ignoré sinon. */
  couts: EntreeCouts | null;
  equipes: { id: number; nom: string }[];
  /** Vrai si l'utilisateur voit les finances d'au moins un projet (D-265) : charge vendue lisible. */
  finances: boolean;
  /**
   * Arrêté (§12.7 point 30, D-360) : `charge.disponibles` ne porte que les mois figés ; un mois sans disponible
   * figé n'a pas de disponible (vide à l'export, « — » à l'écran), jamais compté 0. Absent ou faux : tableau en
   * direct, le disponible est calculé.
   */
  disponiblesFiges?: boolean | undefined;
  /** Monnaie de l'instance (SPEC §8 « Paramètres (param, D-374) » point 4, D-376) ; absente : EUR. */
  monnaie?: string | undefined;
  /** Textes et formats de la langue (SPEC §8 point 12, D-472) ; absents : français. */
  textes?: Textes | undefined;
}

export interface CelluleMois {
  valeur: number;
  texte: string;
  incomplet: boolean;
  titre: string | null;
  alerte: boolean;
}

export interface Mesure {
  total: number;
  realise: number;
  realise_non_valide: number;
  reste: number;
  terminaison: number;
  incomplet: boolean;
  /** Jours ; null sans objet (ressource, activité sans vendu). */
  vendu: number | null;
  ecart_terminaison: number | null;
}

export interface LigneTableau {
  cle: string;
  niveau: 'equipe' | 'ressource' | 'projet' | 'activite' | 'disponible' | 'total';
  parent: string | null;
  enfants: string[];
  profondeur: number;
  /** Texte du libellé (D-285 pour un projet, « <wbs> <nom> » pour une activité, « (inactif) » pour une ressource). */
  libelle: string;
  /** OTP effectif d'une ligne de projet de « Par projet » ; null sinon. */
  secondaire: string | null;
  /** Infobulle du libellé : code du projet. */
  titre: string | null;
  ressource_id: number | null;
  projet_id: number | null;
  element_id: number | null;
  mois: CelluleMois[];
  /** Mode « Réalisé / Reste » : cellules « Reste » (`mois` porte alors les cellules « Réalisé ») ; absent sinon. */
  moisReste?: CelluleMois[] | undefined;
  mesure: Mesure | null;
  /**
   * Les niveaux du fichier d'export (point 9) : « Ressource;Projet;Activité », « Projet;Activité;Ressource » ou, en
   * « Par équipe », « Équipe;Ressource;Projet;Activité » (D-415).
   */
  export: string[];
  /** Ligne de projet d'un arrêté marquée « planning non recalculé » (§12.7 point 13) ; faux sinon. */
  nonRecalcule: boolean;
  /** Mois sans disponible figé (arrêté avec `fin`, ressource et ligne « Disponible ») ; absent sinon. */
  sansDisponible?: boolean[] | undefined;
  ressource: {
    equipe: string | null;
    taux: { montant: number; source: 'propre' | 'equipe' } | null;
    disponible: number;
    ecart: number;
  } | null;
  projet: {
    code: string;
    otp: string | null;
    chef: string | null;
    debut: string | null;
    fin: string | null;
    clos: boolean;
  } | null;
  activite: {
    wbs: string;
    otp: string | null;
    debut: string | null;
    fin: string | null;
  } | null;
}

export interface Tableau {
  mois: string[];
  affichage: Affichage;
  regroupement: Regroupement;
  /** Toutes les lignes, tout déplié, dans l'ordre de l'écran (la ligne « Total » n'en fait pas partie). */
  lignes: LigneTableau[];
  /** Ligne « Total » (« Par projet » seulement) : somme des lignes de projet ; null en « Par ressource » et « Par équipe ». */
  total: LigneTableau | null;
  /** Monnaie des montants du tableau (D-376) ; absente : EUR. */
  monnaie?: string;
  /** Langue des libellés et des titres (D-472) ; absente : français. */
  textes?: Textes;
}

// ---------------------------------------------------------------------------------------------------------------
// Formats (mêmes règles que le front : D-285, D-149, formatMontant).

const MOINS = '−';
const VIDE = '—';

const enNombre = (n: number, langue: Langue): string =>
  langue === 'fr' ? String(n).replace('.', ',') : String(n);
const arrondi2 = (n: number): number => Math.round(n * 100) / 100;

/** Jours à 2 décimales au plus, virgule, moins typographique si négatif. */
export function formaterJours(n: number, langue: Langue = 'fr'): string {
  const a = arrondi2(Math.abs(n));
  return n < 0 && a > 0 ? `${MOINS}${enNombre(a, langue)}` : enNombre(a, langue);
}

/** Charge d'une cellule : 1 décimale, demi vers le haut en valeur absolue, jamais « -0 » (D-285). */
export function formaterCharge1(n: number, langue: Langue = 'fr'): string {
  const a = Math.round((Math.abs(n) + 1e-9) * 10) / 10;
  return enNombre(n < 0 && a > 0 ? -a : a, langue);
}

/** « 1 234,50 € » : deux décimales, virgule, espace insécable pour les milliers et avant le symbole (D-376 : monnaie). */
export function formaterMontant(n: number, monnaie?: string, langue: Langue = 'fr'): string {
  return formaterMonnaie(n, monnaie, langue);
}

/** Somme de montants déjà arrondis au centime, sans dérive flottante (D-339 (0)). */
export function sommeCentimes(valeurs: number[]): number {
  return valeurs.reduce((s, v) => s + Math.round(v * 100), 0) / 100;
}

const centi = (v: number): number => Math.round(v * 100);

/** Comparaison de textes, casse ignorée. */
export const comparer = (x: string, y: string): number => {
  const a = x.toLowerCase();
  const b = y.toLowerCase();
  return a < b ? -1 : a > b ? 1 : 0;
};

/** Ordre WBS : segments numériques comparés un à un (1 < 1.2 < 1.10 < 2). */
export function comparerWbs(x: string, y: string): number {
  const a = x.split('.').map(Number);
  const b = y.split('.').map(Number);
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    if (a[i] !== b[i]) return a[i]! - b[i]!;
  }
  return a.length - b.length;
}

export const libelleRessource = (nom: string, actif: boolean, x: Textes): string =>
  actif || estSupprime(nom) ? nomDans(nom, x) : x.t('{0} (inactif)', nom);

// ---------------------------------------------------------------------------------------------------------------
// Construction.

interface Paire {
  r: number;
  p: number;
  e: number;
  /** Charge en centièmes de jour, par mois. */
  jours: number[];
  /** Valeur de la cellule (jours ou centimes), par mois. */
  val: number[];
  realiseM: number[];
  resteM: number[];
  incM: boolean[];
  mesure: { realise: number; nv: number; reste: number; term: number };
  incomplet: boolean;
  /** Terminaison en jours (centièmes), pour l'écart à terminaison. */
  termJours: number;
}

interface Cumul {
  jours: number[];
  val: number[];
  realiseM: number[];
  resteM: number[];
  incM: boolean[];
  mesure: { realise: number; nv: number; reste: number; term: number };
  incomplet: boolean;
}

const cumulVide = (n: number): Cumul => ({
  jours: Array.from({ length: n }, () => 0),
  val: Array.from({ length: n }, () => 0),
  realiseM: Array.from({ length: n }, () => 0),
  resteM: Array.from({ length: n }, () => 0),
  incM: Array.from({ length: n }, () => false),
  mesure: { realise: 0, nv: 0, reste: 0, term: 0 },
  incomplet: false,
});

function ajouter(c: Cumul, p: Paire): void {
  p.jours.forEach((v, i) => (c.jours[i]! += v));
  p.val.forEach((v, i) => (c.val[i]! += v));
  p.realiseM.forEach((v, i) => (c.realiseM[i]! += v));
  p.resteM.forEach((v, i) => (c.resteM[i]! += v));
  p.incM.forEach((v, i) => (c.incM[i] = c.incM[i]! || v));
  c.mesure.realise += p.mesure.realise;
  c.mesure.nv += p.mesure.nv;
  c.mesure.reste += p.mesure.reste;
  c.mesure.term += p.mesure.term;
  c.incomplet = c.incomplet || p.incomplet;
}

export function construireTableau(e: EntreeTableau): Tableau {
  const { affichage, regroupement, charge } = e;
  const x = e.textes ?? TEXTES_FR;
  const jours = (v: number): string => formaterJours(v, x.langue);
  const charge1 = (v: number): string => formaterCharge1(v, x.langue);
  const cout = affichage === 'cout';
  const rr = affichage === 'realise-reste';
  const n = charge.mois.length;
  const indexMois = new Map(charge.mois.map((m, i) => [m, i]));
  const unite = (v: number): number => v / 100;
  const euros = (v: number): string => formaterMontant(v, e.monnaie, x.langue);

  // Paires : charge non nulle dans les mois affichés ; en Coût, seules celles de la portée financière.
  const cleP = (r: number, el: number): string => `${r}:${el}`;
  const couts = cout ? e.couts : null;
  const dansPortee = new Set(couts?.lignes.map((l) => cleP(l.ressource_id, l.element_id)) ?? []);
  for (const m of couts?.mesures ?? []) dansPortee.add(cleP(m.ressource_id, m.element_id));
  const paires = new Map<string, Paire>();
  for (const l of charge.lignes) {
    const i = indexMois.get(l.mois);
    const cle = cleP(l.ressource_id, l.element_id);
    if (i === undefined || (cout && !dansPortee.has(cle))) continue;
    let p = paires.get(cle);
    if (!p) {
      p = {
        r: l.ressource_id,
        p: l.projet_id,
        e: l.element_id,
        jours: Array.from({ length: n }, () => 0),
        val: Array.from({ length: n }, () => 0),
        realiseM: Array.from({ length: n }, () => 0),
        resteM: Array.from({ length: n }, () => 0),
        incM: Array.from({ length: n }, () => false),
        mesure: { realise: 0, nv: 0, reste: 0, term: 0 },
        incomplet: false,
        termJours: 0,
      };
      paires.set(cle, p);
    }
    p.jours[i]! += centi(l.reel) + centi(l.planifie);
  }
  for (const [cle, p] of [...paires]) {
    if (p.jours.every((v) => v === 0)) paires.delete(cle);
  }
  // Mode « Réalisé / Reste » : réalisé et reste de chaque mois, en centièmes de jour (§12.7 point 41 h).
  if (rr) {
    for (const x of charge.mois_jours ?? []) {
      const p = paires.get(cleP(x.ressource_id, x.element_id));
      const i = indexMois.get(x.mois);
      if (!p || i === undefined) continue;
      p.realiseM[i]! += centi(x.realise);
      p.resteM[i]! += centi(x.reste);
    }
  }
  // Ressources qui ont une charge non nulle dans les mois affichés, toutes paires comprises (D-395).
  const avecCharge = new Set(
    charge.lignes
      .filter((l) => indexMois.has(l.mois) && centi(l.reel) + centi(l.planifie) !== 0)
      .map((l) => l.ressource_id),
  );
  for (const m of charge.mesures) {
    const p = paires.get(cleP(m.ressource_id, m.element_id));
    if (!p) continue;
    p.termJours = centi(m.terminaison);
    if (!cout) {
      p.mesure = {
        realise: centi(m.realise),
        nv: centi(m.realise_non_valide),
        reste: centi(m.reste),
        term: centi(m.terminaison),
      };
    }
  }
  if (cout && couts) {
    for (const l of couts.lignes) {
      const p = paires.get(cleP(l.ressource_id, l.element_id));
      const i = indexMois.get(l.mois);
      if (!p || i === undefined) continue;
      p.val[i]! += centi(l.cout);
      p.realiseM[i]! += centi(l.realise);
      p.resteM[i]! += centi(l.reste);
      p.incM[i] = p.incM[i]! || l.taux_manquant;
    }
    for (const m of couts.mesures) {
      const p = paires.get(cleP(m.ressource_id, m.element_id));
      if (!p) continue;
      p.mesure = {
        realise: centi(m.realise),
        nv: centi(m.realise_non_valide),
        reste: centi(m.reste),
        term: centi(m.terminaison),
      };
      p.incomplet = m.taux_manquant;
    }
  } else {
    for (const p of paires.values()) p.val = [...p.jours];
  }

  const projets = new Map(charge.projets.map((p) => [p.projet_id, p]));
  const activites = new Map(charge.activites.map((a) => [a.element_id, a]));
  const ressources = new Map(charge.ressources.map((r) => [r.ressource_id, r]));
  const equipes = new Map(e.equipes.map((q) => [q.id, q.nom]));
  const tauxDuJour = new Map((couts?.taux_du_jour ?? []).map((t) => [t.ressource_id, t]));
  const dispo = new Map<number, number[]>();
  const figes = new Map<number, boolean[]>();
  for (const d of charge.disponibles) {
    const i = indexMois.get(d.mois);
    if (i === undefined) continue;
    const l = dispo.get(d.ressource_id) ?? Array.from({ length: n }, () => 0);
    l[i] = centi(d.disponible);
    dispo.set(d.ressource_id, l);
    const f = figes.get(d.ressource_id) ?? Array.from({ length: n }, () => false);
    f[i] = true;
    figes.set(d.ressource_id, f);
  }
  /** Mois sans disponible figé d'une ressource (§12.7 point 30) ; undefined hors arrêté (D-360). */
  const sansFige = (id: number): boolean[] | undefined =>
    e.disponiblesFiges === true
      ? (figes.get(id) ?? Array.from({ length: n }, () => false)).map((v) => !v)
      : undefined;

  // Libellés de projet (D-285) : « <nom> (<code>) » si un autre projet du tableau porte le même nom.
  const projetsAffiches = new Set(
    [...paires.values()].map((p) => p.p).filter((id) => projets.has(id)),
  );
  const nomsProjets = new Map<string, number>();
  for (const id of projetsAffiches) {
    const nom = projets.get(id)!.nom;
    nomsProjets.set(nom, (nomsProjets.get(nom) ?? 0) + 1);
  }
  const libelleProjet = (id: number): string => {
    const p = projets.get(id)!;
    return (nomsProjets.get(p.nom) ?? 0) > 1 ? `${p.nom} (${p.code})` : p.nom;
  };
  const exportProjet = (id: number): string => {
    const p = projets.get(id)!;
    return `${p.code} · ${p.nom}`;
  };
  const libelleActivite = (id: number): string => {
    const a = activites.get(id)!;
    return `${a.wbs} ${a.nom}`;
  };

  const cellules = (
    c: Cumul,
    ctx: {
      ressource?: { ecart: number[]; dispo: number[]; sans?: boolean[] | undefined } | undefined;
    },
  ): CelluleMois[] =>
    c.val.map((v, i) => {
      const valeur = unite(v);
      if (cout) {
        return {
          valeur,
          texte: euros(valeur),
          incomplet: c.incM[i]!,
          titre: x.t(
            'Réalisé {0}, reste {1}',
            euros(unite(c.realiseM[i]!)),
            euros(unite(c.resteM[i]!)),
          ),
          alerte: false,
        };
      }
      const r = ctx.ressource;
      return {
        valeur,
        texte: charge1(valeur),
        incomplet: false,
        titre: r?.sans?.[i]
          ? x.t('Charge {0} j', jours(valeur))
          : r
            ? x.t(
                'Charge {0} j, disponible {1} j, écart {2} j',
                jours(valeur),
                jours(unite(r.dispo[i]!)),
                jours(unite(r.ecart[i]!)),
              )
            : null,
        alerte: r !== undefined && r.sans?.[i] !== true && r.ecart[i]! < 0,
      };
    });

  /** Cellules du mode « Réalisé / Reste » : 1 décimale, vide si nul, `title` à 2 décimales (§12.7 point 41 b). */
  const cellulesRR = (valeurs: number[], cle: 'Réalisé {0} j' | 'Reste {0} j'): CelluleMois[] =>
    valeurs.map((v) => {
      const valeur = unite(v);
      return {
        valeur,
        texte: v === 0 ? '' : charge1(valeur),
        incomplet: false,
        titre: v === 0 ? null : x.t(cle, jours(valeur)),
        alerte: false,
      };
    });
  /** Pose les cellules de mois d'une ligne : une série par mode, deux séries en « Réalisé / Reste ». */
  const poserMois = (l: LigneTableau, c: Cumul, ctx: Parameters<typeof cellules>[1]): void => {
    if (rr) {
      l.mois = cellulesRR(c.realiseM, 'Réalisé {0} j');
      l.moisReste = cellulesRR(c.resteM, 'Reste {0} j');
    } else {
      l.mois = cellules(c, ctx);
    }
  };

  const mesureDe = (c: Cumul, vendu: number | null, ecart: number | null): Mesure => ({
    total: unite(c.val.reduce((s, v) => s + v, 0)),
    realise: unite(c.mesure.realise),
    realise_non_valide: unite(c.mesure.nv),
    reste: unite(c.mesure.reste),
    terminaison: unite(c.mesure.term),
    incomplet: c.incomplet,
    vendu,
    ecart_terminaison: ecart,
  });

  /**
   * Vendu et écart à terminaison (jours) d'une activité, ou somme sur les ventes d'un projet. Vente d'une activité
   * détaillée (D-523) : portée par cette activité seule, comptée une fois dès qu'une activité de sa branche est affichée.
   */
  const venduActivite = (el: number, ps: Paire[]): { vendu: number; ecart: number } | null => {
    if (!e.finances) return null;
    const b = activites.get(el)?.vente_branche;
    if (b) return b.element_id === el ? venduBranche(b) : null;
    const v = activites.get(el)?.charge_vendue;
    if (v === undefined || v === null) return null;
    const term = ps.filter((p) => p.e === el).reduce((s, p) => s + p.termJours, 0);
    return { vendu: centi(v), ecart: centi(v) - term };
  };
  const venduBranche = (b: VenteBranche): { vendu: number; ecart: number } => ({
    vendu: centi(b.charge_vendue),
    ecart: centi(b.charge_vendue) - centi(b.terminaison),
  });
  const venduProjet = (ps: Paire[]): { vendu: number; ecart: number } | null => {
    const branches = new Map<number, VenteBranche>();
    const parts = [...new Set(ps.map((p) => p.e))].flatMap((el) => {
      const b = activites.get(el)?.vente_branche;
      if (b && e.finances) {
        branches.set(b.element_id, b);
        return [];
      }
      const a = venduActivite(el, ps);
      return a ? [a] : [];
    });
    parts.push(...[...branches.values()].map(venduBranche));
    return parts.length === 0
      ? null
      : {
          vendu: parts.reduce((s, a) => s + a.vendu, 0),
          ecart: parts.reduce((s, a) => s + a.ecart, 0),
        };
  };

  const lignes: LigneTableau[] = [];
  const base = (
    cle: string,
    niveau: LigneTableau['niveau'],
    parent: string | null,
    profondeur: number,
    libelle: string,
  ): LigneTableau => ({
    cle,
    niveau,
    parent,
    enfants: [],
    profondeur,
    libelle,
    secondaire: null,
    titre: null,
    ressource_id: null,
    projet_id: null,
    element_id: null,
    mois: [],
    mesure: null,
    export: [],
    nonRecalcule: false,
    ressource: null,
    projet: null,
    activite: null,
  });

  const toutes = [...paires.values()];
  const parProjet = (ps: Paire[]): Map<number, Paire[]> => {
    const m = new Map<number, Paire[]>();
    for (const p of ps) m.set(p.p, [...(m.get(p.p) ?? []), p]);
    return m;
  };
  const parActivite = (ps: Paire[]): Map<number, Paire[]> => {
    const m = new Map<number, Paire[]>();
    for (const p of ps) m.set(p.e, [...(m.get(p.e) ?? []), p]);
    return m;
  };
  const projetsTries = (ids: Iterable<number>): number[] =>
    [...ids].sort((x, y) => comparer(projets.get(x)!.code, projets.get(y)!.code) || x - y);
  const activitesTriees = (ids: Iterable<number>): number[] =>
    [...ids].sort((x, y) => {
      const a = activites.get(x)!;
      const b = activites.get(y)!;
      return comparerWbs(a.wbs, b.wbs) || x - y;
    });
  const ressourcesTriees = (ids: Iterable<number>): number[] =>
    [...ids].sort((x, y) => {
      const a = ressources.get(x)!;
      const b = ressources.get(y)!;
      return comparer(a.nom, b.nom) || x - y;
    });

  const cumulDe = (ps: Paire[]): Cumul => {
    const c = cumulVide(n);
    for (const p of ps) ajouter(c, p);
    return c;
  };

  const ligneProjet = (
    cle: string,
    parent: string | null,
    profondeur: number,
    id: number,
    ps: Paire[],
    texteSecondaire: boolean,
    exp: string[],
  ): LigneTableau => {
    const p = projets.get(id)!;
    const l = base(cle, 'projet', parent, profondeur, libelleProjet(id));
    const c = cumulDe(ps);
    const v = venduProjet(ps);
    l.secondaire = texteSecondaire ? p.otp_effectif : null;
    l.nonRecalcule = p.non_recalcule === true;
    l.titre = p.code;
    l.projet_id = id;
    poserMois(l, c, {});
    l.mesure = mesureDe(c, v ? unite(v.vendu) : null, v ? unite(v.ecart) : null);
    l.export = exp;
    l.projet = {
      code: p.code,
      otp: p.otp_effectif,
      chef: p.chef === null ? null : nomDans(p.chef, x),
      debut: p.debut_planifie,
      fin: p.fin_planifiee,
      clos: p.clos,
    };
    return l;
  };
  const ligneActivite = (
    cle: string,
    parent: string,
    profondeur: number,
    el: number,
    ps: Paire[],
    exp: string[],
  ): LigneTableau => {
    const a = activites.get(el)!;
    const l = base(cle, 'activite', parent, profondeur, libelleActivite(el));
    const c = cumulDe(ps);
    const v = venduActivite(el, ps);
    l.titre = projets.get(a.projet_id)?.code ?? null;
    l.projet_id = a.projet_id;
    l.element_id = el;
    poserMois(l, c, {});
    l.mesure = mesureDe(c, v ? unite(v.vendu) : null, v ? unite(v.ecart) : null);
    l.export = exp;
    l.activite = { wbs: a.wbs, otp: a.otp_effectif, debut: a.debut_planifie, fin: a.fin_planifiee };
    return l;
  };
  const ligneRessource = (
    cle: string,
    parent: string | null,
    profondeur: number,
    id: number,
    ps: Paire[],
    exp: string[],
    complete: boolean,
  ): LigneTableau => {
    const r = ressources.get(id)!;
    const l = base(cle, 'ressource', parent, profondeur, libelleRessource(r.nom, r.actif, x));
    const c = cumulDe(ps);
    const d = dispo.get(id) ?? Array.from({ length: n }, () => 0);
    const ecart = c.jours.map((j, i) => d[i]! - j);
    const sans = sansFige(id);
    l.ressource_id = id;
    poserMois(l, c, complete ? { ressource: { ecart, dispo: d, sans } } : {});
    l.mesure = mesureDe(c, null, null);
    l.export = exp;
    l.sansDisponible = sansFige(id);
    const t = tauxDuJour.get(id);
    l.ressource = {
      equipe: r.equipe_id === null ? null : (equipes.get(r.equipe_id) ?? null),
      taux:
        t && t.montant !== null && t.source !== null
          ? { montant: t.montant, source: t.source }
          : null,
      disponible: unite(d.reduce((s, v) => s + v, 0)),
      ecart: unite(ecart.reduce((s, v) => s + v, 0)),
    };
    return l;
  };

  // Index des lignes par clé (première ligne d'une clé, comme une recherche linéaire) : le parent se trouve en temps
  // constant (D-453 : la recherche linéaire coûtait l'essentiel de l'export du Pilotage sur un gros jeu).
  const parCle = new Map<string, LigneTableau>();
  const lier = (l: LigneTableau): LigneTableau => {
    lignes.push(l);
    if (!parCle.has(l.cle)) parCle.set(l.cle, l);
    const parent = l.parent === null ? undefined : parCle.get(l.parent);
    parent?.enfants.push(l.cle);
    return l;
  };

  let total: LigneTableau | null = null;
  /**
   * Ressource et son détail (« Par ressource », D-336 ; sous une équipe en « Par équipe », D-415) : ligne de ressource,
   * ligne « Disponible » (Charge seulement), projets, activités. `avant` : niveaux d'export qui précèdent (l'équipe).
   */
  const blocRessource = (
    rid: number,
    mes: Paire[],
    parent: string | null,
    profondeur: number,
    avant: string[],
  ): void => {
    const nomR = libelleRessource(ressources.get(rid)!.nom, ressources.get(rid)!.actif, x);
    const cr = parent === null ? `r:${rid}` : `${parent}/r:${rid}`;
    lier(ligneRessource(cr, parent, profondeur, rid, mes, [...avant, nomR, '', ''], true));
    if (!cout && !rr) {
      const d = dispo.get(rid) ?? Array.from({ length: n }, () => 0);
      const l = base(`d:${rid}`, 'disponible', parent, profondeur, x.t('Disponible'));
      l.ressource_id = rid;
      const sans = sansFige(rid);
      l.mois = d.map((v, k) => ({
        valeur: unite(v),
        texte: sans?.[k] === true ? VIDE : charge1(unite(v)),
        incomplet: false,
        titre: null,
        alerte: false,
      }));
      l.export = [...avant, nomR, x.t('Disponible'), ''];
      l.sansDisponible = sansFige(rid);
      lier(l);
    }
    const pp = parProjet(mes);
    for (const pid of projetsTries(pp.keys())) {
      const cp = `${cr}/p:${pid}`;
      const lp = pp.get(pid)!;
      lier(
        ligneProjet(cp, cr, profondeur + 1, pid, lp, false, [
          ...avant,
          nomR,
          exportProjet(pid),
          '',
        ]),
      );
      const pa = parActivite(lp);
      for (const el of activitesTriees(pa.keys())) {
        lier(
          ligneActivite(`${cp}/a:${el}`, cp, profondeur + 2, el, pa.get(el)!, [
            ...avant,
            nomR,
            exportProjet(pid),
            libelleActivite(el),
          ]),
        );
      }
    }
  };
  // Mode Coût : une ressource qui a une charge dans les mois affichés, mais aucune paire visible (toutes sur des projets
  // dont l'utilisateur ne voit pas les montants), n'a pas de ligne (§12.7 point 6, D-395, BKL-D20) : un 0,00 € se
  // lirait comme le coût de ces projets. Ressource sans charge : ligne gardée, comme avant. Mode Charge inchangé.
  const masquee = (rid: number, mes: Paire[]): boolean =>
    cout && mes.length === 0 && avecCharge.has(rid);

  if (regroupement === 'ressource') {
    for (const rid of ressourcesTriees(ressources.keys())) {
      const mes = toutes.filter((p) => p.r === rid);
      if (masquee(rid, mes)) continue;
      blocRessource(rid, mes, null, 0, []);
    }
  } else if (regroupement === 'equipe') {
    // « Par équipe » (D-415, §12.7 point 42) : équipe actuelle de chaque ressource ; « Sans équipe » en dernier ;
    // une équipe n'a de ligne que si au moins une de ses ressources en a une (sommes sur ces seules ressources).
    const groupes = new Map<number | null, number[]>();
    for (const rid of ressourcesTriees(ressources.keys())) {
      const mes = toutes.filter((p) => p.r === rid);
      if (masquee(rid, mes)) continue;
      const q = ressources.get(rid)!.equipe_id;
      groupes.set(q, [...(groupes.get(q) ?? []), rid]);
    }
    const nomEquipe = (q: number | null): string =>
      q === null ? x.t('Sans équipe') : (equipes.get(q) ?? x.t('Équipe {0}', q));
    const ordre = [...groupes.keys()]
      .filter((q): q is number => q !== null)
      .sort((x, y) => comparer(nomEquipe(x), nomEquipe(y)) || x - y);
    for (const q of [...ordre, ...(groupes.has(null) ? [null] : [])]) {
      const rids = groupes.get(q)!;
      const nomQ = nomEquipe(q);
      const cq = q === null ? 'q:aucune' : `q:${q}`;
      const ps = toutes.filter((p) => rids.includes(p.r));
      const c = cumulDe(ps);
      // Disponible et écart de l'équipe : sommes de ceux de ses ressources (un mois sans disponible figé chez l'une
      // d'elles est sans disponible pour l'équipe, D-360 ; jamais le cas en direct).
      const d = Array.from({ length: n }, (_, k) =>
        rids.reduce((s, r) => s + (dispo.get(r)?.[k] ?? 0), 0),
      );
      const ecart = c.jours.map((j, k) => d[k]! - j);
      const sansMembres = rids.map((r) => sansFige(r));
      const sans = sansMembres.every((x) => x === undefined)
        ? undefined
        : Array.from({ length: n }, (_, k) => sansMembres.some((x) => x?.[k] === true));
      const l = base(cq, 'equipe', null, 0, nomQ);
      poserMois(l, c, { ressource: { ecart, dispo: d, sans } });
      l.mesure = mesureDe(c, null, null);
      l.export = [nomQ, '', '', ''];
      l.sansDisponible = sans;
      l.ressource = {
        equipe: null,
        taux: null,
        disponible: unite(d.reduce((s, v) => s + v, 0)),
        ecart: unite(ecart.reduce((s, v) => s + v, 0)),
      };
      lier(l);
      if (!cout && !rr) {
        const ld = base(`d${cq}`, 'disponible', null, 0, x.t('Disponible'));
        ld.mois = d.map((v, k) => ({
          valeur: unite(v),
          texte: sans?.[k] === true ? VIDE : charge1(unite(v)),
          incomplet: false,
          titre: null,
          alerte: false,
        }));
        ld.export = [nomQ, x.t('Disponible'), '', ''];
        ld.sansDisponible = sans;
        lier(ld);
      }
      for (const rid of rids) {
        blocRessource(
          rid,
          ps.filter((p) => p.r === rid),
          cq,
          1,
          [nomQ],
        );
      }
    }
  } else {
    const pp = parProjet(toutes);
    for (const pid of projetsTries(pp.keys())) {
      const cp = `p:${pid}`;
      const lp = pp.get(pid)!;
      const nomP = exportProjet(pid);
      lier(ligneProjet(cp, null, 0, pid, lp, true, [nomP, '', '']));
      const pa = parActivite(lp);
      for (const el of activitesTriees(pa.keys())) {
        const ca = `${cp}/a:${el}`;
        const la = pa.get(el)!;
        lier(ligneActivite(ca, cp, 1, el, la, [nomP, libelleActivite(el), '']));
        for (const rid of ressourcesTriees(new Set(la.map((p) => p.r)))) {
          const nomR = libelleRessource(ressources.get(rid)!.nom, ressources.get(rid)!.actif, x);
          lier(
            ligneRessource(
              `${ca}/r:${rid}`,
              ca,
              2,
              rid,
              la.filter((p) => p.r === rid),
              [nomP, libelleActivite(el), nomR],
              false,
            ),
          );
        }
      }
    }
    // « Total » : somme des lignes de projet (chacune déjà sommée en entiers).
    const c = cumulVide(n);
    for (const p of toutes) ajouter(c, p);
    const t = base('total', 'total', null, 0, x.t('Total'));
    poserMois(t, c, {});
    t.mesure = mesureDe(c, null, null);
    t.export = [x.t('Total'), '', ''];
    total = t;
  }

  return {
    mois: charge.mois,
    affichage,
    regroupement,
    lignes,
    total,
    ...(e.monnaie === undefined ? {} : { monnaie: e.monnaie }),
    ...(e.textes === undefined ? {} : { textes: e.textes }),
  };
}

/** Lignes visibles : une ligne racine, ou dont tous les ancêtres sont dépliés ; « Disponible » toujours visible. */
export function lignesVisibles(t: Tableau, deplies: ReadonlySet<string>): LigneTableau[] {
  const parCle = new Map(t.lignes.map((l) => [l.cle, l]));
  const visible = (l: LigneTableau): boolean => {
    if (l.parent === null) return true;
    const p = parCle.get(l.parent);
    return deplies.has(l.parent) && p !== undefined && visible(p);
  };
  return t.lignes.filter(visible);
}

/** Clés des lignes qui se déplient : « Tout déplier » les ouvre toutes (tous les niveaux). */
export function clesDepliables(t: Tableau): string[] {
  return t.lignes.filter((l) => l.enfants.length > 0).map((l) => l.cle);
}

// ---------------------------------------------------------------------------------------------------------------
// Colonnes (point 8).

export interface ColonneDef {
  id: string;
  libelle: string;
  /** Libellé du menu et de l'en-tête de l'écran : les libellés répétés portent leur niveau. */
  libelleMenu: string;
  niveau: 'ressource' | 'projet' | 'activite' | 'mesure';
  /** Colonne en euros : mode Coût seulement. */
  euros: boolean;
  /** Charge vendue : à qui voit les finances seulement. */
  financier: boolean;
  /** Gabarit des colonnes dont le libellé suit un libellé renommable (D-400) : `{realise}`, `{reste}`, `{code_imputation}`, `{terminaison}`. */
  gabarit?: string;
}

const def = (
  id: string,
  libelle: string,
  niveau: ColonneDef['niveau'],
  options: { euros?: boolean; financier?: boolean; menu?: string; gabarit?: string } = {},
): ColonneDef => ({
  id,
  libelle,
  libelleMenu: options.menu ?? libelle,
  niveau,
  euros: options.euros === true,
  financier: options.financier === true,
  ...(options.gabarit === undefined ? {} : { gabarit: options.gabarit }),
});

export const CATALOGUE: ColonneDef[] = [
  def('ressource.equipe', 'Équipe', 'ressource'),
  def('ressource.taux', 'Taux du jour', 'ressource', { euros: true }),
  def('ressource.disponible', 'Disponible (12 mois)', 'ressource'),
  def('ressource.ecart', 'Écart (12 mois)', 'ressource'),
  def('projet.code', 'Code', 'projet'),
  def('projet.otp', "Code d'imputation", 'projet', { gabarit: '{code_imputation}' }),
  def('projet.chef', 'Chef de projet', 'projet'),
  def('projet.debut', 'Début planifié', 'projet', { menu: 'Début planifié (projet)' }),
  def('projet.fin', 'Fin planifiée', 'projet', { menu: 'Fin planifiée (projet)' }),
  def('projet.clos', 'Clos', 'projet'),
  def('activite.wbs', 'WBS', 'activite'),
  def('activite.otp', "Code d'imputation effectif", 'activite', {
    gabarit: '{code_imputation} effectif',
  }),
  def('activite.debut', 'Début planifié', 'activite', { menu: 'Début planifié (activité)' }),
  def('activite.fin', 'Fin planifiée', 'activite', { menu: 'Fin planifiée (activité)' }),
  def('mesure.total', 'Total de la période', 'mesure'),
  def('mesure.realise', 'Réalisé à date', 'mesure', { gabarit: '{realise} à date' }),
  def('mesure.reste', 'Reste à faire', 'mesure', { gabarit: '{reste} à faire' }),
  def('mesure.terminaison', 'Terminaison', 'mesure', { gabarit: '{terminaison}' }),
  def('mesure.vendu', 'Vendu (j)', 'mesure', { financier: true }),
  def('mesure.ecart_terminaison', 'Écart à terminaison (j)', 'mesure', {
    financier: true,
    gabarit: 'Écart à {terminaison_milieu} (j)',
  }),
];

const PAR_ID = new Map(CATALOGUE.map((c) => [c.id, c]));

/** Colonnes proposées : en euros en mode Coût seulement, charge vendue à qui voit les finances seulement. */
export function colonnesProposees(
  affichage: Affichage,
  finances: boolean,
  libelles: Libelles = LIBELLES_DEFAUT,
  textes: Textes = TEXTES_FR,
): ColonneDef[] {
  return catalogueAvec(libelles, textes).filter(
    (c) => (affichage === 'cout' || !c.euros) && (finances || !c.financier),
  );
}

/** Libellé d'une colonne : dérivé des libellés renommables (D-400), dans la langue des textes (D-472). */
function libelleDe(c: ColonneDef, libelles: Libelles, textes: Textes): string {
  if (c.gabarit === undefined) return textes.t(c.libelle as CleServeur);
  // Libellé laissé à son défaut : la phrase entière est traduite (« Effective charge code »).
  const cle = /\{([a-z_]+?)(?:_milieu)?\}/.exec(c.gabarit)![1] as CleLibelle;
  return libelles[cle] === textes.t(LIBELLES_DEFAUT[cle] as CleServeur)
    ? textes.t(c.libelle as CleServeur)
    : libelleDerive(textes.t(c.gabarit as CleServeur), libelles);
}

/**
 * Catalogue dont les libellés dérivés suivent les libellés renommables (D-400), déjà dans la langue des textes (D-472) ;
 * en français, les autres colonnes sont inchangées.
 */
export function catalogueAvec(libelles: Libelles, textes: Textes = TEXTES_FR): ColonneDef[] {
  if (libelles === LIBELLES_DEFAUT && textes.langue === 'fr') return CATALOGUE;
  return CATALOGUE.map((c) => {
    const libelle = libelleDe(c, libelles, textes);
    const libelleMenu = c.gabarit === undefined ? textes.t(c.libelleMenu as CleServeur) : libelle;
    return { ...c, libelle, libelleMenu };
  });
}

/** Défaut par regroupement (point 8) : affichage d'aujourd'hui. */
export const COLONNES_DEFAUT: Record<Regroupement, string[]> = {
  ressource: [],
  projet: ['mesure.total'],
  equipe: [],
};

/** Liste ordonnée d'identifiants : tout ce qui n'est pas un identifiant connu, et les doublons, est ignoré. */
export function normaliserColonnes(brut: unknown): string[] {
  if (!Array.isArray(brut)) return [];
  const vus = new Set<string>();
  for (const id of brut) if (typeof id === 'string' && PAR_ID.has(id)) vus.add(id);
  return [...vus];
}

/** Coche ou décoche une colonne : ajout en fin, ou retrait. */
export function basculerColonne(choix: string[], id: string): string[] {
  if (!PAR_ID.has(id)) return choix;
  return choix.includes(id) ? choix.filter((c) => c !== id) : [...choix, id];
}

export function peutDeplacer(choix: string[], id: string, sens: -1 | 1): boolean {
  const i = choix.indexOf(id);
  return i >= 0 && i + sens >= 0 && i + sens < choix.length;
}

export function deplacerColonne(choix: string[], id: string, sens: -1 | 1): string[] {
  if (!peutDeplacer(choix, id, sens)) return choix;
  const i = choix.indexOf(id);
  const suite = [...choix];
  [suite[i], suite[i + sens]] = [suite[i + sens]!, suite[i]!];
  return suite;
}

/** Colonnes d'un export (`colonnes` de la requête) : connues, sans doublon, ni euros hors Coût, ni vendu hors Coût. */
export function colonnesExportValides(ids: string[], affichage: Affichage): boolean {
  const vus = new Set<string>();
  for (const id of ids) {
    const c = PAR_ID.get(id);
    if (!c || vus.has(id)) return false;
    vus.add(id);
    if (affichage !== 'cout' && (c.euros || c.financier)) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// Cellules de colonne et lignes d'export.

export interface CelluleColonne {
  texte: string;
  alerte: boolean;
  /** Marque « incomplet » (taux manquant) : colonnes en euros du mode Coût. */
  incomplet: boolean;
  /** Valeur du fichier (une par colonne, D-402) ; null : champ vide. */
  csv: Champ[];
}

const sansObjet = (): CelluleColonne => ({
  texte: VIDE,
  alerte: false,
  incomplet: false,
  csv: [null],
});
const texteSeul = (v: string | null): CelluleColonne =>
  v === null ? sansObjet() : { texte: v, alerte: false, incomplet: false, csv: [v] };

export function celluleColonne(t: Tableau, l: LigneTableau, id: string): CelluleColonne {
  const cout = t.affichage === 'cout';
  const x = t.textes ?? TEXTES_FR;
  const jours = (v: number): string => formaterJours(v, x.langue);
  const montant = (v: number): string => formaterMontant(v, t.monnaie, x.langue);
  const f = (v: number): string => (cout ? montant(v) : jours(v));
  const date = (v: string | null): CelluleColonne => texteSeul(v === null ? null : formaterDate(v));
  const m = l.mesure;
  switch (id) {
    case 'ressource.equipe':
      return l.ressource ? texteSeul(l.ressource.equipe) : sansObjet();
    case 'ressource.taux': {
      const taux = l.ressource?.taux;
      if (!cout || !taux) return sansObjet();
      return {
        texte: x.t(
          taux.source === 'propre' ? '{0} (propre)' : '{0} (équipe)',
          montant(taux.montant),
        ),
        alerte: false,
        incomplet: false,
        csv: [taux.montant],
      };
    }
    case 'ressource.disponible':
      return l.ressource && t.regroupement !== 'projet' && !l.sansDisponible?.some(Boolean)
        ? {
            texte: jours(l.ressource.disponible),
            alerte: false,
            incomplet: false,
            csv: [l.ressource.disponible],
          }
        : sansObjet();
    case 'ressource.ecart':
      return l.ressource && t.regroupement !== 'projet' && !l.sansDisponible?.some(Boolean)
        ? {
            texte: jours(l.ressource.ecart),
            alerte: l.ressource.ecart < 0,
            incomplet: false,
            csv: [l.ressource.ecart],
          }
        : sansObjet();
    case 'projet.code':
      return texteSeul(l.projet?.code ?? null);
    case 'projet.otp':
      return texteSeul(l.projet?.otp ?? null);
    case 'projet.chef':
      return texteSeul(l.projet?.chef ?? null);
    case 'projet.debut':
      return date(l.projet?.debut ?? null);
    case 'projet.fin':
      return date(l.projet?.fin ?? null);
    case 'projet.clos':
      return l.projet
        ? {
            texte: l.projet.clos ? x.t('Oui') : '',
            alerte: false,
            incomplet: false,
            csv: [l.projet.clos ? x.t('oui') : ''],
          }
        : sansObjet();
    case 'activite.wbs':
      return texteSeul(l.activite?.wbs ?? null);
    case 'activite.otp':
      return texteSeul(l.activite?.otp ?? null);
    case 'activite.debut':
      return date(l.activite?.debut ?? null);
    case 'activite.fin':
      return date(l.activite?.fin ?? null);
    case 'mesure.total':
      return m
        ? { texte: f(m.total), alerte: false, incomplet: cout && m.incomplet, csv: [m.total] }
        : sansObjet();
    case 'mesure.realise':
      return m
        ? {
            texte: f(m.realise),
            alerte: false,
            incomplet: cout && m.incomplet,
            csv: [m.realise],
          }
        : sansObjet();
    case 'mesure.reste':
      return m
        ? { texte: f(m.reste), alerte: false, incomplet: cout && m.incomplet, csv: [m.reste] }
        : sansObjet();
    case 'mesure.terminaison':
      return m
        ? {
            texte: f(m.terminaison),
            alerte: false,
            incomplet: cout && m.incomplet,
            csv: [m.terminaison],
          }
        : sansObjet();
    case 'mesure.vendu': {
      const v =
        t.regroupement === 'projet' && (l.niveau === 'projet' || l.niveau === 'activite')
          ? m?.vendu
          : null;
      return v === null || v === undefined
        ? sansObjet()
        : { texte: jours(v), alerte: false, incomplet: false, csv: [v] };
    }
    case 'mesure.ecart_terminaison': {
      const v =
        t.regroupement === 'projet' && (l.niveau === 'projet' || l.niveau === 'activite')
          ? m?.ecart_terminaison
          : null;
      return v === null || v === undefined
        ? sansObjet()
        : { texte: jours(v), alerte: v < 0, incomplet: false, csv: [v] };
    }
    default:
      return sansObjet();
  }
}

/**
 * Libellé d'une colonne pour une période de `n` mois (§12.7 point 34) : « Disponible (N mois) » et « Écart (N mois) » ;
 * les autres libellés ne changent pas.
 */
export function libelleColonne(
  id: string,
  n = 12,
  libelles: Libelles = LIBELLES_DEFAUT,
  textes: Textes = TEXTES_FR,
): string {
  if (id === 'ressource.disponible') return textes.t('Disponible ({0} mois)', n);
  if (id === 'ressource.ecart') return textes.t('Écart ({0} mois)', n);
  const c = PAR_ID.get(id);
  return c ? libelleDe(c, libelles, textes) : id;
}

/** En-têtes du fichier pour une colonne : un seul, le non validé n'étant plus exporté dans ce tableau (D-402). */
export const entetesColonne = (
  id: string,
  n = 12,
  libelles: Libelles = LIBELLES_DEFAUT,
  textes: Textes = TEXTES_FR,
): string[] => [libelleColonne(id, n, libelles, textes)];

/**
 * En-têtes et lignes du fichier : une ligne par ligne du tableau tout déplié, dans l'ordre de l'écran, dans la langue du
 * tableau (`libelles` déjà dans cette langue).
 */
export function lignesExport(
  t: Tableau,
  colonnes: string[],
  libelles: Libelles = LIBELLES_DEFAUT,
): { entetes: string[]; lignes: Champ[][] } {
  const x = t.textes ?? TEXTES_FR;
  const niveaux: CleServeur[] =
    t.regroupement === 'ressource'
      ? ['Ressource', 'Projet', 'Activité']
      : t.regroupement === 'equipe'
        ? ['Équipe', 'Ressource', 'Projet', 'Activité']
        : ['Projet', 'Activité', 'Ressource'];
  const rr = t.affichage === 'realise-reste';
  const entetes = [
    ...niveaux.map((cle) => x.t(cle)),
    ...colonnes.flatMap((id) => entetesColonne(id, t.mois.length, libelles, x)),
    // « Réalisé / Reste » : deux colonnes par mois, « AAAA/MM Réalisé » puis « AAAA/MM Reste » (§12.7 point 41 e).
    ...(rr
      ? t.mois.flatMap((m) => [
          `${formaterMois(m)} ${libelles.realise}`,
          `${formaterMois(m)} ${libelles.reste}`,
        ])
      : t.mois.map(formaterMois)),
  ];
  const ligneDe = (l: LigneTableau, valeurs: Champ[]): Champ[] => [
    ...l.export,
    ...colonnes.flatMap((id) => celluleColonne(t, l, id).csv),
    ...valeurs,
  ];
  const lignes: Champ[][] = [];
  t.lignes.forEach((l, i) => {
    lignes.push(
      ligneDe(
        l,
        rr
          ? l.mois.flatMap((m, k) => [m.valeur, l.moisReste?.[k]?.valeur ?? 0])
          : l.mois.map((m, k) =>
              l.niveau === 'disponible' && l.sansDisponible?.[k] === true ? null : m.valeur,
            ),
      ),
    );
    if (l.niveau !== 'disponible') return;
    // D-340 : export seulement (l'écran n'affiche pas cette ligne) : « Écart » = disponible − charge de la ressource.
    const charge = t.lignes[i - 1]!.mois;
    // Le marqueur « Disponible » suit le dernier niveau nommé (deuxième champ, ou troisième sous une équipe, D-415).
    const k = l.export.lastIndexOf(x.t('Disponible'));
    const ecart: LigneTableau = {
      ...l,
      export: l.export.map((v, i) => (i === k ? x.t('Écart') : v)),
    };
    lignes.push(
      ligneDe(
        ecart,
        l.mois.map((m, k) =>
          l.sansDisponible?.[k] === true
            ? null
            : Math.round((m.valeur - charge[k]!.valeur) * 100) / 100,
        ),
      ),
    );
  });
  return { entetes, lignes };
}

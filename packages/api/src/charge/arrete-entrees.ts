/**
 * Lecture d'un arrêté et sa conversion en entrées du tableau de Pilotage (SPEC §12.7 points 9, 12 et 13, D-341).
 * Module PUR et SANS DÉPENDANCE (comme `tableau.ts`) : importé par l'API (export du tableau de l'arrêté) et par le
 * front (onglet « Arrêtés »). Aucun accès base, réseau, horloge ni DOM.
 */
import type { EntreeCharge, EntreeCouts, VenteBranche } from './tableau.js';

export interface ResumeArrete {
  id: number;
  nom: string;
  /** AAAA-MM-JJ */
  date_arrete: string;
  /** Date et heure du serveur, ISO 8601. */
  cree_le: string;
  auteur: { id: number; nom: string };
}

/** Réponse de `GET /api/arretes/:id` (point 12), clés exactes. */
export interface LectureArrete {
  arrete: ResumeArrete;
  /** Monnaie du bilan (D-376), clé de premier niveau ; absente : EUR. */
  monnaie?: string;
  mois: string[];
  ressources: {
    ressource_id: number;
    nom: string;
    actif: boolean;
    equipe_id: number | null;
    equipe_nom: string | null;
    taux: number | null;
    taux_source: 'propre' | 'equipe' | null;
  }[];
  projets: {
    projet_id: number;
    parent_id: number | null;
    code: string;
    nom: string;
    otp_effectif: string | null;
    chef: string | null;
    debut_planifie: string | null;
    fin_planifiee: string | null;
    clos: boolean;
    non_recalcule: boolean;
  }[];
  activites: {
    element_id: number;
    projet_id: number;
    wbs: string;
    nom: string;
    otp_effectif: string | null;
    debut_planifie: string | null;
    fin_planifiee: string | null;
    charge_vendue: number | null;
    /** Vente de la branche d'une activité vendue et détaillée (D-523) ; absente sinon. */
    vente_branche?: VenteBranche | undefined;
  }[];
  disponibles: { ressource_id: number; mois: string; disponible: number }[];
  lignes: {
    ressource_id: number;
    projet_id: number;
    element_id: number;
    mois: string;
    realise: number;
    realise_non_valide: number;
    reste: number;
    charge: number;
    realise_cout: number;
    realise_non_valide_cout: number;
    reste_cout: number;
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
    realise_cout: number;
    realise_non_valide_cout: number;
    reste_cout: number;
    terminaison_cout: number;
    taux_manquant: boolean;
  }[];
}

/**
 * Entrées du tableau : réalisé → `reel`, reste → `planifie` (la charge du mois est leur somme, point 1) ; `mois_jours`
 * porte la même séparation pour le mode « Réalisé / Reste » (D-399) ; date de
 * lecture = date d'arrêté ; taux du jour = taux résolu à la date d'arrêté ; montants en euros.
 */
export function entreesDepuisArrete(l: LectureArrete): {
  charge: EntreeCharge;
  couts: EntreeCouts;
} {
  const charge: EntreeCharge = {
    mois: l.mois,
    date_lecture: l.arrete.date_arrete,
    ressources: l.ressources.map((r) => ({
      ressource_id: r.ressource_id,
      nom: r.nom,
      actif: r.actif,
      equipe_id: r.equipe_id,
    })),
    projets: l.projets,
    activites: l.activites,
    disponibles: l.disponibles,
    lignes: l.lignes.map((x) => ({
      ressource_id: x.ressource_id,
      projet_id: x.projet_id,
      element_id: x.element_id,
      mois: x.mois,
      planifie: x.reste,
      reel: x.realise,
    })),
    mesures: l.mesures.map((m) => ({
      ressource_id: m.ressource_id,
      projet_id: m.projet_id,
      element_id: m.element_id,
      realise: m.realise,
      realise_non_valide: m.realise_non_valide,
      reste: m.reste,
      terminaison: m.terminaison,
    })),
    // Mode « Réalisé / Reste » (§12.7 point 41 d) : `realise` et `reste` figés des lignes, jamais recalculés.
    mois_jours: l.lignes.map((x) => ({
      ressource_id: x.ressource_id,
      projet_id: x.projet_id,
      element_id: x.element_id,
      mois: x.mois,
      realise: x.realise,
      reste: x.reste,
    })),
  };
  const couts: EntreeCouts = {
    lignes: l.lignes.map((x) => ({
      ressource_id: x.ressource_id,
      projet_id: x.projet_id,
      element_id: x.element_id,
      mois: x.mois,
      realise: x.realise_cout,
      realise_non_valide: x.realise_non_valide_cout,
      reste: x.reste_cout,
      cout: x.cout,
      taux_manquant: x.taux_manquant,
    })),
    mesures: l.mesures.map((m) => ({
      ressource_id: m.ressource_id,
      projet_id: m.projet_id,
      element_id: m.element_id,
      realise: m.realise_cout,
      realise_non_valide: m.realise_non_valide_cout,
      reste: m.reste_cout,
      terminaison: m.terminaison_cout,
      taux_manquant: m.taux_manquant,
    })),
    taux_du_jour: l.ressources.map((r) => ({
      ressource_id: r.ressource_id,
      montant: r.taux,
      source: r.taux_source,
    })),
  };
  return { charge, couts };
}

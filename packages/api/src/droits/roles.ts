/*
 * Rôles en liste blanche (D-432, SPEC §2 « Rôles en liste blanche (droits-liste-blanche, D-432) ») : chaque contrôle
 * de rôle nomme les rôles permis. Un rôle qu'aucun contrôle ne nomme a au plus les droits du rôle ressource.
 * Garde-fou : `packages/api/test/droits-liste-blanche.test.ts` (RLB-1) ; seul ce module compare un rôle à `ressource`.
 */

/** Rôles qui lisent des projets (D-265, D-433) : administrateur, chef de projet, leader métier, contrôleur de gestion. */
const LECTEURS_DE_PROJETS: readonly string[] = [
  'administrateur',
  'chef_de_projet',
  'leader_metier',
  'controleur_gestion', // D-433 : lecture seule
];

/** Rôles qui créent des projets, lancent le calcul et exportent les imputations (D-433) ; pas le contrôleur. */
const MODIFICATEURS_DE_PROJETS: readonly string[] = [
  'administrateur',
  'chef_de_projet',
  'leader_metier',
];

/**
 * Vrai si le rôle lit des projets, et avec eux le calcul, les vues de charge, le planning d'une ressource, les
 * priorités, les modèles de vue et les absences d'autrui en lecture. Faux pour le rôle ressource et
 * pour tout rôle non nommé.
 */
export function litProjets(role: string): boolean {
  return LECTEURS_DE_PROJETS.includes(role);
}

/** Vrai si le rôle crée des projets, lance le calcul et exporte les imputations ; faux pour le contrôleur (D-433 point 4). */
export function modifieProjets(role: string): boolean {
  return MODIFICATEURS_DE_PROJETS.includes(role);
}

/**
 * Vrai si le rôle lit des taux individuels (taux du jour, taux figés d'un arrêté) là où il voit les montants :
 * administrateur et chef de projet ; jamais le contrôleur de gestion, qui ne voit que des montants agrégés
 * (D-433 point 5, SEC-144).
 */
export function voitTaux(role: string): boolean {
  return role === 'administrateur' || role === 'chef_de_projet';
}

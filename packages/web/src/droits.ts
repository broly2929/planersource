import { useAuth } from './auth';

/*
 * Rôles en liste blanche (D-432, SPEC §2 « Rôles en liste blanche (droits-liste-blanche, D-432) ») : chaque contrôle
 * de rôle des écrans nomme les rôles permis ; seul ce module compare un rôle à `ressource` (garde-fou RLB-2).
 */

/**
 * Rôles qui lisent des projets (D-265) : administrateur, chef de projet, leader métier, contrôleur de gestion (D-434) ;
 * faux sinon, rôle absent compris.
 */
export function litProjets(role: string | null | undefined): boolean {
  return (
    role === 'administrateur' ||
    role === 'chef_de_projet' ||
    role === 'leader_metier' ||
    role === 'controleur_gestion'
  );
}

/**
 * Menu réduit du contrôleur de gestion (D-434, SPEC §2 « Rôle contrôleur de gestion, écrans », points 1 et 2) :
 * Accueil et Pilotage seulement, fiche d'un projet en lecture.
 */
export function menuControleur(role: string | null | undefined): boolean {
  return role === 'controleur_gestion';
}

/**
 * Montants d'un projet à l'écran (D-434 point 3) : administrateur et chef de projet là où ils écrivent ; contrôleur
 * de gestion partout (D-513) ; jamais pour un autre rôle.
 */
export function montantsProjet(role: string | null | undefined, peutEcrire: boolean): boolean {
  return menuControleur(role) || (peutEcrire && voitMontants(role));
}

/** `menuControleur` pour l'utilisateur connecté. */
export function useMenuControleur(): boolean {
  const { etat } = useAuth();
  return etat.statut === 'connecte' && menuControleur(etat.user.role);
}

/**
 * Rôles qui voient les montants (vente, marge, coûts, taux) d'un projet où ils écrivent (`voit_finances`, D-265 (3),
 * D-395) : administrateur et chef de projet ; ni le leader métier, ni le rôle ressource, ni un rôle non nommé.
 */
export function voitMontants(role: string | null | undefined): boolean {
  return role === 'administrateur' || role === 'chef_de_projet';
}

/** `voitMontants` pour l'utilisateur connecté ; à combiner avec `peut_ecrire` du projet. */
export function useVoitMontants(): boolean {
  const { etat } = useAuth();
  return etat.statut === 'connecte' && voitMontants(etat.user.role);
}

/** `montantsProjet` pour l'utilisateur connecté. */
export function useMontantsProjet(peutEcrire: boolean): boolean {
  const { etat } = useAuth();
  return etat.statut === 'connecte' && montantsProjet(etat.user.role, peutEcrire);
}

/** Identifiant de l'utilisateur connecté, sauf l'administrateur (D-274 : l'administrateur agit sur sa propre feuille et son propre taux). */
export function useIdNonAdmin(): number | null {
  const { etat } = useAuth();
  return etat.statut === 'connecte' && etat.user.role !== 'administrateur'
    ? Number(etat.user.id)
    : null;
}

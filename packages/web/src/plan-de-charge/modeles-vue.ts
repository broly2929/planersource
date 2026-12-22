// Modèles de vue du Pilotage (SPEC §12.7 points 22 et 23, D-355) : application d'un modèle, neutralisations, contenu
// courant enregistré, état « (modifiée) » et textes des refus. Fonctions pures, aucune dépendance au DOM.
import { t } from '../langue';
import { ApiError } from '../api';
import type { Affichage, Regroupement } from '../../../api/src/charge/tableau';
import type { FiltreEquipe } from './logique';

/** Objet modèle de l'API (`GET /api/modeles-vue`, point 21 : `equipe` nombre, `'aucune'` ou null). */
export interface ModeleVue {
  id: number;
  nom: string;
  affichage: Affichage;
  regroupement: Regroupement;
  colonnes: string[];
  equipe: number | 'aucune' | null;
  /** Période gardée (§12.7 point 48, D-416) : `exercice`, ou null ; absente des réponses d'avant le lot. */
  periode?: 'exercice' | null;
  cree_le: string;
  modifie_le: string;
}

/** Ce qu'un modèle règle : affichage, regroupement, équipe de l'adresse, colonnes gardées pour ce regroupement. */
export interface ContenuVue {
  affichage: Affichage;
  regroupement: Regroupement;
  equipe: FiltreEquipe;
  colonnes: string[];
  /** « Exercice » (point 48) ; absente : aucune période gardée (la période affichée reste inchangée). */
  periode?: 'exercice';
}

/** Corps d'écriture (`POST`, `PATCH` forme contenu) ; `equipe` absente : « Toutes ». */
export interface CorpsContenu {
  affichage: Affichage;
  regroupement: Regroupement;
  colonnes: string[];
  equipe?: number | 'aucune';
  periode?: 'exercice';
}

/**
 * Contenu effectif d'un modèle choisi (point 22), neutralisations comprises, sans erreur : Coût sans droit → Charge ;
 * équipe absente de la liste « Équipe » → Toutes ; colonnes gardées telles qu'enregistrées (une colonne non proposée
 * ou inconnue n'est pas retirée, l'écran ne l'affiche pas).
 */
export function appliquerModele(
  modele: ModeleVue,
  contexte: { peutCout: boolean; equipes: readonly number[] },
): ContenuVue {
  const equipe: FiltreEquipe =
    modele.equipe === null
      ? 'toutes'
      : modele.equipe === 'aucune'
        ? 'aucune'
        : contexte.equipes.includes(modele.equipe)
          ? modele.equipe
          : 'toutes';
  return {
    affichage: modele.affichage === 'cout' && !contexte.peutCout ? 'charge' : modele.affichage,
    regroupement: modele.regroupement,
    equipe,
    colonnes: [...modele.colonnes],
    ...(modele.periode === 'exercice' ? { periode: 'exercice' as const } : {}),
  };
}

/** Contenu courant à enregistrer (point 23) : « Toutes » → clé `equipe` absente. */
export function contenuCourant(c: ContenuVue): CorpsContenu {
  return {
    affichage: c.affichage,
    regroupement: c.regroupement,
    colonnes: [...c.colonnes],
    ...(c.equipe === 'toutes' ? {} : { equipe: c.equipe }),
    ...(c.periode === 'exercice' ? { periode: 'exercice' as const } : {}),
  };
}

/**
 * État « (modifiée) » : le contenu courant diffère de la référence (le contenu appliqué, ou enregistré en dernier).
 * Le mois de départ n'en fait pas partie ; une neutralisation est dans la référence, elle ne compte pas.
 */
export function estModifiee(reference: ContenuVue, courant: ContenuVue): boolean {
  return (
    reference.affichage !== courant.affichage ||
    reference.regroupement !== courant.regroupement ||
    reference.equipe !== courant.equipe ||
    reference.colonnes.length !== courant.colonnes.length ||
    reference.colonnes.some((id, i) => id !== courant.colonnes[i])
  );
}

/** Message exact du refus d'une écriture ou d'une suppression de modèle (point 23). */
export function texteRefusVue(err: unknown, geste: 'ecriture' | 'suppression'): string {
  if (err instanceof ApiError) {
    if (err.code === 'nom_existant') return t('Vous avez déjà une vue de ce nom.');
    if (err.code === 'plafond_atteint') {
      return t(
        'Vous avez atteint le plafond de 50 vues : supprimez-en une pour en enregistrer une autre.',
      );
    }
    if (err.status === 404) return t("Cette vue n'existe plus.");
  }
  return geste === 'suppression'
    ? t('Impossible de supprimer la vue.')
    : t("Impossible d'enregistrer la vue.");
}

import { t } from '../../langue';
// Aide des onglets du Pilotage (SPEC §12.7 point 17, D-352) : textes et état d'ouverture, fonctions pures.

export type OngletAide = 'charge' | 'arretes' | 'ecarts' | 'occupation' | 'sur-mesure';

export const TEXTES_AIDE: Record<OngletAide, { titre: string; texte: string }> = {
  charge: {
    titre: t('Plan de charge'),
    texte: t(
      'Charge ou coût de chaque ressource et de chaque projet sur la période choisie, 12 mois par défaut, recalculés à chaque lecture. Le leader métier voit la charge seulement, sans montants. Pour des chiffres figés à une date, voir Bilan à date.',
    ),
  },
  arretes: {
    titre: t('Bilan à date'),
    texte: t(
      "Reporting de tous vos projets, avec des chiffres figés à une date : un bilan enregistré ne change plus, même si le planning ou les imputations évoluent. Administrateur et chef de projet ; seul l'administrateur supprime un bilan. Pour suivre un projet face à sa référence, voir Analyse des écarts.",
    ),
  },
  ecarts: {
    titre: t('Analyse des écarts'),
    texte: t(
      'Un projet étudié dans le temps : sa charge et ses dates actuelles comparées à une version de référence enregistrée. Enregistrer une référence demande le droit de modifier le projet. Pour des chiffres de tous vos projets à une date, voir Bilan à date.',
    ),
  },
  occupation: {
    titre: t('Occupation'),
    texte: t(
      'Part du temps disponible déjà prise, par mois, pour chaque équipe et chaque personne : charge réalisée et planifiée, divisée par le disponible du Plan de charge. Une personne sans activité est disponible dans le mois, sans aucune charge.',
    ),
  },
  'sur-mesure': {
    titre: t('Sur mesure'),
    texte: t(
      'Composez votre tableau : les lignes et leur ordre, la charge imputée ou restante, et le découpage en colonnes. Partez d’un exemple, puis enregistrez votre vue pour la retrouver. Tout est en jours, sans montants ni noms de personnes.',
    ),
  },
};

/** `ouvert` : l'onglet dont l'encadré est ouvert (un seul à la fois) ; `focusBouton` : rendre le focus au bouton (Échap). */
export type EtatAide = { ouvert: OngletAide | null; focusBouton: boolean };

export const ETAT_AIDE_FERME: EtatAide = { ouvert: null, focusBouton: false };

export type EvenementAide =
  | { type: 'basculer'; onglet: OngletAide }
  | { type: 'echap' }
  | { type: 'dehors' }
  | { type: 'changement-onglet' };

export function reduireAide(etat: EtatAide, evenement: EvenementAide): EtatAide {
  if (evenement.type === 'basculer') {
    return {
      ouvert: etat.ouvert === evenement.onglet ? null : evenement.onglet,
      focusBouton: false,
    };
  }
  if (etat.ouvert === null) return etat;
  return { ouvert: null, focusBouton: evenement.type === 'echap' };
}

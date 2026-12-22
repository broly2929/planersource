import { t } from './langue';
/** Aides sous les champs « Taux (%) » (D-220, SPEC §6 « Charge lisible » 3), partagées par tous les dialogues. */
export const AIDE_TAUX_ASSIGNATION = t(
  'Plafond par jour sur cette activité : taux × capacité de la ressource.',
);
export const AIDE_TAUX_AFFECTATION = t(
  'Plafond par semaine sur ce projet : taux × capacité × jours ouvrés.',
);

/** Aides des dialogues de taux journaliers (D-260, SPEC §12.6 point 12). */
export const AIDE_TAUX_RESSOURCE = t(
  "Facultatif. Sert au calcul des coûts. Sans taux propre à une date, le taux de son équipe s'applique.",
);
export const AIDE_TAUX_EQUIPE = t(
  "Facultatif. S'applique aux membres ressources sans taux propre à la date.",
);

import { t } from './langue';
/** Table unique des libellés et aides des modes de planification (D-123 (5), SPEC §6 Affichage 17). */
export interface ModePlanification {
  code: string;
  libelle: string;
  aide: string;
}

export const MODES_PLANIFICATION: readonly ModePlanification[] = [
  {
    code: 'ASAP',
    libelle: t('Dès que possible'),
    aide: t('Démarre au plus tôt, selon les dépendances et la disponibilité des ressources.'),
  },
  {
    code: 'START',
    libelle: t('Pas avant une date'),
    aide: t('Démarre au plus tôt à partir de la date de début saisie, jamais avant.'),
  },
  {
    code: 'STARR',
    libelle: t('Démarrage imposé'),
    aide: t(
      "Démarre à la date de début saisie, en priorité sur les autres activités ; signalée « Début non respecté » si c'est impossible.",
    ),
  },
  {
    code: 'ALAP',
    libelle: t('Fin visée'),
    aide: t(
      'Planifiée à rebours pour finir à la date de fin saisie ; si elle ne tient pas, dès que possible.',
    ),
  },
  {
    code: 'FDUR',
    libelle: t('Durée fixe'),
    aide: t(
      'Dure le nombre de jours saisi, selon la disponibilité ; ce qui ne tient pas passe après, avec « Retard ».',
    ),
  },
  {
    code: 'DDUR',
    libelle: t('Durée imposée'),
    aide: t(
      'Dure exactement le nombre de jours saisi, même au-delà de la disponibilité (« Surcharge »).',
    ),
  },
  {
    code: 'REGUL',
    libelle: t('Régulier entre deux dates'),
    aide: t(
      'Charge répartie également sur chaque jour ouvré entre les dates de début et de fin saisies.',
    ),
  },
  {
    code: 'ETAL',
    libelle: t('Étalé entre deux éléments'),
    aide: t(
      'Charge répartie également sur chaque jour ouvré entre la fin de « Après » et le début de « Avant ».',
    ),
  },
  {
    code: 'MAN',
    libelle: t('Planning manuel'),
    aide: t('Charge saisie à la main, par ressource et par demi-journée.'),
  },
  {
    code: 'EQUIPE',
    libelle: t("Charge d'équipe"),
    aide: t(
      'Charge commune réalisée en parallèle par les ressources assignées, selon leur taux et leur montée en compétence.',
    ),
  },
];

const parCode = new Map(MODES_PLANIFICATION.map((m) => [m.code, m]));

/** Libellé d'un mode ; un code inconnu est rendu tel quel. */
export const libelleMode = (code: string): string => parCode.get(code)?.libelle ?? code;
/** Aide d'un mode ; vide pour un code inconnu. */
export const aideMode = (code: string): string => parCode.get(code)?.aide ?? '';

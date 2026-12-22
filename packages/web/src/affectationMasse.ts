import { pluriel, t } from './langue';
import { ApiError } from './api';

/**
 * Dialogue « Affecter plusieurs ressources » (D-450, SPEC §3 « Affectation en masse » point 7) : corps envoyé,
 * textes du succès et des refus, filtre des ressources.
 */
export const AUCUN_CHOIX = t('Cochez au moins une ressource ou choisissez une équipe.');

/** Plafond de l'API (D-460) : cases et équipe réunies. */
const MAX_RESSOURCES = 500;
const TROP = t('{0} ressources au plus à la fois.', MAX_RESSOURCES);

export interface SaisieMasse {
  coches: number[];
  /** identifiant de l'équipe choisie, '' pour « Aucune » */
  equipe: string;
  taux: string;
  debut: string;
  fin: string;
}

export function corpsAffectationMasse(
  s: SaisieMasse,
): { corps: Record<string, unknown> } | { erreur: string } {
  if (s.coches.length === 0 && s.equipe === '') return { erreur: AUCUN_CHOIX };
  if (s.coches.length > MAX_RESSOURCES) return { erreur: TROP };
  return {
    corps: {
      ...(s.coches.length > 0 ? { ressource_ids: s.coches } : {}),
      ...(s.equipe !== '' ? { equipe_id: Number(s.equipe) } : {}),
      taux: Number(s.taux),
      ...(s.debut ? { date_debut: s.debut } : {}),
      ...(s.fin ? { date_fin: s.fin } : {}),
    },
  };
}

export interface ResultatMasse {
  creees: unknown[];
  deja_affectees: number[];
  ignorees: number;
}

const accord = (n: number, un: string, plusieurs: string) => (pluriel(n) ? plusieurs : un);

export function texteSuccesMasse(r: ResultatMasse): string {
  const n = r.creees.length;
  const m = r.deja_affectees.length;
  const k = r.ignorees;
  return [
    `${n} ${accord(n, t('ressource affectée.'), t('ressources affectées.'))}`,
    ...(m > 0 ? [`${m} ${accord(m, t('déjà affectée.'), t('déjà affectées.'))}`] : []),
    ...(k > 0
      ? [t('{0} {1} (non ressource ou inactive).', k, accord(k, t('ignorée'), t('ignorées')))]
      : []),
  ].join(' ');
}

export function texteRefusMasse(err: unknown): string {
  if (err instanceof ApiError && err.status === 422) {
    if (err.erreur === 'Équipe inconnue') return t("Cette équipe n'existe plus.");
    if (err.erreur === 'L’utilisateur n’est pas une ressource active') {
      return t("Une ressource cochée n'est plus active.");
    }
    if (err.erreur === 'Affectation limitée à 500 ressources à la fois') return TROP;
    if (err.erreur === 'La date de fin précède la date de début') {
      return t('La date de fin précède la date de début.');
    }
  }
  return t('Affectation impossible pour le moment. Réessayez.');
}

const sansAccents = (t: string) =>
  t
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/** Ressources visibles : celles dont le nom contient le filtre (sans casse ni accents), plus les cochées. */
export function filtrerRessources<T extends { id: number; nom: string }>(
  liste: readonly T[],
  filtre: string,
  coches: readonly number[],
): T[] {
  const f = sansAccents(filtre.trim());
  return liste.filter((u) => f === '' || sansAccents(u.nom).includes(f) || coches.includes(u.id));
}

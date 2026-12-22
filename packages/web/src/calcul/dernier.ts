import { heureDeInstant, jourDeInstant } from '../dates';
import { nomUtilisateur, pluriel, t } from '../langue';
/* Calcul global (D-318, SPEC §6 « Calcul global ») : logique pure du bouton, du dialogue et de la mention. */

export interface DernierCalcul {
  date: string;
  utilisateur_id: number | null;
  nom: string | null;
  d0: string;
}

export interface ReponseDernierCalcul {
  dernier: DernierCalcul | null;
  nombre_projets: number;
}

/** Mention « Dernier calcul : AAAA/MM/JJ à HH:MM, par <nom> », en heure locale du navigateur (point 7). */
export function texteDernierCalcul(dernier: DernierCalcul | null): string {
  if (!dernier) return t('Aucun calcul');
  const d = new Date(dernier.date);
  return t(
    'Dernier calcul : {0} à {1}, par {2}',
    jourDeInstant(d),
    heureDeInstant(d),
    dernier.nom === null ? t('un utilisateur supprimé') : nomUtilisateur(dernier.nom),
  );
}

/** Phrase du dialogue « Calculer le planning » (point 6) ; singulier pour 0 et 1. */
export function phraseNombreProjets(n: number): string {
  return t(
    'Tous les projets ouverts sont recalculés ({0} {1}).',
    n,
    pluriel(n) ? t('projets') : t('projet'),
  );
}

/** Bouton « Calculer » (point 5) : administrateur, leader métier, chef de projet ; jamais ressource. */
export function peutCalculer(role: string | undefined): boolean {
  return role === 'administrateur' || role === 'leader_metier' || role === 'chef_de_projet';
}

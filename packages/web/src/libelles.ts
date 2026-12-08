import { libellesEffectifs, type Libelles, type LibellesPropres } from '@planersource/engine';
import { useParametres } from './parametres';

/**
 * Les trois libellés renommables (SPEC §8 « Paramètres (param, D-374) » point 10, D-400) d'après les paramètres publics ;
 * défauts pour un état absent ou incomplet.
 */
export function libellesDe(
  parametres: { libelles?: LibellesPropres | null } | null | undefined,
): Libelles {
  return libellesEffectifs(parametres?.libelles);
}

/** Libellés en vigueur : lus avec les paramètres publics déjà chargés, aucune requête de plus. */
export const useLibelles = (): Libelles => libellesDe(useParametres().parametres);

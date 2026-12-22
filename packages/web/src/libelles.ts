import {
  LIBELLES_DEFAUT,
  libellesEffectifs,
  type CleLibelle,
  type Libelles,
  type LibellesPropres,
} from '@planersource/engine';
import { CLES_DEFAUT, langueCourante, t } from './langue';
import { useParametres } from './parametres';

/**
 * Les trois libellés renommables (SPEC §8 « Paramètres (param, D-374) » point 10, D-400) d'après les paramètres publics ;
 * défauts pour un état absent ou incomplet.
 */
export function libellesDe(
  parametres: { libelles?: LibellesPropres | null } | null | undefined,
): Libelles {
  const effectifs = libellesEffectifs(parametres?.libelles);
  if (langueCourante() === 'fr') return effectifs;
  // Un libellé laissé à son défaut est traduit ; un libellé choisi par l'administrateur est repris tel quel.
  const traduire = (cle: CleLibelle): string =>
    effectifs[cle] === LIBELLES_DEFAUT[cle] ? t(CLES_DEFAUT[cle]) : effectifs[cle];
  return {
    realise: traduire('realise'),
    reste: traduire('reste'),
    code_imputation: traduire('code_imputation'),
    terminaison: traduire('terminaison'),
  };
}

/** Libellés en vigueur : lus avec les paramètres publics déjà chargés, aucune requête de plus. */
export const useLibelles = (): Libelles => libellesDe(useParametres().parametres);

/** « Reste à faire » ou « Reste à faire (j) » : phrase entière traduite si le libellé « Reste » est à son défaut. */
export function resteAFaire(libelles: Libelles, enJours = false): string {
  if (libelles.reste === t(CLES_DEFAUT.reste)) {
    return enJours ? t('Reste à faire (j)') : t('Reste à faire');
  }
  return enJours ? t('{0} à faire (j)', libelles.reste) : t('{0} à faire', libelles.reste);
}

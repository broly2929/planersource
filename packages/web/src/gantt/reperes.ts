import { t } from '../langue';
import { formaterDate } from './libelles';

/** Lien entre un élément du projet lu et un élément d'un autre projet (SPEC §6, dépendances entre projets). */
export interface LienExterne {
  id: number;
  type: 'FD' | 'DD' | 'FF';
  delai: number;
  drapeaux: string[];
  /** Élément du projet lu, extrémité du lien. */
  element_id: number;
  sens: 'apres' | 'avant';
  peut_modifier: boolean;
  /** Autre extrémité ; null si l'autre projet n'est pas lisible par l'utilisateur. */
  autre: {
    projet_id: number;
    projet_code: string;
    element_id: number;
    nom: string;
    type_element: 'activite' | 'jalon';
    debut_planifie: string | null;
    fin_planifiee: string | null;
  } | null;
}

/** Nom accessible et infobulle d'un repère (SPEC §6 dep-projets point 3). */
export function libelleRepere(lien: LienExterne): string {
  const a = lien.autre;
  if (!a) return t('Autre projet');
  const base = `${lien.sens === 'apres' ? t('Après') : t('Avant')} ${a.nom} (${a.projet_code})`;
  if (lien.sens === 'avant') return base;
  const debut = lien.type === 'DD';
  const date = debut ? a.debut_planifie : a.fin_planifiee;
  return date
    ? t('{0}, {1} le {2}', base, debut ? t('début') : t('fin'), formaterDate(date))
    : base;
}

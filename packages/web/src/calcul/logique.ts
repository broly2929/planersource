import { t } from '../langue';
import { formaterNombre } from '../gantt/libelles';

const GENERIQUE = t('Calcul impossible pour le moment. Réessayez.');

export function messageRefus(
  erreur: { status: number; code?: string; ids?: number[] },
  noms: Map<number, string>,
): string {
  if (erreur.status === 409) return t('Un calcul est déjà en cours. Réessayez dans un instant.');
  if (erreur.status === 422 && erreur.ids) {
    const liste = erreur.ids.map((id) => noms.get(id) ?? t('élément {0}', id)).join(', ');
    if (erreur.code === 'cycle_dependances') {
      return t('Calcul impossible : cycle de dépendances entre {0}.', liste);
    }
    if (erreur.code === 'entree_invalide') {
      return t('Calcul impossible : données incomplètes sur {0}.', liste);
    }
  }
  return GENERIQUE;
}

export function lignesAvertissements(
  avertissements: { code: string; assignation_id: number; reste: number }[],
  noms: Map<number, { activite: string; ressource: string }>,
): string[] {
  return avertissements
    .filter((a) => a.code === 'reste_non_pose')
    .map((a) => {
      const n = noms.get(a.assignation_id);
      const sujet = n ? `${n.activite} — ${n.ressource}` : t('assignation {0}', a.assignation_id);
      return t('{0} : {1} j non posé', sujet, formaterNombre(a.reste));
    });
}

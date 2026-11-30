import { formaterNombre } from '../gantt/libelles';

const GENERIQUE = 'Calcul impossible pour le moment. Réessayez.';

export function messageRefus(
  erreur: { status: number; code?: string; ids?: number[] },
  noms: Map<number, string>,
): string {
  if (erreur.status === 409) return 'Un calcul est déjà en cours. Réessayez dans un instant.';
  if (erreur.status === 422 && erreur.ids) {
    const liste = erreur.ids.map((id) => noms.get(id) ?? `élément ${id}`).join(', ');
    if (erreur.code === 'cycle_dependances') {
      return `Calcul impossible : cycle de dépendances entre ${liste}.`;
    }
    if (erreur.code === 'entree_invalide') {
      return `Calcul impossible : données incomplètes sur ${liste}.`;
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
      const sujet = n ? `${n.activite} — ${n.ressource}` : `assignation ${a.assignation_id}`;
      return `${sujet} : ${formaterNombre(a.reste)} j non posé`;
    });
}

import { pluriel, t } from './langue';
import { ApiError } from './api';
import { texteRefusAssignation } from './chargeTaux';

/**
 * Équipe choisie dans « Assigner une ressource » (D-494, SPEC §3 « Assigner une équipe à une activité » point 6) :
 * choix proposés, corps envoyé, textes du succès et des refus.
 */
const PREFIXE = 'equipe:';

export function optionsEquipes(
  equipes: readonly { id: number; nom: string }[],
): { value: string; label: string }[] {
  return [...equipes]
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'))
    .map((e) => ({
      value: `${PREFIXE}${e.id}`,
      label: t('Équipe {0} (tous ses membres)', e.nom),
    }));
}

/** Identifiant de l'équipe si la valeur de la liste « Ressource » en désigne une, sinon null. */
export const equipeChoisie = (valeur: string): number | null =>
  valeur.startsWith(PREFIXE) ? Number(valeur.slice(PREFIXE.length)) : null;

export interface SaisieEquipe {
  equipeId: number;
  charge: string;
  taux: string;
  depuisTaux: boolean;
  affecter: boolean;
}

/** `chargeCommune` : activité « Charge d'équipe », la charge n'est pas saisie par personne (0 envoyé). */
export const corpsEquipe = (s: SaisieEquipe, chargeCommune: boolean): Record<string, unknown> => ({
  equipe_id: s.equipeId,
  charge_assignee: chargeCommune ? 0 : Number(s.charge) || 0,
  taux: Number(s.taux),
  ...(s.depuisTaux ? { charge_depuis_taux: true } : {}),
  affecter: s.affecter,
});

export interface ResultatEquipe {
  creees: unknown[];
  affectees: number;
  deja_assignees: number;
  non_affectees: number;
  ignorees: number;
}

export function texteSuccesEquipe(r: ResultatEquipe): string {
  const n = r.creees.length;
  const partie = (k: number, un: string, plusieurs: string) =>
    k > 0 ? [`${k} ${pluriel(k) ? plusieurs : un}`] : [];
  return [
    `${n} ${pluriel(n) ? t('ressources assignées.') : t('ressource assignée.')}`,
    ...partie(r.affectees, t('affectée au projet.'), t('affectées au projet.')),
    ...partie(r.deja_assignees, t('déjà assignée.'), t('déjà assignées.')),
    ...partie(r.non_affectees, t('non affectée au projet.'), t('non affectées au projet.')),
    ...(r.ignorees > 0
      ? [
          t(
            '{0} {1} (non ressource ou inactive).',
            r.ignorees,
            pluriel(r.ignorees) ? t('ignorées') : t('ignorée'),
          ),
        ]
      : []),
  ].join(' ');
}

export function texteRefusEquipe(err: unknown): string {
  if (err instanceof ApiError && err.status === 422) {
    if (err.erreur === 'Équipe inconnue') return t("Cette équipe n'existe plus.");
    if (err.erreur === 'Affectation limitée à 500 ressources à la fois') {
      return t('{0} ressources au plus à la fois.', 500);
    }
  }
  return texteRefusAssignation(err);
}

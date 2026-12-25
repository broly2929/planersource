// Absences d'une ressource (lot absences, D-276 ; SPEC §4 « Absences et charge depuis le taux », point 10).
import { t } from '../langue';
import { ApiError } from '../api';
import { ajouterJours, joursEntre } from '../gantt/echelle';

export type Portion = 'journee' | 'matin' | 'apres_midi';
export type Motif = 'conge' | 'formation' | 'autre';

export interface Absence {
  id: number;
  ressource_id: number;
  debut: string;
  fin: string;
  portion: Portion;
  motif: Motif;
}

/** Absence lue ; sans motif pour une absence d'autrui, sauf pour l'administrateur (D-513, D-531). */
export type AbsenceLue = Omit<Absence, 'motif'> & { motif?: Motif };

export const LIBELLE_PORTION: Record<Portion, string> = {
  journee: t('Journée'),
  matin: t('Matin'),
  apres_midi: t('Après-midi'),
};
export const LIBELLE_MOTIF: Record<Motif, string> = {
  conge: t('Congé'),
  formation: t('Formation'),
  autre: t('Autre'),
};

export const OPTIONS_PORTION = (Object.keys(LIBELLE_PORTION) as Portion[]).map((v) => ({
  value: v,
  label: LIBELLE_PORTION[v],
}));
export const OPTIONS_MOTIF = (Object.keys(LIBELLE_MOTIF) as Motif[]).map((v) => ({
  value: v,
  label: LIBELLE_MOTIF[v],
}));

/** Libellé affiché dans l'infobulle d'un jour d'absence : « Absence (Congé) » ; « Absence » sans motif. */
export const titreAbsence = (motif: Motif | null): string =>
  motif === null ? t('Absence') : t('Absence ({0})', LIBELLE_MOTIF[motif]);

/**
 * Jours d'absence en journée entière (portion journée, ou matin et après-midi le même jour) compris entre `du`
 * et `au` : jour -> motif (null si caché). Les demi-journées isolées ne sont pas marquées (SPEC §4 absences point 10).
 */
export function joursAbsenceJournee(
  absences: AbsenceLue[],
  du: string,
  au: string,
): Map<string, Motif | null> {
  const entiers = new Map<string, Motif | null>();
  const demis = new Map<string, { matin?: Motif | null; apresMidi?: Motif | null }>();
  for (const a of absences) {
    const debut = a.debut < du ? du : a.debut;
    const fin = a.fin > au ? au : a.fin;
    if (debut > fin) continue;
    const motif = a.motif ?? null;
    const n = joursEntre(debut, fin);
    for (let i = 0; i <= n; i++) {
      const jour = ajouterJours(debut, i);
      if (a.portion === 'journee') {
        if (!entiers.has(jour)) entiers.set(jour, motif);
      } else {
        const d = demis.get(jour) ?? {};
        if (a.portion === 'matin') d.matin = motif;
        else d.apresMidi = motif;
        demis.set(jour, d);
      }
    }
  }
  for (const [jour, d] of demis) {
    if (d.matin !== undefined && d.apresMidi !== undefined && !entiers.has(jour))
      entiers.set(jour, d.matin);
  }
  return entiers;
}

export const MESSAGE_CHEVAUCHEMENT = t('Cette absence chevauche une autre absence.');
export const MESSAGE_IMPUTE = t('Un de ces jours porte déjà des imputations.');
export const MESSAGE_DROIT = t(
  "Vous n'avez pas le droit de modifier les absences de cette ressource.",
);
export const MESSAGE_INVALIDE = t('Données invalides.');
export const MESSAGE_DUREE = t('Une absence dure au plus 366 jours.');
export const MESSAGE_GENERIQUE = t('Action impossible pour le moment. Réessayez.');

/** Texte d'un refus de l'API (409, 422 `jour_impute` et `duree_excessive`, 403, 400). */
export function messageRefusAbsence(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 409) return MESSAGE_CHEVAUCHEMENT;
    if (err.status === 422 && err.code === 'jour_impute') return MESSAGE_IMPUTE;
    if (err.status === 422 && err.code === 'duree_excessive') return MESSAGE_DUREE;
    if (err.status === 403) return MESSAGE_DROIT;
    if (err.status === 400) return MESSAGE_INVALIDE;
  }
  return MESSAGE_GENERIQUE;
}

/** Bornes de lecture des absences d'une ressource entière (`du` et `au` obligatoires, SEC-26, D-283) : plage de la grille. */
export const BORNES_LECTURE = 'du=2000-01-01&au=2099-12-31';

import { ApiError } from './api';
import { deplaceEntreTemps, TEXTE_DEPLACE } from './elementDeplace';
import { formaterDate } from './gantt/libelles';
import type { LienExterne } from './gantt/reperes';
import { t } from './langue';

/** Liens d'une activité vers un jalon ou un projet d'une autre instance (SPEC §14 points 5 à 7, D-535, D-536). */
export interface LienDistant {
  id: number;
  element_id: number;
  nature: 'jalon' | 'projet';
  instance_id: number;
  instance: string;
  distant_id: number;
  delai: number;
  drapeaux: string[];
  /** null : absent de la dernière copie. */
  code: string | null;
  nom: string | null;
  date: string | null;
  lue_le: string | null;
  debut: string | null;
  fin: string | null;
  reel: number | null;
  reste: number | null;
}

/** Instance lue, telle que `GET /api/instances-distantes/catalogue`. */
export interface InstanceLue {
  id: number;
  nom: string;
  projets: {
    id: number;
    code: string;
    nom: string;
    clos: boolean;
    jalons: { id: number; nom: string; date: string | null }[];
  }[];
}

interface Option {
  value: string;
  label: string;
}

/** Valeur d'une option : instance et identifiant distant. */
const valeur = (instance: number, distant: number): string => `${instance}:${distant}`;
export function choixDistant(v: string): { instance_id: number; distant_id: number } {
  const [instance, distant] = v.split(':');
  return { instance_id: Number(instance), distant_id: Number(distant) };
}

const parLibelle = (a: Option, b: Option) => a.label.localeCompare(b.label, 'fr');

export const optionsJalons = (instances: readonly InstanceLue[]): Option[] =>
  instances
    .flatMap((i) =>
      i.projets.flatMap((p) =>
        p.jalons.map((j) => ({
          value: valeur(i.id, j.id),
          label: `${j.nom} · ${p.code} · ${i.nom} · ${j.date ? formaterDate(j.date) : t('sans date')}`,
        })),
      ),
    )
    .sort(parLibelle);

export const optionsProjets = (instances: readonly InstanceLue[]): Option[] =>
  instances
    .flatMap((i) =>
      i.projets.map((p) => ({
        value: valeur(i.id, p.id),
        label: `${p.nom} · ${p.code} · ${i.nom}`,
      })),
    )
    .sort(parLibelle);

/** « Livraison · SOC · Lyon », ou le nom de l'instance si l'élément a quitté la dernière copie. */
export const nomDistant = (l: LienDistant): string => l.nom ?? t('Élément disparu');
export const texteDistant = (l: LienDistant): string =>
  l.nom === null
    ? t('{0} · absent de la dernière copie', l.instance)
    : `${l.nom} · ${l.code} · ${l.instance}`;

export function texteRefusLien(err: unknown): string {
  if (deplaceEntreTemps(err)) return TEXTE_DEPLACE;
  if (err instanceof ApiError) {
    if (err.status === 400) return t('Délai : un nombre entier de jours, de -3650 à 3650.');
    if (err.code === 'projet_modele') return t('Un modèle ne se relie pas à une autre instance.');
    if (err.code === 'distant_inconnu')
      return t('Absent de la dernière copie : rechargez la page.');
    if (err.code === 'mode_incompatible') {
      return t('Enregistrez d’abord l’activité en « Charge d’équipe ».');
    }
    if (err.status === 409)
      return t('Ce lien existe déjà, ou ce projet est déjà relié à une activité.');
    if (err.status === 403) return t('Vous n’avez pas le droit de modifier ce projet.');
  }
  return t('Enregistrement impossible pour le moment. Réessayez.');
}

/**
 * Jalons d'une autre instance montrés comme les liens « après » d'un autre projet : repère au début de la barre, sans
 * geste. Identifiant négatif : jamais celui d'une dépendance.
 */
export const reperesDistants = (liens: readonly LienDistant[]): LienExterne[] =>
  liens
    .filter((l) => l.nature === 'jalon')
    .map((l) => ({
      id: -l.id,
      type: 'FD',
      delai: l.delai,
      drapeaux: l.drapeaux,
      element_id: l.element_id,
      sens: 'apres',
      peut_modifier: false,
      autre: {
        projet_id: 0,
        projet_code: l.code === null ? l.instance : `${l.code}, ${l.instance}`,
        element_id: 0,
        nom: nomDistant(l),
        type_element: 'jalon',
        debut_planifie: l.date,
        fin_planifiee: l.date,
      },
    }));

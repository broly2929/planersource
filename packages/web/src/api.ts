import { t } from './langue';
import type { Langue } from './langue';
import type { ChoixMode } from './mode';
import { noterVersionServeur } from './version';

export type Role =
  'administrateur' | 'chef_de_projet' | 'leader_metier' | 'controleur_gestion' | 'ressource';

export interface Utilisateur {
  id: number | string;
  nom: string;
  login: string;
  email: string | null;
  initiales: string | null;
  role: Role;
  est_ressource: boolean;
  capacite: number;
  actif: boolean;
  calendrier_id: number;
  /** Équipe (lot 6a, D-147), null = aucune. */
  equipe_id: number | null;
  /** Session ouverte avec le mot de passe d'origine admin / admin (D-138 (2)), session seulement. */
  mot_de_passe_origine?: boolean;
  /** Changement de mot de passe exigé à la prochaine action (D-254). */
  doit_changer_mot_de_passe: boolean;
  /** Langue choisie (compte connecté seulement, D-470) ; null = langue de l'instance. */
  langue?: Langue | null;
  /** Mode d'affichage choisi (compte connecté seulement, D-524) ; null = choix du navigateur. */
  mode?: ChoixMode | null;
}

export const ROLE_LABELS: Record<Role, string> = {
  administrateur: t('Administrateur'),
  chef_de_projet: t('Chef de projet'),
  leader_metier: t('Leader métier'),
  ressource: t('Ressource'),
  controleur_gestion: t('Contrôleur de gestion'),
};

/** Rôles à droits de chef (SPEC §2, D-265) : chef de projet et leader métier. */
export const aDroitsDeChef = (role: Role | null | undefined): boolean =>
  role === 'chef_de_projet' || role === 'leader_metier';

export class ApiError extends Error {
  constructor(
    public status: number,
    /** Message d'erreur renvoyé par l'API (champ `erreur`), si présent. */
    public erreur?: string,
    /** Code et identifiants d'un refus du calcul (422), si présents. */
    public code?: string,
    public ids?: number[],
    /** Motifs d'un refus de suppression d'utilisateur (422, D-326), si présents. */
    public motifs?: unknown,
    /** Zone en faute d'un refus de contraste (422, param-2), si présente. */
    public zone?: string,
  ) {
    super(`HTTP ${status}`);
  }
}

let surChangementRequis: (() => void) | null = null;

/** Enregistre le rappel appelé sur un 403 « Changement de mot de passe requis » (D-254) ; renvoie son retrait. */
export function surMotDePasseRequis(rappel: () => void): () => void {
  surChangementRequis = rappel;
  return () => {
    if (surChangementRequis === rappel) surChangementRequis = null;
  };
}

export async function api<T>(
  path: string,
  init: { method?: string; body?: unknown; octets?: Blob; signal?: AbortSignal } = {},
): Promise<T> {
  const response = await fetch(path, {
    method: init.method ?? 'GET',
    credentials: 'same-origin',
    ...(init.signal === undefined ? {} : { signal: init.signal }),
    ...(init.octets !== undefined
      ? // Envoi d'un fichier en octets bruts (logo, D-376).
        { headers: { 'Content-Type': 'application/octet-stream' }, body: init.octets }
      : init.body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(init.body) }),
  });
  noterVersionServeur(response.headers.get('X-PlanerSource-Version'));
  if (!response.ok) {
    const corps = (await response.json().catch(() => null)) as {
      erreur?: unknown;
      code?: unknown;
      ids?: unknown;
      motifs?: unknown;
      zone?: unknown;
    } | null;
    if (response.status === 403 && corps?.erreur === 'Changement de mot de passe requis') {
      surChangementRequis?.();
    }
    throw new ApiError(
      response.status,
      typeof corps?.erreur === 'string' ? corps.erreur : undefined,
      typeof corps?.code === 'string' ? corps.code : undefined,
      Array.isArray(corps?.ids) ? (corps.ids as number[]) : undefined,
      corps?.motifs,
      typeof corps?.zone === 'string' ? corps.zone : undefined,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

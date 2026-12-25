import { ApiError } from './api';
import { t } from './langue';
import { formaterJour, heureDeInstant, jourDeInstant } from './dates';

// Connexion entre PlanerSource (SPEC §14, D-533 à D-536) : formes de l'API et textes.

export interface JetonInstance {
  id: number;
  nom: string;
  expire_le: string;
  cree_le: string;
  dernier_usage: string | null;
  projets: { id: number; code: string; nom: string }[];
}

/** « AAAA/MM/JJ à HH:MM », à l'heure du navigateur. */
export const instant = (iso: string): string => {
  const d = new Date(iso);
  return t('{0} à {1}', jourDeInstant(d), heureDeInstant(d));
};

/** Expiration d'un accès : la date, et « expiré » une fois le dernier jour passé. */
export const texteExpiration = (expireLe: string, aujourdhui: string): string =>
  expireLe < aujourdhui ? t('{0}, expiré', formaterJour(expireLe)) : formaterJour(expireLe);

export function texteRefusAcces(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 400) {
      return t('Vérifiez le nom et la date : après aujourd’hui, dans les deux ans.');
    }
    if (err.code === 'projet_non_racine') {
      return t('Un des projets n’est plus un projet de premier niveau. Rechargez la page.');
    }
  }
  return t('Enregistrement impossible pour le moment. Réessayez.');
}

export type ErreurLecture =
  | 'adresse_refusee'
  | 'injoignable'
  | 'jeton_refuse'
  | 'version_inconnue'
  | 'reponse_invalide'
  | 'jeton_illisible';

export interface InstanceDistante {
  id: number;
  nom: string;
  adresse: string;
  lue_le: string | null;
  tentee_le: string | null;
  erreur: ErreurLecture | null;
  projets: number;
  liens: number;
}

export type Essai =
  | { ok: true; instance: string | null; projets: number; jalons: number }
  | { ok: false; erreur: ErreurLecture };

/** Raison d'un échec de lecture, en clair. */
export const TEXTE_ERREUR: Record<ErreurLecture, string> = {
  adresse_refusee: t('Adresse refusée : elle désigne ce serveur ou une adresse réservée.'),
  injoignable: t('Instance injoignable : adresse, réseau ou certificat à vérifier.'),
  jeton_refuse: t('Jeton refusé : expiré, révoqué ou mal copié.'),
  version_inconnue: t('Cette adresse ne répond pas comme un PlanerSource de version compatible.'),
  reponse_invalide: t('Réponse illisible : vérifiez l’adresse.'),
  jeton_illisible: t('Jeton à ressaisir : le secret de l’application a changé.'),
};

export const texteCopie = (lueLe: string | null): string =>
  lueLe === null ? t('Jamais lue') : t('Données du {0}', instant(lueLe));

export function texteRefusInstance(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 400) {
      return t(
        'Vérifiez l’adresse, qui commence par https://, et le jeton, qui commence par psi_.',
      );
    }
    if (err.status === 409) return t('Ce nom est déjà utilisé.');
    if (err.code === 'jeton_requis') {
      return t('Une nouvelle adresse demande de ressaisir le jeton.');
    }
  }
  return t('Enregistrement impossible pour le moment. Réessayez.');
}

/** Suppression refusée : l'instance sert encore à des activités. */
export const texteRefusSuppressionInstance = (err: unknown): string =>
  err instanceof ApiError && err.code === 'instance_utilisee'
    ? t('Des activités dépendent encore de cette instance : retirez d’abord leurs liens.')
    : t('Suppression impossible pour le moment. Réessayez.');

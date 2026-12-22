import { ApiError } from './api';
import { formaterNombre } from './gantt/libelles';
import { pluriel, t } from './langue';
import { NOMS_MOIS } from './absences/grille';

/** Périodes de congés récurrentes d'un calendrier (D-496, SPEC §4 « Profil de congés » point 7). */
export interface PeriodeConges {
  /** « MM-JJ » */
  du: string;
  au: string;
  jours: number;
}

/** Une période en cours de saisie : jours et mois séparés, en texte. */
export interface SaisiePeriode {
  cle: number;
  duJour: string;
  duMois: string;
  auJour: string;
  auMois: string;
  jours: string;
}

let cles = 0;
export const periodeVide = (): SaisiePeriode => ({
  cle: (cles += 1),
  duJour: '',
  duMois: '01',
  auJour: '',
  auMois: '01',
  jours: '',
});

export const profilSaisi = (profil: readonly PeriodeConges[]): SaisiePeriode[] =>
  profil.map((p) => ({
    cle: (cles += 1),
    duJour: String(Number(p.du.slice(3))),
    duMois: p.du.slice(0, 2),
    auJour: String(Number(p.au.slice(3))),
    auMois: p.au.slice(0, 2),
    jours: String(p.jours),
  }));

export const profilEnvoye = (saisie: readonly SaisiePeriode[]): PeriodeConges[] =>
  saisie.map((s) => ({
    du: `${s.duMois}-${s.duJour.padStart(2, '0')}`,
    au: `${s.auMois}-${s.auJour.padStart(2, '0')}`,
    jours: Number(s.jours),
  }));

const jourMois = (mj: string): string =>
  `${Number(mj.slice(3))} ${NOMS_MOIS[Number(mj.slice(0, 2)) - 1]}`;

export const lignePeriode = (p: PeriodeConges): string =>
  pluriel(p.jours)
    ? t('Du {0} au {1} : {2} jours', jourMois(p.du), jourMois(p.au), formaterNombre(p.jours))
    : t('Du {0} au {1} : {2} jour', jourMois(p.du), jourMois(p.au), formaterNombre(p.jours));

/** Forfait non placé (point 7). */
export const ligneReste = (reste: number): string =>
  pluriel(reste)
    ? t('Reste réparti sur toute l’année : {0} jours', formaterNombre(reste))
    : t('Reste réparti sur toute l’année : {0} jour', formaterNombre(reste));

/** Jours du forfait hors des périodes, au centième. */
export const resteLisse = (forfait: number, profil: readonly PeriodeConges[]): number =>
  Math.max(
    0,
    (Math.round(forfait * 100) - profil.reduce((s, p) => s + Math.round(p.jours * 100), 0)) / 100,
  );

/** Texte d'un refus propre au profil, ou null (l'appelant garde ses textes). */
export function texteRefusCalendrier(err: unknown): string | null {
  if (!(err instanceof ApiError)) return null;
  if (err.code === 'profil_dates') {
    return t('Une période doit rester dans l’année : coupez-la au 31 décembre.');
  }
  if (err.code === 'profil_chevauchement') return t('Deux périodes de congés se chevauchent.');
  if (err.code === 'profil_depasse_forfait') {
    return t('Les périodes dépassent le forfait annuel.');
  }
  return null;
}

import { ouvreCourantOuSuivant, ouvrePrecedent, ouvreSuivant } from '../calendrier.js';
import type { CalendrierCompile } from '../calendrier.js';

/** Dates d'une borne (jalon, feuille, parent agrégé) ; null sans date (SPEC §5.6 « ETAL »). */
export interface DatesBorne {
  debut: number;
  fin: number;
}

/**
 * Fenêtre ETAL (SPEC §5.6 « ETAL », D-296), au calendrier par défaut : du jour ouvré qui suit la fin de
 * « Après » au jour ouvré qui précède le début de « Avant », début au plus tôt `plancher` (D0, début du
 * projet). `vide` : aucun jour ouvré entre ces dates, ou borne sans date ; `depart` est alors le premier jour
 * de l'ASAP (jour ouvré qui suit la fin de « Après », au plus tôt `plancher` ; « Après » sans date : `plancher`).
 */
export interface FenetreEtal {
  debut: number;
  fin: number;
  vide: boolean;
  depart: number;
}

export function fenetreEtal(
  cal: CalendrierCompile,
  apres: DatesBorne | null,
  avant: DatesBorne | null,
  plancher: number,
): FenetreEtal {
  const debut = apres ? Math.max(ouvreSuivant(cal, apres.fin), plancher) : plancher;
  const depart = ouvreCourantOuSuivant(cal, debut);
  if (!apres || !avant) return { debut, fin: debut - 1, vide: true, depart };
  const fin = ouvrePrecedent(cal, avant.debut);
  return { debut, fin, vide: depart > fin, depart };
}

/** Tous les jours de la fenêtre : chaque ressource n'en garde que ses jours ouvrés (comme REGUL). */
export function joursEtal(f: FenetreEtal): number[] {
  const jours: number[] = [];
  for (let j = f.debut; j <= f.fin; j += 1) jours.push(j);
  return jours;
}

/** `retard` (SPEC §5.9) : fin planifiée postérieure à la fin de fenêtre, ou fenêtre vide. */
export function drapeauxEtal(dernier: number, f: FenetreEtal): string[] {
  return f.vide || dernier > f.fin ? ['retard'] : [];
}

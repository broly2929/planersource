/**
 * Congés prévisionnels (SPEC §4, D-441 et D-455) : forfait annuel d'un calendrier réparti sur les mois. Partagé par le
 * disponible du Plan de charge (`charge/donnees.ts`) et par les entrées du moteur (`calcul.ts`).
 */
import type { JourAbsence } from './absences.js';

/** Jour ouvré d'un calendrier : jour travaillé (ISO 1 à 7), non férié. */
export function estOuvre(jour: string, travailles: number[], feries: Set<string>): boolean {
  const j = new Date(`${jour}T00:00:00Z`).getUTCDay();
  return travailles.includes(j === 0 ? 7 : j) && !feries.has(jour);
}

/**
 * Congés posés d'une année, en centièmes de jour (SPEC §4 « Congés prévisionnels (D-441) », point 3) : sur les jours
 * ouvrés de l'année, 1 par jour en journée entière au motif « Congé » (matin et après-midi compris), 0,5 par demi-journée
 * au motif « Congé » ; « Formation » et « Autre » ne comptent pas.
 */
function congesPoses(
  annee: number,
  absences: JourAbsence[],
  travailles: number[],
  feries: Set<string>,
): number {
  const parJour = new Map<string, number>();
  for (const a of absences) {
    if (a.motif !== 'conge' || !a.jour.startsWith(`${annee}-`)) continue;
    if (!estOuvre(a.jour, travailles, feries)) continue;
    const part = a.portion === 'journee' ? 100 : 50;
    parJour.set(a.jour, Math.min(100, (parJour.get(a.jour) ?? 0) + part));
  }
  let total = 0;
  for (const v of parJour.values()) total += v;
  return total;
}

/** Jours prévisionnels d'une année (D-441, point 3) : par mois, jours ouvrés postérieurs à la bascule (tous si null). */
export interface AnneePrevisionnelle {
  n: number[];
  total: number;
}

export function anneePrevisionnelle(
  annee: number,
  bascule: string | null,
  travailles: number[],
  feries: Set<string>,
): AnneePrevisionnelle {
  const n: number[] = [];
  for (let m = 1; m <= 12; m += 1) {
    const fin = new Date(Date.UTC(annee, m, 0)).getUTCDate();
    const premier = new Date(Date.UTC(annee, m - 1, 1)).getUTCDay();
    let c = 0;
    for (let j = 1; j <= fin; j += 1) {
      const iso = (premier + j - 1) % 7 || 7;
      if (!travailles.includes(iso)) continue;
      const jour = `${annee}-${String(m).padStart(2, '0')}-${String(j).padStart(2, '0')}`;
      if ((bascule === null || jour > bascule) && !feries.has(jour)) c += 1;
    }
    n.push(c);
  }
  return { n, total: n.reduce((x, y) => x + y, 0) };
}

/**
 * Abattement des congés prévisionnels, en centièmes, par mois de `mois` (D-441, point 3) : pour chaque année civile,
 * reste R = max(0, F − congés posés de l'année) réparti sur les jours ouvrés postérieurs à la bascule B (tous si B est
 * null) ; abattement du mois = capacité × R × jours prévisionnels du mois / jours prévisionnels de l'année, plancher au
 * centième. F = 0 : aucun abattement. `annees` : jours prévisionnels du calendrier, partagés entre ses utilisateurs
 * (SEC-152).
 */
export function abattementConges(
  mois: string[],
  forfait: number,
  annees: (annee: number) => AnneePrevisionnelle,
  absences: JourAbsence[],
  capacite: number,
  travailles: number[],
  feries: Set<string>,
): number[] {
  if (forfait <= 0) return mois.map(() => 0);
  const restes = new Map<number, number>();
  return mois.map((m) => {
    const [annee, mm] = m.split('-').map(Number) as [number, number];
    const a = annees(annee);
    if (a.total === 0) return 0;
    let reste = restes.get(annee);
    if (reste === undefined) {
      reste = Math.max(0, forfait - congesPoses(annee, absences, travailles, feries));
      restes.set(annee, reste);
    }
    return Math.floor((capacite * reste * a.n[mm - 1]!) / (a.total * 100));
  });
}

/**
 * Congés prévisionnels (SPEC §4, D-441, D-455 et D-496) : forfait annuel d'un calendrier réparti sur les mois. Partagé par le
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

/** Période de congés récurrente d'un calendrier (D-496, SPEC §4 « Profil de congés ») : « MM-JJ », jours par an. */
export interface PeriodeConges {
  du: string;
  au: string;
  jours: number;
}

/**
 * Jours prévisionnels d'une année (D-441, point 3) : par mois, jours ouvrés postérieurs à la bascule (tous si null).
 * Avec un profil (D-496, point 4), `poids` donne le poids d'un jour ouvré postérieur à la bascule, et `parMois` la somme
 * des poids de chaque mois, congés posés non déduits.
 */
export interface AnneePrevisionnelle {
  n: number[];
  total: number;
  profil?: { poids: (jour: string) => number; parMois: number[] };
}

/** Valeur calculée au premier appel seulement. */
function differe<T>(calcul: () => T): () => T {
  let valeur: { v: T } | undefined;
  return () => (valeur ??= { v: calcul() }).v;
}

/** Tolérance des sommes de poids (fractions) : un poids nul, un plancher juste. */
const EPSILON = 1e-6;

const periodeDe = (profil: PeriodeConges[], jour: string): number => {
  const mj = jour.slice(5);
  return profil.findIndex((p) => p.du <= mj && mj <= p.au);
};

/** Jours AAAA-MM-JJ d'un mois AAAA-MM. */
function joursDuMois(mois: string): string[] {
  const fin = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0));
  return Array.from(
    { length: fin.getUTCDate() },
    (_, i) => `${mois}-${String(i + 1).padStart(2, '0')}`,
  );
}

const moisDe = (annee: number): string[] =>
  Array.from({ length: 12 }, (_, i) => `${annee}-${String(i + 1).padStart(2, '0')}`);

/** Poids des jours de l'année (D-496, point 4) ; `forfait` en centièmes. */
function poidsAnnee(
  annee: number,
  bascule: string | null,
  travailles: number[],
  feries: Set<string>,
  profil: PeriodeConges[],
  forfait: number,
): NonNullable<AnneePrevisionnelle['profil']> {
  const parMoisOuvres = moisDe(annee).map((m) =>
    joursDuMois(m).filter((j) => estOuvre(j, travailles, feries)),
  );
  const ouvres = parMoisOuvres.flat();
  const parPeriode = profil.map(() => 0);
  for (const j of ouvres) {
    const i = periodeDe(profil, j);
    if (i >= 0) parPeriode[i]! += 1;
  }
  const place = profil.reduce((s, p) => s + p.jours, 0);
  const base = Math.max(0, forfait / 100 - place) / Math.max(1, ouvres.length);
  const poids = (jour: string): number => {
    if (bascule !== null && jour <= bascule) return 0;
    const i = periodeDe(profil, jour);
    return base + (i < 0 ? 0 : profil[i]!.jours / parPeriode[i]!);
  };
  return {
    poids,
    parMois: parMoisOuvres.map((js) => js.reduce((s, j) => s + poids(j), 0)),
  };
}

export function anneePrevisionnelle(
  annee: number,
  bascule: string | null,
  travailles: number[],
  feries: Set<string>,
  profil: PeriodeConges[] = [],
  forfait = 0,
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
  return {
    n,
    total: n.reduce((x, y) => x + y, 0),
    ...(profil.length > 0
      ? { profil: poidsAnnee(annee, bascule, travailles, feries, profil, forfait) }
      : {}),
  };
}

/** Part d'un jour ouvré déjà posée en congé (motif « Congé »), par jour : 1, ou 0,5 pour une demi-journée. */
function partsPosees(
  absences: JourAbsence[],
  travailles: number[],
  feries: Set<string>,
): Map<string, number> {
  const parts = new Map<string, number>();
  for (const a of absences) {
    if (a.motif !== 'conge' || !estOuvre(a.jour, travailles, feries)) continue;
    const part = a.portion === 'journee' ? 1 : 0.5;
    parts.set(a.jour, Math.min(1, (parts.get(a.jour) ?? 0) + part));
  }
  return parts;
}

/**
 * Abattement des congés prévisionnels, en centièmes, par mois de `mois` (D-441, point 3) : pour chaque année civile,
 * reste R = max(0, F − congés posés de l'année) réparti sur les jours ouvrés postérieurs à la bascule B (tous si B est
 * null) ; abattement du mois = capacité × R × jours prévisionnels du mois / jours prévisionnels de l'année, plancher au
 * centième. F = 0 : aucun abattement. `annees` : jours prévisionnels du calendrier, partagés entre ses utilisateurs
 * (SEC-152). Avec un profil (D-496, point 5) : poids des jours à la place des jours, congés posés déduits.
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
  const parts = differe(() => partsPosees(absences, travailles, feries));
  const parAnnee = new Map<number, { parMois: number[]; total: number }>();
  const poidsDe = (annee: number, profil: NonNullable<AnneePrevisionnelle['profil']>) => {
    let p = parAnnee.get(annee);
    if (!p) {
      const parMois = [...profil.parMois];
      for (const [jour, part] of parts()) {
        if (!jour.startsWith(`${annee}-`)) continue;
        parMois[Number(jour.slice(5, 7)) - 1]! -= part * profil.poids(jour);
      }
      parAnnee.set(annee, (p = { parMois, total: parMois.reduce((x, y) => x + y, 0) }));
    }
    return p;
  };
  return mois.map((m) => {
    const [annee, mm] = m.split('-').map(Number) as [number, number];
    const a = annees(annee);
    if (a.total === 0) return 0;
    let reste = restes.get(annee);
    if (reste === undefined) {
      reste = Math.max(0, forfait - congesPoses(annee, absences, travailles, feries));
      restes.set(annee, reste);
    }
    const p = a.profil && poidsDe(annee, a.profil);
    // sans poids restant (point 5) : répartition lissée
    if (p && p.total > EPSILON) {
      const part = Math.max(0, p.parMois[mm - 1]!) / p.total;
      return Math.floor((capacite * reste * part) / 100 + EPSILON);
    }
    return Math.floor((capacite * reste * a.n[mm - 1]!) / (a.total * 100));
  });
}

/** Tranche d'un mois donnée au moteur : `charge` en centièmes de jour à retirer. */
export interface TrancheConges {
  debut: string;
  fin: string;
  charge: number;
}

/** Un mois découpé par les périodes d'un calendrier : par tranche, ses jours ouvrés et leur poids. */
export interface MoisDecoupe {
  tranches: { debut: string; fin: string; ouvres: { jour: string; poids: number }[] }[];
  travailles: number[];
  feries: Set<string>;
}

/**
 * Découpe d'un mois (D-496, point 6) : jours postérieurs à la bascule, une tranche par suite de jours d'une même période
 * ou hors période. Ne dépend que du calendrier : préparée une fois pour toutes ses ressources (SEC-171, D-521).
 */
export function moisDecoupe(
  mois: string,
  bascule: string | null,
  profil: PeriodeConges[],
  poids: (jour: string) => number,
  travailles: number[],
  feries: Set<string>,
): MoisDecoupe {
  const tranches: MoisDecoupe['tranches'] = [];
  let courante: number | undefined;
  for (const jour of joursDuMois(mois)) {
    if (bascule !== null && jour <= bascule) continue;
    const periode = periodeDe(profil, jour);
    if (periode !== courante) {
      tranches.push({ debut: jour, fin: jour, ouvres: [] });
      courante = periode;
    }
    const x = tranches.at(-1)!;
    x.fin = jour;
    if (estOuvre(jour, travailles, feries)) x.ouvres.push({ jour, poids: poids(jour) });
  }
  return { tranches, travailles, feries };
}

/**
 * Abattement d'un mois par tranches (D-496, point 6). Chaque tranche reçoit sa part selon son poids, au plus la capacité
 * de ses jours (absences déduites, comme le moteur) ; le surplus va aux autres au prorata de la capacité qui leur reste.
 * Le total est `charge`, sauf si la capacité de tout le mois est plus petite (limite de D-455, point 2).
 */
export function tranchesConges(
  mois: MoisDecoupe,
  charge: number,
  absences: JourAbsence[],
  capacite: number,
): TrancheConges[] {
  const posees = partsPosees(absences, mois.travailles, mois.feries);
  const absents = new Map<string, number>();
  for (const a of absences) {
    absents.set(a.jour, (absents.get(a.jour) ?? 0) + (a.portion === 'journee' ? 2 : 1));
  }
  const tranches = mois.tranches.map(({ debut, fin, ouvres }) => {
    const x = { debut, fin, poids: 0, c: 0 };
    for (const { jour, poids } of ouvres) {
      x.poids += poids * (1 - (posees.get(jour) ?? 0));
      const demis = absents.get(jour) ?? 0;
      x.c += demis >= 2 ? 0 : demis === 1 ? Math.floor(capacite / 2) : capacite;
    }
    return x;
  });
  const total = tranches.reduce((s, x) => s + x.poids, 0);
  const parts = tranches.map((x) =>
    total > EPSILON ? Math.min(x.c, Math.floor((charge * x.poids) / total + EPSILON)) : 0,
  );
  const place = (i: number) => tranches[i]!.c - parts[i]!;
  const libre = tranches.reduce((s, _, i) => s + place(i), 0);
  let surplus = Math.min(libre, charge - parts.reduce((x, y) => x + y, 0));
  if (surplus > 0) {
    const places = tranches.map((_, i) => place(i));
    const aRepartir = surplus;
    places.forEach((p, i) => {
      const ajout = Math.floor((aRepartir * p) / libre);
      parts[i]! += ajout;
      surplus -= ajout;
    });
    // centièmes d'arrondi : première tranche qui a de la place
    for (let i = 0; i < parts.length && surplus > 0; i += 1) {
      const ajout = Math.min(surplus, place(i));
      parts[i]! += ajout;
      surplus -= ajout;
    }
  }
  return tranches.flatMap(({ debut, fin }, i) =>
    parts[i]! > 0 ? [{ debut, fin, charge: parts[i]! }] : [],
  );
}

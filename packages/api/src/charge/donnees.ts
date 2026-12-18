/**
 * Vues de charge, brique 1 (D-317, SPEC §7 « Vues de charge », point 2) : données fines de charge, lecture seule.
 * Seul endroit où s'appliquent les droits de lecture des projets et la règle des ressources (D-154 (4)).
 * Aucun montant : ni coût, ni taux, ni vendu, ni marge.
 */
import type { Db } from '../db/erreurs.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { estChef } from '../auth/user.js';
import { joursAbsence, joursEntiers, type JourAbsence } from '../planning/absences.js';
import { lireArbreWbs } from '../planning/arbre-wbs.js';
import { MAX_ID } from '../planning/identifiant.js';
import { listerMois, type FiltreEquipe } from '../planning/plan-de-charge.js';
import { projetsVisibles, type Acteur } from '../planning/projets.js';
import type { ChargeFine } from './regroupement.js';

/** Valeurs en centièmes : somme exacte, conversion en nombre à la sortie. */
const cents = (texte: string): number => Math.round(Number(texte) * 100);
const jours = (c: number): number => c / 100;

/** Nombre de jours ouvrés (jour travaillé, non férié) de chaque mois. */
function joursOuvres(mois: string[], travailles: number[], feries: Set<string>): number[] {
  return mois.map((m) => {
    const [a, mm] = m.split('-').map(Number) as [number, number];
    const fin = new Date(Date.UTC(a, mm, 0)).getUTCDate();
    let n = 0;
    for (let j = 1; j <= fin; j += 1) {
      const date = new Date(Date.UTC(a, mm - 1, j));
      const iso = date.getUTCDay() === 0 ? 7 : date.getUTCDay();
      const cle = `${m}-${String(j).padStart(2, '0')}`;
      if (travailles.includes(iso) && !feries.has(cle)) n += 1;
    }
    return n;
  });
}

/** Jour ouvré d'un calendrier : jour travaillé (ISO 1 à 7), non férié. */
function estOuvre(jour: string, travailles: number[], feries: Set<string>): boolean {
  const j = new Date(`${jour}T00:00:00Z`).getUTCDay();
  return travailles.includes(j === 0 ? 7 : j) && !feries.has(jour);
}

/**
 * Capacité retirée par les absences, en centièmes, par mois (SPEC §4 « Absences et charge depuis le taux »,
 * points 3 et 24, D-278) : un jour ouvré d'absence en journée entière retire la capacité ; une demi-journée en
 * retire ce qui dépasse la moitié plancher au centième ; un jour non ouvré ou férié ne retire rien.
 */
function retraitAbsences(
  mois: string[],
  absences: JourAbsence[],
  capacite: number,
  travailles: number[],
  feries: Set<string>,
): number[] {
  const retrait = mois.map(() => 0);
  const entiers = joursEntiers(absences);
  const vus = new Set<string>();
  for (const a of absences) {
    if (vus.has(a.jour)) continue;
    vus.add(a.jour);
    const i = mois.indexOf(a.jour.slice(0, 7));
    if (i < 0 || !estOuvre(a.jour, travailles, feries)) continue;
    retrait[i]! += entiers.has(a.jour) ? capacite : capacite - Math.floor(capacite / 2);
  }
  return retrait;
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
interface AnneePrevisionnelle {
  n: number[];
  total: number;
}

function anneePrevisionnelle(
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
function abattementConges(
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

const comparer = (x: string, y: string): number => {
  const a = x.toLowerCase();
  const b = y.toLowerCase();
  return a < b ? -1 : a > b ? 1 : 0;
};

interface LigneSql {
  ressource_id: number;
  projet_id: number;
  element_id: number;
  mois: string;
  reel: string;
  planifie: string;
}

/**
 * Disponible du mois : jours ouvrés × capacité, absences déduites (D-154 (3), D-278), forfait de congés prévisionnels
 * déduit au-delà de la bascule (D-441), borné à 0, pour chaque utilisateur et
 * chaque mois de `mois` (liste de mois consécutifs AAAA-MM). Partagé avec la photo d'un arrêté (D-341).
 */
export async function lireDisponibles(
  db: Db,
  utilisateurs: { id: number; capacite: string; calendrier_id: number }[],
  mois: string[],
): Promise<{ ressource_id: number; mois: string; disponible: number }[]> {
  const { rows: calendriers } = await db.query<{
    id: number;
    jours_travailles: number[];
    conges_annuels: number;
    conges_connus_jusqu_au: string | null;
  }>(
    `SELECT id, jours_travailles, conges_annuels::float8 AS conges_annuels,
            to_char(conges_connus_jusqu_au, 'YYYY-MM-DD') AS conges_connus_jusqu_au
       FROM calendrier`,
  );
  // Forfait de congés (D-441) : il faut les années civiles entières (fériés et congés posés de toute l'année), pour les
  // seuls utilisateurs d'un calendrier à forfait (SEC-152).
  const aForfait = new Set(calendriers.filter((c) => c.conges_annuels > 0).map((c) => c.id));
  const forfait = utilisateurs.some((u) => aForfait.has(u.calendrier_id));
  const [aFin, mFin] = mois[mois.length - 1]!.split('-').map(Number) as [number, number];
  const d = forfait ? `${mois[0]!.slice(0, 4)}-01-01` : `${mois[0]!}-01`;
  const f = new Date(Date.UTC(forfait ? aFin + 1 : aFin, forfait ? 0 : mFin, 1))
    .toISOString()
    .slice(0, 10);
  const { rows: feries } = await db.query<{ calendrier_id: number; jour: string }>(
    `SELECT calendrier_id, to_char(jour, 'YYYY-MM-DD') AS jour FROM calendrier_ferie
      WHERE jour >= $1::date AND jour < $2::date`,
    [d, f],
  );
  const ouvres = new Map<number, number[]>();
  const feriesDe = new Map<number, Set<string>>();
  const travaillesDe = new Map<number, number[]>();
  const calendrierDe = new Map(calendriers.map((c) => [c.id, c]));
  for (const c of calendriers) {
    const set = new Set(feries.filter((x) => x.calendrier_id === c.id).map((x) => x.jour));
    feriesDe.set(c.id, set);
    travaillesDe.set(c.id, c.jours_travailles);
    ouvres.set(c.id, joursOuvres(mois, c.jours_travailles, set));
  }
  const dernier = new Date(Date.parse(`${f}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
  const absencesDe = new Map<number, JourAbsence[]>();
  const premierMois = `${mois[0]!}-01`;
  const finMois = new Date(Date.UTC(aFin, mFin, 0)).toISOString().slice(0, 10);
  const lots = [
    {
      ids: utilisateurs.filter((u) => !aForfait.has(u.calendrier_id)),
      du: premierMois,
      au: finMois,
    },
    { ids: utilisateurs.filter((u) => aForfait.has(u.calendrier_id)), du: d, au: dernier },
  ];
  for (const lot of lots) {
    if (lot.ids.length === 0) continue;
    for (const a of await joursAbsence(
      db,
      lot.ids.map((u) => u.id),
      lot.du,
      lot.au,
    )) {
      absencesDe.set(a.ressource_id, [...(absencesDe.get(a.ressource_id) ?? []), a]);
    }
  }
  const anneesDe = new Map<string, AnneePrevisionnelle>();
  return utilisateurs.flatMap((u) => {
    const capacite = cents(u.capacite);
    const ouvresU = ouvres.get(u.calendrier_id) ?? mois.map(() => 0);
    const absences = absencesDe.get(u.id) ?? [];
    const travailles = travaillesDe.get(u.calendrier_id) ?? [];
    const feriesU = feriesDe.get(u.calendrier_id) ?? new Set<string>();
    const retrait = retraitAbsences(mois, absences, capacite, travailles, feriesU);
    const cal = calendrierDe.get(u.calendrier_id);
    const bascule = cal?.conges_connus_jusqu_au ?? null;
    const annees = (annee: number): AnneePrevisionnelle => {
      const cle = `${u.calendrier_id}:${annee}`;
      let a = anneesDe.get(cle);
      if (!a) {
        a = anneePrevisionnelle(annee, bascule, travailles, feriesU);
        anneesDe.set(cle, a);
      }
      return a;
    };
    const abattement = abattementConges(
      mois,
      Math.round((cal?.conges_annuels ?? 0) * 100),
      annees,
      absences,
      capacite,
      travailles,
      feriesU,
    );
    return mois.map((m, i) => ({
      ressource_id: u.id,
      mois: m,
      disponible: jours(Math.max(0, ouvresU[i]! * capacite - retrait[i]! - abattement[i]!)),
    }));
  });
}

/** WBS des éléments des projets : calcul partagé (`planning/arbre-wbs.ts`), réexporté pour ses appelants. */
export { lireArbreWbs };

/**
 * Données fines de charge sur `n` mois (12 par défaut, §12.7 point 28) à partir de `debut` (AAAA-MM), filtre d'équipe
 * appliqué.
 */
export async function lireChargeFine(
  db: Db,
  acteur: Acteur,
  { debut, filtre, n = 12 }: { debut: string; filtre: FiltreEquipe; n?: number },
): Promise<ChargeFine> {
  const mois = listerMois(debut, n);
  const vide: ChargeFine = {
    mois,
    ressources: [],
    projets: [],
    activites: [],
    disponibles: [],
    lignes: [],
  };
  const d = `${mois[0]!}-01`;
  const [aFin, mFin] = mois[n - 1]!.split('-').map(Number) as [number, number];
  const f = new Date(Date.UTC(aFin, mFin, 1)).toISOString().slice(0, 10);

  // Charge par ressource, activité et mois ; modèles jamais (D-154 (5)) ; sommes et conversions en SQL.
  const { rows: brutes } = await db.query<LigneSql>(
    `WITH brut AS (
       SELECT s.ressource_id, s.activite_id, to_char(t.jour, 'YYYY-MM') AS mois,
              0::numeric AS reel, t.charge AS planifie
         FROM travail_planifie t
         JOIN assignation s ON s.id = t.assignation_id
        WHERE t.jour >= $1::date AND t.jour < $2::date
       UNION ALL
       SELECT s.ressource_id, s.activite_id, to_char(i.jour, 'YYYY-MM'), i.charge, 0::numeric
         FROM imputation i
         JOIN assignation s ON s.id = i.assignation_id
        WHERE i.jour >= $1::date AND i.jour < $2::date)
     SELECT b.ressource_id, e.projet_id, e.id AS element_id, b.mois,
            sum(b.reel)::text AS reel, sum(b.planifie)::text AS planifie
       FROM brut b
       JOIN element e ON e.id = b.activite_id
       JOIN projet p ON p.id = e.projet_id
      WHERE NOT p.est_modele
      GROUP BY b.ressource_id, e.projet_id, e.id, b.mois`,
    [d, f],
  );

  // Droits (appliqués ici seulement) : l'administrateur, le chef de projet et le leader métier lisent tous les
  // projets (D-265) ; tout autre rôle ne garde que les projets qu'il lit (le rôle ressource est refusé avant).
  const lisibles =
    acteur.role === 'administrateur' || estChef(acteur.role)
      ? null
      : new Set((await projetsVisibles(db, acteur)).map((p) => p.id));
  const charges = brutes.filter((l) => lisibles === null || lisibles.has(l.projet_id));

  const conditions: string[] = [];
  const params: unknown[] = [[...new Set(charges.map((c) => c.ressource_id))]];
  if (filtre.genre === 'aucune') conditions.push('u.equipe_id IS NULL');
  if (filtre.genre === 'equipe') {
    // Identifiant hors plage : équipe inconnue, sans interroger la base.
    if (filtre.id > MAX_ID) return vide;
    params.push(filtre.id);
    conditions.push(`u.equipe_id = $2`);
  }
  // Ressources (D-154 (4)) : actifs `est_ressource`, plus tout utilisateur à charge non nulle dans la période.
  const { rows: utilisateurs } = await db.query<{
    id: number;
    nom: string;
    actif: boolean;
    equipe_id: number | null;
    capacite: string;
    calendrier_id: number;
  }>(
    `SELECT u.id, ${nomAffiche('u')} AS nom, u.actif, u.equipe_id, u.capacite::text AS capacite, u.calendrier_id
       FROM utilisateur u
      WHERE ((u.est_ressource AND u.actif) OR u.id = ANY($1::int[]))
        ${conditions.map((c) => `AND ${c}`).join(' ')}`,
    params,
  );
  utilisateurs.sort((x, y) => comparer(x.nom, y.nom) || x.id - y.id);
  const listes = new Set(utilisateurs.map((u) => u.id));
  const lignes = charges.filter((l) => listes.has(l.ressource_id));

  const disponibles = await lireDisponibles(db, utilisateurs, mois);

  // Projets et activités portés par les lignes ; WBS calculé comme dans le Gantt (parcours en profondeur).
  const idsProjets = [...new Set(lignes.map((l) => l.projet_id))];
  const idsActivites = new Set(lignes.map((l) => l.element_id));
  const { rows: projets } = await db.query<{ projet_id: number; code: string; nom: string }>(
    'SELECT id AS projet_id, code, nom FROM projet WHERE id = ANY($1::int[])',
    [idsProjets],
  );
  projets.sort((x, y) => comparer(x.code, y.code) || x.projet_id - y.projet_id);
  const arbre = await lireArbreWbs(db, idsProjets);
  const rangProjet = new Map(projets.map((p, i) => [p.projet_id, i]));
  const activites = arbre
    .filter((a) => idsActivites.has(a.element_id))
    .map((a, i) => ({ a, i }))
    .sort((x, y) => rangProjet.get(x.a.projet_id)! - rangProjet.get(y.a.projet_id)! || x.i - y.i)
    .map(({ a }) => a);

  return {
    mois,
    ressources: utilisateurs.map((u) => ({
      ressource_id: u.id,
      nom: u.nom,
      actif: u.actif,
      equipe_id: u.equipe_id,
    })),
    projets,
    activites,
    disponibles,
    lignes: lignes.map((l) => ({
      ressource_id: l.ressource_id,
      projet_id: l.projet_id,
      element_id: l.element_id,
      mois: l.mois,
      planifie: jours(cents(l.planifie)),
      reel: jours(cents(l.reel)),
    })),
  };
}

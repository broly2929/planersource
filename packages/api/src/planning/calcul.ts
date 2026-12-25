import { calculer, type Entree, type Mode, type Sortie } from '@planersource/engine';
import type { Db } from '../db/erreurs.js';
import { lireLiensDistants } from '../interco/liens.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { joursAbsence, type JourAbsence, type Portion } from './absences.js';
import {
  abattementConges,
  anneePrevisionnelle,
  moisDecoupe,
  tranchesConges,
  type MoisDecoupe,
  type PeriodeConges,
  type AnneePrevisionnelle,
} from './conges-previsionnels.js';
import { lireRestesCommuns, sqlTravailPropre } from './enveloppes.js';
import { redaterJalonsClos } from './jalons-clos.js';
import { listerMois } from './plan-de-charge.js';

/** Années de l'horizon du calcul (D-440 ; avant : 3 ans, D-042 (5)). */
const ANNEES_HORIZON = 10;

/** Horizon du calcul : D0 + 10 ans (le 29 février devient le 28 février). */
export function horizonDe(d0: string): string {
  const [annee, mois, jour] = d0.split('-') as [string, string, string];
  const j = mois === '02' && jour === '29' ? '28' : jour;
  return `${Number(annee) + ANNEES_HORIZON}-${mois}-${j}`;
}

/** Lundi de la semaine ISO d'un jour (le plafond de projet compte les jours de toute la semaine). */
function lundiDe(jour: string): string {
  const d = new Date(`${jour}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

const finDeMois = (mois: string): string =>
  new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0))
    .toISOString()
    .slice(0, 10);

const lendemain = (jour: string): string =>
  new Date(Date.parse(`${jour}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

interface CalendrierLu {
  id: number;
  jours: number[];
  feries: string[];
  forfait: number;
  bascule: string | null;
  profil: PeriodeConges[];
}

/** Une période du profil commence ou finit dans le mois AAAA-MM : l'abattement y est donné par tranches (D-496). */
const decoupe = (profil: PeriodeConges[], mois: string): boolean =>
  profil.some((p) => p.du.startsWith(mois.slice(5)) || p.au.startsWith(mois.slice(5)));

/**
 * Congés prévisionnels donnés au moteur (D-455, SPEC §4 « Congés prévisionnels dans le calcul », point 1) : par
 * ressource d'un calendrier à forfait, abattement de chaque mois de D0 à l'horizon, sur ses jours postérieurs à la
 * bascule. `absences` : celles de ces ressources, années civiles entières.
 */
function abattementsDe(
  ressources: { id: number; capacite: number; calendrier_id: number }[],
  calendriers: CalendrierLu[],
  absences: ReadonlyMap<number, JourAbsence[]>,
  mois: string[],
): Map<number, { debut: string; fin: string; charge: number }[]> {
  const resultat = new Map<number, { debut: string; fin: string; charge: number }[]>();
  for (const c of calendriers) {
    if (c.forfait <= 0) continue;
    const feries = new Set(c.feries);
    // jours prévisionnels partagés entre les ressources du calendrier (SEC-152)
    const lues = new Map<number, AnneePrevisionnelle>();
    const annees = (annee: number): AnneePrevisionnelle => {
      let a = lues.get(annee);
      if (!a) {
        a = anneePrevisionnelle(annee, c.bascule, c.jours, feries, c.profil, c.forfait);
        lues.set(annee, a);
      }
      return a;
    };
    // mois découpés, partagés de même (SEC-171)
    const decoupes = new Map<string, MoisDecoupe>();
    const decoupeDe = (m: string, poids: (jour: string) => number): MoisDecoupe => {
      let d = decoupes.get(m);
      if (!d) {
        d = moisDecoupe(m, c.bascule, c.profil, poids, c.jours, feries);
        decoupes.set(m, d);
      }
      return d;
    };
    const apres = c.bascule === null ? null : lendemain(c.bascule);
    for (const r of ressources) {
      if (r.calendrier_id !== c.id) continue;
      const parMois = new Map<string, JourAbsence[]>();
      for (const a of absences.get(r.id) ?? []) {
        const siennes = parMois.get(a.jour.slice(0, 7));
        if (siennes) siennes.push(a);
        else parMois.set(a.jour.slice(0, 7), [a]);
      }
      const charges = abattementConges(
        mois,
        c.forfait,
        annees,
        absences.get(r.id) ?? [],
        r.capacite,
        c.jours,
        feries,
      );
      resultat.set(
        r.id,
        mois.flatMap((m, i) => {
          const poids = annees(Number(m.slice(0, 4))).profil?.poids;
          if (poids && charges[i]! > 0 && decoupe(c.profil, m)) {
            return tranchesConges(
              decoupeDe(m, poids),
              charges[i]!,
              parMois.get(m) ?? [],
              r.capacite,
            );
          }
          const premier = `${m}-01`;
          const debut = apres !== null && apres > premier ? apres : premier;
          return charges[i]! > 0 ? [{ debut, fin: finDeMois(m), charge: charges[i]! }] : [];
        }),
      );
    }
  }
  return resultat;
}

/**
 * Ensemble calculé (D-318, SPEC §6 « Calcul global » point 1) : projets ordinaires dont ni le projet ni un
 * ancêtre n'est clos, sous-projets compris. Seule fonction de cet ensemble : calcul et nombre de projets.
 */
export async function ensembleCalcule(db: Db): Promise<number[]> {
  const { rows } = await db.query<{ id: number }>(
    `WITH RECURSIVE ouverts (id) AS (
       SELECT id FROM projet WHERE parent_id IS NULL AND NOT clos AND NOT est_modele
       UNION
       SELECT p.id FROM projet p JOIN ouverts o ON p.parent_id = o.id
        WHERE NOT p.clos AND NOT p.est_modele)
     SELECT id FROM ouverts ORDER BY id`,
  );
  return rows.map((r) => r.id);
}

/**
 * Entrées du moteur (D-044 6). Toutes les conversions de numeric en entiers (centièmes) se font en
 * SQL : jamais Number sur un numeric.
 */
async function charger(db: Db, effectifs: number[], d0: string): Promise<Entree> {
  const lire = async <T extends object>(sql: string, params: unknown[] = []): Promise<T[]> =>
    (await db.query<T>(sql, params)).rows;
  const calendriers = await lire<{
    id: number;
    jours: number[];
    feries: string[];
    est_defaut: boolean;
    forfait: number;
    bascule: string | null;
    profil: PeriodeConges[];
  }>(
    `SELECT c.id, c.jours_travailles::int[] AS jours, c.est_defaut,
            (c.conges_annuels * 100)::int AS forfait, c.conges_connus_jusqu_au::text AS bascule,
            c.profil_conges AS profil,
            COALESCE((SELECT array_agg(f.jour::text ORDER BY f.jour)
                        FROM calendrier_ferie f WHERE f.calendrier_id = c.id), '{}') AS feries
       FROM calendrier c ORDER BY c.id`,
  );
  const ressources = await lire<{ id: number; capacite: number; calendrier_id: number }>(
    `SELECT id, (capacite * 100)::int AS capacite, calendrier_id
       FROM utilisateur WHERE est_ressource ORDER BY id`,
  );
  // Efficacités (D-446, SPEC §5.6 « EQUIPE, API et stockage » point 4) : en centièmes (100 = 1), lues par le
  // seul mode EQUIPE du moteur ; SEC-157 : seules celles des ressources assignées à une activité EQUIPE
  // ouverte des projets calculés, finissant au plus tôt le lundi de la semaine de D0.
  const efficacites = new Map<number, { debut: string; fin?: string; valeur: number }[]>();
  for (const e of await lire<{
    utilisateur_id: number;
    debut: string;
    fin: string | null;
    valeur: number;
  }>(
    `SELECT f.utilisateur_id, f.debut::text AS debut, f.fin::text AS fin,
            (f.valeur * 100)::int AS valeur
       FROM efficacite f JOIN utilisateur u ON u.id = f.utilisateur_id
      WHERE u.est_ressource AND (f.fin IS NULL OR f.fin >= $2::date)
        AND EXISTS (
              SELECT 1 FROM assignation s
                JOIN activite a ON a.id = s.activite_id
                JOIN element e ON e.id = a.id
               WHERE s.ressource_id = f.utilisateur_id AND e.projet_id = ANY($1)
                 AND a.mode = 'EQUIPE' AND NOT COALESCE(a.close, false))
      ORDER BY f.utilisateur_id, f.debut, f.id`,
    [effectifs, lundiDe(d0)],
  )) {
    efficacites.set(e.utilisateur_id, [
      ...(efficacites.get(e.utilisateur_id) ?? []),
      { debut: e.debut, ...(e.fin ? { fin: e.fin } : {}), valeur: e.valeur },
    ]);
  }
  // Absences (D-276, point 3) : toutes celles des ressources, jour par jour, à partir de la semaine de D0.
  // SEC-21 : bornées à l'horizon du calcul, regroupées par ressource.
  // D-455 : pour les ressources d'un calendrier à forfait, années civiles entières (congés posés de l'année) ; le
  // moteur reçoit alors les absences des mois entiers de D0 et de l'horizon.
  const horizon = horizonDe(d0);
  const lundi = lundiDe(d0);
  const mois = listerMois(d0.slice(0, 7), ANNEES_HORIZON * 12 + 1);
  const premierJour = `${mois[0]!}-01`;
  const aForfait = new Set(calendriers.filter((c) => c.forfait > 0).map((c) => c.id));
  const avecForfait = new Set(
    ressources.filter((r) => aForfait.has(r.calendrier_id)).map((r) => r.id),
  );
  const annees: [string, string] = [`${lundi.slice(0, 4)}-01-01`, `${horizon.slice(0, 4)}-12-31`];
  const lues = new Map<number, JourAbsence[]>();
  const ajouter = (a: JourAbsence): void => {
    const liste = lues.get(a.ressource_id);
    if (liste) liste.push(a);
    else lues.set(a.ressource_id, [a]);
  };
  const sansForfait = ressources.filter((r) => !avecForfait.has(r.id)).map((r) => r.id);
  for (const a of await joursAbsence(db, sansForfait, lundi, horizon)) ajouter(a);
  if (avecForfait.size > 0) {
    for (const a of await joursAbsence(db, [...avecForfait], ...annees)) ajouter(a);
  }
  const debutAbsences = lundi < premierJour ? lundi : premierJour;
  const finAbsences = finDeMois(horizon.slice(0, 7));
  const absences = new Map<number, { jour: string; portion: Portion }[]>();
  for (const [id, liste] of lues) {
    const gardees = liste.filter((a) => a.jour >= debutAbsences && a.jour <= finAbsences);
    if (gardees.length > 0) {
      absences.set(
        id,
        gardees.map((a) => ({ jour: a.jour, portion: a.portion })),
      );
    }
  }
  const abattements = abattementsDe(ressources, calendriers, lues, mois);
  const projets = await lire<{
    id: number;
    parent_id: number | null;
    date_debut: string;
  }>('SELECT id, parent_id, date_debut FROM projet WHERE id = ANY($1) ORDER BY id', [effectifs]);
  // Ordre de projet (D-287, SPEC §5.10 point 5) : rangs depuis la racine, ancêtres non calculés compris.
  const arbre = new Map(
    (
      await lire<{ id: number; parent_id: number | null; rang: number }>(
        'SELECT id, parent_id, rang FROM projet',
        [],
      )
    ).map((p) => [p.id, p]),
  );
  const ordreDe = (id: number): number[] => {
    const p = arbre.get(id)!;
    return p.parent_id === null ? [p.rang] : [...ordreDe(p.parent_id), p.rang];
  };
  const affectations = await lire<{
    projet_id: number;
    ressource_id: number;
    taux: number;
    date_debut: string | null;
    date_fin: string | null;
  }>(
    `SELECT projet_id, ressource_id, (taux * 100)::int AS taux, date_debut, date_fin
       FROM affectation_projet WHERE projet_id = ANY($1) ORDER BY id`,
    [effectifs],
  );
  const elements = await lire<{
    id: number;
    projet_id: number;
    type: 'activite' | 'jalon';
    parent_id: number | null;
    rang: number;
    mode: Mode | null;
    priorite: number | null;
    close: boolean | null;
    debut_valide: string | null;
    fin_valide: string | null;
    duree_validee: number | null;
    borne_apres_id: number | null;
    borne_avant_id: number | null;
    nature: 'flottant' | 'fixe' | null;
    date_validee: string | null;
  }>(
    `SELECT e.id, e.projet_id, e.type, e.parent_id, e.rang,
            a.mode, a.priorite, a.close, a.debut_valide, a.fin_valide, a.duree_validee,
            a.borne_apres_id, a.borne_avant_id, j.type AS nature, j.date_validee
       FROM element e LEFT JOIN activite a ON a.id = e.id LEFT JOIN jalon j ON j.id = e.id
      WHERE e.projet_id = ANY($1) ORDER BY e.id`,
    [effectifs],
  );
  // Charge commune restante des activités EQUIPE (D-446 point 4 ; activité parente : D-517 point 3).
  const restesCommuns = await lireRestesCommuns(db, effectifs);
  const dependances = await lire<{
    predecesseur_id: number;
    successeur_id: number;
    type: 'FD' | 'DD' | 'FF';
    delai: number;
  }>(
    `SELECT predecesseur_id, successeur_id, type, delai
       FROM dependance WHERE projet_id = ANY($1) ORDER BY id`,
    [effectifs],
  );
  // Prédécesseurs externes (SPEC §5.1, D-303) : prédécesseurs hors des projets calculés de dépendances dont
  // le successeur est calculé ; dates planifiées enregistrées (jalon : sa date ; parent : ses dates
  // agrégées), ou aucune date.
  const externes = await lire<{ id: number; debut: string | null; fin: string | null }>(
    `SELECT e.id, COALESCE(a.debut_planifie, j.date_planifiee)::text AS debut,
            COALESCE(a.fin_planifiee, j.date_planifiee)::text AS fin
       FROM element e LEFT JOIN activite a ON a.id = e.id LEFT JOIN jalon j ON j.id = e.id
      WHERE NOT (e.projet_id = ANY($1))
        AND e.id IN (SELECT predecesseur_id FROM dependance WHERE projet_id = ANY($1))
      ORDER BY e.id`,
    [effectifs],
  );
  // Jalons d'une autre instance (SPEC §14 point 5) : prédécesseurs externes en FD, datés par la dernière copie. Leur
  // identifiant est celui du lien, en négatif : jamais celui d'un élément.
  const jalonsDistants = (await lireLiensDistants(db, effectifs)).filter(
    (l) => l.nature === 'jalon',
  );
  const assignations = await lire<{
    id: number;
    activite_id: number;
    ressource_id: number;
    taux: number;
    charge: number;
    charge_reelle: number;
    reste: number;
    charge_depuis_taux: boolean;
    temps_restant: boolean;
  }>(
    `SELECT id, activite_id, ressource_id, (taux * 100)::int AS taux,
            (charge_assignee * 100)::int AS charge, (charge_reelle * 100)::int AS charge_reelle,
            (reste_a_faire * 100)::int AS reste, charge_depuis_taux,
            (imputation_auto AND imputation_auto_mode = 'reste') AS temps_restant
       FROM assignation WHERE projet_id = ANY($1) ORDER BY id`,
    [effectifs],
  );
  // Travail externe : planifié et réel (imputations, D-118 (10)) des assignations des autres projets.
  const externe = await lire<{ ressource_id: number; jour: string; charge: number }>(
    `SELECT s.ressource_id, t.jour::text AS jour, (t.charge * 100)::int AS charge
       FROM travail_planifie t JOIN assignation s ON s.id = t.assignation_id
      WHERE NOT (s.projet_id = ANY($1))
      UNION ALL
     SELECT s.ressource_id, i.jour::text, (i.charge * 100)::int
       FROM imputation i JOIN assignation s ON s.id = i.assignation_id
      WHERE NOT (s.projet_id = ANY($1))`,
    [effectifs],
  );
  // Travail réel (D-118 (10)) : toutes les imputations des assignations des projets lus, quel que soit
  // le statut de la feuille.
  const reel = await lire<{ assignation_id: number; jour: string; charge: number }>(
    `SELECT i.assignation_id, i.jour::text AS jour, (i.charge * 100)::int AS charge
       FROM imputation i JOIN assignation s ON s.id = i.assignation_id
      WHERE s.projet_id = ANY($1) ORDER BY i.assignation_id, i.jour`,
    [effectifs],
  );
  const saisies = await lire<{ assignation_id: number; jour: string; demi_journee: string }>(
    `SELECT s.assignation_id, s.jour::text AS jour, s.demi_journee
       FROM saisie_manuelle s JOIN assignation a ON a.id = s.assignation_id
      WHERE a.projet_id = ANY($1)
      ORDER BY s.assignation_id, s.jour, s.demi_journee`,
    [effectifs],
  );

  return {
    d0,
    horizon,
    calendriers: calendriers.map((c) => ({ id: c.id, joursTravailles: c.jours, feries: c.feries })),
    calendrierDefautId: calendriers.find((c) => c.est_defaut)!.id,
    ressources: ressources.map((r) => {
      const siennes = absences.get(r.id);
      return {
        id: r.id,
        capacite: r.capacite,
        calendrierId: r.calendrier_id,
        ...(siennes ? { absences: siennes } : {}),
        ...(abattements.get(r.id)?.length ? { abattements: abattements.get(r.id)! } : {}),
        ...(efficacites.has(r.id) ? { efficacites: efficacites.get(r.id)! } : {}),
      };
    }),
    projets: projets.map((p) => ({
      id: p.id,
      parentId: p.parent_id,
      ordre: ordreDe(p.id),
      debut: p.date_debut,
      affectations: affectations
        .filter((a) => a.projet_id === p.id)
        .map((a) => ({
          ressourceId: a.ressource_id,
          taux: a.taux,
          ...(a.date_debut ? { debut: a.date_debut } : {}),
          ...(a.date_fin ? { fin: a.date_fin } : {}),
        })),
    })),
    elements: elements.map((e) =>
      e.type === 'activite'
        ? {
            type: 'activite' as const,
            id: e.id,
            projetId: e.projet_id,
            parentId: e.parent_id,
            rang: e.rang,
            mode: e.mode!,
            priorite: e.priorite!,
            close: e.close!,
            ...(e.debut_valide ? { debutValide: e.debut_valide } : {}),
            ...(e.fin_valide ? { finValide: e.fin_valide } : {}),
            ...(e.duree_validee !== null ? { dureeValidee: e.duree_validee } : {}),
            // bornes d'une activité étalée (D-296, SPEC §5.1) ; borne manquante : entree_invalide du moteur
            ...(e.borne_apres_id !== null ? { borneApres: e.borne_apres_id } : {}),
            ...(e.borne_avant_id !== null ? { borneAvant: e.borne_avant_id } : {}),
            // charge commune restante d'une activité EQUIPE (D-446)
            ...(restesCommuns.has(e.id) ? { resteCommun: restesCommuns.get(e.id)! } : {}),
          }
        : {
            type: 'jalon' as const,
            id: e.id,
            projetId: e.projet_id,
            parentId: e.parent_id,
            rang: e.rang,
            nature: e.nature!,
            ...(e.date_validee ? { dateValidee: e.date_validee } : {}),
          },
    ),
    dependances: [
      ...dependances.map((d) => ({
        predecesseurId: d.predecesseur_id,
        successeurId: d.successeur_id,
        type: d.type,
        delai: d.delai,
      })),
      ...jalonsDistants.map((l) => ({
        predecesseurId: -l.id,
        successeurId: l.element_id,
        type: 'FD' as const,
        delai: l.delai,
      })),
    ],
    assignations: assignations.map((a) => ({
      id: a.id,
      activiteId: a.activite_id,
      ressourceId: a.ressource_id,
      taux: a.taux,
      charge: a.charge,
      chargeReelle: a.charge_reelle,
      resteAFaire: a.reste,
      ...(a.charge_depuis_taux ? { chargeDepuisTaux: true } : {}),
      // temps restant (D-423, SPEC §4 point 51) : passe C du moteur
      ...(a.temps_restant ? { tempsRestant: true } : {}),
    })),
    travailReel: reel.map((t) => ({
      assignationId: t.assignation_id,
      jour: t.jour,
      charge: t.charge,
    })),
    travailExterne: externe.map((t) => ({
      ressourceId: t.ressource_id,
      jour: t.jour,
      charge: t.charge,
    })),
    saisies: saisies.map((x) => ({
      assignationId: x.assignation_id,
      jour: x.jour,
      demiJournee: x.demi_journee as 'matin' | 'apres_midi',
      charge: 50,
    })),
    predecesseursExternes: [
      ...externes,
      ...jalonsDistants.map((l) => ({ id: -l.id, debut: l.date, fin: l.date })),
    ].map((x) =>
      x.debut !== null && x.fin !== null ? { id: x.id, debut: x.debut, fin: x.fin } : { id: x.id },
    ),
  };
}

/**
 * Travail planifié périmé (D-456, SPEC §6 « Calcul global » point 1) : une activité close n'a plus de travail planifié ;
 * dans un projet hors calcul (clos), il n'était jamais purgé. Supprimé avant la lecture du travail externe ; modèles
 * exceptés.
 */
async function purgerPlanifieClos(db: Db): Promise<void> {
  await db.query(
    `DELETE FROM travail_planifie t
      USING assignation s
       JOIN activite a ON a.id = s.activite_id
       JOIN projet p ON p.id = s.projet_id
      WHERE t.assignation_id = s.id AND a.close AND NOT p.est_modele`,
  );
}

/**
 * Agrégat de dates (§5.8) des éléments `sous (racine, id)` : dates enregistrées des feuilles et des jalons, travail propre
 * d'une activité parente (enveloppe, D-517 point 7). À compléter par `GROUP BY s.racine`.
 */
const AGREGAT = `
  SELECT s.racine, min(CASE WHEN f.parente THEN o.debut ELSE COALESCE(a.debut_planifie, j.date_planifiee) END) AS debut,
         max(CASE WHEN f.parente THEN o.fin ELSE COALESCE(a.fin_planifiee, j.date_planifiee) END) AS fin
    FROM sous s LEFT JOIN activite a ON a.id = s.id LEFT JOIN jalon j ON j.id = s.id
    CROSS JOIN LATERAL (SELECT EXISTS (SELECT 1 FROM element c WHERE c.parent_id = s.id) AS parente) f
    LEFT JOIN LATERAL ${sqlTravailPropre('s.id')} o ON f.parente`;

/**
 * Dates planifiées des activités closes hors calcul (D-458, SPEC §6 « Calcul global » point 1) : comme dans le moteur
 * (§5.1), bornes du travail réel d'une feuille close, aucune date sans réel, drapeaux vides ; puis agrégation (§5.8)
 * des activités parentes et des projets hors calcul au-dessus des seules feuilles corrigées et de leurs jalons. Avant la lecture des
 * prédécesseurs externes ; modèles exceptés.
 */
async function redaterActivitesCloses(db: Db, effectifs: number[]): Promise<void> {
  const { rows } = await db.query<{ id: number }>(
    `UPDATE activite SET debut_planifie = r.debut, fin_planifiee = r.fin, drapeaux = '{}'
       FROM (SELECT a.id, min(i.jour) AS debut, max(i.jour) AS fin
               FROM activite a
               JOIN element e ON e.id = a.id
               JOIN projet p ON p.id = e.projet_id
               LEFT JOIN assignation s ON s.activite_id = a.id
               LEFT JOIN imputation i ON i.assignation_id = s.id
              WHERE a.close AND NOT p.est_modele AND NOT (p.id = ANY($1))
                AND NOT EXISTS (SELECT 1 FROM element c WHERE c.parent_id = a.id)
              GROUP BY a.id) r
      WHERE activite.id = r.id
        AND (activite.debut_planifie IS DISTINCT FROM r.debut
             OR activite.fin_planifiee IS DISTINCT FROM r.fin OR activite.drapeaux <> '{}')
      RETURNING activite.id`,
    [effectifs],
  );
  // enveloppes closes (D-517 point 7) : leur propre réel s'ajoute aux dates de leur détail, corrigées ci-dessus
  const { rows: enveloppes } = await db.query<{ id: number }>(
    `WITH RECURSIVE sous (racine, id) AS (
       SELECT a.id, a.id FROM activite a
         JOIN element e ON e.id = a.id
         JOIN projet p ON p.id = e.projet_id
        WHERE a.close AND NOT p.est_modele AND NOT (p.id = ANY($1))
          AND EXISTS (SELECT 1 FROM element c WHERE c.parent_id = a.id)
          AND EXISTS (SELECT 1 FROM assignation s WHERE s.activite_id = a.id)
       UNION ALL
       SELECT s.racine, e.id FROM element e JOIN sous s ON e.parent_id = s.id)
     SELECT a.id FROM (${AGREGAT} GROUP BY s.racine) r JOIN activite a ON a.id = r.racine
      WHERE a.debut_planifie IS DISTINCT FROM r.debut OR a.fin_planifiee IS DISTINCT FROM r.fin
         OR a.drapeaux <> '{}'`,
    [effectifs],
  );
  if (rows.length + enveloppes.length === 0) return;
  const feuilles = [...rows, ...enveloppes].map((r) => r.id);
  // jalons flottants placés après elles (D-491), avant l'agrégation
  const corrigees = [...feuilles, ...(await redaterJalonsClos(db, effectifs, feuilles))];
  await db.query(
    `WITH RECURSIVE parents (id) AS (
       SELECT parent_id FROM element WHERE id = ANY($1) AND parent_id IS NOT NULL
       UNION
       SELECT id FROM activite WHERE id = ANY($2)
       UNION
       SELECT e.parent_id FROM element e JOIN parents p ON e.id = p.id WHERE e.parent_id IS NOT NULL),
     sous (racine, id) AS (
       SELECT id, id FROM parents
       UNION ALL
       SELECT s.racine, e.id FROM element e JOIN sous s ON e.parent_id = s.id)
     UPDATE activite SET debut_planifie = r.debut, fin_planifiee = r.fin,
            drapeaux = CASE WHEN close THEN '{}' ELSE drapeaux END
       FROM (${AGREGAT} GROUP BY s.racine) r
      WHERE activite.id = r.racine`,
    [corrigees, enveloppes.map((r) => r.id)],
  );
  await db.query(
    `WITH RECURSIVE touches (id) AS (
       SELECT projet_id FROM element WHERE id = ANY($1)
       UNION
       SELECT p.parent_id FROM projet p JOIN touches t ON p.id = t.id WHERE p.parent_id IS NOT NULL),
     sous_projets (racine, id) AS (
       SELECT id, id FROM touches WHERE NOT (id = ANY($2))
       UNION ALL
       SELECT s.racine, p.id FROM projet p JOIN sous_projets s ON p.parent_id = s.id),
     sous (racine, id) AS (
       SELECT s.racine, e.id FROM sous_projets s JOIN element e ON e.projet_id = s.id)
     UPDATE projet SET debut_planifie = r.debut, fin_planifiee = r.fin
       FROM (${AGREGAT} GROUP BY s.racine) r
      WHERE projet.id = r.racine`,
    [corrigees, effectifs],
  );
}

/** Écriture des résultats (D-044 7) : purge, insertion et mises à jour en bloc ; rien n'est historisé. */
async function ecrire(db: Db, effectifs: number[], sortie: Sortie): Promise<void> {
  await db.query(
    `DELETE FROM travail_planifie
      WHERE assignation_id IN (SELECT id FROM assignation WHERE projet_id = ANY($1))`,
    [effectifs],
  );
  const t = sortie.travail;
  if (t.length > 0) {
    await db.query(
      `INSERT INTO travail_planifie (assignation_id, jour, charge, surcharge)
       SELECT u.a, u.j::date, u.c::numeric / 100, u.s > 0
         FROM unnest($1::int[], $2::text[], $3::int[], $4::int[]) AS u(a, j, c, s)`,
      [
        t.map((x) => x.assignationId),
        t.map((x) => x.jour),
        t.map((x) => x.charge),
        t.map((x) => x.surcharge),
      ],
    );
  }
  const a = sortie.activites;
  if (a.length > 0) {
    await db.query(
      `UPDATE activite SET debut_planifie = u.d::date, fin_planifiee = u.f::date,
              drapeaux = string_to_array(u.dr, ',')
         FROM unnest($1::int[], $2::text[], $3::text[], $4::text[]) AS u(id, d, f, dr)
        WHERE activite.id = u.id`,
      [
        a.map((x) => x.id),
        a.map((x) => x.debut),
        a.map((x) => x.fin),
        a.map((x) => x.drapeaux.join(',')),
      ],
    );
  }
  const j = sortie.jalons;
  if (j.length > 0) {
    await db.query(
      `UPDATE jalon SET date_planifiee = u.d::date, drapeaux = string_to_array(u.dr, ',')
         FROM unnest($1::int[], $2::text[], $3::text[]) AS u(id, d, dr)
        WHERE jalon.id = u.id`,
      [j.map((x) => x.id), j.map((x) => x.date), j.map((x) => x.drapeaux.join(','))],
    );
  }
  const distants = sortie.dependances.filter((x) => x.predecesseurId < 0);
  if (distants.length > 0) {
    await db.query(
      `UPDATE lien_distant SET drapeaux = string_to_array(u.dr, ',')
         FROM unnest($1::int[], $2::text[]) AS u(id, dr) WHERE lien_distant.id = u.id`,
      [distants.map((x) => -x.predecesseurId), distants.map((x) => x.drapeaux.join(','))],
    );
  }
  const d = sortie.dependances.filter((x) => x.predecesseurId > 0);
  if (d.length > 0) {
    await db.query(
      `UPDATE dependance SET drapeaux = string_to_array(u.dr, ',')
         FROM unnest($1::int[], $2::int[], $3::text[]) AS u(p, s, dr)
        WHERE dependance.predecesseur_id = u.p AND dependance.successeur_id = u.s
          AND dependance.projet_id = ANY($4)`,
      [
        d.map((x) => x.predecesseurId),
        d.map((x) => x.successeurId),
        d.map((x) => x.drapeaux.join(',')),
        effectifs,
      ],
    );
  }
  const r = sortie.assignations;
  if (r.length > 0) {
    // reste à faire des seules feuilles MAN ouvertes, sans historique (D-058 6) ; charge = réel + reste (D-324)
    await db.query(
      `UPDATE assignation s SET reste_a_faire = u.reste::numeric / 100,
              charge_assignee = s.charge_reelle + u.reste::numeric / 100
         FROM unnest($1::int[], $2::int[]) AS u(id, reste), activite a
        WHERE s.id = u.id AND s.projet_id = ANY($3)
          AND a.id = s.activite_id AND a.mode = 'MAN' AND NOT a.close`,
      [r.map((x) => x.id), r.map((x) => x.reste), effectifs],
    );
  }
  // charge depuis le taux (D-276, point 12) : charge et reste calculés, sans historique
  const calculees = r.filter((x) => x.charge !== undefined);
  if (calculees.length > 0) {
    await db.query(
      `UPDATE assignation s SET charge_assignee = u.charge::numeric / 100,
              reste_a_faire = u.reste::numeric / 100
         FROM unnest($1::int[], $2::int[], $3::int[]) AS u(id, charge, reste)
        WHERE s.id = u.id AND s.projet_id = ANY($4)`,
      [
        calculees.map((x) => x.id),
        calculees.map((x) => x.charge),
        calculees.map((x) => x.reste),
        effectifs,
      ],
    );
  }
  const p = sortie.projets;
  await db.query(
    `UPDATE projet SET debut_planifie = u.d::date, fin_planifiee = u.f::date
       FROM unnest($1::int[], $2::text[], $3::text[]) AS u(id, d, f)
      WHERE projet.id = u.id`,
    [p.map((x) => x.id), p.map((x) => x.debut), p.map((x) => x.fin)],
  );
}

export interface Reponse {
  d0: string;
  horizon: string;
  projets: number[];
  /** Toujours vide (SPEC « Calcul global » point 3) : la clé reste dans la réponse. */
  ignores: never[];
  lignes: number;
  avertissements: { code: string; assignation_id: number | null; reste: number | null }[];
}

export async function lancerCalcul(db: Db, utilisateurId: number, d0: string): Promise<Reponse> {
  await purgerPlanifieClos(db);
  const effectifs = await ensembleCalcule(db);
  await redaterActivitesCloses(db, effectifs);
  const reponse = { d0, horizon: horizonDe(d0), projets: effectifs, ignores: [] as never[] };
  let resultat: Reponse = { ...reponse, lignes: 0, avertissements: [] };
  if (effectifs.length > 0) {
    const sortie = calculer(await charger(db, effectifs, d0));
    await ecrire(db, effectifs, sortie);
    resultat = {
      ...reponse,
      lignes: sortie.travail.length,
      avertissements: sortie.avertissements.map((w) => ({
        code: w.code,
        assignation_id: w.assignationId ?? null,
        reste: w.reste === undefined ? null : w.reste / 100,
      })),
    };
  }
  // Dernier calcul (D-318 point 4) : écrit dans la transaction du calcul réussi, et seulement là.
  await db.query(
    `INSERT INTO dernier_calcul (id, date, utilisateur_id, d0) VALUES (true, now(), $1, $2)
     ON CONFLICT (id) DO UPDATE SET date = EXCLUDED.date, utilisateur_id = EXCLUDED.utilisateur_id,
                                    d0 = EXCLUDED.d0`,
    [utilisateurId, d0],
  );
  return resultat;
}

export interface DernierCalcul {
  dernier: { date: string; utilisateur_id: number | null; nom: string | null; d0: string } | null;
  nombre_projets: number;
}

/** Dernier calcul réussi et nombre de projets de l'ensemble calculé (D-318 point 4) ; aucune écriture. */
export async function lireDernierCalcul(db: Db): Promise<DernierCalcul> {
  const { rows } = await db.query<{
    date: Date;
    utilisateur_id: number | null;
    nom: string | null;
    d0: string;
  }>(
    `SELECT d.date, d.utilisateur_id, ${nomAffiche('u')} AS nom, d.d0::text AS d0
       FROM dernier_calcul d LEFT JOIN utilisateur u ON u.id = d.utilisateur_id`,
  );
  const ligne = rows[0];
  return {
    dernier: ligne
      ? {
          date: ligne.date.toISOString(),
          utilisateur_id: ligne.utilisateur_id,
          nom: ligne.nom,
          d0: ligne.d0,
        }
      : null,
    nombre_projets: (await ensembleCalcule(db)).length,
  };
}

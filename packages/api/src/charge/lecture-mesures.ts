/**
 * Données fines étendues et coûts fins (SPEC §12.7 points 4 et 5, D-337, D-338) : lecture seule, au-dessus de
 * `lireChargeFine` (seul endroit où s'appliquent les droits de lecture et la règle des ressources).
 */
import type { Db } from '../db/erreurs.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { lireParentsActivites } from '../planning/arbre-wbs.js';
import { lireOtpActivitesProjets, lireOtpProjets } from '../planning/otp.js';
import type { Acteur } from '../planning/projets.js';
import { projetsAMontants } from '../droits/montants.js';
import {
  lireTauxRessources,
  resoudreTaux,
  SANS_FIN,
  type TauxRessource,
} from '../planning/taux.js';
import {
  mesurerPaire,
  valoriserPaire,
  type JourMesure,
  type MesureEuros,
  type MesureJours,
} from './mesures.js';
import type { Parent } from './chemin.js';
import type { ChargeFine } from './regroupement.js';
import type { VenteBranche } from './tableau.js';

export interface Paire {
  ressource_id: number;
  projet_id: number;
  element_id: number;
}

const cle = (p: { ressource_id: number; element_id: number }): string =>
  `${p.ressource_id}:${p.element_id}`;

/** Paires (ressource, activité) présentes dans les lignes, triées par activité puis ressource. */
function pairesDe(lignes: ChargeFine['lignes']): Paire[] {
  const vues = new Map<string, Paire>();
  for (const l of lignes) {
    vues.set(cle(l), {
      ressource_id: l.ressource_id,
      projet_id: l.projet_id,
      element_id: l.element_id,
    });
  }
  return [...vues.values()].sort(
    (x, y) => x.element_id - y.element_id || x.ressource_id - y.ressource_id,
  );
}

interface LigneCumul {
  ressource_id: number;
  element_id: number;
  projet_id: number;
  jour: string;
  charge: string;
  nature: 'imputation' | 'planifie';
  non_valide: boolean;
}

/** Lundi de référence : numéro de semaine d'un jour = jours écoulés / 7 (moins coûteux que `date_trunc('week')`) ; dates de 1900 ou après. */
const LUNDI = `date '1900-01-01'`;

/**
 * Travail imputé et planifié des assignations de la sous-requête `selection`, sur toute leur vie, cumulé par
 * assignation, mois et tranche entre deux `coupures` (D-480). `$1` : coupures croissantes. La validation d'une feuille
 * vaut pour la semaine entière : les imputations sont cumulées par semaine avant d'être rapprochées des validations.
 */
const sqlCumuls = (selection: string): string => `
  WITH choisies AS MATERIALIZED (${selection}),
  semaines AS (
    SELECT i.assignation_id, (i.jour - ${LUNDI}) / 7 AS semaine, extract(month FROM i.jour) AS mois,
           width_bucket(i.jour, $1::date[]) AS tranche, min(i.jour) AS jour, sum(i.charge) AS charge
      FROM imputation i
     WHERE i.assignation_id IN (SELECT id FROM choisies)
     GROUP BY 1, 2, 3, 4),
  valides AS MATERIALIZED (
    SELECT f.ressource_id, v.projet_id, (f.lundi - ${LUNDI}) / 7 AS semaine
      FROM feuille_temps f JOIN validation_feuille v ON v.feuille_id = f.id
     WHERE f.ressource_id IN (SELECT ressource_id FROM choisies))
  SELECT c.ressource_id, c.activite_id AS element_id, c.projet_id, min(s.jour)::text AS jour,
         sum(s.charge)::text AS charge, 'imputation' AS nature, v.projet_id IS NULL AS non_valide
    FROM semaines s
    JOIN choisies c ON c.id = s.assignation_id
    LEFT JOIN valides v ON v.ressource_id = c.ressource_id AND v.projet_id = c.projet_id
                       AND v.semaine = s.semaine
   GROUP BY 1, 2, 3, date_trunc('month', s.jour), s.tranche, 7
  UNION ALL
  SELECT c.ressource_id, c.activite_id, c.projet_id, min(t.jour)::text, sum(t.charge)::text, 'planifie', false
    FROM travail_planifie t
    JOIN choisies c ON c.id = t.assignation_id
   GROUP BY 1, 2, 3, date_trunc('month', t.jour), width_bucket(t.jour, $1::date[])`;

const lendemain = (jour: string): string =>
  new Date(Date.parse(`${jour}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * Jours où la valeur ou la nature d'une charge peut changer : lendemain de la date de lecture (réalisé, puis reste),
 * début et lendemain de fin de chaque période de taux. Entre deux coupures, tous les jours d'une ressource ont le même
 * taux résolu et sont du même côté de la lecture : leur cumul se mesure et se valorise comme un seul jour.
 */
export function coupuresDe(lecture: string, taux: Iterable<TauxRessource> = []): string[] {
  const coupures = new Set<string>();
  // Aucun jour après `SANS_FIN` : son lendemain n'est pas une date AAAA-MM-JJ (SEC-168).
  const apres = (jour: string): void => {
    if (jour < SANS_FIN) coupures.add(lendemain(jour));
  };
  apres(lecture);
  for (const t of taux) {
    for (const p of [...t.propres, ...t.equipe]) {
      coupures.add(p.debut);
      if (p.fin !== null) apres(p.fin);
    }
  }
  return [...coupures].sort();
}

const enCumul = (r: LigneCumul): JourMesure => ({
  jour: r.jour,
  charge: Number(r.charge),
  nature: r.nature,
  non_valide: r.non_valide,
});

/** Cumuls imputés et planifiés des paires, sur toute la vie du projet (point 1). */
async function lireCumuls(
  db: Db,
  paires: Paire[],
  coupures: string[],
): Promise<Map<string, JourMesure[]>> {
  const resultat = new Map<string, JourMesure[]>(paires.map((p) => [cle(p), []]));
  if (paires.length === 0) return resultat;
  const { rows } = await db.query<LigneCumul>(
    sqlCumuls(`SELECT s.id, s.ressource_id, s.activite_id, s.projet_id
                 FROM unnest($2::int[], $3::int[]) AS p (ressource_id, activite_id)
                 JOIN assignation s ON s.ressource_id = p.ressource_id AND s.activite_id = p.activite_id`),
    [coupures, paires.map((p) => p.ressource_id), paires.map((p) => p.element_id)],
  );
  for (const r of rows) resultat.get(cle(r))!.push(enCumul(r));
  return resultat;
}

/**
 * Cumuls imputés et planifiés de tous les projets donnés, par paire (ressource, activité), sur toute leur vie : base
 * de la photo d'un arrêté (§12.7 point 11, D-341).
 */
export async function lireCumulsProjets(
  db: Db,
  idsProjets: number[],
  coupures: string[],
): Promise<Map<string, { paire: Paire; jours: JourMesure[] }>> {
  const resultat = new Map<string, { paire: Paire; jours: JourMesure[] }>();
  if (idsProjets.length === 0) return resultat;
  const { rows } = await db.query<LigneCumul>(
    sqlCumuls(`SELECT id, ressource_id, activite_id, projet_id
                 FROM assignation WHERE projet_id = ANY($2::int[])`),
    [coupures, idsProjets],
  );
  for (const r of rows) {
    const k = cle(r);
    let e = resultat.get(k);
    if (!e) {
      e = {
        paire: { ressource_id: r.ressource_id, projet_id: r.projet_id, element_id: r.element_id },
        jours: [],
      };
      resultat.set(k, e);
    }
    e.jours.push(enCumul(r));
  }
  return resultat;
}

export type ChargeFineEtendue = Omit<ChargeFine, 'projets' | 'activites'> & {
  projets: (ChargeFine['projets'][number] & {
    parent_id: number | null;
    otp_effectif: string | null;
    chef: string | null;
    debut_planifie: string | null;
    fin_planifiee: string | null;
    clos: boolean;
  })[];
  activites: (ChargeFine['activites'][number] & {
    otp_effectif: string | null;
    debut_planifie: string | null;
    fin_planifiee: string | null;
    charge_vendue?: number | null;
    /** Vente de la branche d'une activité vendue et détaillée (D-523) ; absente sinon. */
    vente_branche?: VenteBranche;
    /** Activités parentes, de la racine vers le parent direct (D-343). */
    parents: Parent[];
  })[];
  date_lecture: string;
  mesures: (Paire & MesureJours)[];
  /** Réalisé et reste de chaque paire et de chaque mois de la période (mode « Réalisé / Reste », point 41 h). */
  mois_jours?: (Paire & { mois: string; realise: number; reste: number })[];
};

/**
 * Vente de la branche de chaque activité demandée, si l'activité vendue a des sous-activités (SPEC §3 « Vente d'une
 * activité détaillée » point 3) : terminaison de toute la branche, toute la vie, toutes les ressources.
 */
async function lireVentesBranches(
  db: Db,
  ids: number[],
  parents: Map<number, Parent[]>,
  lecture: string,
): Promise<Map<number, VenteBranche>> {
  const candidates = new Set(
    ids.flatMap((id) => [id, ...(parents.get(id) ?? []).map((p) => p.id)]),
  );
  const { rows: vendues } = await db.query<{ id: number; charge_vendue: string }>(
    `SELECT a.id, a.charge_vendue::text AS charge_vendue FROM activite a
      WHERE a.id = ANY($1::int[]) AND a.charge_vendue IS NOT NULL
        AND EXISTS (SELECT 1 FROM element e JOIN activite s ON s.id = e.id WHERE e.parent_id = a.id)`,
    [[...candidates]],
  );
  if (vendues.length === 0) return new Map();
  const { rows } = await db.query<Paire & { racine: number }>(
    `WITH RECURSIVE lignee (racine, id) AS (
       SELECT id, id FROM element WHERE id = ANY($1::int[])
       UNION ALL
       SELECT l.racine, e.id FROM lignee l JOIN element e ON e.parent_id = l.id
     )
     SELECT l.racine, s.ressource_id, s.projet_id, s.activite_id AS element_id
       FROM lignee l JOIN assignation s ON s.activite_id = l.id`,
    [vendues.map((v) => v.id)],
  );
  const jours = await lireCumuls(db, rows, coupuresDe(lecture));
  const terminaison = new Map<number, number>();
  for (const { racine, ...p } of rows) {
    const { vie } = mesurerPaire({ jours: jours.get(cle(p)) ?? [], lecture, mois: [] });
    terminaison.set(racine, (terminaison.get(racine) ?? 0) + Math.round(vie.terminaison * 100));
  }
  const parVendue = new Map(
    vendues.map((v) => [
      v.id,
      {
        element_id: v.id,
        charge_vendue: Number(v.charge_vendue),
        terminaison: (terminaison.get(v.id) ?? 0) / 100,
      },
    ]),
  );
  return new Map(
    ids.flatMap((id) => {
      const porteuse = [id, ...(parents.get(id) ?? []).map((p) => p.id)].find((x) =>
        parVendue.has(x),
      );
      return porteuse === undefined ? [] : [[id, parVendue.get(porteuse)!] as const];
    }),
  );
}

/** `GET /api/charge?mesures=oui` (point 4) : clés ajoutées à la réponse des données fines. */
export async function etendreChargeFine(
  db: Db,
  acteur: Acteur,
  fines: ChargeFine,
  lecture: string,
  options: { moisJours?: boolean } = {},
): Promise<ChargeFineEtendue> {
  const idsProjets = fines.projets.map((p) => p.projet_id);
  const idsActivites = fines.activites.map((a) => a.element_id);
  const finances = await projetsAMontants(db, acteur);

  const { rows: lignesProjets } = await db.query<{
    id: number;
    parent_id: number | null;
    clos: boolean;
    debut_planifie: string | null;
    fin_planifiee: string | null;
    chef: string | null;
  }>(
    `SELECT p.id, p.parent_id, p.clos, p.debut_planifie::text AS debut_planifie,
            p.fin_planifiee::text AS fin_planifiee, ${nomAffiche('c')} AS chef
       FROM projet p LEFT JOIN utilisateur c ON c.id = p.chef_id
      WHERE p.id = ANY($1::int[])`,
    [idsProjets],
  );
  const projetsParId = new Map(lignesProjets.map((p) => [p.id, p]));
  const otpProjets = await lireOtpProjets(db, acteur, idsProjets);

  const { rows: lignesActivites } = await db.query<{
    id: number;
    debut_planifie: string | null;
    fin_planifiee: string | null;
    charge_vendue: string | null;
  }>(
    `SELECT a.id, a.debut_planifie::text AS debut_planifie, a.fin_planifiee::text AS fin_planifiee,
            a.charge_vendue::text AS charge_vendue
       FROM activite a WHERE a.id = ANY($1::int[])`,
    [idsActivites],
  );
  const activitesParId = new Map(lignesActivites.map((a) => [a.id, a]));
  // Héritage de l'OTP de tous les projets en une fois (SEC-46, D-412 (2)).
  const otpActivites = new Map<number, string | null>();
  for (const [element, herite] of await lireOtpActivitesProjets(db, acteur, idsProjets)) {
    otpActivites.set(element, herite.otp_effectif);
  }

  const parents = await lireParentsActivites(db, idsActivites);
  const ventes = await lireVentesBranches(
    db,
    fines.activites.filter((a) => finances.has(a.projet_id)).map((a) => a.element_id),
    parents,
    lecture,
  );
  const paires = pairesDe(fines.lignes);
  const jours = await lireCumuls(db, paires, coupuresDe(lecture));

  return {
    ...fines,
    projets: fines.projets.map((p) => {
      const l = projetsParId.get(p.projet_id)!;
      return {
        ...p,
        parent_id: l.parent_id,
        otp_effectif: otpProjets.get(p.projet_id)?.otp_effectif ?? null,
        chef: l.chef,
        debut_planifie: l.debut_planifie,
        fin_planifiee: l.fin_planifiee,
        clos: l.clos,
      };
    }),
    activites: fines.activites.map((a) => {
      const l = activitesParId.get(a.element_id)!;
      return {
        ...a,
        otp_effectif: otpActivites.get(a.element_id) ?? null,
        debut_planifie: l.debut_planifie,
        fin_planifiee: l.fin_planifiee,
        parents: parents.get(a.element_id) ?? [],
        // Charge vendue : sous `voit_finances` du projet seulement, clé absente sinon (D-265 (3)).
        ...(finances.has(a.projet_id)
          ? { charge_vendue: l.charge_vendue === null ? null : Number(l.charge_vendue) }
          : {}),
        ...(ventes.has(a.element_id) ? { vente_branche: ventes.get(a.element_id)! } : {}),
      };
    }),
    date_lecture: lecture,
    mesures: paires.map((p) => ({
      ...p,
      ...mesurerPaire({ jours: jours.get(cle(p))!, lecture, mois: [] }).vie,
    })),
    // Mode « Réalisé / Reste » (D-399, point 41 h) : par paire et par mois de la période, les mois non nuls seulement.
    ...(options.moisJours === true
      ? {
          mois_jours: paires.flatMap((p) =>
            mesurerPaire({ jours: jours.get(cle(p))!, lecture, mois: fines.mois }).mois.flatMap(
              (m) =>
                m.realise === 0 && m.reste === 0
                  ? []
                  : [{ ...p, mois: m.mois, realise: m.realise, reste: m.reste }],
            ),
          ),
        }
      : {}),
  };
}

export interface CoutsFins {
  mois: string[];
  date_lecture: string;
  lignes: (Paire & {
    mois: string;
    realise: number;
    realise_non_valide: number;
    reste: number;
    cout: number;
    taux_manquant: boolean;
  })[];
  mesures: (Paire & MesureEuros)[];
  taux_du_jour: {
    ressource_id: number;
    montant: number | null;
    source: 'propre' | 'equipe' | null;
  }[];
}

/** `GET /api/charge/couts` (point 5) : coûts des paires de `fines` dans la portée financière de l'acteur. */
export async function lireCoutsFins(
  db: Db,
  acteur: Acteur,
  fines: ChargeFine,
  lecture: string,
): Promise<CoutsFins> {
  const finances = await projetsAMontants(db, acteur);
  const lignesPortee = fines.lignes.filter((l) => finances.has(l.projet_id));
  const paires = pairesDe(lignesPortee);
  const idsRessources = [...new Set(paires.map((p) => p.ressource_id))].sort((a, b) => a - b);
  const taux = await lireTauxRessources(db, idsRessources);
  const jours = await lireCumuls(db, paires, coupuresDe(lecture, taux.values()));

  const valorisees = new Map(
    paires.map((p) => {
      const t = taux.get(p.ressource_id)!;
      return [
        cle(p),
        valoriserPaire({
          jours: jours.get(cle(p))!,
          lecture,
          mois: fines.mois,
          taux: t.propres,
          taux_equipe: t.equipe,
        }),
      ] as const;
    }),
  );

  // Taux du jour : portée du chef de §12.6 point 8 = ressources affectées à un projet où il écrit. Une assignation
  // exige l'affectation de la ressource au projet (clé étrangère) : toute ressource d'une ligne de la portée
  // financière y est donc déjà ; aucun filtre supplémentaire.
  return {
    mois: fines.mois,
    date_lecture: lecture,
    lignes: lignesPortee.map((l) => {
      const m = valorisees.get(cle(l))!.mois.find((x) => x.mois === l.mois)!;
      return {
        ressource_id: l.ressource_id,
        projet_id: l.projet_id,
        element_id: l.element_id,
        mois: l.mois,
        realise: m.realise,
        realise_non_valide: m.realise_non_valide,
        reste: m.reste,
        cout: m.cout,
        taux_manquant: m.taux_manquant,
      };
    }),
    mesures: paires.map((p) => ({ ...p, ...valorisees.get(cle(p))!.vie })),
    taux_du_jour: idsRessources.map((id) => {
      const t = taux.get(id)!;
      const r = resoudreTaux(t.propres, t.equipe, lecture);
      return { ressource_id: id, montant: r?.montant ?? null, source: r?.source ?? null };
    }),
  };
}

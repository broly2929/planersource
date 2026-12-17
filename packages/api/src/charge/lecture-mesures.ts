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
import { voitTaux } from '../droits/roles.js';
import { lireTauxRessources, resoudreTaux } from '../planning/taux.js';
import {
  mesurerPaire,
  valoriserPaire,
  type JourMesure,
  type MesureEuros,
  type MesureJours,
} from './mesures.js';
import type { Parent } from './chemin.js';
import type { ChargeFine } from './regroupement.js';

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

const SQL_JOURS = `SELECT s.ressource_id, s.activite_id AS element_id, s.projet_id, i.jour::text AS jour,
            i.charge::text AS charge, 'imputation' AS nature,
            NOT EXISTS (SELECT 1 FROM feuille_temps f
                          JOIN validation_feuille v ON v.feuille_id = f.id AND v.projet_id = s.projet_id
                         WHERE f.ressource_id = s.ressource_id
                           AND i.jour BETWEEN f.lundi AND f.lundi + 6) AS non_valide
       FROM imputation i
       JOIN assignation s ON s.id = i.assignation_id
      WHERE`;

interface LigneJour {
  ressource_id: number;
  element_id: number;
  projet_id: number;
  jour: string;
  charge: string;
  nature: 'imputation' | 'planifie';
  non_valide: boolean;
}

const enJour = (r: LigneJour): JourMesure => ({
  jour: r.jour,
  charge: Number(r.charge),
  nature: r.nature,
  non_valide: r.non_valide,
});

/** Jours imputés et planifiés des paires, sur toute la vie du projet (point 1). */
async function lireJours(db: Db, paires: Paire[]): Promise<Map<string, JourMesure[]>> {
  const resultat = new Map<string, JourMesure[]>(paires.map((p) => [cle(p), []]));
  if (paires.length === 0) return resultat;
  const { rows } = await db.query<LigneJour>(
    `${SQL_JOURS} s.ressource_id = ANY($1::int[]) AND s.activite_id = ANY($2::int[])
     UNION ALL
     SELECT s.ressource_id, s.activite_id, s.projet_id, t.jour::text, t.charge::text, 'planifie', false
       FROM travail_planifie t
       JOIN assignation s ON s.id = t.assignation_id
      WHERE s.ressource_id = ANY($1::int[]) AND s.activite_id = ANY($2::int[])`,
    [paires.map((p) => p.ressource_id), paires.map((p) => p.element_id)],
  );
  for (const r of rows) resultat.get(cle(r))?.push(enJour(r));
  return resultat;
}

/**
 * Jours imputés et planifiés de tous les projets donnés, par paire (ressource, activité), sur toute leur vie : base
 * de la photo d'un arrêté (§12.7 point 11, D-341).
 */
export async function lireJoursProjets(
  db: Db,
  idsProjets: number[],
): Promise<Map<string, { paire: Paire; jours: JourMesure[] }>> {
  const resultat = new Map<string, { paire: Paire; jours: JourMesure[] }>();
  if (idsProjets.length === 0) return resultat;
  const { rows } = await db.query<LigneJour>(
    `${SQL_JOURS} s.projet_id = ANY($1::int[])
     UNION ALL
     SELECT s.ressource_id, s.activite_id, s.projet_id, t.jour::text, t.charge::text, 'planifie', false
       FROM travail_planifie t
       JOIN assignation s ON s.id = t.assignation_id
      WHERE s.projet_id = ANY($1::int[])`,
    [idsProjets],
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
    e.jours.push(enJour(r));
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
    /** Activités parentes, de la racine vers le parent direct (D-343). */
    parents: Parent[];
  })[];
  date_lecture: string;
  mesures: (Paire & MesureJours)[];
  /** Réalisé et reste de chaque paire et de chaque mois de la période (mode « Réalisé / Reste », point 41 h). */
  mois_jours?: (Paire & { mois: string; realise: number; reste: number })[];
};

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
  const paires = pairesDe(fines.lignes);
  const jours = await lireJours(db, paires);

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
  const jours = await lireJours(db, paires);
  const idsRessources = [...new Set(paires.map((p) => p.ressource_id))].sort((a, b) => a - b);
  const taux = await lireTauxRessources(db, idsRessources);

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
    // D-433 point 5, SEC-144 : aucun taux individuel au contrôleur de gestion.
    taux_du_jour: (voitTaux(acteur.role) ? idsRessources : []).map((id) => {
      const t = taux.get(id)!;
      const r = resoudreTaux(t.propres, t.equipe, lecture);
      return { ressource_id: id, montant: r?.montant ?? null, source: r?.source ?? null };
    }),
  };
}

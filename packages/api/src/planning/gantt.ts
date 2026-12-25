import type { Db } from '../db/erreurs.js';
import { lireLiensDistants } from '../interco/liens.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { WBS_CTE } from './elements.js';
import { champsActivite, champsJalon, lireVendu, type Vendu } from './vendu.js';
import { champsCout, lireCouts, type Cout } from './couts.js';
import { lireEnveloppes, type Enveloppe } from './enveloppes.js';
import { lireOtpActivites, type Herite } from './otp.js';
import { projetsVisibles, voitNotes, type Acteur, type Projet } from './projets.js';
import { voitMontants } from '../droits/montants.js';
import { voitSuivi } from '../droits/roles.js';
import { lectureParDefaut, lireLiensExternes, type LectureProjets } from './liens-externes.js';
import { elementsAvecRessource } from './sans-ressource.js';

/** Lecture du Gantt d'un projet (SPEC §6, lot 3a, D-065). Aucune écriture. */

/** Assignation d'une feuille ou d'une enveloppe, lue par la colonne Ressources (D-238 (a)). */
interface Assignation {
  id: number;
  ressource_id: number;
  nom: string;
  initiales: string | null;
  charge_assignee: number;
  taux: number;
}

interface LigneElement {
  id: number;
  type: 'activite' | 'jalon';
  parent_id: number | null;
  rang: number;
  wbs: string;
  nom: string;
  drapeaux: string[];
  mode: string | null;
  priorite: number | null;
  debut_valide: string | null;
  fin_valide: string | null;
  duree_validee: number | null;
  debut_planifie: string | null;
  fin_planifiee: string | null;
  close: boolean | null;
  est_parent: boolean;
  charge_vendue: number | null;
  notes: string | null;
  borne_apres_id: number | null;
  borne_avant_id: number | null;
  /** Sommes de ses seules assignations. */
  propre_assignee: number;
  propre_reelle: number;
  charge_assignee: number;
  charge_reelle: number;
  reste_a_faire: number;
  avancement: number | null;
  initiales: string[];
  assignations: Assignation[];
  type_jalon: string | null;
  date_validee: string | null;
  date_planifiee: string | null;
  date_client: string | null;
}

/**
 * Éléments dans l'ordre WBS. Charges : sommes des assignations de l'activité et de toute sa descendance, chacune une
 * fois (SPEC 5.8 ; seule une enveloppe porte des assignations au-dessus d'une feuille, D-517). Avancement = réel ÷ (réel + reste) × 100,
 * arrondi à 2 décimales, null si réel + reste = 0. Tout est calculé ici, rien n'est stocké.
 */
const ELEMENTS = `WITH RECURSIVE ${WBS_CTE},
  lignee (racine, descendant) AS (
    SELECT id, id FROM element WHERE projet_id = $1
    UNION ALL
    SELECT l.racine, e.id FROM lignee l JOIN element e ON e.parent_id = l.descendant
  ),
  charges AS (
    SELECT l.racine AS id, sum(s.charge_assignee) AS assignee, sum(s.charge_reelle) AS reelle,
           sum(s.reste_a_faire) AS reste,
           sum(s.charge_assignee) FILTER (WHERE s.activite_id = l.racine) AS propre_assignee,
           sum(s.charge_reelle) FILTER (WHERE s.activite_id = l.racine) AS propre_reelle
      FROM lignee l
      JOIN assignation s ON s.activite_id = l.descendant
     GROUP BY l.racine
  )
  SELECT a.id, a.type, a.parent_id, a.rang, a.wbs, a.nom,
         COALESCE(act.drapeaux, j.drapeaux) AS drapeaux,
         act.mode, act.priorite, act.debut_valide, act.fin_valide, act.duree_validee,
         act.debut_planifie, act.fin_planifiee, act.close,
         EXISTS (SELECT 1 FROM element f WHERE f.parent_id = a.id) AS est_parent,
         act.charge_vendue, act.notes, act.borne_apres_id, act.borne_avant_id,
         COALESCE(c.propre_assignee, 0) AS propre_assignee,
         COALESCE(c.propre_reelle, 0) AS propre_reelle,
         COALESCE(c.assignee, 0) AS charge_assignee,
         COALESCE(c.reelle, 0) AS charge_reelle,
         COALESCE(c.reste, 0) AS reste_a_faire,
         CASE WHEN COALESCE(c.reelle, 0) + COALESCE(c.reste, 0) = 0 THEN NULL
              ELSE round(c.reelle * 100 / (c.reelle + c.reste), 2) END AS avancement,
         ARRAY(SELECT u.initiales FROM assignation s
                 JOIN utilisateur u ON u.id = s.ressource_id
                WHERE s.activite_id = a.id AND u.initiales IS NOT NULL
                ORDER BY s.id) AS initiales,
         ARRAY(SELECT jsonb_build_object('id', s.id, 'ressource_id', s.ressource_id, 'nom', ${nomAffiche('u')},
                                         'initiales', u.initiales,
                                         'charge_assignee', s.charge_assignee::float8,
                                         'taux', s.taux::float8)
                 FROM assignation s JOIN utilisateur u ON u.id = s.ressource_id
                WHERE s.activite_id = a.id
                ORDER BY lower(u.nom), s.id) AS assignations,
         j.type AS type_jalon, j.date_validee, j.date_planifiee, j.date_client
    FROM arbre a
    LEFT JOIN activite act ON act.id = a.id
    LEFT JOIN jalon j ON j.id = a.id
    LEFT JOIN charges c ON c.id = a.id
   ORDER BY a.chemin`;

function forme(
  l: LigneElement,
  suivi: boolean,
  vendu: Map<number, Vendu> | null,
  couts: Map<number, Cout> | null,
  otp: Map<number, Herite>,
  notes: boolean,
  avecRessource: Set<number>,
  enveloppe: Enveloppe | undefined,
): Record<string, unknown> {
  const commun = {
    id: l.id,
    type: l.type,
    parent_id: l.parent_id,
    rang: l.rang,
    wbs: l.wbs,
    nom: l.nom,
    drapeaux: l.drapeaux,
    // D-316 : toujours faux pour un jalon
    sans_ressource: l.type === 'activite' && !avecRessource.has(l.id),
  };
  if (l.type === 'jalon') {
    return {
      ...commun,
      type_jalon: l.type_jalon,
      date_validee: l.date_validee,
      date_planifiee: l.date_planifiee,
      ...(suivi ? champsJalon(l) : {}),
    };
  }
  return {
    ...commun,
    mode: l.mode,
    priorite: l.priorite,
    debut_valide: l.debut_valide,
    fin_valide: l.fin_valide,
    duree_validee: l.duree_validee,
    debut_planifie: l.debut_planifie,
    fin_planifiee: l.fin_planifiee,
    close: l.close,
    est_parent: l.est_parent,
    borne_apres_id: l.borne_apres_id,
    borne_avant_id: l.borne_avant_id,
    charge_assignee: l.charge_assignee,
    charge_reelle: l.charge_reelle,
    reste_a_faire: l.reste_a_faire,
    avancement: l.avancement,
    ...(notes ? { notes: l.notes } : {}),
    ...(vendu ? champsActivite(vendu, l.id) : {}),
    otp_effectif: otp.get(l.id)?.otp_effectif ?? null,
    otp_source: otp.get(l.id)?.otp_source ?? null,
    ...(couts
      ? champsCout(couts.get(l.id) ?? { planifie: 0, impute: 0, reel: 0, taux_manquant: false })
      : {}),
    ...(enveloppe ? { enveloppe } : {}),
    ...(l.est_parent && !enveloppe ? {} : { initiales: l.initiales, assignations: l.assignations }),
  };
}

/**
 * Totaux du projet (D-149 (5), D-150 (2)) : activités du projet seul, closes comprises. Vendu et marge :
 * activités vendues seulement, chacune avec la charge de toute sa branche (D-523) ; assignée et réelle : toutes les assignations, enveloppes comprises (D-517).
 */
function totaux(elements: LigneElement[], finances: boolean) {
  const renseignees = elements.filter((e) => e.type === 'activite' && e.charge_vendue !== null);
  const somme = (valeurs: number[]) => Math.round(valeurs.reduce((a, b) => a + b, 0) * 100) / 100;
  const charges = {
    charge_assignee: somme(elements.map((e) => e.propre_assignee)),
    charge_reelle: somme(elements.map((e) => e.propre_reelle)),
  };
  // D-265 (3) : vente et marge sous `voit_finances`, assignée et réelle sous `peut_ecrire`.
  if (!finances) return charges;
  return {
    charge_vendue: renseignees.length ? somme(renseignees.map((e) => e.charge_vendue!)) : null,
    charge_assignee: charges.charge_assignee,
    marge: renseignees.length
      ? somme(renseignees.map((e) => e.charge_vendue! - e.charge_assignee))
      : null,
    charge_reelle: charges.charge_reelle,
  };
}

export async function lireGantt(
  db: Db,
  user: Acteur,
  projet: Projet,
  peutEcrire: boolean,
  jour: string,
  lecture: LectureProjets = lectureParDefaut,
) {
  const { rows: dates } = await db.query<{
    debut_planifie: string | null;
    fin_planifiee: string | null;
  }>('SELECT debut_planifie, fin_planifiee FROM projet WHERE id = $1', [projet.id]);
  const { rows: elements } = await db.query<LigneElement>(ELEMENTS, [projet.id]);
  // D-149 (4), D-265 (3) : vente et marge sous `voit_finances` ; date client sous `voitSuivi`.
  const suivi = voitSuivi(user, peutEcrire);
  const finances = voitMontants(user, peutEcrire);
  const vendu = finances ? await lireVendu(db, projet.id) : null;
  // D-229, D-265 (3) : coûts sous `voit_finances` ; OTP effectif pour tout lecteur.
  const couts = finances ? await lireCouts(db, projet.id, jour) : null;
  const otp = await lireOtpActivites(db, user, projet.id);
  // dépendances internes au projet ; celles vers un autre projet sont dans `liens_externes` (D-303)
  const { rows: dependances } = await db.query(
    `SELECT d.id, d.predecesseur_id, d.successeur_id, d.type, d.delai, d.drapeaux
       FROM dependance d JOIN element ep ON ep.id = d.predecesseur_id
      WHERE d.projet_id = $1 AND ep.projet_id = $1 ORDER BY d.id`,
    [projet.id],
  );
  const liensExternes = await lireLiensExternes(db, user, projet.id, lecture);
  const lisibles = (await projetsVisibles(db, user))
    .filter((p) => p.parent_id === projet.id)
    .map((p) => p.id);
  const { rows: sousProjets } = await db.query(
    `SELECT id, code, nom, debut_planifie, fin_planifiee, clos
       FROM projet WHERE id = ANY($1) ORDER BY rang, id`,
    [lisibles],
  );
  const elementsAvec = await elementsAvecRessource(db, [projet.id]);
  const enveloppes = await lireEnveloppes(db, projet.id, suivi);
  return {
    projet: {
      id: projet.id,
      code: projet.code,
      nom: projet.nom,
      date_debut: projet.date_debut,
      debut_planifie: dates[0]!.debut_planifie,
      fin_planifiee: dates[0]!.fin_planifiee,
      clos: projet.clos,
      sans_ressource: true, // D-320 : un projet ne porte jamais d'assignation propre
      peut_ecrire: peutEcrire,
      // D-513 : le contrôleur de gestion reçoit `totaux` sans écrire.
      ...(suivi
        ? {
            totaux: { ...totaux(elements, finances), ...(couts ? champsCout(couts.projet) : {}) },
          }
        : {}),
    },
    elements: elements.map((l) =>
      forme(
        l,
        suivi,
        vendu,
        couts?.activites ?? null,
        otp,
        voitNotes(user),
        elementsAvec,
        enveloppes.get(l.id),
      ),
    ),
    dependances,
    liens_externes: liensExternes,
    // vers une autre instance (SPEC §14 points 5 et 6)
    liens_distants: await lireLiensDistants(db, [projet.id]),
    sous_projets: sousProjets.map((sp) => ({ ...sp, sans_ressource: true })),
  };
}

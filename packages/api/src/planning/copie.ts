import type { Db } from '../db/erreurs.js';
import { creerAffectation, estRessourceActive, lireAffectations } from './affectations.js';
import { creerAssignation, lireAssignations } from './assignations.js';
import { creerDependance, lireDependances } from './dependances.js';
import {
  creerActivite,
  creerJalon,
  lireActivite,
  lireActivites,
  lireJalons,
  lirePlanning,
} from './elements.js';
import { codeLibre, creerProjet, type Projet } from './projets.js';
import { enregistrer } from './historique.js';

export interface OptionsCopie {
  nom: string;
  /** Absent : tiré du nom (SPEC §11.1 bis). */
  code?: string | undefined;
  date_debut: string;
  sous_projets: boolean;
  affectations: boolean;
  est_modele: boolean;
  /** Parent du projet créé, null : projet racine (§11.3, D-490). */
  parent_id: number | null;
}

const JOUR = 86_400_000;

/** Écart en jours calendaires entre deux dates AAAA-MM-JJ. */
const ecart = (de: string, a: string): number =>
  Math.round((Date.parse(a) - Date.parse(de)) / JOUR);

const DATE_MIN = '2000-01-01';
const DATE_MAX = '2099-12-31';

/** Une date décalée sort de 2000 à 2099 : la copie est refusée (D-056 R3, D-058 7, D-528). */
export class DateHorsBornes extends Error {}

/** Date décalée de `delta` jours calendaires ; une date vide reste vide. */
function decaler(date: string | null, delta: number): string | null {
  if (date === null) return null;
  return new Date(Date.parse(date) + delta * JOUR).toISOString().slice(0, 10);
}

/** Date validée ou début de projet, décalés : refus hors de 2000 à 2099. */
function decalerValidee(date: string | null, delta: number): string | null {
  const d = decaler(date, delta);
  if (d !== null && (d < DATE_MIN || d > DATE_MAX)) {
    throw new DateHorsBornes(
      d < DATE_MIN ? 'Date avant le 2000/01/01' : 'Date validée au-delà du 2099/12/31',
    );
  }
  return d;
}

/** Date d'affectation décalée, ramenée à la borne : une fin lointaine veut dire « sans fin ». */
function decalerAffectation(date: string | null, delta: number): string | null {
  const d = decaler(date, delta);
  if (d === null) return null;
  return d < DATE_MIN ? DATE_MIN : d > DATE_MAX ? DATE_MAX : d;
}

interface Contexte {
  db: Db;
  par: number;
  options: OptionsCopie & { code: string };
  delta: number;
  /** Élément source → élément copié, toute la copie (projet et sous-projets copiés). */
  nouveaux: Map<number, number>;
  /** Projet source → projet copié. */
  projets: Map<number, number>;
}

/** Copie un projet (sans ses sous-projets) : le projet, son WBS, ses dépendances, ses affectations. */
async function copierContenu(
  c: Contexte,
  source: Projet,
  cible: Projet,
  copiees: Set<number>,
): Promise<void> {
  const { db, par, delta, nouveaux } = c;
  c.projets.set(source.id, cible.id);
  const activites = new Map((await lireActivites(db, source.id)).map((a) => [a.id, a]));
  const jalons = new Map((await lireJalons(db, source.id)).map((j) => [j.id, j]));
  // Parcours en profondeur : un parent est toujours créé avant ses enfants ; le rang source est conservé.
  for (const ligne of await lirePlanning(db, source.id, false)) {
    const parent = ligne.parent_id === null ? null : (nouveaux.get(ligne.parent_id) ?? null);
    const a = activites.get(ligne.id);
    const j = jalons.get(ligne.id);
    if (a) {
      const creee = await creerActivite(db, par, cible.id, {
        nom: a.nom,
        parent_id: parent,
        rang: a.rang,
        mode: a.mode,
        priorite: a.priorite,
        debut_valide: decalerValidee(a.debut_valide, delta),
        fin_valide: decalerValidee(a.fin_valide, delta),
        duree_validee: a.duree_validee,
        charge_vendue: a.charge_vendue,
        charge_commune: a.charge_commune,
        otp: a.otp,
        notes: a.notes,
      });
      nouveaux.set(a.id, creee.id);
    } else if (j) {
      const cree = await creerJalon(db, par, cible.id, {
        nom: j.nom,
        parent_id: parent,
        rang: j.rang,
        type: j.type,
        date_validee: decalerValidee(j.date_validee, delta),
        date_client: decalerValidee(j.date_client, delta),
      });
      nouveaux.set(j.id, cree.id);
    }
  }
  // Bornes d'une activité étalée (§11.2, D-296) : du même projet, donc dans la copie ; posées une fois
  // tous les éléments créés, historisées comme une modification de l'activité copiée (D-297).
  for (const a of activites.values()) {
    if (a.borne_apres_id === null && a.borne_avant_id === null) continue;
    const id = nouveaux.get(a.id)!;
    const avant = (await lireActivite(db, id))!;
    await db.query('UPDATE activite SET borne_apres_id = $2, borne_avant_id = $3 WHERE id = $1', [
      id,
      a.borne_apres_id === null ? null : nouveaux.get(a.borne_apres_id)!,
      a.borne_avant_id === null ? null : nouveaux.get(a.borne_avant_id)!,
    ]);
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'activite',
      avant,
      apres: (await lireActivite(db, id))!,
      projetId: cible.id,
    });
  }
  // Dépendances internes : les deux extrémités sont dans le projet, donc dans la copie. Celles vers un autre
  // projet sont traitées une fois toute la copie faite (copierLiensExternes, D-303).
  for (const d of await lireDependances(db, source.id)) {
    await creerDependance(db, par, cible.id, {
      predecesseur_id: nouveaux.get(d.predecesseur_id)!,
      successeur_id: nouveaux.get(d.successeur_id)!,
      type: d.type,
      delai: d.delai,
    });
  }
  if (!c.options.affectations) return;
  for (const aff of await lireAffectations(db, source.id)) {
    if (!(await estRessourceActive(db, aff.ressource_id))) continue;
    await creerAffectation(db, par, {
      projet_id: cible.id,
      ressource_id: aff.ressource_id,
      taux: aff.taux,
      date_debut: decalerAffectation(aff.date_debut, delta),
      date_fin: decalerAffectation(aff.date_fin, delta),
    });
    copiees.add(aff.ressource_id);
  }
  for (const s of await lireAssignations(db, source.id)) {
    if (!copiees.has(s.ressource_id)) continue;
    await creerAssignation(db, par, nouveaux.get(s.activite_id)!, cible.id, {
      ressource_id: s.ressource_id,
      taux: s.taux,
      charge_assignee: s.charge_assignee,
      charge_depuis_taux: s.charge_depuis_taux,
    });
  }
}

async function copierArbre(
  c: Contexte,
  source: Projet,
  parentCopie: number | null,
  code: string,
  nom: string,
): Promise<Projet> {
  const cible = await creerProjet(c.db, c.par, {
    code,
    nom,
    parent_id: parentCopie,
    priorite: source.priorite,
    chef_id: c.par,
    date_debut: decalerValidee(source.date_debut, c.delta)!,
    est_modele: c.options.est_modele,
    otp: source.otp,
  });
  await copierContenu(c, source, cible, new Set());
  if (c.options.sous_projets) {
    const { rows } = await c.db.query<Projet>(
      // ordre des rangs source (D-287) : chaque sous-projet copié va en fin de fratrie
      `SELECT id, code, nom, parent_id, est_modele, priorite, chef_id, date_debut, clos, otp, rang
         FROM projet WHERE parent_id = $1 ORDER BY rang, id`,
      [source.id],
    );
    for (const enfant of rows) {
      await copierArbre(c, enfant, cible.id, `${c.options.code}-${enfant.code}`, enfant.nom);
    }
  }
  return cible;
}

/**
 * Dépendances entre projets (§11.2, D-303 (1) (e)) : recopiées entre les copies quand leurs deux extrémités
 * sont copiées (projet et sous-projets copiés ensemble), dans le projet copié du successeur ; renvoie le
 * nombre de celles qui ont exactement une extrémité dans la copie, dans un sens ou dans l'autre.
 */
async function copierLiensExternes(c: Contexte): Promise<number> {
  const { rows } = await c.db.query<{
    projet_id: number;
    predecesseur_id: number;
    successeur_id: number;
    type: string;
    delai: number;
  }>(
    `SELECT d.projet_id, d.predecesseur_id, d.successeur_id, d.type, d.delai
       FROM dependance d JOIN element ep ON ep.id = d.predecesseur_id
      WHERE ep.projet_id <> d.projet_id
        AND (d.projet_id = ANY($1::int[]) OR ep.projet_id = ANY($1::int[]))
      ORDER BY d.id`,
    [[...c.projets.keys()]],
  );
  let nonCopies = 0;
  for (const d of rows) {
    const pred = c.nouveaux.get(d.predecesseur_id);
    const succ = c.nouveaux.get(d.successeur_id);
    if (pred === undefined || succ === undefined) {
      nonCopies += 1;
      continue;
    }
    await creerDependance(c.db, c.par, c.projets.get(d.projet_id)!, {
      predecesseur_id: pred,
      successeur_id: succ,
      type: d.type,
      delai: d.delai,
    });
  }
  return nonCopies;
}

export interface Copie {
  projet: Projet;
  /** Dépendances vers un projet hors de la copie, non copiées (§11.2, D-303). */
  liensExternesNonCopies: number;
}

/**
 * Copie de projet (SPEC §11.2, D-039). Sans transaction interne : l'appelant l'ouvre (tout ou rien). La copie est un
 * projet racine, sauf `parent_id` donné (D-490), dont le chef est `par` ; chaque entité créée a son entrée
 * d'historique de création, par les fonctions de création existantes.
 */
export async function copierProjet(
  db: Db,
  par: number,
  source: Projet,
  demande: OptionsCopie,
): Promise<Copie> {
  const options = { ...demande, code: demande.code ?? (await codeLibre(db, demande.nom, true)) };
  const c: Contexte = {
    db,
    par,
    options,
    delta: ecart(source.date_debut, options.date_debut),
    nouveaux: new Map(),
    projets: new Map(),
  };
  const projet = await copierArbre(c, source, options.parent_id, options.code, options.nom);
  return { projet, liensExternesNonCopies: await copierLiensExternes(c) };
}

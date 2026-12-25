import type { Db } from '../db/erreurs.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { joursAbsence, joursEntiers } from './absences.js';
import { sqlArbreAvecParents } from './arbre-wbs.js';
import { enregistrer } from './historique.js';
import { lireOtpEffectifs } from './otp.js';
import type { Acteur } from './projets.js';
import { lireRessource } from './taux.js';

/** Lot 4a, D-118 et D-119 : feuilles de temps, imputations, cycle de validation. */

export type Statut = 'brouillon' | 'soumise' | 'validee' | 'rejetee';
export type Verbe = 'soumettre' | 'rappeler' | 'valider' | 'rejeter' | 'devalider';

export interface Imputation {
  jour: string;
  charge: number;
}

export interface LigneEnvoyee {
  assignation_id: number;
  imputations: Imputation[];
}

/** Activité parente d'une activité (D-342 point 6) : racine vers parent direct. */
export interface Parent {
  id: number;
  wbs: string;
  nom: string;
}

export interface Vue {
  feuille: {
    id: number | null;
    ressource_id: number;
    semaine: string;
    statut: Statut;
    commentaire: string | null;
    validations: { projet_id: number; validateur_id: number; date: string }[];
  };
  lignes: {
    assignation_id: number;
    projet_id: number;
    projet_code: string;
    activite_id: number;
    activite_nom: string;
    wbs: string;
    projet_nom: string;
    parents: Parent[];
    assignee: number;
    planifie_semaine: number;
    reel_cumule: number;
    reste: number;
    modifiable: boolean;
    /** Ligne imputée par le serveur (D-418 point 38) : jamais saisie. */
    automatique: boolean;
    /** Mode de l'imputation automatique (D-423 point 52) : `title` des cases. */
    imputation_auto_mode: 'taux' | 'reste';
    /** Assignation d'une activité parente (enveloppe, D-517 point 6) : clé absente sinon. */
    part_non_detaillee?: true;
    /** Code d'imputation, propre ou hérité (§12.2 point 9, D-526). */
    otp_effectif: string | null;
    imputations: Imputation[];
  }[];
  jours: { jour: string; capacite: number; total: number; depassement: boolean }[];
}

export type Refus = { code: string; erreur: string };
export type Introuvable = { verdict: 'introuvable' | 'interdit' };

const MESSAGES: Record<string, string> = {
  assignation_invalide: 'Assignation invalide',
  ligne_fermee: 'Ligne fermée',
  ligne_automatique: 'Ligne automatique',
  jour_trop_lointain: 'Jour trop lointain',
  imputation_future: 'Imputation future',
  feuille_verrouillee: 'Feuille verrouillée',
  feuille_vide: 'Feuille vide',
  deja_validee: 'Feuille déjà validée en partie',
  statut_invalide: 'Statut invalide',
  jour_absence: "Jour d'absence",
};
const refus = (code: keyof typeof MESSAGES | string): Refus => ({
  code,
  erreur: MESSAGES[code] ?? code,
});

/** Objet réduit historisé par la feuille : le reste, et la charge quand l'invariant la recale (D-324 (x)). */
const resteSeul = (
  id: number,
  centiemes: number,
  charge?: number,
): { id: number; reste_a_faire: number; charge_assignee?: number } => ({
  id,
  reste_a_faire: centiemes / 100,
  ...(charge === undefined ? {} : { charge_assignee: charge / 100 }),
});

const cs = (x: number): number => Math.round(x * 100);

/** Jour 'AAAA-MM-JJ' décalé de n jours (calcul en UTC, sans fuseau). */
export function ajouter(jour: string, n: number): string {
  const [a, m, j] = jour.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
}

/** Dimanche de la semaine (lundi à dimanche) qui contient le jour donné (D-292). */
export function dimancheDeLaSemaine(jour: string): string {
  const [a, m, j] = jour.split('-').map(Number) as [number, number, number];
  const jourSemaine = new Date(Date.UTC(a, m - 1, j)).getUTCDay(); // 0 = dimanche
  return ajouter(jour, (7 - jourSemaine) % 7);
}

/** Un lundi réel, année 2000 à 2099 (D-118 (3)). */
export function lundiValide(s: unknown): s is string {
  if (typeof s !== 'string' || !/^20\d{2}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s && d.getUTCDay() === 1;
}

/**
 * Projets où l'utilisateur écrit : 'tous' (administrateur ; leader métier, D-265 : tout projet
 * ordinaire, et les feuilles ne portent que sur des projets ordinaires), ou ses projets et leurs
 * sous-projets.
 */
export async function projetsEcrits(db: Db, user: Acteur): Promise<number[] | 'tous'> {
  if (user.role === 'administrateur' || user.role === 'leader_metier') return 'tous';
  if (user.role !== 'chef_de_projet') return [];
  const { rows } = await db.query<{ id: number }>(
    `WITH RECURSIVE portee (id) AS (
       SELECT id FROM projet WHERE chef_id = $1 AND NOT est_modele
       UNION
       SELECT p.id FROM projet p JOIN portee ON p.parent_id = portee.id)
     SELECT id FROM portee`,
    [user.id],
  );
  return rows.map((r) => r.id);
}

const ecrit = (ecrits: number[] | 'tous', projetId: number): boolean =>
  ecrits === 'tous' || ecrits.includes(projetId);

interface LigneBase {
  assignation_id: number;
  projet_id: number;
  projet_code: string;
  activite_id: number;
  activite_nom: string;
  wbs: string;
  projet_nom: string;
  parents: Parent[];
  assignee: number;
  planifie_semaine: number;
  reel_cumule: number;
  reste: number;
  automatique: boolean;
  imputation_auto_mode: 'taux' | 'reste';
  ouverte: boolean;
  avec_imputation: boolean;
  enveloppe: boolean;
}

/**
 * Lignes d'une feuille (D-118 (4)) : assignations ouvertes de la ressource, plus celles qui portent
 * une imputation dans la semaine. Triées par code de projet sans casse, puis ordre WBS.
 */
async function lignesBase(db: Db, ressourceId: number, lundi: string): Promise<LigneBase[]> {
  const { rows } = await db.query<LigneBase>(
    `WITH RECURSIVE
       mes AS (SELECT DISTINCT projet_id FROM assignation WHERE ressource_id = $1),
       chaine (projet_id, ancetre_id) AS (
         SELECT projet_id, projet_id FROM mes
         UNION
         SELECT c.projet_id, p.parent_id FROM chaine c JOIN projet p ON p.id = c.ancetre_id
          WHERE p.parent_id IS NOT NULL),
       ferme AS (
         SELECT c.projet_id, bool_or(p.clos OR p.est_modele) AS ferme
           FROM chaine c JOIN projet p ON p.id = c.ancetre_id GROUP BY c.projet_id),
       ${sqlArbreAvecParents('SELECT projet_id FROM mes')}
     SELECT s.id AS assignation_id, s.projet_id, p.code AS projet_code, s.activite_id,
            e.nom AS activite_nom, w.wbs, p.nom AS projet_nom, w.parents,
            s.charge_assignee AS assignee,
            (SELECT COALESCE(sum(t.charge), 0)::float8 FROM travail_planifie t
              WHERE t.assignation_id = s.id AND t.jour BETWEEN $2::date AND $2::date + 6)
              AS planifie_semaine,
            s.charge_reelle AS reel_cumule, s.reste_a_faire AS reste,
            s.imputation_auto AS automatique, s.imputation_auto_mode,
            (NOT act.close AND NOT f.ferme) AS ouverte,
            EXISTS (SELECT 1 FROM imputation i
                     WHERE i.assignation_id = s.id AND i.jour BETWEEN $2::date AND $2::date + 6)
              AS avec_imputation,
            EXISTS (SELECT 1 FROM element f WHERE f.parent_id = s.activite_id) AS enveloppe
       FROM assignation s
       JOIN projet p ON p.id = s.projet_id
       JOIN element e ON e.id = s.activite_id
       JOIN activite act ON act.id = s.activite_id
       JOIN ferme f ON f.projet_id = s.projet_id
       JOIN arbre w ON w.id = s.activite_id
      WHERE s.ressource_id = $1
      ORDER BY lower(p.code), w.chemin`,
    [ressourceId, lundi],
  );
  return rows.filter((l) => l.ouverte || l.avec_imputation);
}

async function imputationsSemaine(
  db: Db,
  assignationIds: number[],
  lundi: string,
): Promise<Map<number, Imputation[]>> {
  const { rows } = await db.query<{ assignation_id: number; jour: string; charge: number }>(
    `SELECT assignation_id, jour::text AS jour, charge FROM imputation
      WHERE assignation_id = ANY($1) AND jour BETWEEN $2::date AND $2::date + 6
      ORDER BY assignation_id, jour`,
    [assignationIds, lundi],
  );
  const m = new Map<number, Imputation[]>();
  for (const r of rows) {
    const l = m.get(r.assignation_id) ?? [];
    l.push({ jour: r.jour, charge: r.charge });
    m.set(r.assignation_id, l);
  }
  return m;
}

/** Construit la réponse : lignes filtrées sur `visibles` (null = toutes), jours sur ces lignes (D-119 (7)). */
async function vue(
  db: Db,
  ressourceId: number,
  lundi: string,
  visibles: number[] | 'tous',
): Promise<Vue> {
  const { rows: fs } = await db.query<{ id: number; statut: Statut; commentaire: string | null }>(
    'SELECT id, statut, commentaire FROM feuille_temps WHERE ressource_id = $1 AND lundi = $2::date',
    [ressourceId, lundi],
  );
  const f = fs[0];
  const validations = f
    ? (
        await db.query<{ projet_id: number; validateur_id: number; date: string }>(
          `SELECT projet_id, validateur_id, date::text AS date FROM validation_feuille
            WHERE feuille_id = $1 ORDER BY projet_id`,
          [f.id],
        )
      ).rows
    : [];
  const toutes = await lignesBase(db, ressourceId, lundi);
  const base = toutes.filter((l) => ecrit(visibles, l.projet_id));
  const imps = await imputationsSemaine(
    db,
    base.map((l) => l.assignation_id),
    lundi,
  );
  const otp = await lireOtpEffectifs(
    db,
    base.map((l) => l.projet_id),
  );
  const { rows: us } = await db.query<{ capacite: number; jours: number[] }>(
    `SELECT u.capacite, c.jours_travailles::int[] AS jours
       FROM utilisateur u JOIN calendrier c ON c.id = u.calendrier_id WHERE u.id = $1`,
    [ressourceId],
  );
  const { rows: feries } = await db.query<{ jour: string }>(
    `SELECT f.jour::text AS jour FROM calendrier_ferie f
       JOIN utilisateur u ON u.calendrier_id = f.calendrier_id
      WHERE u.id = $1 AND f.jour BETWEEN $2::date AND $2::date + 6`,
    [ressourceId, lundi],
  );
  const chome = new Set(feries.map((x) => x.jour));
  // absences (D-276, point 5) : journée entière = capacité 0 ; demi-journée = moitié de la capacité
  const absences = await joursAbsence(db, [ressourceId], lundi, ajouter(lundi, 6));
  const entiers = joursEntiers(absences);
  const demi = new Set(absences.map((a) => a.jour));
  const capacite = cs(us[0]!.capacite);
  const jours = [0, 1, 2, 3, 4, 5, 6].map((k) => {
    const jour = ajouter(lundi, k);
    const iso = k + 1;
    const ouvre = us[0]!.jours.includes(iso) && !chome.has(jour) && !entiers.has(jour);
    const cap = !ouvre ? 0 : demi.has(jour) ? Math.floor(capacite / 2) : capacite;
    let total = 0;
    for (const l of base) {
      for (const i of imps.get(l.assignation_id) ?? []) if (i.jour === jour) total += cs(i.charge);
    }
    return { jour, capacite: cap / 100, total: total / 100, depassement: total > cap };
  });
  return {
    feuille: {
      id: f?.id ?? null,
      ressource_id: ressourceId,
      semaine: lundi,
      statut: f?.statut ?? 'brouillon',
      commentaire: f?.commentaire ?? null,
      validations,
    },
    lignes: base.map(({ ouverte, enveloppe, avec_imputation: _a, ...l }) => ({
      ...l,
      ...(enveloppe ? { part_non_detaillee: true as const } : {}),
      otp_effectif: otp(l.activite_id),
      modifiable: ouverte,
      imputations: imps.get(l.assignation_id) ?? [],
    })),
    jours,
  };
}

/** Utilisateur supprimé (D-326) : sa feuille se lit encore (feuilles passées), plus rien ne s'y écrit. */
async function estSupprime(db: Db, id: number): Promise<boolean> {
  const { rows } = await db.query(
    'SELECT 1 FROM utilisateur WHERE id = $1 AND supprime_le IS NOT NULL',
    [id],
  );
  return rows.length > 0;
}

/** Existence de la ressource ; sinon 404 (D-119 (4)). */
async function existe(db: Db, id: number): Promise<boolean> {
  const { rows } = await db.query('SELECT 1 FROM utilisateur WHERE id = $1', [id]);
  return rows.length > 0;
}

/** GET (D-118 (5)) : feuille d'autrui visible à l'administrateur et à qui écrit sur un de ses projets. */
export async function lireFeuille(
  db: Db,
  user: Acteur,
  lundi: string,
  ressourceId?: number,
): Promise<Vue | Introuvable> {
  const cible = ressourceId ?? user.id;
  if (!(await existe(db, cible))) return { verdict: 'introuvable' };
  if (cible === user.id) return vue(db, cible, lundi, 'tous');
  const ecrits = await projetsEcrits(db, user);
  if (ecrits !== 'tous') {
    const lignes = await lignesBase(db, cible, lundi);
    if (!lignes.some((l) => ecrit(ecrits, l.projet_id))) return { verdict: 'introuvable' };
  }
  return vue(db, cible, lundi, ecrits);
}

/** Vue complète d'une feuille déjà écrite (relecture après le rattrapage du temps restant, D-423 point 50). */
export function relireFeuilleEcrite(db: Db, ressourceId: number, lundi: string): Promise<Vue> {
  return vue(db, ressourceId, lundi, 'tous');
}

/** PUT (D-118 (6), (7), D-119, D-181 (2)) : la ressource écrit sa feuille ; l'administrateur écrit celle d'autrui. */
export async function ecrireFeuille(
  db: Db,
  user: Acteur,
  lundi: string,
  lignes: LigneEnvoyee[],
  aujourdhui: string,
  ressourceId?: number,
  suivi: { ecrite: boolean } = { ecrite: false },
): Promise<Vue | Refus | Introuvable> {
  suivi.ecrite = false; // la transaction peut être rejouée (D-519)
  const cible = ressourceId ?? user.id;
  if (cible !== user.id) {
    // ordre D-181 (2) : 404 (inconnue ou invisible), puis 403 ; les 422 viennent ensuite
    const lue = await lireFeuille(db, user, lundi, cible);
    if ('verdict' in lue) return lue;
    if (user.role !== 'administrateur') return { verdict: 'interdit' };
    if (await estSupprime(db, cible)) return { verdict: 'introuvable' };
  }
  // SEC-22 (D-283) : ligne utilisateur verrouillée avant les contrôles croisés (jours d'absence), comme l'écriture
  // d'une absence : une feuille et une absence concurrentes s'exécutent l'une après l'autre.
  if (!(await lireRessource(db, cible, true))) return { verdict: 'introuvable' };
  const ids = lignes.map((l) => l.assignation_id).sort((a, b) => a - b);
  const { rows: fs } = await db.query<{ id: number; statut: Statut }>(
    `SELECT id, statut FROM feuille_temps WHERE ressource_id = $1 AND lundi = $2::date FOR UPDATE`,
    [cible, lundi],
  );
  let feuille = fs[0];
  const { rows: assignations } = await db.query<{
    id: number;
    projet_id: number;
    charge_assignee: number;
    charge_reelle: number;
    reste_a_faire: number;
    imputation_auto: boolean;
  }>(
    `SELECT id, projet_id, charge_assignee, charge_reelle, reste_a_faire, imputation_auto FROM assignation
      WHERE id = ANY($1) AND ressource_id = $2 ORDER BY id FOR UPDATE`,
    [ids, cible],
  );
  const parId = new Map(assignations.map((a) => [a.id, a]));
  if (ids.some((id) => !parId.has(id))) return refus('assignation_invalide');

  const ouvertes = new Set(
    (await lignesBase(db, cible, lundi)).filter((l) => l.ouverte).map((l) => l.assignation_id),
  );
  const anciennes = await imputationsSemaine(db, ids, lundi);
  const cle = (l: Imputation[]) => l.map((i) => `${i.jour}|${cs(i.charge)}`).join(';');
  const nouvelles = new Map(
    lignes.map((l) => [
      l.assignation_id,
      l.imputations.filter((i) => cs(i.charge) > 0).sort((a, b) => a.jour.localeCompare(b.jour)),
    ]),
  );
  const modifiee = (l: LigneEnvoyee) =>
    cle(anciennes.get(l.assignation_id) ?? []) !== cle(nouvelles.get(l.assignation_id)!);
  for (const l of lignes) {
    if (!ouvertes.has(l.assignation_id) && modifiee(l)) return refus('ligne_fermee');
  }
  // D-292 : imputer à l'avance jusqu'au dimanche de la semaine courante plus 52 semaines
  const borne = ajouter(dimancheDeLaSemaine(aujourdhui), 52 * 7);
  for (const l of lignes) {
    if (nouvelles.get(l.assignation_id)!.some((i) => i.jour > borne)) {
      return refus('jour_trop_lointain');
    }
  }
  if (feuille && (feuille.statut === 'soumise' || feuille.statut === 'validee')) {
    return refus('feuille_verrouillee');
  }
  // jour d'absence en journée entière (D-276, point 5) : charge > 0 nouvelle ou modifiée refusée
  const entiers = joursEntiers(await joursAbsence(db, [cible], lundi, ajouter(lundi, 6)));
  for (const l of lignes) {
    const avant = new Map(
      (anciennes.get(l.assignation_id) ?? []).map((i) => [i.jour, cs(i.charge)]),
    );
    for (const i of nouvelles.get(l.assignation_id)!) {
      if (entiers.has(i.jour) && avant.get(i.jour) !== cs(i.charge)) return refus('jour_absence');
    }
  }
  // D-418 point 38 : une ligne automatique ne se saisit pas ; renvoi à l'identique accepté
  for (const l of lignes) {
    if (parId.get(l.assignation_id)!.imputation_auto && modifiee(l)) {
      return refus('ligne_automatique');
    }
  }

  // Plan d'écriture : rien n'est écrit, ni feuille créée, si rien ne change (D-119 (6)).
  const plan = lignes
    .map((l) => {
      const a = parId.get(l.assignation_id)!;
      const nouv = nouvelles.get(l.assignation_id)!;
      const delta =
        nouv.reduce((s, i) => s + cs(i.charge), 0) -
        (anciennes.get(l.assignation_id) ?? []).reduce((s, i) => s + cs(i.charge), 0);
      const resteActuel = cs(a.reste_a_faire);
      const resteNouveau = Math.max(0, resteActuel - delta);
      return { l, a, nouv, changeImp: modifiee(l), resteActuel, resteNouveau };
    })
    .filter((p) => p.changeImp || p.resteNouveau !== p.resteActuel);
  if (plan.length === 0) return vue(db, cible, lundi, 'tous');
  suivi.ecrite = true;

  if (!feuille) {
    await db.query(
      `INSERT INTO feuille_temps (ressource_id, lundi) VALUES ($1, $2::date)
       ON CONFLICT (ressource_id, lundi) DO NOTHING`,
      [cible, lundi],
    );
    const { rows } = await db.query<{ id: number; statut: Statut }>(
      `SELECT id, statut FROM feuille_temps WHERE ressource_id = $1 AND lundi = $2::date FOR UPDATE`,
      [cible, lundi],
    );
    feuille = rows[0]!;
    if (feuille.statut === 'soumise' || feuille.statut === 'validee') {
      return refus('feuille_verrouillee');
    }
  }
  for (const p of plan) {
    if (p.changeImp) {
      await db.query(
        `DELETE FROM imputation
          WHERE assignation_id = $1 AND jour BETWEEN $2::date AND $2::date + 6`,
        [p.l.assignation_id, lundi],
      );
      if (p.nouv.length > 0) {
        await db.query(
          `INSERT INTO imputation (assignation_id, jour, charge)
           SELECT $1, u.j::date, u.c::numeric / 100
             FROM unnest($2::text[], $3::int[]) AS u(j, c)`,
          [p.l.assignation_id, p.nouv.map((i) => i.jour), p.nouv.map((i) => cs(i.charge))],
        );
      }
    }
    // invariant (D-324) : charge assignée = charge réelle + reste à faire
    const { rows: recalee } = await db.query<{ charge_assignee: number }>(
      `WITH reel AS (
         SELECT COALESCE(sum(charge), 0) AS r FROM imputation WHERE assignation_id = $1)
       UPDATE assignation SET reste_a_faire = $2::numeric / 100, charge_reelle = reel.r,
              charge_assignee = reel.r + $2::numeric / 100
         FROM reel WHERE id = $1 RETURNING charge_assignee`,
      [p.l.assignation_id, p.resteNouveau],
    );
    const chargeAvant = cs(p.a.charge_assignee);
    const chargeApres = cs(recalee[0]!.charge_assignee);
    const chargeChange = chargeApres !== chargeAvant;
    if (p.resteNouveau !== p.resteActuel || chargeChange) {
      await enregistrer(db, {
        utilisateurId: user.id,
        entite: 'assignation',
        // objet réduit, sans charge_reelle (D-118 (6)) ; la charge recalée est historisée (D-324 (x))
        avant: resteSeul(p.a.id, p.resteActuel, chargeChange ? chargeAvant : undefined),
        apres: resteSeul(p.a.id, p.resteNouveau, chargeChange ? chargeApres : undefined),
        projetId: p.a.projet_id,
      });
    }
  }
  return vue(db, cible, lundi, 'tous');
}

/** Projets concernés : projets des assignations qui portent une imputation > 0 dans la semaine. */
async function projetsConcernes(db: Db, ressourceId: number, lundi: string): Promise<number[]> {
  const { rows } = await db.query<{ projet_id: number }>(
    `SELECT DISTINCT s.projet_id FROM assignation s JOIN imputation i ON i.assignation_id = s.id
      WHERE s.ressource_id = $1 AND i.charge > 0 AND i.jour BETWEEN $2::date AND $2::date + 6
      ORDER BY 1`,
    [ressourceId, lundi],
  );
  return rows.map((r) => r.projet_id);
}

/** Imputation > 0 de la semaine sur un jour postérieur à la date du jour du serveur (D-292 (3)). */
async function imputationFuture(
  db: Db,
  ressourceId: number,
  lundi: string,
  aujourdhui: string,
): Promise<boolean> {
  const { rows } = await db.query(
    `SELECT 1 FROM assignation s JOIN imputation i ON i.assignation_id = s.id
      WHERE s.ressource_id = $1 AND i.charge > 0
        AND i.jour BETWEEN $2::date AND $2::date + 6 AND i.jour > $3::date LIMIT 1`,
    [ressourceId, lundi, aujourdhui],
  );
  return rows.length > 0;
}

/** Cycle (D-118 (8), D-119 (5)) : 404 feuille invisible, 403 sans droit, 422 statut, rien d'écrit sur un refus. */
export async function agir(
  db: Db,
  user: Acteur,
  id: number,
  verbe: Verbe,
  aujourdhui: string,
  commentaire: string | null,
  corpsValide: boolean,
): Promise<Vue | Refus | Introuvable | { invalide: true }> {
  const { rows } = await db.query<{
    ressource_id: number;
    lundi: string;
    statut: Statut;
  }>(
    `SELECT ressource_id, lundi::text AS lundi, statut FROM feuille_temps WHERE id = $1 FOR UPDATE`,
    [id],
  );
  const f = rows[0];
  if (!f) return { verdict: 'introuvable' };
  if (await estSupprime(db, f.ressource_id)) return { verdict: 'introuvable' };
  const proprietaire = f.ressource_id === user.id;
  const ecrits = await projetsEcrits(db, user);
  if (!proprietaire && ecrits !== 'tous') {
    const lignes = await lignesBase(db, f.ressource_id, f.lundi);
    if (!lignes.some((l) => ecrit(ecrits, l.projet_id))) return { verdict: 'introuvable' };
  }
  const concernes = await projetsConcernes(db, f.ressource_id, f.lundi);
  const aLeDroit =
    verbe === 'soumettre' || verbe === 'rappeler'
      ? proprietaire || user.role === 'administrateur'
      : ecrits === 'tous' || concernes.some((p) => ecrit(ecrits, p));
  if (!aLeDroit) return { verdict: 'interdit' };
  // D-274 (SEC-3a) : nul ne valide, rejette ni dévalide sa propre feuille, sauf l'administrateur.
  if (
    proprietaire &&
    verbe !== 'soumettre' &&
    verbe !== 'rappeler' &&
    user.role !== 'administrateur'
  ) {
    return { verdict: 'interdit' };
  }
  if (verbe === 'rejeter' && !corpsValide) return { invalide: true };

  const { rows: vs } = await db.query('SELECT 1 FROM validation_feuille WHERE feuille_id = $1', [
    id,
  ]);
  switch (verbe) {
    case 'soumettre':
      if (f.statut !== 'brouillon' && f.statut !== 'rejetee') return refus('statut_invalide');
      if (concernes.length === 0) return refus('feuille_vide');
      if (await imputationFuture(db, f.ressource_id, f.lundi, aujourdhui)) {
        return refus('imputation_future');
      }
      await db.query(
        `UPDATE feuille_temps SET statut = 'soumise', commentaire = NULL WHERE id = $1`,
        [id],
      );
      break;
    case 'rappeler':
      // D-120 (1) : au moins une validation (soumise ou validée) → deja_validee.
      if (vs.length > 0) return refus('deja_validee');
      if (f.statut !== 'soumise') return refus('statut_invalide');
      await db.query(`UPDATE feuille_temps SET statut = 'brouillon' WHERE id = $1`, [id]);
      break;
    case 'valider': {
      if (f.statut !== 'soumise') return refus('statut_invalide');
      const miens = concernes.filter((p) => ecrit(ecrits, p));
      await db.query(
        `INSERT INTO validation_feuille (feuille_id, projet_id, validateur_id, date)
         SELECT $1, p, $3, $4::date FROM unnest($2::int[]) AS p
         ON CONFLICT (feuille_id, projet_id) DO NOTHING`,
        [id, miens, user.id, aujourdhui],
      );
      const { rows: faits } = await db.query<{ projet_id: number }>(
        'SELECT projet_id FROM validation_feuille WHERE feuille_id = $1',
        [id],
      );
      if (concernes.every((p) => faits.some((x) => x.projet_id === p))) {
        await db.query(`UPDATE feuille_temps SET statut = 'validee' WHERE id = $1`, [id]);
      }
      break;
    }
    case 'devalider': {
      // D-176 (2) : retire les validations des projets écrits par l'utilisateur, garde les autres.
      if (f.statut !== 'soumise' && f.statut !== 'validee') return refus('statut_invalide');
      const { rows: faites } = await db.query<{ projet_id: number }>(
        'SELECT projet_id FROM validation_feuille WHERE feuille_id = $1',
        [id],
      );
      const miennes = faites.map((x) => x.projet_id).filter((p) => ecrit(ecrits, p));
      if (miennes.length === 0) return refus('rien_a_devalider');
      await db.query(
        'DELETE FROM validation_feuille WHERE feuille_id = $1 AND projet_id = ANY($2::int[])',
        [id, miennes],
      );
      await db.query(`UPDATE feuille_temps SET statut = 'soumise' WHERE id = $1`, [id]);
      break;
    }
    case 'rejeter':
      if (f.statut !== 'soumise') return refus('statut_invalide');
      await db.query('DELETE FROM validation_feuille WHERE feuille_id = $1', [id]);
      await db.query(
        `UPDATE feuille_temps SET statut = 'rejetee', commentaire = $2 WHERE id = $1`,
        [id, commentaire],
      );
      break;
  }
  return vue(db, f.ressource_id, f.lundi, proprietaire ? 'tous' : ecrits);
}

export interface FeuilleValidation {
  feuille_id: number;
  ressource_id: number;
  ressource_nom: string;
  statut: Statut;
  projets: { projet_id: number; projet_code: string; valide: boolean; peut_valider: boolean }[];
}

/** GET /api/validations (D-118 (9)) : feuilles existantes de la semaine qui touchent un projet où l'utilisateur écrit. */
export async function listeValidations(
  db: Db,
  user: Acteur,
  lundi: string,
): Promise<{ feuilles: FeuilleValidation[] }> {
  const ecrits = await projetsEcrits(db, user);
  if (ecrits !== 'tous' && ecrits.length === 0) return { feuilles: [] };
  const { rows: fs } = await db.query<{
    id: number;
    ressource_id: number;
    nom: string;
    statut: Statut;
  }>(
    `SELECT f.id, f.ressource_id, ${nomAffiche('u')} AS nom, f.statut FROM feuille_temps f
       JOIN utilisateur u ON u.id = f.ressource_id
      WHERE f.lundi = $1::date ORDER BY lower(u.nom), u.nom, f.id`,
    [lundi],
  );
  const { rows: ps } = await db.query<{
    feuille_id: number;
    projet_id: number;
    projet_code: string;
    valide: boolean;
  }>(
    `SELECT f.id AS feuille_id, p.id AS projet_id, p.code AS projet_code,
            EXISTS (SELECT 1 FROM validation_feuille v
                     WHERE v.feuille_id = f.id AND v.projet_id = p.id) AS valide
       FROM feuille_temps f
       JOIN assignation s ON s.ressource_id = f.ressource_id
       JOIN imputation i ON i.assignation_id = s.id AND i.charge > 0
                        AND i.jour BETWEEN f.lundi AND f.lundi + 6
       JOIN projet p ON p.id = s.projet_id
      WHERE f.lundi = $1::date
      GROUP BY f.id, p.id, p.code ORDER BY f.id, lower(p.code), p.code`,
    [lundi],
  );
  const feuilles: FeuilleValidation[] = [];
  for (const f of fs) {
    const projets = ps
      .filter((p) => p.feuille_id === f.id)
      .map((p) => ({
        projet_id: p.projet_id,
        projet_code: p.projet_code,
        valide: p.valide,
        peut_valider: ecrit(ecrits, p.projet_id),
      }));
    if (ecrits === 'tous' || projets.some((p) => p.peut_valider)) {
      feuilles.push({
        feuille_id: f.id,
        ressource_id: f.ressource_id,
        ressource_nom: f.nom,
        statut: f.statut,
        projets,
      });
    }
  }
  return { feuilles };
}

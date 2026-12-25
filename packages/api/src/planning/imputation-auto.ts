import type pg from 'pg';
import type { Db } from '../db/erreurs.js';
import { transaction } from '../db/transaction.js';

/**
 * Imputation automatique (SPEC §4 « Imputation automatique (imputation-auto, D-418) », points 31 à 37). Le serveur
 * écrit lui-même les imputations des assignations REGUL à charge depuis le taux dont la case est cochée : taux ×
 * capacité du jour, absences déduites, du début de la fenêtre REGUL à aujourd'hui. Requêtes ensemblistes : jamais
 * une requête par jour.
 */

/** Clé du verrou consultatif du rattrapage : deux rattrapages ne s'exécutent jamais ensemble (point 35). */
const VERROU = "hashtext('imputation_auto')";

/**
 * Portée d'un rattrapage : toutes les assignations (défaut), ou l'intersection des critères donnés (D-421, point 35) :
 * assignations, ressources, projets exacts, projets avec leurs sous-projets, activités. Jamais global pour un déclencheur.
 */
export interface Portee {
  assignations?: number[];
  ressources?: number[];
  projets?: number[];
  projetsEtSousProjets?: number[];
  activites?: number[];
  /**
   * D-423 (point 50) : seulement les assignations au temps restant des ressources de la portée (déclencheur de
   * `PUT /api/feuilles`), sur les jours de `du` à `au` s'ils sont donnés.
   */
  seulementReste?: boolean;
  du?: string;
  au?: string;
}

/** Critères de portée communs aux deux requêtes : `$2` à `$6` (`$1` : date du jour). */
const SQL_SOUS_PROJETS = `sous (id) AS (
      SELECT unnest($5::int[])
      UNION
      SELECT p.id FROM projet p JOIN sous ON p.parent_id = sous.id)`;
const SQL_PORTEE = `($2::int[] IS NULL OR s.id = ANY($2::int[]))
         AND ($3::int[] IS NULL OR s.ressource_id = ANY($3::int[]))
         AND ($4::int[] IS NULL OR s.projet_id = ANY($4::int[]))
         AND ($5::int[] IS NULL OR s.projet_id IN (SELECT id FROM sous))
         AND ($6::int[] IS NULL OR s.activite_id = ANY($6::int[]))`;

const paramsPortee = (aujourdhui: string, portee: Portee) => [
  aujourdhui,
  portee.assignations ?? null,
  portee.ressources ?? null,
  portee.projets ?? null,
  portee.projetsEtSousProjets ?? null,
  portee.activites ?? null,
];

/**
 * Semaine validée pour le projet de l'assignation (`validation_feuille`, D-176) : `i` est l'imputation, `s` son
 * assignation. Une ligne automatique d'une telle semaine n'est jamais retirée (points 36 et 37).
 */
/**
 * Assignation `s` encore rattrapée (SEC-125) : case cochée, activité REGUL ouverte, projet et ancêtres ni clos ni
 * modèles. Seules ses lignes automatiques cèdent à une absence ; les autres bloquent comme une saisie.
 */
export const SQL_ASSIGNATION_RATTRAPEE = `(s.imputation_auto
  AND EXISTS (SELECT 1 FROM activite a WHERE a.id = s.activite_id AND a.mode = 'REGUL' AND NOT a.close)
  AND NOT EXISTS (
    WITH RECURSIVE anc (id) AS (
      SELECT s.projet_id
      UNION
      SELECT p.parent_id FROM projet p JOIN anc ON p.id = anc.id WHERE p.parent_id IS NOT NULL)
    SELECT 1 FROM anc JOIN projet p ON p.id = anc.id WHERE p.clos OR p.est_modele))`;

export const SQL_SEMAINE_VALIDEE = `EXISTS (
  SELECT 1 FROM feuille_temps f JOIN validation_feuille v ON v.feuille_id = f.id
   WHERE f.ressource_id = s.ressource_id AND f.lundi = date_trunc('week', i.jour)::date
     AND v.projet_id = s.projet_id)`;

/**
 * Jours à calculer (points 33 et 34, D-419), en CTE : `calc (id, jour, cs)`, charge du jour en centièmes. `$1` : date du
 * jour ; ressource active et jour dans les dates d'affectation au projet seulement (D-419, même règle que le moteur
 * §5.4 : date absente = pas de borne), hors semaine validée pour le projet (SEC-179, D-519) ; `$2` à `$6` : la portée (assignations, ressources, projets, projets et sous-projets, activités ; null = pas de critère). `aujourdhuiSeul` :
 * le seul jour J (s'il est dans la fenêtre) ; sinon les seuls jours sans imputation de l'assignation.
 */
function sqlCalcul(aujourdhuiSeul: boolean): string {
  return `WITH RECURSIVE
    ${SQL_SOUS_PROJETS},
    cibles AS (
      SELECT s.id, s.taux, s.ressource_id, s.projet_id, round(u.capacite * 100)::int AS cap,
             u.calendrier_id, c.jours_travailles, ap.date_debut AS aff_debut, ap.date_fin AS aff_fin,
             GREATEST(a.debut_valide, p.date_debut, DATE '2000-01-01') AS du, LEAST(a.fin_valide, $1::date) AS au
        FROM assignation s
        JOIN activite a ON a.id = s.activite_id
        JOIN projet p ON p.id = s.projet_id
        JOIN utilisateur u ON u.id = s.ressource_id
        JOIN calendrier c ON c.id = u.calendrier_id
        JOIN affectation_projet ap ON ap.projet_id = s.projet_id AND ap.ressource_id = s.ressource_id
       WHERE s.imputation_auto AND s.imputation_auto_mode = 'taux' AND a.mode = 'REGUL' AND NOT a.close
         AND a.debut_valide IS NOT NULL AND a.fin_valide IS NOT NULL
         AND u.supprime_le IS NULL AND u.actif
         AND NOT EXISTS (SELECT 1 FROM element e WHERE e.parent_id = s.activite_id)
         AND ${SQL_PORTEE}),
    chaine (projet_id, ancetre_id) AS (
      SELECT DISTINCT projet_id, projet_id FROM cibles
      UNION
      SELECT ch.projet_id, p.parent_id FROM chaine ch JOIN projet p ON p.id = ch.ancetre_id
       WHERE p.parent_id IS NOT NULL),
    fermes AS (
      SELECT DISTINCT ch.projet_id FROM chaine ch JOIN projet p ON p.id = ch.ancetre_id
       WHERE p.clos OR p.est_modele),
    jours AS (
      SELECT t.id, t.taux, t.ressource_id, t.cap, d::date AS jour
        FROM cibles t,
             generate_series(${aujourdhuiSeul ? 'GREATEST(t.du, $1::date)' : 't.du'}, t.au, interval '1 day') AS d
       WHERE NOT EXISTS (SELECT 1 FROM fermes WHERE fermes.projet_id = t.projet_id)
         AND (t.aff_debut IS NULL OR d::date >= t.aff_debut)
         AND (t.aff_fin IS NULL OR d::date <= t.aff_fin)
         AND extract(isodow FROM d)::smallint = ANY (t.jours_travailles)
         AND NOT EXISTS (SELECT 1 FROM calendrier_ferie cf
                          WHERE cf.calendrier_id = t.calendrier_id AND cf.jour = d::date)
         AND NOT EXISTS (SELECT 1 FROM feuille_temps f JOIN validation_feuille v ON v.feuille_id = f.id
                          WHERE f.ressource_id = t.ressource_id AND f.lundi = date_trunc('week', d)::date
                            AND v.projet_id = t.projet_id)
         ${
           aujourdhuiSeul
             ? ''
             : `AND NOT EXISTS (SELECT 1 FROM imputation i
                                 WHERE i.assignation_id = t.id AND i.jour = d::date)`
         }),
    calc AS (
      SELECT j.id, j.jour,
             LEAST(1000, floor(j.taux * (CASE WHEN ab.journee OR (ab.matin AND ab.apres_midi) THEN 0
                                              WHEN ab.matin OR ab.apres_midi THEN j.cap / 2
                                              ELSE j.cap END) / 100))::int AS cs
        FROM jours j
        LEFT JOIN LATERAL (
          SELECT bool_or(a.portion = 'journee') AS journee, bool_or(a.portion = 'matin') AS matin,
                 bool_or(a.portion = 'apres_midi') AS apres_midi
            FROM absence a
           WHERE a.ressource_id = j.ressource_id AND j.jour BETWEEN a.debut AND a.fin) ab ON true)`;
}

/**
 * Temps restant (D-423, points 48 et 49), en CTE : `calc (id, jour, cs)`, réalisé du jour en centièmes, pour les
 * assignations `$2` (au temps restant) ; `$1` : date du jour ; `$3`, `$4` : bornes facultatives des jours. Mêmes jours
 * que le mode `'taux'` (fenêtre, début du projet, dates d'affectation, ressource active, aujourd'hui inclus), hors
 * semaines validées pour le projet de l'assignation (figées). Réalisé = min(⌊taux × capacité du jour⌋, max(0, capacité
 * du jour − autres imputations de la ressource ce jour-là)).
 */
const SQL_CALCUL_RESTE = `WITH RECURSIVE
    cibles AS (
      SELECT s.id, s.taux, s.ressource_id, s.projet_id, round(u.capacite * 100)::int AS cap,
             u.calendrier_id, c.jours_travailles, ap.date_debut AS aff_debut, ap.date_fin AS aff_fin,
             GREATEST(a.debut_valide, p.date_debut, DATE '2000-01-01', COALESCE($3::date, DATE '2000-01-01')) AS du,
             LEAST(a.fin_valide, $1::date, COALESCE($4::date, $1::date)) AS au
        FROM assignation s
        JOIN activite a ON a.id = s.activite_id
        JOIN projet p ON p.id = s.projet_id
        JOIN utilisateur u ON u.id = s.ressource_id
        JOIN calendrier c ON c.id = u.calendrier_id
        JOIN affectation_projet ap ON ap.projet_id = s.projet_id AND ap.ressource_id = s.ressource_id
       WHERE s.id = ANY($2::int[]) AND s.imputation_auto AND s.imputation_auto_mode = 'reste'
         -- SEC-136 : une seule assignation au temps restant calculée par ressource, la plus ancienne parmi les
         -- assignations ouvertes (une réouverture peut en laisser deux)
         AND NOT EXISTS (
           SELECT 1 FROM assignation s2 JOIN activite a2 ON a2.id = s2.activite_id
            WHERE s2.ressource_id = s.ressource_id AND s2.id < s.id AND s2.imputation_auto
              AND s2.imputation_auto_mode = 'reste' AND a2.mode = 'REGUL' AND NOT a2.close
              AND NOT EXISTS (
                WITH RECURSIVE anc2 (id) AS (
                  SELECT s2.projet_id
                  UNION
                  SELECT p2.parent_id FROM projet p2 JOIN anc2 ON p2.id = anc2.id WHERE p2.parent_id IS NOT NULL)
                SELECT 1 FROM anc2 JOIN projet p2 ON p2.id = anc2.id WHERE p2.clos OR p2.est_modele))
         AND a.mode = 'REGUL' AND NOT a.close
         AND a.debut_valide IS NOT NULL AND a.fin_valide IS NOT NULL
         AND u.supprime_le IS NULL AND u.actif
         AND NOT EXISTS (SELECT 1 FROM element e WHERE e.parent_id = s.activite_id)),
    chaine (projet_id, ancetre_id) AS (
      SELECT DISTINCT projet_id, projet_id FROM cibles
      UNION
      SELECT ch.projet_id, p.parent_id FROM chaine ch JOIN projet p ON p.id = ch.ancetre_id
       WHERE p.parent_id IS NOT NULL),
    fermes AS (
      SELECT DISTINCT ch.projet_id FROM chaine ch JOIN projet p ON p.id = ch.ancetre_id
       WHERE p.clos OR p.est_modele),
    jours AS (
      SELECT t.id, t.taux, t.ressource_id, t.cap, d::date AS jour
        FROM cibles t, generate_series(t.du, t.au, interval '1 day') AS d
       WHERE NOT EXISTS (SELECT 1 FROM fermes WHERE fermes.projet_id = t.projet_id)
         AND (t.aff_debut IS NULL OR d::date >= t.aff_debut)
         AND (t.aff_fin IS NULL OR d::date <= t.aff_fin)
         AND extract(isodow FROM d)::smallint = ANY (t.jours_travailles)
         AND NOT EXISTS (SELECT 1 FROM calendrier_ferie cf
                          WHERE cf.calendrier_id = t.calendrier_id AND cf.jour = d::date)
         AND NOT EXISTS (SELECT 1 FROM feuille_temps f JOIN validation_feuille v ON v.feuille_id = f.id
                          WHERE f.ressource_id = t.ressource_id AND f.lundi = date_trunc('week', d)::date
                            AND v.projet_id = t.projet_id)),
    capj AS (
      SELECT j.id, j.jour, j.taux, j.ressource_id,
             CASE WHEN ab.journee OR (ab.matin AND ab.apres_midi) THEN 0
                  WHEN ab.matin OR ab.apres_midi THEN j.cap / 2
                  ELSE j.cap END AS cap
        FROM jours j
        LEFT JOIN LATERAL (
          SELECT bool_or(a.portion = 'journee') AS journee, bool_or(a.portion = 'matin') AS matin,
                 bool_or(a.portion = 'apres_midi') AS apres_midi
            FROM absence a
           WHERE a.ressource_id = j.ressource_id AND j.jour BETWEEN a.debut AND a.fin) ab ON true),
    calc AS (
      SELECT k.id, k.jour,
             GREATEST(0, LEAST(1000, floor(k.taux * k.cap / 100),
                               k.cap - COALESCE((SELECT round(sum(i.charge) * 100)::int
                                                   FROM imputation i JOIN assignation o ON o.id = i.assignation_id
                                                  WHERE o.ressource_id = k.ressource_id AND o.id <> k.id
                                                    AND i.jour = k.jour), 0)))::int AS cs
        FROM capj k)`;

/** Temps restant (D-423, point 49) : chaque jour non figé recalculé (ligne supprimée puis réécrite). */
async function rattraperReste(
  db: Db,
  aujourdhui: string,
  ids: number[],
  portee: Portee,
): Promise<void> {
  if (ids.length === 0) return;
  const params = [aujourdhui, ids, portee.du ?? null, portee.au ?? null];
  const { rows: retirees } = await db.query<{ assignation_id: number; charge: string }>(
    `${SQL_CALCUL_RESTE}
     DELETE FROM imputation i USING calc c
      WHERE i.assignation_id = c.id AND i.jour = c.jour AND i.automatique
        AND round(i.charge * 100)::int <> c.cs
     RETURNING i.assignation_id, i.charge::text AS charge`,
    params,
  );
  await recalerAssignations(db, retirees, -1);
  const { rows: ecrites } = await db.query<{ assignation_id: number; charge: string }>(
    `${SQL_CALCUL_RESTE}
     INSERT INTO imputation (assignation_id, jour, charge, automatique)
     SELECT c.id, c.jour, c.cs::numeric / 100, true FROM calc c WHERE c.cs > 0
     ON CONFLICT (assignation_id, jour) DO NOTHING
     RETURNING assignation_id, charge::text AS charge`,
    params,
  );
  await recalerAssignations(db, ecrites, 1);
}

/** Écart de réel par assignation (centièmes) : charge réelle recalculée, reste diminué de l'écart, jamais négatif. */
export async function recalerAssignations(
  db: Db,
  ecarts: { assignation_id: number; charge: number | string }[],
  signe: 1 | -1,
): Promise<void> {
  if (ecarts.length === 0) return;
  const parId = new Map<number, number>();
  for (const e of ecarts) {
    const cs = Math.round(Number(e.charge) * 100) * signe;
    parId.set(e.assignation_id, (parId.get(e.assignation_id) ?? 0) + cs);
  }
  // invariant (D-324) : charge assignée = charge réelle + reste à faire ; valeurs calculées, sans historique
  await db.query(
    `WITH d AS (SELECT * FROM unnest($1::int[], $2::int[]) AS u(id, delta)),
          r AS (SELECT d.id, d.delta,
                       (SELECT COALESCE(sum(i.charge), 0) FROM imputation i WHERE i.assignation_id = d.id) AS reel
                  FROM d)
     UPDATE assignation s
        SET charge_reelle = r.reel,
            reste_a_faire = GREATEST(0, s.reste_a_faire - r.delta::numeric / 100),
            charge_assignee = r.reel + GREATEST(0, s.reste_a_faire - r.delta::numeric / 100)
       FROM r WHERE s.id = r.id`,
    [[...parId.keys()], [...parId.values()]],
  );
}

/** Rattrapage dans une transaction déjà ouverte (verrou consultatif pris ici, rendu au COMMIT). */
export async function rattraperDans(
  db: Db,
  aujourdhui: string,
  portee: Portee = {},
): Promise<void> {
  await db.query(`SELECT pg_advisory_xact_lock(${VERROU})`);
  const params = paramsPortee(aujourdhui, portee);
  // SEC-126 : assignations verrouillées dans l'ordre des identifiants, comme le PUT des feuilles ; D-423 (point 50) :
  // le temps restant des ressources de la portée est relancé, après le mode 'taux'
  const { rows: verrouillees } = await db.query<{ id: number; mode: string }>(
    `WITH RECURSIVE ${SQL_SOUS_PROJETS},
     portee AS (SELECT s.id, s.ressource_id, s.imputation_auto_mode FROM assignation s
                 WHERE s.imputation_auto AND $1::date IS NOT NULL AND ${SQL_PORTEE}),
     cibles AS (SELECT id FROM portee WHERE imputation_auto_mode = 'taux' AND NOT $7::boolean
                UNION
                SELECT s.id FROM assignation s
                 WHERE s.imputation_auto AND s.imputation_auto_mode = 'reste'
                   AND s.ressource_id IN (SELECT ressource_id FROM portee))
     SELECT s.id, s.imputation_auto_mode AS mode FROM assignation s
      WHERE s.id IN (SELECT id FROM cibles)
      ORDER BY s.id FOR UPDATE OF s`,
    [...params, portee.seulementReste === true],
  );
  const reste = verrouillees.filter((v) => v.mode === 'reste').map((v) => v.id);
  if (portee.seulementReste) {
    await rattraperReste(db, aujourdhui, reste, portee);
    return;
  }
  // point 36 : la ligne automatique d'aujourd'hui qui ne vaut plus le calcul est retirée (semaine validée exceptée)
  const { rows: retirees } = await db.query<{ assignation_id: number; charge: string }>(
    `${sqlCalcul(true)},
     t0 AS (SELECT t.id FROM cibles t
             WHERE t.du <= $1::date AND t.au = $1::date
               AND (t.aff_debut IS NULL OR t.aff_debut <= $1::date)
               AND (t.aff_fin IS NULL OR t.aff_fin >= $1::date)
               AND NOT EXISTS (SELECT 1 FROM fermes WHERE fermes.projet_id = t.projet_id))
     DELETE FROM imputation i USING t0, assignation s
      WHERE i.assignation_id = t0.id AND s.id = t0.id AND i.jour = $1::date AND i.automatique
        AND round(i.charge * 100)::int
            <> COALESCE((SELECT c.cs FROM calc c WHERE c.id = t0.id AND c.jour = $1::date), 0)
        AND NOT ${SQL_SEMAINE_VALIDEE}
     RETURNING i.assignation_id, i.charge::text AS charge`,
    params,
  );
  await recalerAssignations(db, retirees, -1);
  // points 34 et 35 : jours manquants seulement
  const { rows: ecrites } = await db.query<{ assignation_id: number; charge: string }>(
    `${sqlCalcul(false)}
     INSERT INTO imputation (assignation_id, jour, charge, automatique)
     SELECT c.id, c.jour, c.cs::numeric / 100, true FROM calc c WHERE c.cs > 0
     ON CONFLICT (assignation_id, jour) DO NOTHING
     RETURNING assignation_id, charge::text AS charge`,
    params,
  );
  await recalerAssignations(db, ecrites, 1);
  // D-423 point 49 : le temps restant après le mode 'taux' de la même ressource
  await rattraperReste(db, aujourdhui, reste, portee);
}

/** Rattrapage (point 35) : une transaction, idempotent, protégé par un verrou consultatif. */
export async function rattraper(
  pool: pg.Pool,
  aujourdhui: string,
  portee: Portee = {},
): Promise<void> {
  await transaction(pool, (db) => rattraperDans(db, aujourdhui, portee));
}

/**
 * Absences (point 37) : retire, sous le verrou du rattrapage, les imputations automatiques de la ressource sur les
 * périodes données, hors semaines validées pour leur projet ; le rattrapage, lancé ensuite, recalcule. Dans la
 * transaction de l'écriture de l'absence.
 */
export async function retirerAutomatiques(
  db: Db,
  ressourceId: number,
  periodes: { debut: string; fin: string }[],
): Promise<void> {
  await db.query(`SELECT pg_advisory_xact_lock(${VERROU})`);
  const { rows } = await db.query<{ assignation_id: number; charge: string }>(
    `DELETE FROM imputation i USING assignation s
      WHERE s.id = i.assignation_id AND s.ressource_id = $1 AND i.automatique
        AND ${SQL_ASSIGNATION_RATTRAPEE}
        AND EXISTS (SELECT 1 FROM unnest($2::date[], $3::date[]) AS p(debut, fin)
                     WHERE i.jour BETWEEN p.debut AND p.fin)
        AND NOT ${SQL_SEMAINE_VALIDEE}
     RETURNING i.assignation_id, i.charge::text AS charge`,
    [ressourceId, periodes.map((p) => p.debut), periodes.map((p) => p.fin)],
  );
  await recalerAssignations(db, rows, -1);
}

/** Journal minimal de la minuterie. */
export interface JournalImputationAuto {
  error: (o: unknown, message: string) => void;
}

/**
 * Rattrapage lancé après une écriture déjà validée (assignation, absence, feuille) : une erreur est journalisée, jamais
 * renvoyée (l'écriture est faite ; le prochain rattrapage reprendra les jours manquants). Vrai si le rattrapage a eu
 * lieu sans erreur.
 */
export async function rattraperApres(
  pool: pg.Pool,
  aujourdhui: string,
  portee: Portee,
  journal: JournalImputationAuto,
): Promise<boolean> {
  try {
    // D-421 : sans assignation à imputation automatique dans la portée, ni transaction ni verrou
    const { rows } = await pool.query<{ existe: boolean }>(
      `WITH RECURSIVE ${SQL_SOUS_PROJETS}
       SELECT EXISTS (SELECT 1 FROM assignation s
                       WHERE s.imputation_auto AND $1::date IS NOT NULL AND ${SQL_PORTEE}
                         AND (NOT $7::boolean OR s.imputation_auto_mode = 'reste')) AS existe`,
      [...paramsPortee(aujourdhui, portee), portee.seulementReste === true],
    );
    if (!rows[0]?.existe) return false;
    await rattraper(pool, aujourdhui, portee);
    return true;
  } catch (err) {
    journal.error({ err }, 'rattrapage des imputations automatiques en échec');
    return false;
  }
}

/**
 * Minutes entre deux rattrapages (point 35) : `IMPUTATION_AUTO_MINUTES` (entier de 0 à 1440 ; 0 désactive la minuterie) ;
 * absente ou invalide : 60, ou 0 sous `NODE_ENV=test`.
 */
export function minutesImputationAuto(env: Record<string, string | undefined>): number {
  const v = env.IMPUTATION_AUTO_MINUTES?.trim();
  // SEC-127 : au plus 1440 (un jour) ; au-delà, setInterval ramènerait le délai à 1 ms
  if (v !== undefined && /^\d+$/.test(v) && Number(v) <= 1440) return Number(v);
  return env.NODE_ENV === 'test' ? 0 : 60;
}

/**
 * Démarrage (point 35) : un rattrapage tout de suite, puis un toutes les `minutes` (0 : aucun). Un rattrapage en
 * cours n'est jamais doublé par la minuterie. Renvoie la fonction d'arrêt.
 */
export async function demarrerImputationAuto(o: {
  minutes: number;
  rattraper: () => Promise<void>;
}): Promise<() => void> {
  await o.rattraper();
  if (o.minutes <= 0) return () => undefined;
  let enCours = false;
  const minuterie = setInterval(() => {
    if (enCours) return;
    enCours = true;
    void o.rattraper().finally(() => {
      enCours = false;
    });
  }, o.minutes * 60_000);
  minuterie.unref?.();
  return () => clearInterval(minuterie);
}

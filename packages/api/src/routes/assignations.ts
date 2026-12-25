import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/erreurs.js';
import { transaction } from '../db/transaction.js';
import { verrouillerDansProjet } from '../planning/deplacer-projet.js';
import { identifiant, refuser, verdictProjet } from '../planning/acces.js';
import { idCorps } from '../planning/identifiant.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { rattraperApres } from '../planning/imputation-auto.js';
import {
  type Assignation,
  creerAssignation,
  lireAssignation,
  lireAssignations,
  modifierAssignation,
  supprimerAssignation,
} from '../planning/assignations.js';
import { assignerEquipe } from '../planning/assignations-equipe.js';
import { MAX_AFFECTATIONS } from '../planning/affectations.js';
import { lireElement, MODES_CHARGE_TAUX } from '../planning/elements.js';
import { RefusCloture, verrouillerRacines } from '../planning/cloture.js';
import { verrouillerAuteur } from '../planning/projets.js';
import type { AppDeps } from '../app.js';
import { requireUser } from './acces.js';
import { invalide, refusCloture, traduireErreur } from './erreurs-planning.js';

const UTILISATEUR_SUPPRIME = { erreur: 'Utilisateur supprimé', code: 'utilisateur_supprime' };

/**
 * Utilisateur supprimé (D-326) : plus d'assignation ni de reste à faire. `verrou` : relecture dans la transaction
 * d'écriture, avec `FOR KEY SHARE` (SEC-55, D-420) ; un utilisateur inconnu n'est pas supprimé.
 */
async function estSupprime(db: Db, id: number, verrou = false): Promise<boolean> {
  const { rows } = await db.query<{ supprime: boolean }>(
    `SELECT supprime_le IS NOT NULL AS supprime FROM utilisateur WHERE id = $1${verrou ? ' FOR KEY SHARE' : ''}`,
    [id],
  );
  return rows[0]?.supprime === true;
}

const taux = z.number().gt(0).lte(100);
// charge en jours, positive, au plus 2 décimales
const charge = z
  .number()
  .min(0)
  .max(999999.99) // numeric(8, 2) : au-delà, 400 (SEC-50)
  .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-9);
const creation = z.strictObject({
  ressource_id: idCorps,
  taux: taux.default(100),
  charge_assignee: charge,
  charge_depuis_taux: z.boolean().default(false),
  imputation_auto: z.boolean().default(false),
  imputation_auto_mode: z.enum(['taux', 'reste']).default('taux'),
});
// D-494 : une équipe entière, mêmes charge et taux pour chaque membre
const creationEquipe = z.strictObject({
  equipe_id: idCorps,
  taux: taux.default(100),
  charge_assignee: charge,
  charge_depuis_taux: z.boolean().default(false),
  affecter: z.boolean().default(false),
});
// D-324 : `reste_a_faire` saisi ; `charge_assignee` et `reste_a_faire` dans le même corps : 400
const modification = z
  .strictObject({
    taux,
    charge_assignee: charge,
    charge_depuis_taux: z.boolean(),
    imputation_auto: z.boolean(),
    imputation_auto_mode: z.enum(['taux', 'reste']),
    reste_a_faire: charge,
  })
  .partial()
  .refine((b) => b.charge_assignee === undefined || b.reste_a_faire === undefined);

/** Refus de la charge depuis le taux (D-276, points 11 et 14). */
const MODE_INCOMPATIBLE = { erreur: 'Mode incompatible', code: 'mode_incompatible' };
const CHARGE_CALCULEE = { erreur: 'Charge calculée', code: 'charge_calculee' };
/** Refus de l'imputation automatique (D-418, point 32) : REGUL et charge depuis le taux seulement. */
const IMPUTATION_AUTO_IMPOSSIBLE = {
  erreur: 'Imputation automatique impossible',
  code: 'imputation_auto_impossible',
};
/** Une seule assignation au temps restant par ressource (D-423, point 47). */
const TEMPS_RESTANT_UNIQUE = { erreur: 'Temps restant déjà utilisé', code: 'temps_restant_unique' };
/** Refus du reste à faire (D-324, point 3). */
const RESTE_CALCULE = { erreur: 'Reste calculé', code: 'reste_calcule' };
const CHARGE_INFERIEURE = {
  erreur: 'Charge inférieure au réel',
  code: 'charge_inferieure_au_reel',
};
/** Plus grande valeur de `numeric(8, 2)`, en centièmes. */
const MAX_CENTIEMES = 99999999;
const cs = (x: number): number => Math.round(x * 100);

/** Mode de l'activité (null pour un jalon ou un élément inconnu). */
async function modeDe(db: Db, activiteId: number): Promise<string | null> {
  const { rows } = await db.query<{ mode: string }>('SELECT mode FROM activite WHERE id = $1', [
    activiteId,
  ]);
  return rows[0]?.mode ?? null;
}

/** Activité close (D-532) : son reste à faire n'augmente pas ; relu dans la transaction d'écriture. */
async function refuserSiClose(db: Db, activiteId: number): Promise<void> {
  const { rows } = await db.query<{ close: boolean }>('SELECT close FROM activite WHERE id = $1', [
    activiteId,
  ]);
  if (rows[0]?.close) throw new RefusCloture('activite_close');
}

/**
 * Unicité du temps restant (D-423, point 47), dans la transaction d'écriture : verrou de la ressource (consultatif, clé
 * de la ressource), pris après `verrouillerAuteur` (SEC-131) ; deux écritures pour une même ressource s'exécutent l'une
 * après l'autre. Vrai si l'activité cible est ouverte (projet et ancêtres ni clos ni modèles) et qu'une autre assignation
 * `'reste'` de la ressource l'est aussi.
 */
async function tempsRestantPris(
  db: Db,
  ressourceId: number,
  activiteId: number,
  sauf: number | null,
): Promise<boolean> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('temps_restant'), $1)`, [ressourceId]);
  const ouverte = (alias: string) => `NOT ${alias}.close AND NOT EXISTS (
      WITH RECURSIVE anc (id) AS (
        SELECT e.projet_id FROM element e WHERE e.id = ${alias}.id
        UNION
        SELECT p.parent_id FROM projet p JOIN anc ON p.id = anc.id WHERE p.parent_id IS NOT NULL)
      SELECT 1 FROM anc JOIN projet p ON p.id = anc.id WHERE p.clos OR p.est_modele)`;
  const { rows } = await db.query<{ pris: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM activite c WHERE c.id = $2 AND ${ouverte('c')})
        AND EXISTS (SELECT 1 FROM assignation s JOIN activite a ON a.id = s.activite_id
                     WHERE s.ressource_id = $1 AND s.id IS DISTINCT FROM $3::int
                       AND s.imputation_auto AND s.imputation_auto_mode = 'reste' AND ${ouverte('a')}) AS pris`,
    [ressourceId, activiteId, sauf],
  );
  return rows[0]?.pris === true;
}

export function assignationsRoutes(
  app: FastifyInstance,
  { pool, aujourdhui, entreControleEtEcriture }: AppDeps,
): void {
  const opts = { preHandler: requireUser };
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());
  /** D-418 point 35 : rattrapage de l'assignation écrite, puis relecture (charge réelle à jour). */
  const apresEcriture = async (a: Assignation, log: FastifyBaseLogger): Promise<Assignation> => {
    if (!a.imputation_auto) return a;
    await rattraperApres(pool, jourDuServeur(), { assignations: [a.id] }, log);
    return (await lireAssignation(pool, a.id)) ?? a;
  };
  type ParamId = { Params: { id: string } };

  app.get<ParamId>('/api/projets/:id/assignations', opts, async (request, reply) => {
    const acces = await verdictProjet(pool, request.user!, identifiant(request.params.id), false);
    if (acces.verdict) return refuser(reply, acces.verdict);
    return lireAssignations(pool, acces.projet.id);
  });

  // D-494 (SPEC §3 « Assigner une équipe à une activité ») : une assignation par membre, copie à l'instant. Aucun
  // rattrapage : pas d'imputation automatique, et un membre affecté ici n'avait pas d'assignation dans le projet.
  app.post<ParamId>('/api/activites/:id/assignations/lot', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const element = id === null ? null : await lireElement(pool, id);
    const acces = await verdictProjet(pool, request.user!, element?.projet_id ?? null, true);
    if (acces.verdict || !element) return refuser(reply, acces.verdict ?? 'introuvable');
    const body = creationEquipe.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    await entreControleEtEcriture?.('assignation-equipe');
    try {
      const r = await transaction(pool, async (db) => {
        await verrouillerAuteur(db, request.user!.id);
        // SEC-197 : une seule écriture à la fois dans l'arborescence, contrôle « une seule enveloppe par branche »
        await verrouillerRacines(db, [element.projet_id]);
        // SEC-175 : l'élément tenu, une modification de l'activité attend ; le mode lu reste vrai jusqu'à l'écriture.
        await db.query('SELECT 1 FROM element WHERE id = $1 FOR SHARE', [element.id]);
        const mode = await modeDe(db, element.id);
        if (mode === null) return 'jalon' as const;
        if (body.data.charge_depuis_taux && !MODES_CHARGE_TAUX.includes(mode)) {
          return 'mode_incompatible' as const;
        }
        if (body.data.charge_assignee > 0) await refuserSiClose(db, element.id);
        return assignerEquipe(db, request.user!.id, {
          activite_id: element.id,
          projet_id: element.projet_id,
          ...body.data,
        });
      });
      if (r === 'jalon') {
        return reply.code(422).send({ erreur: 'Règle de planning non respectée' });
      }
      if (r === 'mode_incompatible') return reply.code(422).send(MODE_INCOMPATIBLE);
      if (r === 'equipe_inconnue') return reply.code(422).send({ erreur: 'Équipe inconnue' });
      if (r === 'trop_de_ressources') {
        return reply
          .code(422)
          .send({ erreur: `Affectation limitée à ${MAX_AFFECTATIONS} ressources à la fois` });
      }
      return reply.code(201).send(r);
    } catch (err) {
      return traduireErreur(err, reply);
    }
  });

  app.post<ParamId>('/api/activites/:id/assignations', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const element = id === null ? null : await lireElement(pool, id);
    const acces = await verdictProjet(pool, request.user!, element?.projet_id ?? null, true);
    if (acces.verdict || !element) return refuser(reply, acces.verdict ?? 'introuvable');
    const body = creation.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    // D-423 point 45 : temps restant, avec imputation automatique, en REGUL ; charge depuis le taux forcée à faux
    const reste = body.data.imputation_auto_mode === 'reste';
    /** Refus dû au mode de l'activité ; relu dans la transaction (SEC-175, D-519). */
    const refusMode = async (db: Db) => {
      const mode = (await modeDe(db, element.id)) ?? '';
      if (reste) {
        return body.data.imputation_auto && mode === 'REGUL' ? null : IMPUTATION_AUTO_IMPOSSIBLE;
      }
      if (body.data.charge_depuis_taux && !MODES_CHARGE_TAUX.includes(mode)) {
        return MODE_INCOMPATIBLE;
      }
      const autoPossible = body.data.charge_depuis_taux && mode === 'REGUL';
      return body.data.imputation_auto && !autoPossible ? IMPUTATION_AUTO_IMPOSSIBLE : null;
    };
    const refusAvant = await refusMode(pool);
    if (refusAvant) return reply.code(422).send(refusAvant);
    if (reste) body.data.charge_depuis_taux = false;
    if (await estSupprime(pool, body.data.ressource_id)) {
      return reply.code(422).send(UTILISATEUR_SUPPRIME);
    }
    await entreControleEtEcriture?.('assignation-creation');
    try {
      // un jalon n'est pas une activité : la clé étrangère vers `activite` refuse (422)
      const assignation = await transaction(pool, async (db) => {
        // SEC-55 (D-420) : ressource relue sous verrou dans la transaction (suppression concurrente)
        await verrouillerAuteur(db, request.user!.id);
        await verrouillerRacines(db, [element.projet_id]); // SEC-197
        // SEC-175 : l'élément tenu, une modification de l'activité attend ; le mode lu reste vrai jusqu'à l'écriture
        await db.query('SELECT 1 FROM element WHERE id = $1 FOR SHARE', [element.id]);
        const refus = await refusMode(db);
        if (refus) return { refus };
        if (await estSupprime(db, body.data.ressource_id, true)) return null;
        if (reste && (await tempsRestantPris(db, body.data.ressource_id, element.id, null))) {
          return 'temps_restant_unique' as const;
        }
        if (body.data.charge_assignee > 0) await refuserSiClose(db, element.id);
        await entreControleEtEcriture?.('assignation-creation-ecriture');
        return creerAssignation(db, request.user!.id, element.id, element.projet_id, body.data);
      });
      if (!assignation) return reply.code(422).send(UTILISATEUR_SUPPRIME);
      if (assignation !== 'temps_restant_unique' && 'refus' in assignation) {
        return reply.code(422).send(assignation.refus);
      }
      if (assignation === 'temps_restant_unique') {
        return reply.code(422).send(TEMPS_RESTANT_UNIQUE);
      }
      return reply.code(201).send(await apresEcriture(assignation, request.log));
    } catch (err) {
      return traduireErreur(err, reply);
    }
  });

  app.patch<ParamId>('/api/assignations/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const assignation = id === null ? null : await lireAssignation(pool, id);
    const acces = await verdictProjet(pool, request.user!, assignation?.projet_id ?? null, true);
    if (acces.verdict || !assignation) return refuser(reply, acces.verdict ?? 'introuvable');
    const body = modification.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    // D-326 : plus de reste à faire sur l'assignation d'un utilisateur supprimé.
    if (
      body.data.reste_a_faire !== undefined &&
      body.data.reste_a_faire > 0 &&
      (await estSupprime(pool, assignation.ressource_id))
    ) {
      return reply.code(422).send(UTILISATEUR_SUPPRIME);
    }
    await entreControleEtEcriture?.('assignation-modification');
    // La transaction renvoie un verdict, jamais `reply` (thenable) : la route répond ensuite.
    const resultat = await transaction(pool, async (db) => {
      // relecture sous verrou : la fusion part de l'état courant
      await verrouillerDansProjet(db, 'assignation', assignation);
      const courante = await lireAssignation(db, assignation.id);
      if (!courante) return null;
      const { reste_a_faire: reste, charge_assignee: charge } = body.data;
      // SEC-55 (D-420) : ressource relue sous verrou dans la transaction (suppression concurrente)
      if (reste !== undefined && reste > 0) {
        await verrouillerAuteur(db, request.user!.id);
        if (await estSupprime(db, courante.ressource_id, true))
          return 'utilisateur_supprime' as const;
      }
      // SEC-50 : débordement de la charge résultante (400) avant les 422
      if (reste !== undefined && cs(courante.charge_reelle) + cs(reste) > MAX_CENTIEMES) {
        return 'invalide' as const;
      }
      const mode = (await modeDe(db, courante.activite_id)) ?? '';
      // D-423 point 45 : temps restant (mode voulu `'reste'` et imputation automatique vraie)
      const modeAuto = body.data.imputation_auto_mode ?? courante.imputation_auto_mode;
      const autoVoulu = body.data.imputation_auto ?? courante.imputation_auto;
      const tempsRestant = modeAuto === 'reste' && autoVoulu;
      if (body.data.imputation_auto_mode === 'reste' && !autoVoulu) {
        return 'imputation_auto_impossible' as const;
      }
      if (tempsRestant && mode !== 'REGUL') return 'imputation_auto_impossible' as const;
      const champ = tempsRestant
        ? false
        : (body.data.charge_depuis_taux ?? courante.charge_depuis_taux);
      if (champ && !MODES_CHARGE_TAUX.includes(mode)) return 'mode_incompatible' as const;
      // D-418 point 32 : vraie seulement avec la charge depuis le taux, en REGUL ; sinon remise à faux
      if (!tempsRestant && body.data.imputation_auto && !(champ && mode === 'REGUL')) {
        return 'imputation_auto_impossible' as const;
      }
      const auto = tempsRestant || (champ && mode === 'REGUL' && autoVoulu);
      const calculee = champ || tempsRestant;
      if (calculee && body.data.charge_assignee !== undefined) return 'charge_calculee' as const;
      // D-324 : le calcul écrit le reste d'une charge depuis le taux et d'une feuille MAN (D-423 : et du temps restant)
      if (reste !== undefined && (calculee || mode === 'MAN')) return 'reste_calcule' as const;
      // D-423 point 47 : unicité contrôlée sous verrou, après celui de l'auteur (SEC-131)
      // seulement au passage en `'reste'` : une assignation déjà au temps restant se modifie (taux) sans contrôle
      const dejaReste = courante.imputation_auto && courante.imputation_auto_mode === 'reste';
      if (tempsRestant && !dejaReste) {
        await verrouillerAuteur(db, request.user!.id);
        if (await tempsRestantPris(db, courante.ressource_id, courante.activite_id, courante.id)) {
          return 'temps_restant_unique' as const;
        }
      }
      if (charge !== undefined && cs(charge) < cs(courante.charge_reelle)) {
        return 'charge_inferieure' as const;
      }
      const resteVoulu =
        reste ?? (charge === undefined ? null : (cs(charge) - cs(courante.charge_reelle)) / 100);
      if (resteVoulu !== null && cs(resteVoulu) > cs(courante.reste_a_faire)) {
        await refuserSiClose(db, courante.activite_id);
      }
      return modifierAssignation(db, request.user!.id, assignation.id, {
        taux: body.data.taux ?? courante.taux,
        charge_assignee: charge,
        reste_a_faire: reste,
        charge_depuis_taux: champ,
        imputation_auto: auto,
        imputation_auto_mode: auto ? modeAuto : 'taux',
      });
    }).catch((err: unknown) => {
      if (err instanceof RefusCloture) return err;
      throw err;
    });
    if (resultat instanceof RefusCloture) return refusCloture(resultat, reply);
    if (resultat === 'invalide') return reply.code(400).send(invalide);
    if (resultat === 'utilisateur_supprime') return reply.code(422).send(UTILISATEUR_SUPPRIME);
    if (resultat === 'mode_incompatible') return reply.code(422).send(MODE_INCOMPATIBLE);
    if (resultat === 'imputation_auto_impossible') {
      return reply.code(422).send(IMPUTATION_AUTO_IMPOSSIBLE);
    }
    if (resultat === 'charge_calculee') return reply.code(422).send(CHARGE_CALCULEE);
    if (resultat === 'temps_restant_unique') return reply.code(422).send(TEMPS_RESTANT_UNIQUE);
    if (resultat === 'reste_calcule') return reply.code(422).send(RESTE_CALCULE);
    if (resultat === 'charge_inferieure') return reply.code(422).send(CHARGE_INFERIEURE);
    return resultat ? apresEcriture(resultat, request.log) : refuser(reply, 'introuvable');
  });

  app.delete<ParamId>('/api/assignations/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const assignation = id === null ? null : await lireAssignation(pool, id);
    const acces = await verdictProjet(pool, request.user!, assignation?.projet_id ?? null, true);
    if (acces.verdict || !assignation) return refuser(reply, acces.verdict ?? 'introuvable');
    const retiree = await transaction(pool, async (db) => {
      await verrouillerDansProjet(db, 'assignation', assignation);
      return supprimerAssignation(db, request.user!.id, assignation.id);
    });
    if (!retiree) {
      return reply.code(409).send({ erreur: 'L’assignation a une charge réelle' });
    }
    return reply.code(204).send();
  });
}

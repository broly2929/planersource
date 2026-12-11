import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Db } from '../db/erreurs.js';
import { transaction } from '../db/transaction.js';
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
import { lireElement, MODES_CHARGE_TAUX } from '../planning/elements.js';
import { verrouiller } from '../planning/historique.js';
import { verrouillerAuteur } from '../planning/projets.js';
import type { AppDeps } from '../app.js';
import { requireUser } from './acces.js';
import { invalide, traduireErreur } from './erreurs-planning.js';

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
});
// D-324 : `reste_a_faire` saisi ; `charge_assignee` et `reste_a_faire` dans le même corps : 400
const modification = z
  .strictObject({
    taux,
    charge_assignee: charge,
    charge_depuis_taux: z.boolean(),
    imputation_auto: z.boolean(),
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

  app.post<ParamId>('/api/activites/:id/assignations', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const element = id === null ? null : await lireElement(pool, id);
    const acces = await verdictProjet(pool, request.user!, element?.projet_id ?? null, true);
    if (acces.verdict || !element) return refuser(reply, acces.verdict ?? 'introuvable');
    const body = creation.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    const mode = (await modeDe(pool, element.id)) ?? '';
    if (body.data.charge_depuis_taux && !MODES_CHARGE_TAUX.includes(mode)) {
      return reply.code(422).send(MODE_INCOMPATIBLE);
    }
    if (body.data.imputation_auto && !(body.data.charge_depuis_taux && mode === 'REGUL')) {
      return reply.code(422).send(IMPUTATION_AUTO_IMPOSSIBLE);
    }
    if (await estSupprime(pool, body.data.ressource_id)) {
      return reply.code(422).send(UTILISATEUR_SUPPRIME);
    }
    await entreControleEtEcriture?.('assignation-creation');
    try {
      // un jalon n'est pas une activité : la clé étrangère vers `activite` refuse (422)
      const assignation = await transaction(pool, async (db) => {
        // SEC-55 (D-420) : ressource relue sous verrou dans la transaction (suppression concurrente)
        await verrouillerAuteur(db, request.user!.id);
        if (await estSupprime(db, body.data.ressource_id, true)) return null;
        await entreControleEtEcriture?.('assignation-creation-ecriture');
        return creerAssignation(db, request.user!.id, element.id, element.projet_id, body.data);
      });
      if (!assignation) return reply.code(422).send(UTILISATEUR_SUPPRIME);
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
      await verrouiller(db, 'assignation', assignation.id);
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
      const champ = body.data.charge_depuis_taux ?? courante.charge_depuis_taux;
      const mode = (await modeDe(db, courante.activite_id)) ?? '';
      if (champ && !MODES_CHARGE_TAUX.includes(mode)) return 'mode_incompatible' as const;
      // D-418 point 32 : vraie seulement avec la charge depuis le taux, en REGUL ; sinon remise à faux
      if (body.data.imputation_auto && !(champ && mode === 'REGUL')) {
        return 'imputation_auto_impossible' as const;
      }
      const auto =
        champ && mode === 'REGUL' && (body.data.imputation_auto ?? courante.imputation_auto);
      if (champ && body.data.charge_assignee !== undefined) return 'charge_calculee' as const;
      // D-324 : le calcul écrit le reste d'une charge depuis le taux et d'une feuille MAN
      if (reste !== undefined && (champ || mode === 'MAN')) return 'reste_calcule' as const;
      if (charge !== undefined && cs(charge) < cs(courante.charge_reelle)) {
        return 'charge_inferieure' as const;
      }
      return modifierAssignation(db, request.user!.id, assignation.id, {
        taux: body.data.taux ?? courante.taux,
        charge_assignee: charge,
        reste_a_faire: reste,
        charge_depuis_taux: champ,
        imputation_auto: auto,
      });
    });
    if (resultat === 'invalide') return reply.code(400).send(invalide);
    if (resultat === 'utilisateur_supprime') return reply.code(422).send(UTILISATEUR_SUPPRIME);
    if (resultat === 'mode_incompatible') return reply.code(422).send(MODE_INCOMPATIBLE);
    if (resultat === 'imputation_auto_impossible') {
      return reply.code(422).send(IMPUTATION_AUTO_IMPOSSIBLE);
    }
    if (resultat === 'charge_calculee') return reply.code(422).send(CHARGE_CALCULEE);
    if (resultat === 'reste_calcule') return reply.code(422).send(RESTE_CALCULE);
    if (resultat === 'charge_inferieure') return reply.code(422).send(CHARGE_INFERIEURE);
    return resultat ? apresEcriture(resultat, request.log) : refuser(reply, 'introuvable');
  });

  app.delete<ParamId>('/api/assignations/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const assignation = id === null ? null : await lireAssignation(pool, id);
    const acces = await verdictProjet(pool, request.user!, assignation?.projet_id ?? null, true);
    if (acces.verdict || !assignation) return refuser(reply, acces.verdict ?? 'introuvable');
    if (
      !(await transaction(pool, (db) => supprimerAssignation(db, request.user!.id, assignation.id)))
    ) {
      return reply.code(409).send({ erreur: 'L’assignation a une charge réelle' });
    }
    return reply.code(204).send();
  });
}

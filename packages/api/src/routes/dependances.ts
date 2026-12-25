import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { transaction } from '../db/transaction.js';
import { identifiant, refuser, verdictProjet } from '../planning/acces.js';
import { delaiCorps } from '../planning/identifiant.js';
import {
  creerDependance,
  extremitesOuvertes,
  lireDependance,
  lireDependances,
  modifierDependance,
  projetDeElement,
  supprimerDependance,
} from '../planning/dependances.js';
import { lectureParDefaut } from '../planning/liens-externes.js';
import { controlerCycle } from '../planning/bornes.js';
import { verrouillerRacines } from '../planning/cloture.js';
import { verrouillerDansProjet } from '../planning/deplacer-projet.js';
import type { AppDeps } from '../app.js';
import { requireUser } from './acces.js';
import { invalide, traduireErreur } from './erreurs-planning.js';

const type = z.enum(['FD', 'DD', 'FF']);
const creation = z.strictObject({
  predecesseur_id: z.number().int().positive().max(2147483647),
  successeur_id: z.number().int().positive().max(2147483647),
  type: type.default('FD'),
  delai: delaiCorps.default(0),
});
const modification = z.strictObject({ type, delai: delaiCorps }).partial();

const regle = { erreur: 'Règle de planning non respectée' };

export function dependancesRoutes(
  app: FastifyInstance,
  { pool, lectureProjets = lectureParDefaut, entreControleEtEcriture }: AppDeps,
): void {
  const opts = { preHandler: requireUser };
  type ParamId = { Params: { id: string } };

  /** §2 (D-303) : `PATCH` et `DELETE` exigent la lecture du projet du prédécesseur (403 sinon). */
  const predecesseurLisible = async (
    predecesseurId: number,
    user: NonNullable<FastifyRequest['user']>,
  ): Promise<boolean> => {
    const projet = await projetDeElement(pool, predecesseurId);
    return projet !== null && (await lectureProjets(pool, user)).has(projet);
  };

  app.get<ParamId>('/api/projets/:id/dependances', opts, async (request, reply) => {
    const acces = await verdictProjet(pool, request.user!, identifiant(request.params.id), false);
    if (acces.verdict) return refuser(reply, acces.verdict);
    return lireDependances(pool, acces.projet.id);
  });

  app.post<ParamId>('/api/projets/:id/dependances', opts, async (request, reply) => {
    const acces = await verdictProjet(pool, request.user!, identifiant(request.params.id), true);
    if (acces.verdict) return refuser(reply, acces.verdict);
    const body = creation.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    // §2 (D-303) : successeur dans le projet de l'adresse ; prédécesseur connu et lisible (inconnu et
    // illisible donnent la même réponse) ; entre deux projets, ni modèle, ni clos, ni sous un ancêtre clos.
    // Ces refus précèdent l'écriture : l'ordre des contrôles de PostgreSQL (unicité avant clé étrangère) ne
    // révèle rien d'un projet illisible.
    const { predecesseur_id: pred, successeur_id: succ } = body.data;
    const projetSucc = await projetDeElement(pool, succ);
    const projetPred = await projetDeElement(pool, pred);
    const lus = projetPred === null ? null : await lectureProjets(pool, request.user!);
    if (projetSucc !== acces.projet.id || projetPred === null || !lus?.has(projetPred)) {
      return reply.code(422).send(regle);
    }
    if (projetPred !== projetSucc && !(await extremitesOuvertes(pool, [projetPred, projetSucc]))) {
      return reply.code(422).send(regle);
    }
    await entreControleEtEcriture?.('dependance-creation');
    try {
      const dependance = await transaction(pool, async (db) => {
        // SEC-38 (D-420) : extrémités relues sous le verrou des racines (clôture concurrente)
        if (projetPred !== projetSucc) {
          await verrouillerRacines(db, [projetPred, projetSucc]);
          if (!(await extremitesOuvertes(db, [projetPred, projetSucc]))) return null;
        }
        const creee = await creerDependance(db, request.user!.id, acces.projet.id, body.data);
        // cycle fermé par l'arc d'une borne d'activité étalée (§3 (4), D-296), sur le graphe de tous les
        // projets reliés (D-303 (1) (c))
        await controlerCycle(db, acces.projet.id);
        return creee;
      });
      if (!dependance) return reply.code(422).send(regle);
      return reply.code(201).send(dependance);
    } catch (err) {
      return traduireErreur(err, reply);
    }
  });

  app.patch<ParamId>('/api/dependances/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const dependance = id === null ? null : await lireDependance(pool, id);
    const acces = await verdictProjet(pool, request.user!, dependance?.projet_id ?? null, true);
    if (acces.verdict || !dependance) return refuser(reply, acces.verdict ?? 'introuvable');
    if (!(await predecesseurLisible(dependance.predecesseur_id, request.user!))) {
      return refuser(reply, 'interdit');
    }
    const body = modification.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    const resultat = await transaction(pool, async (db) => {
      // relecture sous verrou : la fusion part de l'état courant
      await verrouillerDansProjet(db, 'dependance', dependance);
      const courante = await lireDependance(db, dependance.id);
      if (!courante) return null;
      return modifierDependance(db, request.user!.id, dependance.id, {
        type: body.data.type ?? courante.type,
        delai: body.data.delai ?? courante.delai,
      });
    });
    return resultat ?? refuser(reply, 'introuvable');
  });

  app.delete<ParamId>('/api/dependances/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const dependance = id === null ? null : await lireDependance(pool, id);
    const acces = await verdictProjet(pool, request.user!, dependance?.projet_id ?? null, true);
    if (acces.verdict || !dependance) return refuser(reply, acces.verdict ?? 'introuvable');
    if (!(await predecesseurLisible(dependance.predecesseur_id, request.user!))) {
      return refuser(reply, 'interdit');
    }
    await transaction(pool, async (db) => {
      await verrouillerDansProjet(db, 'dependance', dependance);
      await supprimerDependance(db, request.user!.id, dependance.id);
    });
    return reply.code(204).send();
  });
}

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { transaction } from '../db/transaction.js';
import { identifiant } from '../planning/identifiant.js';
import { litTout } from '../droits/roles.js';
import { chefLitTaux, lireRessource } from '../planning/taux.js';
import {
  creerEfficacite,
  lireEfficacites,
  lireUneEfficacite,
  modifierEfficacite,
  RefusEfficacite,
  supprimerEfficacite,
} from '../planning/efficacites.js';
import type { AppDeps } from '../app.js';
import { definis, invalide } from './taux.js';

// Efficacité (SPEC §5.6 « EQUIPE, API et stockage », D-446) : 0,01 à 10, deux décimales au plus.
const valeur = z
  .number()
  .gt(0)
  .max(10)
  .refine((v) => Number(v.toFixed(2)) === v);
// Années de 2000 à 2099 (D-446, SEC-154), comme congesConnus des calendriers.
const date = z.iso.date().refine((d) => d >= '2000-01-01' && d <= '2099-12-31');
const creation = z.strictObject({ debut: date, fin: date.nullable().default(null), valeur });
const modification = z.strictObject({ debut: date, fin: date.nullable(), valeur }).partial();

const interdit = { erreur: 'Interdit' };
const utilisateurIntrouvable = { erreur: 'Utilisateur introuvable' };
const efficaciteIntrouvable = { erreur: 'Efficacité introuvable' };

const REFUS = {
  non_ressource: [422, { erreur: 'Seule une ressource a une efficacité' }],
  dates: [422, { erreur: 'La date de fin précède la date de début' }],
  chevauchement: [
    409,
    { erreur: "Période d'efficacité qui chevauche une autre", code: 'efficacite_chevauchement' },
  ],
} as const;

/** Liste blanche (D-432) : administrateur et chef de projet seuls ; 401 sans session, 403 sinon. */
async function requireEfficacites(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) return reply.code(401).send({ erreur: 'Non authentifié' });
  if (!['administrateur', 'chef_de_projet'].includes(request.user.role)) {
    return reply.code(403).send(interdit);
  }
}

/** Lecture (D-451, SEC-156) : la personne lit toujours les siennes ; `litTout` (D-513) ; sinon la liste de l'écriture. */
async function requireLectureEfficacites(
  request: FastifyRequest<{ Params: { id: string } }>,
  reply: FastifyReply,
): Promise<void> {
  if (!request.user) return reply.code(401).send({ erreur: 'Non authentifié' });
  if (identifiant(request.params.id) === request.user.id || litTout(request.user.role)) return;
  return requireEfficacites(request, reply);
}

export function efficacitesRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  const opts = { preHandler: requireEfficacites };
  type Utilisateur = NonNullable<FastifyRequest['user']>;
  // Portée des taux (ressourcesEnPortee) ; le chef n'écrit jamais sa propre efficacité (D-446 (iv)).
  const peutLire = async (user: Utilisateur, ressourceId: number) =>
    litTout(user.role) || (await chefLitTaux(pool, user, ressourceId));
  const peutEcrire = async (user: Utilisateur, ressourceId: number) =>
    user.role === 'administrateur' ||
    (user.id !== ressourceId && (await chefLitTaux(pool, user, ressourceId)));
  const traduire = (err: unknown, reply: FastifyReply) => {
    if (err instanceof RefusEfficacite) {
      return reply.code(REFUS[err.motif][0]).send(REFUS[err.motif][1]);
    }
    throw err;
  };

  app.get<{ Params: { id: string } }>(
    '/api/utilisateurs/:id/efficacites',
    { preHandler: requireLectureEfficacites },
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null || !(await lireRessource(pool, id))) {
        return reply.code(404).send(utilisateurIntrouvable);
      }
      // D-451 : la personne lit les siennes, quel que soit son rôle
      if (request.user!.id !== id && !(await peutLire(request.user!, id))) {
        return reply.code(403).send(interdit);
      }
      return lireEfficacites(pool, id);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/utilisateurs/:id/efficacites',
    opts,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null || !(await lireRessource(pool, id))) {
        return reply.code(404).send(utilisateurIntrouvable);
      }
      if (!(await peutEcrire(request.user!, id))) return reply.code(403).send(interdit);
      const body = creation.safeParse(request.body);
      if (!body.success) return reply.code(400).send(invalide);
      try {
        const e = await transaction(pool, (db) =>
          creerEfficacite(db, request.user!.id, id, body.data),
        );
        if (!e) return reply.code(404).send(utilisateurIntrouvable);
        return reply.code(201).send(e);
      } catch (err) {
        return traduire(err, reply);
      }
    },
  );

  app.patch<{ Params: { id: string } }>('/api/efficacites/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const lu = id === null ? null : await lireUneEfficacite(pool, id);
    if (id === null || !lu) return reply.code(404).send(efficaciteIntrouvable);
    if (!(await peutEcrire(request.user!, lu.utilisateur_id))) {
      return reply.code(403).send(interdit);
    }
    const body = modification.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    try {
      // La transaction renvoie un verdict, jamais `reply` (thenable) : la route répond ensuite.
      const r = await transaction(pool, (db) =>
        modifierEfficacite(db, request.user!.id, id, definis(body.data)),
      );
      return r ?? reply.code(404).send(efficaciteIntrouvable);
    } catch (err) {
      return traduire(err, reply);
    }
  });

  app.delete<{ Params: { id: string } }>('/api/efficacites/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const lu = id === null ? null : await lireUneEfficacite(pool, id);
    if (id === null || !lu) return reply.code(404).send(efficaciteIntrouvable);
    if (!(await peutEcrire(request.user!, lu.utilisateur_id))) {
      return reply.code(403).send(interdit);
    }
    const fait = await transaction(pool, (db) => supprimerEfficacite(db, request.user!.id, id));
    return fait ? reply.code(204).send() : reply.code(404).send(efficaciteIntrouvable);
  });
}

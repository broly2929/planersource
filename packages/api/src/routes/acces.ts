import type { FastifyReply, FastifyRequest } from 'fastify';
import { litProjets } from '../droits/roles.js';

/** 401 sans session. */
export async function requireUser(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) return reply.code(401).send({ erreur: 'Non authentifié' });
}

/** 401 sans session, 403 si l'utilisateur n'est pas administrateur. */
export async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) return reply.code(401).send({ erreur: 'Non authentifié' });
  if (request.user.role !== 'administrateur') return reply.code(403).send({ erreur: 'Interdit' });
}

/** 401 sans session, 403 pour tout rôle qui ne lit pas de projets (liste blanche, D-432). */
export async function requireLecteurProjets(
  request: FastifyRequest,
  reply: FastifyReply,
): Promise<void> {
  if (!request.user) return reply.code(401).send({ erreur: 'Non authentifié' });
  if (!litProjets(request.user.role)) return reply.code(403).send({ erreur: 'Interdit' });
}

/** Corps du 403 d'un compte qui doit changer son mot de passe (D-254) : une seule définition (SEC-101, D-407). */
export const CHANGEMENT_MOT_DE_PASSE_REQUIS = { erreur: 'Changement de mot de passe requis' };

/** Vrai si la session est celle d'un compte qui doit d'abord changer son mot de passe (D-254). */
export const doitChangerMotDePasse = (request: FastifyRequest): boolean =>
  request.user?.doit_changer_mot_de_passe === true;

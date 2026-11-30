import type { FastifyInstance } from 'fastify';
import { lirePriorites } from '../planning/priorites.js';
import type { AppDeps } from '../app.js';
import { requireNonRessource } from './acces.js';

/** Onglet Priorités (D-313) : lecture seule. Rôle ressource : 403, comme `GET /api/projets`. */
export function prioritesRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  app.get('/api/priorites', { preHandler: requireNonRessource }, async (request) => ({
    lignes: await lirePriorites(pool, request.user!),
  }));
}

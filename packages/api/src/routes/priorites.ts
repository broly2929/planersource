import type { FastifyInstance } from 'fastify';
import { enInstantane } from '../db/transaction.js';
import { lirePriorites } from '../planning/priorites.js';
import type { AppDeps } from '../app.js';
import { requireNonRessource } from './acces.js';

/**
 * Onglet Priorités (D-313) : lecture seule. Rôle ressource : 403, comme `GET /api/projets`. Un seul instantané
 * (REPEATABLE READ, lecture seule, SEC-42, D-412 (3)) : une activité supprimée ou déplacée pendant la lecture ne
 * laisse plus de WBS manquant.
 */
export function prioritesRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  app.get('/api/priorites', { preHandler: requireNonRessource }, async (request) =>
    enInstantane(pool, (db) => lirePriorites(db, request.user!)),
  );
}

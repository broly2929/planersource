import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { identifiant, refuser, verdictProjet } from '../planning/acces.js';
import { ENTITES, lireHistorique, lireHistoriqueProjet } from '../planning/historique.js';
import { voitMontants } from '../droits/montants.js';
import type { AppDeps } from '../app.js';
import { requireAdmin, requireUser } from './acces.js';
import { invalide } from './erreurs-planning.js';

const filtre = z.strictObject({ entite: z.enum(ENTITES as [string, ...string[]]).optional() });

export function historiqueRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  // Historique d'un projet : administrateur et chef du projet (droit d'écriture), 404 si invisible.
  app.get<{ Params: { id: string } }>(
    '/api/projets/:id/historique',
    { preHandler: requireUser },
    async (request, reply) => {
      const acces = await verdictProjet(pool, request.user!, identifiant(request.params.id), false);
      if (acces.verdict) return refuser(reply, acces.verdict);
      const montants = voitMontants(request.user!, acces.peutEcrire, acces.dansPerimetre);
      // Qui écrit sur le projet, ou le contrôleur de gestion sur son périmètre (D-433 point 5) ; sinon 403.
      if (!acces.peutEcrire && !montants) return refuser(reply, 'interdit');
      return lireHistoriqueProjet(pool, acces.projet.id, montants, acces.peutEcrire);
    },
  );

  // Historique transversal (calendriers) : administrateur seulement.
  app.get('/api/historique', { preHandler: requireAdmin }, async (request, reply) => {
    const query = filtre.safeParse(request.query);
    if (!query.success) return reply.code(400).send(invalide);
    return lireHistorique(pool, query.data.entite as (typeof ENTITES)[number] | undefined);
  });
}

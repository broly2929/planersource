import type { FastifyInstance } from 'fastify';
import { exporterCouts } from '../export/couts.js';
import { identifiant, refuser, verdictProjet } from '../planning/acces.js';
import type { AppDeps } from '../app.js';
import { libellesDeEtat } from '../parametres/cache.js';
import { requireUser } from './acces.js';
import { roleVoitMontants } from '../droits/montants.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { enteteFichier } from '../export/nom-fichier.js';

/** Export CSV des coûts d'un projet (D-229) : lecture seule, réservé à qui écrit sur le projet. */
export function exportCoutsRoutes(app: FastifyInstance, { pool, aujourdhui }: AppDeps): void {
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());
  app.get<{ Params: { id: string } }>(
    '/api/projets/:id/couts/export',
    { preHandler: requireUser },
    async (request, reply) => {
      const user = request.user!;
      if (!roleVoitMontants(user)) return reply.code(403).send({ erreur: 'Interdit' });
      // 404 si le projet est illisible, 403 s'il est en lecture seule
      const acces = await verdictProjet(pool, user, identifiant(request.params.id), true);
      if (acces.verdict) return refuser(reply, acces.verdict);
      const jour = jourDuServeur();
      const corps = await exporterCouts(
        pool,
        user,
        acces.projet,
        jour,
        libellesDeEtat(await app.parametres.lire()),
      );
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', enteteFichier(`couts-${acces.projet.code}-${jour}.csv`))
        .send(corps);
    },
  );
}

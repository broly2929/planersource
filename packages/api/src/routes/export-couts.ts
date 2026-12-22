import type { FastifyInstance } from 'fastify';
import { exporterCouts } from '../export/couts.js';
import { identifiant, refuser, verdictProjet } from '../planning/acces.js';
import type { AppDeps } from '../app.js';
import { libellesDans, textesRequete } from '../langue/serveur.js';
import { libellesDeEtat } from '../parametres/cache.js';
import { requireUser } from './acces.js';
import { roleVoitMontants, voitMontants } from '../droits/montants.js';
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
      // 404 si le projet est illisible ; 403 si l'utilisateur n'en voit pas les montants (lecture seule, sauf le
      // contrôleur de gestion sur son périmètre, D-433 point 5)
      const acces = await verdictProjet(pool, user, identifiant(request.params.id), false);
      if (acces.verdict) return refuser(reply, acces.verdict);
      if (!voitMontants(user, acces.peutEcrire, acces.dansPerimetre)) {
        return reply.code(403).send({ erreur: 'Interdit' });
      }
      const jour = jourDuServeur();
      const parametres = await app.parametres.lire();
      const textes = textesRequete(user, parametres);
      const corps = await exporterCouts(
        pool,
        user,
        acces.projet,
        jour,
        libellesDans(textes, libellesDeEtat(parametres)),
        acces.dansPerimetre,
        textes,
      );
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', enteteFichier(`couts-${acces.projet.code}-${jour}.csv`))
        .send(corps);
    },
  );
}

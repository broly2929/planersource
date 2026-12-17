import type { FastifyInstance } from 'fastify';
import { identifiant, refuser, verdictProjet } from '../planning/acces.js';
import { lireGantt } from '../planning/gantt.js';
import { lectureParDefaut, lireLiensExternes } from '../planning/liens-externes.js';
import type { AppDeps } from '../app.js';
import { requireUser } from './acces.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';

/** Lecture du Gantt d'un projet (lot 3a, D-065) : lecture seule, droits de lecture du projet. */
export function ganttRoutes(
  app: FastifyInstance,
  { pool, aujourdhui, lectureProjets = lectureParDefaut }: AppDeps,
): void {
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());
  app.get<{ Params: { id: string } }>(
    '/api/projets/:id/gantt',
    { preHandler: requireUser },
    async (request, reply) => {
      const user = request.user!;
      const id = identifiant(request.params.id);
      const lecture = await verdictProjet(pool, user, id, false);
      if (lecture.verdict) return refuser(reply, lecture.verdict);
      // « interdit » à l'écriture = projet lisible en lecture seule
      const ecriture = await verdictProjet(pool, user, id, true);
      return lireGantt(
        pool,
        user,
        lecture.projet,
        ecriture.verdict === null,
        jourDuServeur(),
        lectureProjets,
        lecture.dansPerimetre,
      );
    },
  );

  // Liens vers d'autres projets (D-303, §6 dep-projets point 1) : mêmes droits et refus que le Gantt.
  app.get<{ Params: { id: string } }>(
    '/api/projets/:id/liens-externes',
    { preHandler: requireUser },
    async (request, reply) => {
      const user = request.user!;
      const lecture = await verdictProjet(pool, user, identifiant(request.params.id), false);
      if (lecture.verdict) return refuser(reply, lecture.verdict);
      return {
        liens_externes: await lireLiensExternes(pool, user, lecture.projet.id, lectureProjets),
      };
    },
  );
}

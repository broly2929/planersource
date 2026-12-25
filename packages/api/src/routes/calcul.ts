import { ErreurMoteur } from '@planersource/engine';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ErreurVerrouOccupe, transactionSerialisee } from '../db/transaction.js';
import { lancerCalcul, lireDernierCalcul } from '../planning/calcul.js';
import type { AppDeps } from '../app.js';
import { requireUser } from './acces.js';
import { dateBornee } from './corps-communs.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { litProjets, modifieProjets } from '../droits/roles.js';

// strictObject : toute clé inconnue, dont `projets`, est refusée (D-044 1, D-318 point 3).
const corpsCalcul = z.strictObject({
  d0: dateBornee.optional(),
});

/** Demandes de calcul en cours (une calcule, les autres attendent le verrou, une connexion chacune) : SEC-47, D-520. */
const MAX_CALCULS_EN_COURS = 3;
const DEJA_EN_COURS = { erreur: 'Un calcul est déjà en cours' };

export function calculRoutes(
  app: FastifyInstance,
  { pool, aujourdhui, delaiVerrouCalcul = 10000 }: AppDeps,
): void {
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());
  let calculsEnCours = 0;

  // Calcul global (SPEC §6 « Calcul global », D-318) : administrateur, leader métier, chef de projet.
  app.post('/api/calcul', { preHandler: requireUser }, async (request, reply) => {
    const user = request.user!;
    if (!modifieProjets(user.role)) return reply.code(403).send({ erreur: 'Interdit' });
    const body = corpsCalcul.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    const d0 = body.data.d0 ?? jourDuServeur();
    if (calculsEnCours >= MAX_CALCULS_EN_COURS) return reply.code(409).send(DEJA_EN_COURS);
    calculsEnCours += 1;
    try {
      return await transactionSerialisee(
        pool,
        'calcul',
        (db) => lancerCalcul(db, user.id, d0),
        delaiVerrouCalcul,
      );
    } catch (err) {
      if (err instanceof ErreurVerrouOccupe) {
        return reply.code(409).send(DEJA_EN_COURS);
      }
      // Erreur du moteur : tout est annulé, le client reçoit le code et les éléments fautifs.
      if (err instanceof ErreurMoteur) {
        return reply.code(422).send({ erreur: 'Calcul impossible', code: err.code, ids: err.ids });
      }
      throw err;
    } finally {
      calculsEnCours -= 1;
    }
  });

  // Dernier calcul et nombre de projets de l'ensemble calculé (D-318 point 4) ; aucune écriture.
  app.get('/api/calcul/dernier', { preHandler: requireUser }, async (request, reply) => {
    if (!litProjets(request.user!.role)) return reply.code(403).send({ erreur: 'Interdit' });
    return lireDernierCalcul(pool);
  });
}

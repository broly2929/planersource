import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { transaction } from '../db/transaction.js';
import {
  creerLienDistant,
  lireLienDistant,
  lireLiensDistants,
  supprimerLiensDistants,
} from '../interco/liens.js';
import { identifiant, refuser, verdictProjet } from '../planning/acces.js';
import { projetDeElement } from '../planning/dependances.js';
import { verrouillerDansProjet } from '../planning/deplacer-projet.js';
import { delaiCorps, idCorps } from '../planning/identifiant.js';
import { requireUser } from './acces.js';
import { invalide, traduireErreur } from './erreurs-planning.js';

// Liens d'un élément vers un jalon ou un projet d'une autre instance (SPEC §14 points 5 et 6). Écriture : droit
// d'écriture sur le projet de l'élément.

const extremite = { instance_id: idCorps, distant_id: idCorps };
const creation = z.discriminatedUnion('nature', [
  z.strictObject({ nature: z.literal('jalon'), ...extremite, delai: delaiCorps.default(0) }),
  z.strictObject({ nature: z.literal('projet'), ...extremite }),
]);

const REFUS = {
  distant_inconnu: 'Élément absent de la dernière copie',
  projet_modele: 'Projet modèle',
  mode_incompatible: 'Activité « Charge d’équipe » attendue',
} as const;

export function liensDistantsRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  const opts = { preHandler: requireUser };
  type ParamId = { Params: { id: string } };

  app.get<ParamId>('/api/projets/:id/liens-distants', opts, async (request, reply) => {
    const acces = await verdictProjet(pool, request.user!, identifiant(request.params.id), false);
    if (acces.verdict) return refuser(reply, acces.verdict);
    return { liens_distants: await lireLiensDistants(pool, [acces.projet.id]) };
  });

  app.post<ParamId>('/api/elements/:id/liens-distants', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const projet = id === null ? null : await projetDeElement(pool, id);
    const acces = await verdictProjet(pool, request.user!, projet, true);
    if (acces.verdict || id === null) return refuser(reply, acces.verdict ?? 'introuvable');
    const body = creation.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    // un modèle n'est pas calculé, et son lien priverait un vrai projet du projet distant
    if (acces.projet.est_modele) {
      return reply.code(422).send({ erreur: REFUS.projet_modele, code: 'projet_modele' });
    }
    try {
      const cree = await transaction(pool, async (db) => {
        await verrouillerDansProjet(db, 'element', { id, projet_id: acces.projet.id });
        if ((await projetDeElement(db, id)) === null) return null;
        return creerLienDistant(db, request.user!.id, acces.projet.id, {
          delai: 0,
          ...body.data,
          element_id: id,
        });
      });
      if (cree === null) return refuser(reply, 'introuvable');
      if (typeof cree === 'string') {
        return reply.code(422).send({ erreur: REFUS[cree], code: cree });
      }
      return reply.code(201).send(cree);
    } catch (err) {
      return traduireErreur(err, reply);
    }
  });

  app.delete<ParamId>('/api/liens-distants/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const lien = id === null ? null : await lireLienDistant(pool, id);
    const acces = await verdictProjet(pool, request.user!, lien?.projet_id ?? null, true);
    if (acces.verdict || !lien) return refuser(reply, acces.verdict ?? 'introuvable');
    try {
      await transaction(pool, async (db) => {
        await verrouillerDansProjet(db, 'element', {
          id: lien.element_id,
          projet_id: acces.projet.id,
        });
        await supprimerLiensDistants(db, request.user!.id, { id: lien.id });
      });
      return reply.code(204).send();
    } catch (err) {
      return traduireErreur(err, reply);
    }
  });
}

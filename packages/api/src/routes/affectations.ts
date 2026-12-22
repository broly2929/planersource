import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { z } from 'zod';
import { estContrainte, estDoublon, estReference } from '../db/erreurs.js';
import {
  affecterEnMasse,
  creerAffectation,
  datesCoherentes,
  estRessourceActive,
  lireAffectation,
  lireAffectations,
  MAX_AFFECTATIONS,
  modifierAffectation,
  supprimerAffectation,
} from '../planning/affectations.js';
import { transaction } from '../db/transaction.js';
import { idCorps, identifiant } from '../planning/identifiant.js';
import { accesProjet, verrouillerAuteur } from '../planning/projets.js';
import type { AppDeps } from '../app.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { rattraperApres } from '../planning/imputation-auto.js';
import { requireUser } from './acces.js';

const taux = z.number().gt(0).lte(100);
const date = z.iso.date().nullable();

const creation = z.strictObject({
  ressource_id: idCorps,
  taux: taux.default(100),
  date_debut: date.default(null),
  date_fin: date.default(null),
});
const modification = z.strictObject({ taux, date_debut: date, date_fin: date }).partial();
/** Affectation en masse (D-450, SPEC §3 point 1) : au moins une ressource listée ou une équipe. */
const lot = z
  .strictObject({
    ressource_ids: z
      .array(idCorps)
      .max(MAX_AFFECTATIONS)
      .refine((ids) => new Set(ids).size === ids.length)
      .optional(),
    equipe_id: idCorps.optional(),
    taux: taux.default(100),
    date_debut: date.default(null),
    date_fin: date.default(null),
  })
  .refine((c) => (c.ressource_ids?.length ?? 0) > 0 || c.equipe_id !== undefined);

const introuvable = { erreur: 'Projet introuvable' };
const invalide = { erreur: 'Données invalides' };
const datesIncoherentes = { erreur: 'La date de fin précède la date de début' };

const RESSOURCE_INACTIVE = { erreur: 'L’utilisateur n’est pas une ressource active' };

export function affectationsRoutes(
  app: FastifyInstance,
  { pool, entreControleEtEcriture, aujourdhui }: AppDeps,
): void {
  const opts = { preHandler: requireUser };
  /** D-421 (point 35) : après l'écriture d'une affectation, rattrapage des assignations de la ressource dans ce projet. */
  const rattraper = (projetId: number, ressourceId: number, log: FastifyBaseLogger) =>
    rattraperApres(
      pool,
      (aujourdhui ?? (() => jourParDefaut()))(),
      { ressources: [ressourceId], projets: [projetId] },
      log,
    );

  app.get<{ Params: { id: string } }>(
    '/api/projets/:id/affectations',
    opts,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null || !(await accesProjet(pool, request.user!, id))) {
        return reply.code(404).send(introuvable);
      }
      return lireAffectations(pool, id);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/api/projets/:id/affectations',
    opts,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      const acces = id === null ? null : await accesProjet(pool, request.user!, id);
      if (!acces) return reply.code(404).send(introuvable);
      if (!acces.peutEcrire) return reply.code(403).send({ erreur: 'Interdit' });
      const body = creation.safeParse(request.body);
      if (!body.success) return reply.code(400).send(invalide);
      const d = body.data;
      if (!(await estRessourceActive(pool, d.ressource_id))) {
        return reply.code(422).send(RESSOURCE_INACTIVE);
      }
      if (!datesCoherentes(d.date_debut, d.date_fin))
        return reply.code(422).send(datesIncoherentes);
      await entreControleEtEcriture?.('affectation-creation');
      try {
        const creee = await transaction(pool, async (db) => {
          // SEC-55 (D-420) : ressource relue sous verrou dans la transaction (suppression concurrente)
          await verrouillerAuteur(db, request.user!.id);
          if (!(await estRessourceActive(db, d.ressource_id, true))) return null;
          return creerAffectation(db, request.user!.id, { projet_id: acces.projet.id, ...d });
        });
        if (!creee) return reply.code(422).send(RESSOURCE_INACTIVE);
        await rattraper(acces.projet.id, d.ressource_id, request.log);
        return reply.code(201).send(creee);
      } catch (err) {
        if (estDoublon(err)) return reply.code(409).send({ erreur: 'Ressource déjà affectée' });
        throw err;
      }
    },
  );

  // Affectation en masse (D-450) : ordre des refus 401, 404, 403, 400, 422 ; une transaction, rien d'écrit sur un refus.
  app.post<{ Params: { id: string } }>(
    '/api/projets/:id/affectations/lot',
    opts,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      const acces = id === null ? null : await accesProjet(pool, request.user!, id);
      if (!acces) return reply.code(404).send(introuvable);
      if (!acces.peutEcrire) return reply.code(403).send({ erreur: 'Interdit' });
      const body = lot.safeParse(request.body);
      if (!body.success) return reply.code(400).send(invalide);
      const d = body.data;
      if (!datesCoherentes(d.date_debut, d.date_fin))
        return reply.code(422).send(datesIncoherentes);
      let r: Awaited<ReturnType<typeof affecterEnMasse>>;
      try {
        r = await transaction(pool, async (db) => {
          await verrouillerAuteur(db, request.user!.id);
          return affecterEnMasse(db, request.user!.id, {
            projet_id: acces.projet.id,
            ressource_ids: d.ressource_ids ?? [],
            equipe_id: d.equipe_id ?? null,
            taux: d.taux,
            date_debut: d.date_debut,
            date_fin: d.date_fin,
          });
        });
      } catch (err) {
        // affectation concurrente de la même ressource : rien n'est écrit, comme la route unitaire
        if (estDoublon(err)) return reply.code(409).send({ erreur: 'Ressource déjà affectée' });
        throw err;
      }
      if (r === 'equipe_inconnue') return reply.code(422).send({ erreur: 'Équipe inconnue' });
      if (r === 'trop_de_ressources') {
        return reply
          .code(422)
          .send({ erreur: `Affectation limitée à ${MAX_AFFECTATIONS} ressources à la fois` });
      }
      if (r === 'ressource_inactive') return reply.code(422).send(RESSOURCE_INACTIVE);
      // SEC-160 : un seul rattrapage pour toutes les ressources créées
      if (r.creees.length > 0) {
        await rattraperApres(
          pool,
          (aujourdhui ?? (() => jourParDefaut()))(),
          { ressources: r.creees.map((x) => x.ressource_id), projets: [acces.projet.id] },
          request.log,
        );
      }
      return reply.code(201).send(r);
    },
  );

  app.patch<{ Params: { id: string } }>('/api/affectations/:id', opts, async (request, reply) => {
    const aff = await charger(request.params.id);
    const acces = aff ? await accesProjet(pool, request.user!, aff.projet_id) : null;
    if (!aff || !acces) return reply.code(404).send({ erreur: 'Affectation introuvable' });
    if (!acces.peutEcrire) return reply.code(403).send({ erreur: 'Interdit' });
    const body = modification.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    const fusion = {
      taux: body.data.taux ?? aff.taux,
      date_debut: body.data.date_debut === undefined ? aff.date_debut : body.data.date_debut,
      date_fin: body.data.date_fin === undefined ? aff.date_fin : body.data.date_fin,
    };
    if (!datesCoherentes(fusion.date_debut, fusion.date_fin)) {
      return reply.code(422).send(datesIncoherentes);
    }
    try {
      const modifiee = await transaction(pool, (db) =>
        modifierAffectation(db, request.user!.id, aff.id, fusion),
      );
      await rattraper(aff.projet_id, aff.ressource_id, request.log);
      return modifiee;
    } catch (err) {
      if (estContrainte(err)) return reply.code(422).send(invalide);
      throw err;
    }
  });

  app.delete<{ Params: { id: string } }>('/api/affectations/:id', opts, async (request, reply) => {
    const aff = await charger(request.params.id);
    const acces = aff ? await accesProjet(pool, request.user!, aff.projet_id) : null;
    if (!aff || !acces) return reply.code(404).send({ erreur: 'Affectation introuvable' });
    if (!acces.peutEcrire) return reply.code(403).send({ erreur: 'Interdit' });
    try {
      await transaction(pool, (db) => supprimerAffectation(db, request.user!.id, aff.id));
      await rattraper(aff.projet_id, aff.ressource_id, request.log);
      return reply.code(204).send();
    } catch (err) {
      if (estReference(err))
        return reply.code(409).send({ erreur: 'Des assignations en dépendent' });
      throw err;
    }
  });

  async function charger(brut: string) {
    const id = identifiant(brut);
    return id === null ? null : lireAffectation(pool, id);
  }
}

import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import { transaction } from '../db/transaction.js';
import { idCorps, identifiant } from '../planning/identifiant.js';
import {
  creerSituation,
  lireSituations,
  lireUneSituation,
  modifierSituation,
  RefusSituation,
  supprimerSituation,
} from '../planning/situations.js';
import { lireRessource } from '../planning/taux.js';
import { SANS_CONTROLE } from '../planning/texte.js';
import type { AppDeps } from '../app.js';
import { requireAdmin } from './acces.js';
import { definis, invalide } from './taux.js';

const date = z.iso.date().refine((d) => d >= '2000-01-01' && d <= '2099-12-31');
const texte = z.string().trim().min(1).max(100).regex(SANS_CONTROLE);
const champs = {
  fin: date.nullable(),
  statut: z.enum(['interne', 'externe']).nullable(),
  poste: texte.nullable(),
  equipe_id: idCorps.nullable(),
  site: texte.nullable(),
};
const creation = z.strictObject({
  debut: date,
  fin: champs.fin.default(null),
  statut: champs.statut.default(null),
  poste: champs.poste.default(null),
  equipe_id: champs.equipe_id.default(null),
  site: champs.site.default(null),
});
const modification = z.strictObject({ debut: date, ...champs }).partial();

const utilisateurIntrouvable = { erreur: 'Utilisateur introuvable' };
const situationIntrouvable = { erreur: 'Situation introuvable' };

const REFUS = {
  non_ressource: [422, { erreur: 'Seule une ressource a une situation' }],
  dates: [422, { erreur: 'La date de fin précède la date de début' }],
  vide: [422, { erreur: 'Situation vide' }],
  equipe_inconnue: [422, { erreur: 'Équipe inconnue' }],
  chevauchement: [
    409,
    { erreur: 'Situation qui chevauche une autre', code: 'situation_chevauchement' },
  ],
} as const;

/** Situation datée d'une personne (SPEC §3, D-495) : administrateur seul, en lecture comme en écriture. */
export function situationsRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  const opts = { preHandler: requireAdmin };
  type ParamId = { Params: { id: string } };
  const traduire = (err: unknown, reply: FastifyReply) => {
    if (err instanceof RefusSituation) {
      return reply.code(REFUS[err.motif][0]).send(REFUS[err.motif][1]);
    }
    throw err;
  };

  app.get<ParamId>('/api/utilisateurs/:id/situations', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null || !(await lireRessource(pool, id))) {
      return reply.code(404).send(utilisateurIntrouvable);
    }
    return lireSituations(pool, id);
  });

  app.post<ParamId>('/api/utilisateurs/:id/situations', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null || !(await lireRessource(pool, id))) {
      return reply.code(404).send(utilisateurIntrouvable);
    }
    const body = creation.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    try {
      const s = await transaction(pool, (db) =>
        creerSituation(db, request.user!.id, id, body.data),
      );
      return s ? reply.code(201).send(s) : reply.code(404).send(utilisateurIntrouvable);
    } catch (err) {
      return traduire(err, reply);
    }
  });

  app.patch<ParamId>('/api/situations/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const lue = id === null ? null : await lireUneSituation(pool, id);
    if (id === null || !lue || !(await lireRessource(pool, lue.utilisateur_id))) {
      return reply.code(404).send(situationIntrouvable);
    }
    const body = modification.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    try {
      const s = await transaction(pool, (db) =>
        modifierSituation(db, request.user!.id, id, definis(body.data)),
      );
      return s ?? reply.code(404).send(situationIntrouvable);
    } catch (err) {
      return traduire(err, reply);
    }
  });

  app.delete<ParamId>('/api/situations/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const fait =
      id !== null &&
      (await transaction(pool, (db) => supprimerSituation(db, request.user!.id, id)));
    return fait ? reply.code(204).send() : reply.code(404).send(situationIntrouvable);
  });
}

import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { estDoublon } from '../db/erreurs.js';
import { transaction } from '../db/transaction.js';
import {
  champExiste,
  creerChamp,
  ecrireValeurs,
  lireChamps,
  lireValeurs,
  MAX_CHAMPS,
  personneExiste,
  renommerChamp,
  supprimerChamp,
} from '../planning/champs-libres.js';
import { idCorps, identifiant } from '../planning/identifiant.js';
import { SANS_CONTROLE } from '../planning/texte.js';
import type { AppDeps } from '../app.js';
import { requireAdmin } from './acces.js';

const corpsChamp = z.strictObject({ nom: z.string().trim().min(1).max(100).regex(SANS_CONTROLE) });
const corpsValeurs = z.strictObject({
  valeurs: z
    .array(
      z.strictObject({
        champ_id: idCorps,
        valeur: z
          .string()
          .trim()
          .max(500)
          .regex(SANS_CONTROLE)
          .nullable()
          .transform((v) => (v === '' ? null : v)),
      }),
    )
    .max(MAX_CHAMPS)
    .refine((l) => new Set(l.map((v) => v.champ_id)).size === l.length),
});

const invalide = { erreur: 'Données invalides' };
const champIntrouvable = { erreur: 'Champ introuvable' };
const utilisateurIntrouvable = { erreur: 'Utilisateur introuvable' };
const doublon = { erreur: 'Champ déjà existant' };

/** Champs libres d'une personne (SPEC §3, D-497) : données personnelles, administrateur seul, lecture comprise. */
export function champsLibresRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  const opts = { preHandler: requireAdmin };
  type ParamId = { Params: { id: string } };

  app.get('/api/champs-libres', opts, () => lireChamps(pool));

  app.post('/api/champs-libres', opts, async (request, reply) => {
    const body = corpsChamp.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    try {
      const champ = await transaction(pool, (db) =>
        creerChamp(db, request.user!.id, body.data.nom),
      );
      return champ
        ? reply.code(201).send(champ)
        : reply.code(422).send({ erreur: `Limite de ${MAX_CHAMPS} champs atteinte` });
    } catch (err) {
      if (estDoublon(err)) return reply.code(409).send(doublon);
      throw err;
    }
  });

  app.patch<ParamId>('/api/champs-libres/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null || !(await champExiste(pool, id))) {
      return reply.code(404).send(champIntrouvable);
    }
    const body = corpsChamp.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    try {
      const champ = await transaction(pool, (db) =>
        renommerChamp(db, request.user!.id, id, body.data.nom),
      );
      return champ ?? reply.code(404).send(champIntrouvable);
    } catch (err) {
      if (estDoublon(err)) return reply.code(409).send(doublon);
      throw err;
    }
  });

  app.delete<ParamId>('/api/champs-libres/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    const fait =
      id !== null && (await transaction(pool, (db) => supprimerChamp(db, request.user!.id, id)));
    return fait ? reply.code(204).send() : reply.code(404).send(champIntrouvable);
  });

  app.get<ParamId>('/api/utilisateurs/:id/champs-libres', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null || !(await personneExiste(pool, id))) {
      return reply.code(404).send(utilisateurIntrouvable);
    }
    return lireValeurs(pool, id);
  });

  app.put<ParamId>('/api/utilisateurs/:id/champs-libres', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null || !(await personneExiste(pool, id))) {
      return reply.code(404).send(utilisateurIntrouvable);
    }
    const body = corpsValeurs.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    const resultat = await transaction(pool, (db) => ecrireValeurs(db, id, body.data.valeurs));
    if (resultat === 'personne_inconnue') return reply.code(404).send(utilisateurIntrouvable);
    if (resultat === 'champ_inconnu') return reply.code(422).send({ erreur: 'Champ inconnu' });
    return resultat;
  });
}

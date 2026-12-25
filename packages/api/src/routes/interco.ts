import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { estDoublon } from '../db/erreurs.js';
import { creerLimiteur } from '../auth/limiteur.js';
import { enInstantane, transaction } from '../db/transaction.js';
import { creerFileAttente } from '../file-attente.js';
import { ajouterJours, jourDuServeur as jourParDefaut } from '../jour.js';
import { normaliserAdresse } from '../interco/adresse.js';
import { lireInstance as lireInstanceHttps } from '../interco/client.js';
import {
  actualiserInstance,
  creerInstance,
  lireCatalogue,
  lireInstances,
  modifierInstance,
  supprimerInstance,
} from '../interco/instances.js';
import {
  creerJeton,
  empreinteJeton,
  FORME_JETON,
  jetonDeEntete,
  lireJetons,
  revoquerJeton,
  utiliserJeton,
} from '../interco/jetons.js';
import { lirePlanningV1, VERSION_INTERCO } from '../interco/planning-v1.js';
import { idCorps, identifiant } from '../planning/identifiant.js';
import { SANS_CONTROLE } from '../planning/texte.js';
import { requireAdmin, requireLecteurProjets } from './acces.js';

// Connexion entre PlanerSource (SPEC §14). Côté source : jetons (point 1) et lecture par jeton (point 2).
// Côté lecteur : instances distantes (points 3 et 4).

const INVALIDE = { erreur: 'Données invalides' };
const INTROUVABLE = { erreur: 'Introuvable' };
const REFUSE = { erreur: 'Jeton refusé' };
/** Durée la plus longue d'un jeton, en jours (point 1). */
const DUREE_MAX = 731;

const nom = z.string().trim().min(1).max(100).regex(SANS_CONTROLE);
const creation = z.strictObject({
  nom,
  expire_le: z.iso.date(),
  projets: z.array(idCorps).min(1).max(100),
});

const adresse = z.string().transform((brut, ctx) => {
  const a = normaliserAdresse(brut);
  if (a !== null) return a;
  ctx.addIssue({ code: 'custom', message: 'adresse refusée' });
  return z.NEVER;
});
const jeton = z.string().trim().regex(FORME_JETON);
const connexion = z.strictObject({ adresse, jeton });
const instance = z.strictObject({ nom, adresse, jeton });
const modification = instance
  .partial()
  .refine((o) => Object.values(o).some((v) => v !== undefined));
const NOM_PRIS = { erreur: 'Nom déjà utilisé' };

export function intercoRoutes(
  app: FastifyInstance,
  { pool, config, aujourdhui, lireInstance = lireInstanceHttps }: AppDeps,
): void {
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());
  const limiteur = creerLimiteur(Date.now);
  const uneALaFois = creerFileAttente(1);

  app.get('/api/jetons-instance', { preHandler: requireAdmin }, () => lireJetons(pool));

  app.post('/api/jetons-instance', { preHandler: requireAdmin }, async (request, reply) => {
    const body = creation.safeParse(request.body);
    const jour = jourDuServeur();
    if (
      !body.success ||
      body.data.expire_le <= jour ||
      body.data.expire_le > ajouterJours(jour, DUREE_MAX)
    ) {
      return reply.code(400).send(INVALIDE);
    }
    const cree = await transaction(pool, (db) => creerJeton(db, request.user!.id, body.data));
    if (!cree) {
      return reply.code(422).send({ erreur: 'Projet racine attendu', code: 'projet_non_racine' });
    }
    return reply.code(201).send(cree);
  });

  app.delete<{ Params: { id: string } }>(
    '/api/jetons-instance/:id',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const id = identifiant(request.params.id);
      const fait =
        id !== null && (await transaction(pool, (db) => revoquerJeton(db, request.user!.id, id)));
      return fait ? reply.code(204).send() : reply.code(404).send(INTROUVABLE);
    },
  );

  // Lecture par jeton : la session n'y donne aucun droit ; tout refus de jeton a la même réponse.
  app.get('/api/v1/planning', async (request, reply) => {
    const jeton = jetonDeEntete(request.headers.authorization);
    const cle = jeton === null ? '' : empreinteJeton(jeton);
    const verdict = limiteur.verifier(request.ip, cle);
    if (verdict.bloque) {
      return reply
        .code(429)
        .header('Retry-After', String(verdict.retryAfter))
        .send({ erreur: 'Trop de tentatives' });
    }
    const id = jeton === null ? null : await utiliserJeton(pool, jeton, jourDuServeur());
    if (id === null) {
      limiteur.echec(request.ip, cle);
      return reply.code(401).send(REFUSE);
    }
    const projets = await uneALaFois(
      () => enInstantane(pool, (db) => lirePlanningV1(db, id)),
      () => request.raw.socket.destroyed,
    );
    request.log.info({ jeton_instance: id }, 'lecture par une autre instance');
    const { nom_organisation: instance } = await app.parametres.lire();
    return { version: VERSION_INTERCO, instance, lu_le: new Date().toISOString(), projets };
  });

  // Instances distantes. Ordre : 401, 403, 404, 400, 422, 409 ; la lecture suit l'écriture, hors transaction.
  const admin = { preHandler: requireAdmin };
  type ParamId = { Params: { id: string } };
  const vue = async (id: number) => (await lireInstances(pool, id))[0];
  const relire = (id: number) => actualiserInstance(pool, config.sessionSecret, id, lireInstance);

  app.get('/api/instances-distantes', admin, () => lireInstances(pool));

  app.get('/api/instances-distantes/catalogue', { preHandler: requireLecteurProjets }, () =>
    lireCatalogue(pool),
  );

  app.post('/api/instances-distantes', admin, async (request, reply) => {
    const body = instance.safeParse(request.body);
    if (!body.success) return reply.code(400).send(INVALIDE);
    let id: number;
    try {
      id = await transaction(pool, (db) =>
        creerInstance(db, request.user!.id, config.sessionSecret, body.data),
      );
    } catch (err) {
      if (estDoublon(err)) return reply.code(409).send(NOM_PRIS);
      throw err;
    }
    await relire(id);
    return reply.code(201).send(await vue(id));
  });

  app.patch<ParamId>('/api/instances-distantes/:id', admin, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null || !(await vue(id))) return reply.code(404).send(INTROUVABLE);
    const body = modification.safeParse(request.body);
    if (!body.success) return reply.code(400).send(INVALIDE);
    try {
      const r = await transaction(pool, (db) =>
        modifierInstance(db, request.user!.id, config.sessionSecret, id, body.data),
      );
      if (r === 'introuvable') return reply.code(404).send(INTROUVABLE);
      if (r === 'jeton_requis') {
        return reply.code(422).send({ erreur: 'Jeton requis', code: 'jeton_requis' });
      }
    } catch (err) {
      if (estDoublon(err)) return reply.code(409).send(NOM_PRIS);
      throw err;
    }
    if (body.data.jeton !== undefined) await relire(id);
    return (await vue(id)) ?? reply.code(404).send(INTROUVABLE);
  });

  app.delete<ParamId>('/api/instances-distantes/:id', admin, async (request, reply) => {
    const id = identifiant(request.params.id);
    const fait =
      id === null
        ? 'introuvable'
        : await transaction(pool, (db) => supprimerInstance(db, request.user!.id, id));
    if (fait === 'introuvable') return reply.code(404).send(INTROUVABLE);
    if (fait === 'utilisee') {
      return reply.code(409).send({ erreur: 'Instance utilisée', code: 'instance_utilisee' });
    }
    return reply.code(204).send();
  });

  app.post<ParamId>('/api/instances-distantes/:id/actualiser', admin, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null || !(await relire(id))) return reply.code(404).send(INTROUVABLE);
    return (await vue(id)) ?? reply.code(404).send(INTROUVABLE);
  });

  // Essai avant l'enregistrement : rien n'est écrit.
  app.post('/api/instances-distantes/tester', admin, async (request, reply) => {
    const body = connexion.safeParse(request.body);
    if (!body.success) return reply.code(400).send(INVALIDE);
    const lecture = await lireInstance(body.data.adresse, body.data.jeton);
    if (!lecture.ok) return lecture;
    const { instance: nomDistant, projets } = lecture.copie;
    return {
      ok: true,
      instance: nomDistant,
      projets: projets.length,
      jalons: projets.reduce((n, p) => n + p.jalons.length, 0),
    };
  });
}

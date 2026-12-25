import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { transaction } from '../db/transaction.js';
import type { Limiteur } from '../auth/limiteur.js';
import { hashDeSubstitution } from '../auth/password.js';
import {
  createSession,
  destroySession,
  fermerAutresSessions,
  oublierOrigine,
  marquerOrigine,
  purgeExpiredSessions,
  setSessionCookie,
} from '../auth/session.js';
import type { SessionsOrigine } from '../auth/session.js';
import { MODES_AFFICHAGE, SESSION_COLUMNS, toSessionUser, type SessionRow } from '../auth/user.js';
import { hashPassword } from '../auth/password.js';
import type { AppDeps } from '../app.js';
import { LANGUES } from '../langue/index.js';

/** Longueur maximale d'un identifiant de connexion (SEC-90, D-407) : au-delà, même réponse qu'un identifiant inconnu. */
const LONGUEUR_IDENTIFIANT_MAX = 254;

// Clé `identifiant`, ou `email` comme synonyme (D-077 5) ; comparée au login seul.
const loginBody = z
  .object({
    identifiant: z.string().max(LONGUEUR_IDENTIFIANT_MAX).optional(),
    email: z.string().max(LONGUEUR_IDENTIFIANT_MAX).optional(),
    mot_de_passe: z.string().min(1),
  })
  .transform((b) => ({
    identifiant: (b.identifiant ?? b.email ?? '').trim().toLowerCase(),
    mot_de_passe: b.mot_de_passe,
  }))
  .refine((b) => b.identifiant !== '');

const LONGUEUR_IDENTIFIANT_JOURNAL = 64;
const IDENTIFIANT_INCONNU = 'identifiant inconnu';

/**
 * Journal des connexions (SEC-6, D-371) : identifiant, IP, résultat ; jamais le mot de passe.
 * Échec et blocage au niveau warn, succès au niveau info. Identifiant d'un compte connu seulement, tronqué à
 * 64 caractères ; sinon (`null`) « identifiant inconnu » : ce qu'un inconnu a tapé, mot de passe égaré compris,
 * n'est jamais écrit (SEC-90, D-407 (0)).
 */
function journaliserConnexion(
  request: FastifyRequest,
  identifiant: string | null,
  resultat: 'succes' | 'echec' | 'bloque',
): void {
  const entree = {
    evenement: 'connexion',
    identifiant:
      identifiant === null
        ? IDENTIFIANT_INCONNU
        : identifiant.slice(0, LONGUEUR_IDENTIFIANT_JOURNAL),
    ip: request.ip,
    resultat,
  };
  if (resultat === 'succes') request.log.info(entree, 'connexion');
  else request.log.warn(entree, 'connexion');
}

const langueBody = z.strictObject({ langue: z.enum(LANGUES).nullable() });
const modeBody = z.strictObject({ mode: z.enum(MODES_AFFICHAGE).nullable() });
const changementBody = z.object({ actuel: z.string(), nouveau: z.string().min(1) });

export function authRoutes(
  app: FastifyInstance,
  { pool, config }: AppDeps,
  sessionsOrigine: SessionsOrigine,
  limiteur: Limiteur,
  verifier: (hash: string, motDePasse: string) => Promise<boolean>,
): void {
  app.post('/api/auth/login', async (request, reply) => {
    const body = loginBody.safeParse(request.body);
    if (!body.success) {
      journaliserConnexion(request, null, 'echec');
      return reply.code(401).send({ erreur: 'Identifiants invalides' });
    }
    const { identifiant, mot_de_passe } = body.data;
    const ip = request.ip;
    const verdict = limiteur.verifier(ip, identifiant);
    if (verdict.bloque) {
      // Une seule requête indexée et une seule ligne de journal par fenêtre et par adresse (SEC-113, D-410 (6)) :
      // seul un compte actif voit son identifiant écrit (SEC-90). Base indisponible : le 429 reste la réponse,
      // l'identifiant est alors écrit « inconnu » (D-407).
      if (limiteur.premierBlocage(ip)) {
        const connu = await pool
          .query('SELECT 1 FROM utilisateur WHERE login = $1 AND actif', [identifiant])
          .then((r) => (r.rowCount ?? 0) > 0)
          .catch(() => false);
        journaliserConnexion(request, connu ? identifiant : null, 'bloque');
      }
      return reply
        .code(429)
        .header('Retry-After', String(verdict.retryAfter))
        .send({ erreur: 'Trop de tentatives' });
    }
    const { rows } = await pool.query<SessionRow & { mot_de_passe_hash: string }>(
      `SELECT ${SESSION_COLUMNS}, mot_de_passe_hash FROM utilisateur WHERE login = $1 AND actif`,
      [identifiant],
    );
    const row = rows[0];
    // Temps constant (D-140 (2)) : une vérification dans tous les cas, contre un hash factice si besoin.
    const valide = await verifier(
      row?.mot_de_passe_hash ?? (await hashDeSubstitution()),
      mot_de_passe,
    );
    if (!row || !valide) {
      limiteur.echec(ip, identifiant);
      journaliserConnexion(request, row ? identifiant : null, 'echec');
      return reply.code(401).send({ erreur: 'Identifiants invalides' });
    }
    limiteur.succes(ip, identifiant);
    journaliserConnexion(request, identifiant, 'succes');
    await purgeExpiredSessions(pool, sessionsOrigine);
    const token = await createSession(pool, row.id);
    setSessionCookie(reply, config, token);
    // Mot de passe d'origine (D-138 (2)) : comparé en clair, une seule fois, à la connexion.
    const origine =
      row.role === 'administrateur' && row.login === 'admin' && body.data.mot_de_passe === 'admin';
    marquerOrigine(sessionsOrigine, token, origine);
    return { ...toSessionUser(row), mot_de_passe_origine: origine };
  });

  app.post('/api/auth/logout', async (request, reply) => {
    await destroySession(pool, request, sessionsOrigine);
    reply.clearCookie('session', { path: '/' });
    return reply.code(204).send();
  });

  // Changement de son propre mot de passe (D-254, SPEC §8 point 4).
  app.post('/api/auth/mot-de-passe', async (request, reply) => {
    const moi = request.user;
    if (!moi) return reply.code(401).send({ erreur: 'Non authentifié' });
    const body = changementBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    const { actuel, nouveau } = body.data;
    const ip = request.ip;
    const cle = `mot-de-passe:${moi.id}`;
    const verdict = limiteur.verifier(ip, cle);
    if (verdict.bloque) {
      request.log.warn(
        { evenement: 'changement_mot_de_passe', utilisateur: moi.id, ip, resultat: 'bloque' },
        'changement de mot de passe',
      );
      return reply
        .code(429)
        .header('Retry-After', String(verdict.retryAfter))
        .send({ erreur: 'Trop de tentatives' });
    }
    const { rows } = await pool.query<{ mot_de_passe_hash: string }>(
      'SELECT mot_de_passe_hash FROM utilisateur WHERE id = $1',
      [moi.id],
    );
    if (!rows[0] || !(await verifier(rows[0].mot_de_passe_hash, actuel))) {
      limiteur.echec(ip, cle);
      request.log.warn(
        { evenement: 'changement_mot_de_passe', utilisateur: moi.id, ip, resultat: 'echec' },
        'changement de mot de passe',
      );
      return reply.code(400).send({ erreur: 'Mot de passe actuel incorrect' });
    }
    if (nouveau === actuel) {
      return reply
        .code(400)
        .send({ erreur: "Le nouveau mot de passe doit être différent de l'actuel" });
    }
    limiteur.succes(ip, cle);
    const hash = await hashPassword(nouveau);
    await transaction(pool, async (db) => {
      await db.query(
        'UPDATE utilisateur SET mot_de_passe_hash = $2, doit_changer_mot_de_passe = false WHERE id = $1',
        [moi.id, hash],
      );
      await fermerAutresSessions(db, request, sessionsOrigine, moi.id);
    });
    oublierOrigine(request, sessionsOrigine);
    request.log.info(
      { evenement: 'changement_mot_de_passe', utilisateur: moi.id, ip, resultat: 'succes' },
      'changement de mot de passe',
    );
    return reply.code(204).send();
  });

  // Langue de son propre compte (SPEC §8 point 12 c) : préférence d'affichage, null = langue de l'instance.
  app.patch('/api/auth/langue', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ erreur: 'Non authentifié' });
    const body = langueBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    await pool.query('UPDATE utilisateur SET langue = $2 WHERE id = $1', [
      request.user.id,
      body.data.langue,
    ]);
    return reply.code(204).send();
  });

  // Mode d'affichage de son propre compte (SPEC §8 point 7, D-524) : null = choix du navigateur.
  app.patch('/api/auth/mode', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ erreur: 'Non authentifié' });
    const body = modeBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    await pool.query('UPDATE utilisateur SET mode_affichage = $2 WHERE id = $1', [
      request.user.id,
      body.data.mode,
    ]);
    return reply.code(204).send();
  });

  app.get('/api/auth/me', async (request, reply) => {
    if (!request.user) return reply.code(401).send({ erreur: 'Non authentifié' });
    return request.user;
  });
}

import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { estReference, nomContrainte } from '../db/erreurs.js';
import { hashPassword } from '../auth/password.js';
import { emailSchema, initialesSchema, loginSchema, motDePasseSchema } from '../auth/schemas.js';
import { toPublicUser, USER_COLUMNS, type UtilisateurRow } from '../auth/user.js';
import { idCorps, identifiant } from '../planning/identifiant.js';
import type { SessionsOrigine } from '../auth/session.js';
import type { AppDeps } from '../app.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { rattraperApres } from '../planning/imputation-auto.js';
import { NON_SUPPRIME } from '../db/utilisateurs.js';
import { transaction } from '../db/transaction.js';
import type { Db } from '../db/erreurs.js';
import {
  ecrirePerimetre,
  idsPerimetre,
  lirePerimetre,
  peutEnregistrerArretes,
} from '../planning/perimetre.js';
import { requireUser } from './acces.js';
import { supprimerUtilisateur } from '../planning/suppression-utilisateur.js';

const roles = z.enum([
  'administrateur',
  'chef_de_projet',
  'leader_metier',
  'ressource',
  'controleur_gestion',
]);

const createBody = z.object({
  nom: z.string().min(1),
  login: loginSchema.optional(),
  email: emailSchema.nullable().optional(),
  initiales: initialesSchema.optional(),
  mot_de_passe: motDePasseSchema,
  role: roles,
  est_ressource: z.boolean().default(false),
  capacite: z.number().positive().default(1),
  actif: z.boolean().default(true),
  calendrier_id: idCorps.optional(),
  equipe_id: idCorps.nullable().optional(),
  doit_changer_mot_de_passe: z.boolean().default(false),
});

const patchBody = z
  .object({
    nom: z.string().min(1),
    login: loginSchema,
    email: emailSchema.nullable(),
    initiales: initialesSchema,
    mot_de_passe: motDePasseSchema,
    role: roles,
    est_ressource: z.boolean(),
    capacite: z.number().positive(),
    actif: z.boolean(),
    calendrier_id: idCorps,
    equipe_id: idCorps.nullable(),
    doit_changer_mot_de_passe: z.boolean(),
  })
  .partial();

async function requireAdmin(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) return reply.code(401).send({ erreur: 'Non authentifié' });
  if (request.user.role !== 'administrateur') return reply.code(403).send({ erreur: 'Interdit' });
}

const isDuplicate = (err: unknown) => (err as { code?: string }).code === '23505';

/** 422 distingué par la contrainte violée : équipe (D-147 (4)), sinon calendrier. */
const messageReference = (err: unknown) =>
  nomContrainte(err) === 'utilisateur_equipe_id_fkey' ? 'Équipe inconnue' : 'Calendrier inconnu';

/** 409 distingué par la contrainte violée (D-077 8). */
const messageDoublon = (err: unknown) =>
  (err as { constraint?: string }).constraint === 'utilisateur_login_unique'
    ? 'Identifiant déjà utilisé'
    : 'Email déjà utilisé';

export function utilisateursRoutes(
  app: FastifyInstance,
  { pool, aujourdhui }: AppDeps,
  sessionsOrigine: SessionsOrigine,
): void {
  const opts = { preHandler: requireAdmin };

  app.get('/api/utilisateurs', opts, async () => {
    const { rows } = await pool.query<UtilisateurRow>(
      `SELECT ${USER_COLUMNS} FROM utilisateur WHERE ${NON_SUPPRIME} ORDER BY id`,
    );
    return rows.map(toPublicUser);
  });

  app.post('/api/utilisateurs', opts, async (request, reply) => {
    const body = createBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    const d = body.data;
    const login = d.login ?? d.email;
    if (!login) return reply.code(400).send({ erreur: 'Renseignez un identifiant ou un email' });
    try {
      const { rows } = await pool.query<UtilisateurRow>(
        `INSERT INTO utilisateur (nom, login, email, initiales, mot_de_passe_hash, role, est_ressource, capacite, actif, calendrier_id, equipe_id, doit_changer_mot_de_passe)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12) RETURNING ${USER_COLUMNS}`,
        [
          d.nom,
          login,
          d.email ?? null,
          d.initiales ?? null,
          await hashPassword(d.mot_de_passe),
          d.role,
          d.est_ressource,
          d.capacite,
          d.actif,
          d.calendrier_id ?? null,
          d.equipe_id ?? null,
          d.doit_changer_mot_de_passe,
        ],
      );
      return reply.code(201).send(toPublicUser(rows[0]!));
    } catch (err) {
      if (isDuplicate(err)) return reply.code(409).send({ erreur: messageDoublon(err) });
      if (estReference(err)) return reply.code(422).send({ erreur: messageReference(err) });
      throw err;
    }
  });

  app.patch<{ Params: { id: string } }>('/api/utilisateurs/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null) return reply.code(404).send({ erreur: 'Utilisateur introuvable' });
    const body = patchBody.safeParse(request.body);
    if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
    const { mot_de_passe, ...champs } = body.data;
    const values: Record<string, unknown> = { ...champs };
    if (mot_de_passe !== undefined) values.mot_de_passe_hash = await hashPassword(mot_de_passe);
    const keys = Object.keys(values);
    const client = await pool.connect();
    let libere = false;
    try {
      await client.query('BEGIN');
      // Verrou sur les administrateurs actifs : sérialise les modifications concurrentes.
      const admins = await client.query(
        "SELECT id FROM utilisateur WHERE role = 'administrateur' AND actif ORDER BY id FOR UPDATE",
      );
      const cible = await client.query<UtilisateurRow>(
        `SELECT ${USER_COLUMNS} FROM utilisateur WHERE id = $1 AND ${NON_SUPPRIME} FOR UPDATE`,
        [id],
      );
      const avant = cible.rows[0];
      if (!avant) {
        await client.query('ROLLBACK');
        return reply.code(404).send({ erreur: 'Utilisateur introuvable' });
      }
      const desactive = champs.actif === false && avant.actif;
      const roleChange = champs.role !== undefined && champs.role !== avant.role;
      if (id === request.user?.id && (desactive || roleChange)) {
        await client.query('ROLLBACK');
        return reply
          .code(409)
          .send({ erreur: 'Un administrateur ne peut ni se désactiver ni changer son rôle' });
      }
      if (champs.est_ressource === false && avant.est_ressource) {
        const affecte = await client.query(
          'SELECT 1 FROM affectation_projet WHERE ressource_id = $1 LIMIT 1',
          [id],
        );
        if (affecte.rowCount) {
          await client.query('ROLLBACK');
          return reply
            .code(409)
            .send({ erreur: 'Utilisateur affecté à des projets : il reste ressource' });
        }
        // Seule une ressource a un taux journalier (SPEC §12.1 point 8, D-225 (F) (1)).
        const taux = await client.query(
          'SELECT 1 FROM taux_journalier WHERE utilisateur_id = $1 LIMIT 1',
          [id],
        );
        if (taux.rowCount) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ erreur: 'Utilisateur avec des taux : il reste ressource' });
        }
        // Seule une ressource a une situation (SPEC §3, D-495 point 4).
        const situation = await client.query(
          'SELECT 1 FROM situation WHERE utilisateur_id = $1 LIMIT 1',
          [id],
        );
        if (situation.rowCount) {
          await client.query('ROLLBACK');
          return reply
            .code(409)
            .send({ erreur: 'Utilisateur avec une situation : il reste ressource' });
        }
      }
      const perdAdmin = avant.role === 'administrateur' && avant.actif && (desactive || roleChange);
      if (perdAdmin && (admins.rowCount ?? 0) <= 1) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ erreur: 'Il doit rester un administrateur actif' });
      }
      let row = avant;
      if (keys.length) {
        const res = await client.query<UtilisateurRow>(
          `UPDATE utilisateur SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(', ')}
            WHERE id = $1 RETURNING ${USER_COLUMNS}`,
          [id, ...keys.map((k) => values[k])],
        );
        row = res.rows[0]!;
      }
      // SEC-149 (D-435) : le rôle quitte contrôleur de gestion : périmètre et case effacés.
      if (roleChange && avant.role === 'controleur_gestion') {
        await client.query('DELETE FROM controleur_perimetre WHERE utilisateur_id = $1', [id]);
        await client.query('DELETE FROM controleur_reglage WHERE utilisateur_id = $1', [id]);
      }
      if (mot_de_passe !== undefined || roleChange || desactive) {
        const supprimees = await client.query<{ jeton_hash: string }>(
          'DELETE FROM session WHERE utilisateur_id = $1 RETURNING jeton_hash',
          [id],
        );
        for (const s of supprimees.rows) sessionsOrigine.delete(s.jeton_hash);
      }
      await client.query('COMMIT');
      // D-421 (point 35) : réactivation, capacité ou calendrier modifiés : rattrapage des assignations de la ressource
      const reactive = champs.actif === true && !avant.actif;
      const capaciteChange =
        champs.capacite !== undefined && Number(champs.capacite) !== Number(avant.capacite);
      const calendrierChange =
        champs.calendrier_id !== undefined && champs.calendrier_id !== avant.calendrier_id;
      // SEC-134 : la connexion est rendue avant le rattrapage (qui en prend d'autres)
      client.release();
      libere = true;
      if (reactive || capaciteChange || calendrierChange) {
        await rattraperApres(
          pool,
          (aujourdhui ?? (() => jourParDefaut()))(),
          { ressources: [id] },
          request.log,
        );
      }
      if (mot_de_passe !== undefined) {
        // Réinitialisation (SEC-91, D-407) : auteur, compte visé, IP ; jamais la valeur.
        request.log.info(
          {
            evenement: 'changement_mot_de_passe',
            auteur: request.user?.id,
            cible: id,
            ip: request.ip,
            resultat: 'reinitialisation',
          },
          'changement de mot de passe',
        );
      }
      return toPublicUser(row);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      if (isDuplicate(err)) return reply.code(409).send({ erreur: messageDoublon(err) });
      if (estReference(err)) return reply.code(422).send({ erreur: messageReference(err) });
      throw err;
    } finally {
      if (!libere) client.release();
    }
  });

  // Suppression logique (D-326) : administrateur seul ; refus dans l'ordre 404, soi-même, dernier administrateur, blocage.
  app.delete<{ Params: { id: string } }>('/api/utilisateurs/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null) return reply.code(404).send({ erreur: 'Utilisateur introuvable' });
    const r = await supprimerUtilisateur(pool, request.user!.id, id);
    if ('statut' in r) {
      for (const jeton of r.jetons) sessionsOrigine.delete(jeton);
      return reply.code(204).send();
    }
    switch (r.refus) {
      case 'introuvable':
        return reply.code(404).send({ erreur: 'Utilisateur introuvable' });
      case 'soi_meme':
        return reply
          .code(422)
          .send({ erreur: 'Un administrateur ne peut pas se supprimer', code: 'soi_meme' });
      case 'dernier_administrateur':
        return reply.code(422).send({
          erreur: 'Il doit rester un administrateur actif',
          code: 'dernier_administrateur',
        });
      case 'utilisateur_bloque':
        return reply.code(422).send({
          erreur: 'Utilisateur lié à des données en cours',
          code: 'utilisateur_bloque',
          motifs: r.motifs,
        });
    }
  });

  // Périmètre d'un contrôleur de gestion (D-433, SPEC §2 « Rôle contrôleur de gestion, API », point 2) : administrateur
  // seul. Ordre : 401, 403, 404, 400, 422. Le PUT remplace le tout dans une transaction, utilisateur verrouillé.
  const perimetreBody = z.strictObject({
    projets: z.array(idCorps).max(1000),
    peut_enregistrer_arretes: z.boolean(),
  });
  const PAS_CONTROLEUR = { erreur: 'Pas un contrôleur de gestion' };
  const lireCible = async (db: Db, id: number, verrou: boolean) => {
    const { rows } = await db.query<{ role: string }>(
      `SELECT role FROM utilisateur WHERE id = $1 AND ${NON_SUPPRIME}${verrou ? ' FOR SHARE' : ''}`,
      [id],
    );
    return rows[0] ?? null;
  };

  app.get<{ Params: { id: string } }>(
    '/api/utilisateurs/:id/perimetre',
    opts,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      const cible = id === null ? null : await lireCible(pool, id, false);
      if (id === null || !cible) return reply.code(404).send({ erreur: 'Utilisateur introuvable' });
      if (cible.role !== 'controleur_gestion') return reply.code(422).send(PAS_CONTROLEUR);
      return lirePerimetre(pool, id);
    },
  );

  // Mon périmètre (D-434, SPEC §2 « Rôle contrôleur de gestion, écrans », point 5) : toute session ; projets couverts
  // (racines et descendants, hors modèles), croissants ; autre rôle que contrôleur : liste vide, case fausse.
  app.get('/api/mon-perimetre', { preHandler: requireUser }, async (request) => {
    const user = request.user!;
    if (user.role !== 'controleur_gestion') return { projets: [], peut_enregistrer_arretes: false };
    const ids = [...(await idsPerimetre(pool, user.id))].sort((a, b) => a - b);
    return { projets: ids, peut_enregistrer_arretes: await peutEnregistrerArretes(pool, user.id) };
  });

  app.put<{ Params: { id: string } }>(
    '/api/utilisateurs/:id/perimetre',
    opts,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null || !(await lireCible(pool, id, false))) {
        return reply.code(404).send({ erreur: 'Utilisateur introuvable' });
      }
      const body = perimetreBody.safeParse(request.body);
      if (!body.success) return reply.code(400).send({ erreur: 'Données invalides' });
      const r = await transaction(pool, async (db) => {
        const cible = await lireCible(db, id, true);
        if (!cible) return 'introuvable' as const;
        if (cible.role !== 'controleur_gestion') return 'pas_controleur' as const;
        const ecrit = await ecrirePerimetre(db, id, body.data);
        if (ecrit === 'projet_inconnu') throw new RefusPerimetre();
        return ecrit;
      }).catch((err: unknown) => {
        if (err instanceof RefusPerimetre) return 'projet_inconnu' as const;
        throw err;
      });
      if (r === 'introuvable') return reply.code(404).send({ erreur: 'Utilisateur introuvable' });
      if (r === 'pas_controleur') return reply.code(422).send(PAS_CONTROLEUR);
      if (r === 'projet_inconnu') return reply.code(422).send({ erreur: 'Projet inconnu' });
      return r;
    },
  );
}

/** Projet inconnu dans un PUT de périmètre : annule la transaction (rien n'est écrit). */
class RefusPerimetre extends Error {}

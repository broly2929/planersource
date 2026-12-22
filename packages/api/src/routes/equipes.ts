import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { estDoublon, estReference, type Db } from '../db/erreurs.js';
import { transaction } from '../db/transaction.js';
import { NON_SUPPRIME } from '../db/utilisateurs.js';
import { enregistrer } from '../planning/historique.js';
import { detacherSituations } from '../planning/situations.js';
import { identifiant } from '../planning/identifiant.js';
import type { AppDeps } from '../app.js';
import { requireAdmin, requireUser } from './acces.js';

/** Équipes (lot 6a, D-147 (2), (3)) : non historisées, jamais affectées ni assignées. */
const corps = z.strictObject({ nom: z.string().trim().min(1).max(100) });

interface EquipeRow {
  id: number;
  nom: string;
}

export function equipesRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  const lecture = { preHandler: requireUser };
  const ecriture = { preHandler: requireAdmin };
  const invalide = { erreur: 'Données invalides' };
  const introuvable = { erreur: 'Équipe introuvable' };
  const doublon = { erreur: 'Équipe déjà existante' };

  app.get('/api/equipes', lecture, async () => {
    const { rows } = await pool.query<EquipeRow>(
      'SELECT id, nom FROM equipe ORDER BY lower(nom), nom, id',
    );
    return rows;
  });

  app.post('/api/equipes', ecriture, async (request, reply) => {
    const body = corps.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    try {
      const { rows } = await pool.query<EquipeRow>(
        'INSERT INTO equipe (nom) VALUES ($1) RETURNING id, nom',
        [body.data.nom],
      );
      return reply.code(201).send(rows[0]);
    } catch (err) {
      if (estDoublon(err)) return reply.code(409).send(doublon);
      throw err;
    }
  });

  app.patch<{ Params: { id: string } }>('/api/equipes/:id', ecriture, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null) return reply.code(404).send(introuvable);
    const existe = await pool.query('SELECT 1 FROM equipe WHERE id = $1', [id]);
    if (!existe.rowCount) return reply.code(404).send(introuvable);
    const body = corps.safeParse(request.body);
    if (!body.success) return reply.code(400).send(invalide);
    try {
      const { rows } = await pool.query<EquipeRow>(
        'UPDATE equipe SET nom = $2 WHERE id = $1 RETURNING id, nom',
        [id, body.data.nom],
      );
      return rows[0] ?? reply.code(404).send(introuvable);
    } catch (err) {
      if (estDoublon(err)) return reply.code(409).send(doublon);
      throw err;
    }
  });

  app.delete<{ Params: { id: string } }>('/api/equipes/:id', ecriture, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null) return reply.code(404).send(introuvable);
    try {
      const resultat = await transaction(pool, (db) => supprimerEquipe(db, request.user!.id, id));
      if (resultat === 'introuvable') return reply.code(404).send(introuvable);
      if (resultat === 'utilisee') {
        return reply.code(409).send({ erreur: 'Équipe utilisée : suppression refusée' });
      }
      if (resultat === 'situation') {
        return reply.code(409).send({ erreur: 'Équipe utilisée dans une situation' });
      }
      return reply.code(204).send();
    } catch (err) {
      if (estReference(err)) {
        // Membres non supprimés d'abord (refus existant), puis taux d'équipe (§12.6 point 7) ; rien n'est écrit.
        const membres = await pool.query(
          `SELECT 1 FROM utilisateur WHERE equipe_id = $1 AND ${NON_SUPPRIME}`,
          [id],
        );
        if (!membres.rowCount) {
          return reply.code(409).send({ erreur: 'Équipe avec des taux' });
        }
        return reply.code(409).send({ erreur: 'Équipe utilisée : suppression refusée' });
      }
      throw err;
    }
  });
}

/**
 * Suppression d'une équipe (D-327 (2a)), dans une transaction : refusée tant qu'un membre n'est pas supprimé ;
 * sinon les membres supprimés sont détachés (`equipe_id` NULL, une entrée d'historique chacun) puis l'équipe est
 * supprimée. Une clé étrangère (taux d'équipe) refuse la suppression : l'appelant annule tout.
 */
async function supprimerEquipe(
  db: Db,
  par: number,
  id: number,
): Promise<'ok' | 'introuvable' | 'utilisee' | 'situation'> {
  const existe = await db.query('SELECT 1 FROM equipe WHERE id = $1 FOR UPDATE', [id]);
  if (!existe.rowCount) return 'introuvable';
  const membres = await db.query<{ id: number; nom: string; role: string; supprime: boolean }>(
    `SELECT id, nom, role, supprime_le IS NOT NULL AS supprime FROM utilisateur
      WHERE equipe_id = $1 ORDER BY id FOR UPDATE`,
    [id],
  );
  if (membres.rows.some((m) => !m.supprime)) return 'utilisee';
  // D-495 : le refus « avec des taux » passe d'abord, il vient de la clé étrangère à la suppression
  const taux = await db.query('SELECT 1 FROM taux_equipe WHERE equipe_id = $1 LIMIT 1', [id]);
  if (!taux.rowCount && !(await detacherSituations(db, par, id))) return 'situation';
  for (const m of membres.rows) {
    await db.query('UPDATE utilisateur SET equipe_id = NULL WHERE id = $1', [m.id]);
    const avant = { id: m.id, nom: m.nom, role: m.role, equipe_id: id };
    const apres = { ...avant, equipe_id: null };
    await enregistrer(db, { utilisateurId: par, entite: 'utilisateur', avant, apres });
  }
  await db.query('DELETE FROM equipe WHERE id = $1', [id]);
  return 'ok';
}

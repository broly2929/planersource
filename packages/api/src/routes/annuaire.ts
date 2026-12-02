import type { FastifyInstance } from 'fastify';
import type { AppDeps } from '../app.js';
import type { Role } from '../auth/user.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { requireUser } from './acces.js';

interface EntreeAnnuaire {
  id: number;
  nom: string;
  role: Role;
  est_ressource: boolean;
  actif: boolean;
  supprime?: boolean;
}

export function annuaireRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  // Annuaire (D-035) : tout utilisateur connecté, aucune donnée autre que les cinq champs. Les utilisateurs supprimés
  // (D-326) en sont absents ; `?supprimes=inclus` les ajoute (`supprime` vrai, `actif` faux, nom libellé « (supprimé) »)
  // pour résoudre des noms, jamais pour proposer un choix.
  app.get<{ Querystring: { supprimes?: string } }>(
    '/api/annuaire',
    { preHandler: requireUser },
    async (request) => {
      if (request.query.supprimes === 'inclus') {
        const { rows } = await pool.query<EntreeAnnuaire>(
          `SELECT u.id, ${nomAffiche('u')} AS nom, u.role, u.est_ressource, u.actif,
                  u.supprime_le IS NOT NULL AS supprime
             FROM utilisateur u ORDER BY u.nom, u.id`,
        );
        return rows;
      }
      const { rows } = await pool.query<EntreeAnnuaire>(
        'SELECT id, nom, role, est_ressource, actif FROM utilisateur WHERE supprime_le IS NULL ORDER BY nom, id',
      );
      return rows;
    },
  );
}

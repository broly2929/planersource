import type { FastifyInstance, FastifyReply } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { definitionValide, type Definition } from '../charge/sur-mesure.js';
import type { Db } from '../db/erreurs.js';
import { transaction } from '../db/transaction.js';
import { identifiant } from '../planning/identifiant.js';
import { requireLecteurProjets } from './acces.js';
import {
  estDoublon,
  INVALIDE,
  NOM_EXISTANT,
  nomDeVue,
  PLAFOND,
  PLAFOND_MODELES,
} from './modeles-vue.js';

const INTROUVABLE = { erreur: 'Vue introuvable' };

const definition = z.unknown().transform((x, contexte): Definition => {
  const d = definitionValide(x);
  if (d) return d;
  contexte.addIssue({ code: 'custom', message: 'définition invalide' });
  return z.NEVER;
});
const corpsCreation = z.strictObject({ nom: nomDeVue, definition });
const corpsRenommer = z.strictObject({ nom: nomDeVue });
const corpsDefinition = z.strictObject({ definition });

interface Vue {
  id: number;
  nom: string;
  definition: Definition;
  cree_le: Date;
  modifie_le: Date;
}
const COLONNES_SQL = 'id, nom, definition, cree_le, modifie_le';

const nomPris = async (db: Db, compte: number, nom: string, sauf: number): Promise<boolean> =>
  (
    await db.query(
      'SELECT 1 FROM vue_sur_mesure WHERE compte = $1 AND lower(nom) = lower($2) AND id <> $3',
      [compte, nom, sauf],
    )
  ).rows.length > 0;

/**
 * `/api/vues-sur-mesure` (SPEC §12.8 point 9, D-508) : vues de l'onglet « Sur mesure », propres à chaque compte. Mêmes
 * règles et même ordre des refus que `/api/modeles-vue` : 401, 403, 400, 404, 422. Aucune entrée d'historique.
 */
export function vuesSurMesureRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  const opts = { preHandler: requireLecteurProjets };
  const surDoublon = (err: unknown, reply: FastifyReply) => {
    if (estDoublon(err)) return reply.code(422).send(NOM_EXISTANT);
    throw err;
  };

  app.get('/api/vues-sur-mesure', opts, async (request) => {
    const { rows } = await pool.query<Vue>(
      `SELECT ${COLONNES_SQL} FROM vue_sur_mesure WHERE compte = $1 ORDER BY lower(nom), id`,
      [request.user!.id],
    );
    return rows;
  });

  app.post('/api/vues-sur-mesure', opts, async (request, reply) => {
    const body = corpsCreation.safeParse(request.body);
    if (!body.success) return reply.code(400).send(INVALIDE);
    const compte = request.user!.id;
    const { nom, definition: d } = body.data;
    try {
      const r = await transaction(pool, async (db) => {
        // Verrou du compte : sérialise ses écritures (plafond) et la suppression de l'utilisateur.
        const verrou = await db.query(
          'SELECT id FROM utilisateur WHERE id = $1 AND supprime_le IS NULL FOR UPDATE',
          [compte],
        );
        if (verrou.rows.length === 0) return 'compte' as const;
        if (await nomPris(db, compte, nom, 0)) return 'nom_existant' as const;
        const { rows: compteurs } = await db.query<{ n: number }>(
          'SELECT count(*)::int AS n FROM vue_sur_mesure WHERE compte = $1',
          [compte],
        );
        if (compteurs[0]!.n >= PLAFOND_MODELES) return 'plafond_atteint' as const;
        const { rows } = await db.query<Vue>(
          `INSERT INTO vue_sur_mesure (compte, nom, definition) VALUES ($1, $2, $3) RETURNING ${COLONNES_SQL}`,
          [compte, nom, JSON.stringify(d)],
        );
        return rows[0]!;
      });
      if (r === 'compte') return reply.code(401).send({ erreur: 'Non authentifié' });
      if (r === 'nom_existant') return reply.code(422).send(NOM_EXISTANT);
      if (r === 'plafond_atteint') return reply.code(422).send(PLAFOND);
      return reply.code(201).send(r);
    } catch (err) {
      return surDoublon(err, reply);
    }
  });

  app.patch<{ Params: { id: string } }>(
    '/api/vues-sur-mesure/:id',
    opts,
    async (request, reply) => {
      const renommer = corpsRenommer.safeParse(request.body);
      const remplacer = corpsDefinition.safeParse(request.body);
      if (!renommer.success && !remplacer.success) return reply.code(400).send(INVALIDE);
      const id = identifiant(request.params.id);
      if (id === null) return reply.code(404).send(INTROUVABLE);
      const compte = request.user!.id;
      const nom = renommer.success ? renommer.data.nom : null;
      const d = remplacer.success ? JSON.stringify(remplacer.data.definition) : null;
      try {
        const r = await transaction(pool, async (db) => {
          const cible = await db.query(
            'SELECT 1 FROM vue_sur_mesure WHERE id = $1 AND compte = $2 FOR UPDATE',
            [id, compte],
          );
          if (cible.rows.length === 0) return 'introuvable' as const;
          if (nom !== null && (await nomPris(db, compte, nom, id))) return 'nom_existant' as const;
          const { rows } = await db.query<Vue>(
            `UPDATE vue_sur_mesure
              SET nom = coalesce($1, nom), definition = coalesce($2::jsonb, definition), modifie_le = now()
            WHERE id = $3 RETURNING ${COLONNES_SQL}`,
            [nom, d, id],
          );
          return rows[0]!;
        });
        if (r === 'introuvable') return reply.code(404).send(INTROUVABLE);
        if (r === 'nom_existant') return reply.code(422).send(NOM_EXISTANT);
        return r;
      } catch (err) {
        return surDoublon(err, reply);
      }
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/api/vues-sur-mesure/:id',
    opts,
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null) return reply.code(404).send(INTROUVABLE);
      const { rowCount } = await pool.query(
        'DELETE FROM vue_sur_mesure WHERE id = $1 AND compte = $2',
        [id, request.user!.id],
      );
      return rowCount === 0 ? reply.code(404).send(INTROUVABLE) : reply.code(204).send();
    },
  );
}

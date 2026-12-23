import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { CATALOGUE } from '../charge/tableau.js';
import { transaction } from '../db/transaction.js';
import { identifiant, idCorps } from '../planning/identifiant.js';
import { requireLecteurProjets } from './acces.js';

export const INVALIDE = { erreur: 'Données invalides' };
const INTROUVABLE = { erreur: 'Modèle de vue introuvable' };
export const NOM_EXISTANT = { erreur: 'Nom déjà utilisé', code: 'nom_existant' };
export const PLAFOND = { erreur: 'Plafond de modèles atteint', code: 'plafond_atteint' };

/** Plafond de modèles par compte (SPEC §12.7 point 20). */
export const PLAFOND_MODELES = 50;
const IDENTIFIANTS = new Set(CATALOGUE.map((c) => c.id));

/** Nom : 1 à 80 caractères après retrait des espaces de bord (gardé sans eux), sans NUL (point 19). */
export const nomDeVue = z
  .string()
  .transform((s) => s.trim())
  .refine((s) => {
    const n = Array.from(s).length;
    return n >= 1 && n <= 80 && !s.includes('\u0000');
  });

/** Contenu d'un modèle (point 19) : tout identifiant du catalogue, sans doublon, liste éventuellement vide. */
const contenu = {
  affichage: z.enum(['charge', 'cout', 'realise-reste']),
  regroupement: z.enum(['ressource', 'projet', 'equipe']),
  colonnes: z
    .array(z.string())
    .refine((l) => l.every((c) => IDENTIFIANTS.has(c)) && new Set(l).size === l.length),
  equipe: z.union([idCorps, z.literal('aucune')]).nullish(),
  // Période gardée (point 48, D-416) : `exercice`, ou absente ou null (aucune période, comportement actuel).
  periode: z.literal('exercice').nullish(),
};
const corpsCreation = z.strictObject({ nom: nomDeVue, ...contenu });
const corpsRenommer = z.strictObject({ nom: nomDeVue });
const corpsContenu = z.strictObject(contenu);

interface LigneModele {
  id: number;
  nom: string;
  affichage: string;
  regroupement: string;
  colonnes: string[];
  equipe: string | null;
  periode: 'exercice' | null;
  cree_le: Date;
  modifie_le: Date;
}

const COLONNES_SQL =
  'id, nom, affichage, regroupement, colonnes, equipe, periode, cree_le, modifie_le';

/** Objet modèle de l'API (points 21 et 48) : `equipe` nombre, `'aucune'` ou null ; `periode` `'exercice'` ou null. */
function objet(l: LigneModele) {
  return {
    id: l.id,
    nom: l.nom,
    affichage: l.affichage,
    regroupement: l.regroupement,
    colonnes: l.colonnes,
    equipe: l.equipe === null || l.equipe === 'aucune' ? l.equipe : Number(l.equipe),
    periode: l.periode,
    cree_le: l.cree_le,
    modifie_le: l.modifie_le,
  };
}

const texteEquipe = (e: number | 'aucune' | null | undefined): string | null =>
  e === undefined || e === null ? null : String(e);

export const estDoublon = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';

/**
 * `/api/modeles-vue` (SPEC §12.7 points 18 à 21, D-354) : modèles de vue du Pilotage, propres à chaque compte.
 * Aucune donnée de charge ni de coût n'est lue, aucune écriture d'historique. Ordre des refus : 401, 403 (tout
 * rôle qui ne lit pas de projets, D-432), 400, 404, 422.
 */
export function modelesVueRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  const opts = { preHandler: requireLecteurProjets };

  app.get('/api/modeles-vue', opts, async (request) => {
    const { rows } = await pool.query<LigneModele>(
      `SELECT ${COLONNES_SQL} FROM modele_vue WHERE compte = $1 ORDER BY lower(nom), id`,
      [request.user!.id],
    );
    return rows.map(objet);
  });

  app.post('/api/modeles-vue', opts, async (request, reply) => {
    const body = corpsCreation.safeParse(request.body);
    if (!body.success) return reply.code(400).send(INVALIDE);
    const compte = request.user!.id;
    const c = body.data;
    try {
      const r = await transaction(pool, async (db) => {
        // Verrou du compte : sérialise les écritures du compte (plafond) et la suppression de l'utilisateur.
        const verrou = await db.query(
          'SELECT id FROM utilisateur WHERE id = $1 AND supprime_le IS NULL FOR UPDATE',
          [compte],
        );
        if (verrou.rows.length === 0) return 'compte' as const;
        const existant = await db.query(
          'SELECT 1 FROM modele_vue WHERE compte = $1 AND lower(nom) = lower($2)',
          [compte, c.nom],
        );
        if (existant.rows.length > 0) return 'nom_existant' as const;
        const n = await db.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM modele_vue WHERE compte = $1',
          [compte],
        );
        if (Number(n.rows[0]!.n) >= PLAFOND_MODELES) return 'plafond_atteint' as const;
        const { rows } = await db.query<LigneModele>(
          `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes, equipe, periode)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING ${COLONNES_SQL}`,
          [
            compte,
            c.nom,
            c.affichage,
            c.regroupement,
            c.colonnes,
            texteEquipe(c.equipe),
            c.periode ?? null,
          ],
        );
        return rows[0]!;
      });
      if (r === 'compte') return reply.code(401).send({ erreur: 'Non authentifié' });
      if (r === 'nom_existant') return reply.code(422).send(NOM_EXISTANT);
      if (r === 'plafond_atteint') return reply.code(422).send(PLAFOND);
      return reply.code(201).send(objet(r));
    } catch (err) {
      if (estDoublon(err)) return reply.code(422).send(NOM_EXISTANT);
      throw err;
    }
  });

  app.patch<{ Params: { id: string } }>('/api/modeles-vue/:id', opts, async (request, reply) => {
    const renommer = corpsRenommer.safeParse(request.body);
    const remplacer = renommer.success ? null : corpsContenu.safeParse(request.body);
    if (!renommer.success && !remplacer?.success) return reply.code(400).send(INVALIDE);
    const id = identifiant(request.params.id);
    if (id === null) return reply.code(404).send(INTROUVABLE);
    const compte = request.user!.id;
    try {
      const r = await transaction(pool, async (db) => {
        const cible = await db.query(
          'SELECT id FROM modele_vue WHERE id = $1 AND compte = $2 FOR UPDATE',
          [id, compte],
        );
        if (cible.rows.length === 0) return 'introuvable' as const;
        if (renommer.success) {
          const autre = await db.query(
            'SELECT 1 FROM modele_vue WHERE compte = $1 AND lower(nom) = lower($2) AND id <> $3',
            [compte, renommer.data.nom, id],
          );
          if (autre.rows.length > 0) return 'nom_existant' as const;
          const { rows } = await db.query<LigneModele>(
            `UPDATE modele_vue SET nom = $1, modifie_le = now() WHERE id = $2 RETURNING ${COLONNES_SQL}`,
            [renommer.data.nom, id],
          );
          return rows[0]!;
        }
        const c = remplacer!.data!;
        const { rows } = await db.query<LigneModele>(
          `UPDATE modele_vue
              SET affichage = $1, regroupement = $2, colonnes = $3, equipe = $4, periode = $5,
                  modifie_le = now()
            WHERE id = $6 RETURNING ${COLONNES_SQL}`,
          [c.affichage, c.regroupement, c.colonnes, texteEquipe(c.equipe), c.periode ?? null, id],
        );
        return rows[0]!;
      });
      if (r === 'introuvable') return reply.code(404).send(INTROUVABLE);
      if (r === 'nom_existant') return reply.code(422).send(NOM_EXISTANT);
      return objet(r);
    } catch (err) {
      if (estDoublon(err)) return reply.code(422).send(NOM_EXISTANT);
      throw err;
    }
  });

  app.delete<{ Params: { id: string } }>('/api/modeles-vue/:id', opts, async (request, reply) => {
    const id = identifiant(request.params.id);
    if (id === null) return reply.code(404).send(INTROUVABLE);
    const { rowCount } = await pool.query('DELETE FROM modele_vue WHERE id = $1 AND compte = $2', [
      id,
      request.user!.id,
    ]);
    if (rowCount === 0) return reply.code(404).send(INTROUVABLE);
    return reply.code(204).send();
  });
}

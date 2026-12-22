import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { estDoublon } from '../db/erreurs.js';
import { transaction } from '../db/transaction.js';
import { calculerEcarts } from '../ecarts/calcul.js';
import {
  enregistrerVersion,
  lireCalendrierDefaut,
  lireCoteActuel,
  lireCoteReference,
  lireVersion,
  listerVersions,
  supprimerVersion,
  type Version,
} from '../ecarts/donnees.js';
import { textesRequete } from '../langue/serveur.js';
import { exporterEcarts } from '../ecarts/export.js';
import { identifiant } from '../planning/identifiant.js';
import { accesProjet, type Acteur } from '../planning/projets.js';
import { requireAdmin, requireLecteurProjets } from './acces.js';
import { enteteFichier } from '../export/nom-fichier.js';

const INTERDIT = { erreur: 'Interdit' };
const INTROUVABLE = { erreur: 'Projet introuvable' };
const REFERENCE_INTROUVABLE = { erreur: 'Référence introuvable' };
const INVALIDE = { erreur: 'Données invalides' };

// Nom (D-325, point 2) : obligatoire après retrait des espaces de bord, 100 caractères au plus ; aucune autre clé.
const corpsVersion = z.strictObject({ nom: z.string().trim().min(1).max(100) });

/** Paramètre entier d'une requête : null si absent ou non entier (400) ; hors plage : -1 (404). */
function parametreId(brut: unknown): number | null {
  if (typeof brut !== 'string' || !/^\d+$/.test(brut)) return null;
  return identifiant(brut) ?? -1;
}

type Requete = { Querystring: { projet?: unknown; reference?: unknown } };

/**
 * Planning de référence et écarts (D-325, SPEC §7 « Planning de référence et écarts », point 3) : versions d'un projet
 * (enregistrement, liste, suppression), écart et export CSV. Droits appliqués ici, une seule fois par route.
 */
export function referencesRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  app.post<{ Params: { id: string } }>(
    '/api/projets/:id/references',
    { preHandler: requireLecteurProjets },
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null) return reply.code(404).send(INTROUVABLE);
      const acces = await accesProjet(pool, request.user!, id);
      if (!acces) return reply.code(404).send(INTROUVABLE);
      if (!acces.peutEcrire) return reply.code(403).send(INTERDIT);
      const body = corpsVersion.safeParse(request.body);
      if (!body.success) return reply.code(400).send(INVALIDE);
      if (acces.projet.est_modele) {
        return reply.code(422).send({ erreur: 'Projet modèle', code: 'modele' });
      }
      try {
        const v = await transaction(pool, (db) =>
          enregistrerVersion(db, id, body.data.nom, request.user!.id),
        );
        return reply.code(201).send(v);
      } catch (err) {
        if (estDoublon(err)) {
          return reply.code(422).send({ erreur: 'Nom déjà utilisé', code: 'nom_existant' });
        }
        throw err;
      }
    },
  );

  app.get<{ Params: { id: string } }>(
    '/api/projets/:id/references',
    { preHandler: requireLecteurProjets },
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null) return reply.code(404).send(INTROUVABLE);
      if (!(await accesProjet(pool, request.user!, id))) {
        return reply.code(404).send(INTROUVABLE);
      }
      return listerVersions(pool, id);
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/api/references/:id',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null || !(await supprimerVersion(pool, id))) {
        return reply.code(404).send(REFERENCE_INTROUVABLE);
      }
      return reply.code(204).send();
    },
  );

  /**
   * Écart d'une version (point 4) : droits du plan de charge (401, 403 pour tout rôle qui ne lit pas de projets, D-432), puis 400, puis 404 (projet
   * inconnu, illisible ou modèle ; version inconnue ou d'un autre projet). Lecture en un seul instantané.
   */
  async function lireEcarts(request: {
    user: Acteur;
    query: Requete['Querystring'];
  }): Promise<
    | { statut: 400 | 404; corps: { erreur: string } }
    | { version: Version; code: string; ecarts: ReturnType<typeof calculerEcarts> }
  > {
    const projetId = parametreId(request.query.projet);
    const referenceId = parametreId(request.query.reference);
    if (projetId === null || referenceId === null) return { statut: 400, corps: INVALIDE };
    const acces = projetId < 0 ? null : await accesProjet(pool, request.user, projetId);
    if (!acces || acces.projet.est_modele) return { statut: 404, corps: INTROUVABLE };
    const version = referenceId < 0 ? null : await lireVersion(pool, projetId, referenceId);
    if (!version) return { statut: 404, corps: REFERENCE_INTROUVABLE };
    const ecarts = await transaction(pool, async (db) => {
      await db.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY');
      const [reference, actuel, calendrier] = [
        await lireCoteReference(db, version.id),
        await lireCoteActuel(db, projetId),
        await lireCalendrierDefaut(db),
      ];
      return calculerEcarts({ reference, actuel, calendrier });
    });
    return { version, code: acces.projet.code, ecarts };
  }

  app.get<Requete>('/api/ecarts', { preHandler: requireLecteurProjets }, async (request, reply) => {
    const r = await lireEcarts({ user: request.user!, query: request.query });
    if ('statut' in r) return reply.code(r.statut).send(r.corps);
    return { reference: r.version, projets: r.ecarts.projets };
  });

  app.get<Requete>(
    '/api/ecarts/export',
    { preHandler: requireLecteurProjets },
    async (request, reply) => {
      const r = await lireEcarts({ user: request.user!, query: request.query });
      if ('statut' in r) return reply.code(r.statut).send(r.corps);
      const textes = textesRequete(request.user!, await app.parametres.lire());
      // Le code du projet est un nom de fichier : assaini, forme étendue en plus (SEC-11, D-407).
      const nom = `ecarts-${r.code}-${r.version.cree_le.slice(0, 10)}.csv`;
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', enteteFichier(nom))
        .send(exporterEcarts(r.ecarts, textes));
    },
  );
}

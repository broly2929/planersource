import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Role } from '../auth/user.js';
import type { Db } from '../db/erreurs.js';
import { projetsVisibles, type Acteur } from '../planning/projets.js';
import { idsPerimetre } from '../planning/perimetre.js';

/*
 * Visibilité des montants (D-395, SPEC §2 « Matrice des droits (D-395) ») : coûts, taux en euros, charge vendue, marge,
 * écart à terminaison. Une seule fonction décide, `voitMontants` ; les autres fonctions de ce module l'appellent.
 * Garde-fou : `packages/api/test/garde-fou-montants.test.ts` (GFM-1).
 */

/**
 * Vrai si l'utilisateur voit les montants d'un projet sur lequel son droit d'écriture est `peutEcrire` (`voit_finances`
 * de D-265 (3)). Administrateur : oui (il écrit partout). Chef de projet : seulement dans sa portée d'écriture (projets
 * dont il est chef ou dont un ancêtre a pour chef). Leader métier : jamais. Rôle ressource : jamais. Contrôleur de
 * gestion (D-433) : sur les projets de son périmètre (`dansPerimetre`), sans condition d'écriture.
 */
export function voitMontants(
  acteur: { role: Role },
  peutEcrire: boolean,
  dansPerimetre = false,
): boolean {
  // D-433 point 5 : le contrôleur de gestion voit les montants des projets de son périmètre, sans écrire.
  if (acteur.role === 'controleur_gestion') return dansPerimetre;
  return peutEcrire && (acteur.role === 'administrateur' || acteur.role === 'chef_de_projet');
}

/**
 * Vrai si le rôle de l'utilisateur peut voir des montants sur au moins un projet (portée d'écriture supposée) :
 * porte des routes réservées aux montants (coûts, taux, arrêtés), 403 sinon (leader métier, rôle ressource).
 */
export function roleVoitMontants(acteur: { role: Role }): boolean {
  return voitMontants(acteur, true, true);
}

/** `preHandler` des routes réservées aux montants : 401 sans session, 403 si `roleVoitMontants` est faux. */
export async function requireMontants(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!request.user) return reply.code(401).send({ erreur: 'Non authentifié' });
  if (!voitMontants(request.user, true, true)) return reply.code(403).send({ erreur: 'Interdit' });
}

/**
 * Identifiants des projets ordinaires dont l'utilisateur voit les montants : une seule lecture des projets visibles
 * (pas de requête par projet).
 */
export async function projetsAMontants(db: Db, acteur: Acteur): Promise<Set<number>> {
  const visibles = await projetsVisibles(db, acteur);
  const perimetre =
    acteur.role === 'controleur_gestion' ? await idsPerimetre(db, acteur.id) : new Set<number>();
  return new Set(
    visibles
      .filter((p) => voitMontants(acteur, p.peut_ecrire, perimetre.has(p.id)))
      .map((p) => p.id),
  );
}

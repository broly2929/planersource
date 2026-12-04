import type { FastifyInstance } from 'fastify';
import { entreesDepuisArrete } from '../charge/arrete-entrees.js';
import { lireArrete } from '../arretes/lecture.js';
import { lireChargeFine } from '../charge/donnees.js';
import { identifiant } from '../planning/identifiant.js';
import { enInstantane } from '../db/transaction.js';
import { etendreChargeFine, lireCoutsFins } from '../charge/lecture-mesures.js';
import { colonnesExportValides, construireTableau, lignesExport } from '../charge/tableau.js';
import { produireCsv } from '../export/csv.js';
import type { FiltreEquipe } from '../planning/plan-de-charge.js';
import type { AppDeps } from '../app.js';
import { roleVoitFinances } from '../auth/user.js';
import { requireUser } from './acces.js';

const DEBUT = /^(\d{4})-(0[1-9]|1[0-2])$/;

/** Paramètre `equipe` : absent = toutes, « aucune », un entier ; sinon null (400). */
export function lireFiltreEquipe(equipe: unknown): FiltreEquipe | null {
  if (equipe === undefined) return { genre: 'toutes' };
  if (equipe === 'aucune') return { genre: 'aucune' };
  if (typeof equipe === 'string' && /^\d{1,15}$/.test(equipe)) {
    return { genre: 'equipe', id: Number(equipe) };
  }
  return null;
}

/** Mêmes droits, refus et ordre des refus pour la lecture et l'export (plan de charge et coûts). */
export function lireParametresPlan(
  role: string,
  query: { debut?: unknown; equipe?: unknown },
): { debut: string; filtre: FiltreEquipe } | { statut: 400 | 403; erreur: string } {
  if (role === 'ressource') return { statut: 403, erreur: 'Interdit' };
  const { debut, equipe } = query;
  const m = typeof debut === 'string' ? DEBUT.exec(debut) : null;
  const annee = m ? Number(m[1]) : 0;
  const filtre = lireFiltreEquipe(equipe);
  if (!m || annee < 2000 || annee > 2099 || filtre === null) {
    return { statut: 400, erreur: 'Données invalides' };
  }
  return { debut: debut as string, filtre };
}

type Requete = { Querystring: { debut?: unknown; equipe?: unknown } };

/**
 * Données fines de charge (D-317), coûts fins (D-337) et export du tableau de Pilotage (D-339) : lecture
 * seule. Les anciennes routes `/api/plan-de-charge*` et `/api/couts*` sont retirées (D-345, §12.7 point 5).
 */
export function planDeChargeRoutes(app: FastifyInstance, { pool, aujourdhui }: AppDeps): void {
  const jourDuServeur = aujourdhui ?? (() => new Date().toISOString().slice(0, 10));

  app.get<Requete & { Querystring: { mesures?: unknown } }>(
    '/api/charge',
    { preHandler: requireUser },
    async (request, reply) => {
      const user = request.user!;
      const p = lireParametresPlan(user.role, request.query);
      if ('erreur' in p) return reply.code(p.statut).send({ erreur: p.erreur });
      // Paramètre `mesures` (§12.7 point 4) : absent ou « oui », sinon 400, contrôlé avec les autres paramètres.
      const { mesures } = request.query;
      if (mesures !== undefined && mesures !== 'oui') {
        return reply.code(400).send({ erreur: 'Données invalides' });
      }
      const fines = await lireChargeFine(pool, user, p);
      return mesures === 'oui' ? etendreChargeFine(pool, user, fines, jourDuServeur()) : fines;
    },
  );

  // Coûts fins (§12.7 point 5) : leader métier et rôle ressource, 403 avant 400 (D-265 (3)).
  app.get<Requete>('/api/charge/couts', { preHandler: requireUser }, async (request, reply) => {
    const user = request.user!;
    if (!roleVoitFinances(user.role)) return reply.code(403).send({ erreur: 'Interdit' });
    const p = lireParametresPlan(user.role, request.query);
    if ('erreur' in p) return reply.code(p.statut).send({ erreur: p.erreur });
    return lireCoutsFins(pool, user, await lireChargeFine(pool, user, p), jourDuServeur());
  });

  // Export du tableau de Pilotage (§12.7 point 9) : mêmes lignes et même ordre que l'écran (module `tableau.ts`).
  // Ordre des refus : 401 ; 403 (rôle ressource ; leader métier en Coût ou avec `arrete`) ; 400 ; 404 (arrêté).
  app.get<{
    Querystring: {
      debut?: unknown;
      equipe?: unknown;
      affichage?: unknown;
      regroupement?: unknown;
      colonnes?: unknown;
      arrete?: unknown;
    };
  }>('/api/pilotage/export', { preHandler: requireUser }, async (request, reply) => {
    const user = request.user!;
    const { affichage, regroupement, colonnes, arrete } = request.query;
    const finances = roleVoitFinances(user.role);
    if (user.role !== 'ressource' && !finances && (affichage === 'cout' || arrete !== undefined)) {
      return reply.code(403).send({ erreur: 'Interdit' });
    }
    const p = lireParametresPlan(user.role, request.query);
    if ('erreur' in p) return reply.code(p.statut).send({ erreur: p.erreur });
    const ids = colonnes === undefined || colonnes === '' ? [] : String(colonnes).split(',');
    if (
      (affichage !== 'charge' && affichage !== 'cout') ||
      (regroupement !== 'ressource' && regroupement !== 'projet') ||
      (colonnes !== undefined && typeof colonnes !== 'string') ||
      !colonnesExportValides(ids, affichage)
    ) {
      return reply.code(400).send({ erreur: 'Données invalides' });
    }
    // Tableau d'un arrêté (point 9) : mêmes colonnes et mêmes lignes, sur la photo figée (404 : inconnu, mal formé,
    // invisible).
    if (arrete !== undefined) {
      const id = typeof arrete === 'string' && /^\d+$/.test(arrete) ? identifiant(arrete) : null;
      const lecture =
        id === null
          ? null
          : await enInstantane(pool, (db) =>
              lireArrete(db, user, id, { debut: p.debut, filtre: p.filtre }),
            );
      if (id === null || !lecture) return reply.code(404).send({ erreur: 'Introuvable' });
      const { charge, couts } = entreesDepuisArrete(lecture);
      const tableau = construireTableau({
        affichage,
        regroupement,
        charge,
        couts: affichage === 'cout' ? couts : null,
        equipes: lecture.ressources.flatMap((r) =>
          r.equipe_id === null || r.equipe_nom === null
            ? []
            : [{ id: r.equipe_id, nom: r.equipe_nom }],
        ),
        finances: affichage === 'cout',
      });
      const { entetes, lignes } = lignesExport(tableau, ids);
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="arrete-${id}-${p.debut}.csv"`)
        .send(produireCsv(entetes, lignes));
    }
    const jour = jourDuServeur();
    const fines = await lireChargeFine(pool, user, p);
    const charge = await etendreChargeFine(pool, user, fines, jour);
    const couts = affichage === 'cout' ? await lireCoutsFins(pool, user, fines, jour) : null;
    const { rows: equipes } = await pool.query<{ id: number; nom: string }>(
      'SELECT id, nom FROM equipe',
    );
    const tableau = construireTableau({
      affichage,
      regroupement,
      charge,
      couts,
      equipes,
      finances: affichage === 'cout',
    });
    const { entetes, lignes } = lignesExport(tableau, ids);
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', `attachment; filename="pilotage-${p.debut}.csv"`)
      .send(produireCsv(entetes, lignes));
  });
}

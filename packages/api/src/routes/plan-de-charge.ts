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
import { roleVoitMontants } from '../droits/montants.js';
import { libellesDans, textesRequete } from '../langue/serveur.js';
import { libellesDeEtat } from '../parametres/cache.js';
import { requireUser } from './acces.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { enteteFichier } from '../export/nom-fichier.js';
import { litProjets } from '../droits/roles.js';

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

/** Nombre maximal de mois d'une période (§12.7 point 28). */
const MAX_MOIS = 36;

/** Rang absolu d'un mois AAAA-MM déjà validé par `DEBUT`. */
const rangMois = (m: RegExpExecArray): number => Number(m[1]) * 12 + Number(m[2]) - 1;

/**
 * Mêmes droits, refus et ordre des refus pour la lecture et l'export (plan de charge et coûts). `fin` (§12.7 points
 * 28 et 29) : facultatif, AAAA-MM, de `debut` à 36 mois après, années 2000 à 2099 ; `n` = nombre de mois de la
 * période (12 sans `fin`), `fin` = la valeur reçue ou null.
 */
export function lireParametresPlan(
  role: string,
  query: { debut?: unknown; equipe?: unknown; fin?: unknown },
):
  | { debut: string; fin: string | null; n: number; filtre: FiltreEquipe }
  | { statut: 400 | 403; erreur: string } {
  if (!litProjets(role)) return { statut: 403, erreur: 'Interdit' };
  const { debut, equipe, fin } = query;
  const m = typeof debut === 'string' ? DEBUT.exec(debut) : null;
  const annee = m ? Number(m[1]) : 0;
  const filtre = lireFiltreEquipe(equipe);
  if (!m || annee < 2000 || annee > 2099 || filtre === null) {
    return { statut: 400, erreur: 'Données invalides' };
  }
  if (fin === undefined) return { debut: debut as string, fin: null, n: 12, filtre };
  const f = typeof fin === 'string' ? DEBUT.exec(fin) : null;
  const n = f ? rangMois(f) - rangMois(m) + 1 : 0;
  if (!f || Number(f[1]) < 2000 || Number(f[1]) > 2099 || n < 1 || n > MAX_MOIS) {
    return { statut: 400, erreur: 'Données invalides' };
  }
  return { debut: debut as string, fin: fin as string, n, filtre };
}

/** Période du nom de fichier (§12.7 point 31) : `AAAA-MM`, ou `AAAA-MM-AAAA-MM` avec `fin`. */
const nomPeriode = (p: { debut: string; fin: string | null }): string =>
  p.fin === null ? p.debut : `${p.debut}-${p.fin}`;

type Requete = { Querystring: { debut?: unknown; equipe?: unknown; fin?: unknown } };

/**
 * Données fines de charge (D-317), coûts fins (D-337) et export du tableau de Pilotage (D-339) : lecture
 * seule. Les anciennes routes `/api/plan-de-charge*` et `/api/couts*` sont retirées (D-345, §12.7 point 5).
 */
export function planDeChargeRoutes(app: FastifyInstance, { pool, aujourdhui }: AppDeps): void {
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());

  app.get<Requete & { Querystring: { mesures?: unknown; realise_reste?: unknown } }>(
    '/api/charge',
    { preHandler: requireUser },
    async (request, reply) => {
      const user = request.user!;
      const p = lireParametresPlan(user.role, request.query);
      if ('erreur' in p) return reply.code(p.statut).send({ erreur: p.erreur });
      // Paramètre `mesures` (§12.7 point 4) : absent ou « oui », sinon 400, contrôlé avec les autres paramètres.
      // Paramètre `realise_reste` (point 41 h, D-399) : même contrôle ; `oui` ajoute `mois_jours` à la réponse de `mesures=oui`.
      const { mesures, realise_reste: realiseReste } = request.query;
      if (
        (mesures !== undefined && mesures !== 'oui') ||
        (realiseReste !== undefined && realiseReste !== 'oui')
      ) {
        return reply.code(400).send({ erreur: 'Données invalides' });
      }
      const fines = await lireChargeFine(pool, user, p);
      return mesures === 'oui' || realiseReste === 'oui'
        ? etendreChargeFine(pool, user, fines, jourDuServeur(), {
            moisJours: realiseReste === 'oui',
          })
        : fines;
    },
  );

  // Coûts fins (§12.7 point 5) : leader métier et rôle ressource, 403 avant 400 (D-265 (3)).
  app.get<Requete>('/api/charge/couts', { preHandler: requireUser }, async (request, reply) => {
    const user = request.user!;
    if (!roleVoitMontants(user)) return reply.code(403).send({ erreur: 'Interdit' });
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
      fin?: unknown;
      affichage?: unknown;
      regroupement?: unknown;
      colonnes?: unknown;
      arrete?: unknown;
    };
  }>('/api/pilotage/export', { preHandler: requireUser }, async (request, reply) => {
    const user = request.user!;
    const { affichage, regroupement, colonnes, arrete } = request.query;
    const finances = roleVoitMontants(user);
    if (!finances && (affichage === 'cout' || arrete !== undefined)) {
      return reply.code(403).send({ erreur: 'Interdit' });
    }
    const p = lireParametresPlan(user.role, request.query);
    if ('erreur' in p) return reply.code(p.statut).send({ erreur: p.erreur });
    const ids = colonnes === undefined || colonnes === '' ? [] : String(colonnes).split(',');
    if (
      (affichage !== 'charge' && affichage !== 'cout' && affichage !== 'realise-reste') ||
      (regroupement !== 'ressource' && regroupement !== 'projet' && regroupement !== 'equipe') ||
      // « Par équipe » : tableau en direct seulement, jamais sur un arrêté (§12.7 point 42 k, D-415).
      (regroupement === 'equipe' && arrete !== undefined) ||
      (colonnes !== undefined && typeof colonnes !== 'string') ||
      !colonnesExportValides(ids, affichage)
    ) {
      return reply.code(400).send({ erreur: 'Données invalides' });
    }
    const parametres = await app.parametres.lire();
    const textes = textesRequete(user, parametres);
    const libelles = libellesDans(textes, libellesDeEtat(parametres));
    // Tableau d'un arrêté (point 9) : mêmes colonnes et mêmes lignes, sur la photo figée (404 : inconnu, mal formé,
    // invisible).
    if (arrete !== undefined) {
      const id = typeof arrete === 'string' && /^\d+$/.test(arrete) ? identifiant(arrete) : null;
      const lecture =
        id === null
          ? null
          : await enInstantane(pool, (db) =>
              lireArrete(db, user, id, { debut: p.debut, filtre: p.filtre, n: p.n }),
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
        textes,
        // Un mois sans disponible figé reste vide, jamais recalculé (§12.7 point 30, D-360).
        disponiblesFiges: true,
      });
      const { entetes, lignes } = lignesExport(tableau, ids, libelles);
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', enteteFichier(`arrete-${id}-${nomPeriode(p)}.csv`))
        .send(produireCsv(entetes, lignes));
    }
    const jour = jourDuServeur();
    const fines = await lireChargeFine(pool, user, p);
    const charge = await etendreChargeFine(pool, user, fines, jour, {
      moisJours: affichage === 'realise-reste',
    });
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
      textes,
    });
    const { entetes, lignes } = lignesExport(tableau, ids, libelles);
    return reply
      .header('Content-Type', 'text/csv; charset=utf-8')
      .header('Content-Disposition', enteteFichier(`pilotage-${nomPeriode(p)}.csv`))
      .send(produireCsv(entetes, lignes));
  });
}

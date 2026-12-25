import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { comparerArrete, tableauExport } from '../arretes/comparaison.js';
import { enregistrerArrete } from '../arretes/photo.js';
import { exporterArrete, listerArretes, lireArrete, supprimerArrete } from '../arretes/lecture.js';
import { enInstantane, ErreurVerrouOccupe } from '../db/transaction.js';
import { produireCsv } from '../export/csv.js';
import { creerFileAttente } from '../file-attente.js';
import { identifiant } from '../planning/identifiant.js';
import { requireAdmin } from './acces.js';
import { requireMontants } from '../droits/montants.js';
import { lireReglage } from '../planning/reglage-controleur.js';
import { libellesDans, textesRequete } from '../langue/serveur.js';
import { libellesDeEtat } from '../parametres/cache.js';
import { lireParametresPlan } from './plan-de-charge.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';
import { SANS_CONTROLE } from '../planning/texte.js';
import { rattraper } from '../planning/imputation-auto.js';
import { enteteFichier } from '../export/nom-fichier.js';

const INVALIDE = { erreur: 'Données invalides' };
const INTROUVABLE = { erreur: 'Introuvable' };

const corps = z.strictObject({
  nom: z.string().trim().min(1).max(100).regex(SANS_CONTROLE),
  date_arrete: z.string(),
});

/** Date réelle AAAA-MM-JJ, année de 2000 à 2099. */
function dateReelle(brut: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(brut);
  if (!m) return false;
  const [a, mois, j] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (a < 2000 || a > 2099) return false;
  const d = new Date(Date.UTC(a, mois - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === mois - 1 && d.getUTCDate() === j;
}

/**
 * Bilans en cours au plus, par instance (SEC-116, D-412 (5)) : un qui calcule et deux qui attendent le verrou, soit
 * 3 connexions du pool.
 */
export const MAX_BILANS_EN_COURS = 3;

/** Comparaisons simultanées au plus, par instance (point 54, D-522) : le direct se lit sur toute la vie. */
export const COMPARAISONS_ENSEMBLE = 3;

/** `/api/arretes` (SPEC §12.7 points 11 et 12, D-341) : enregistrer, lister, lire, comparer, supprimer, exporter. */
export function arretesRoutes(
  app: FastifyInstance,
  { pool, aujourdhui, delaiVerrouCalcul = 10000 }: AppDeps,
): void {
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());
  // Bilans en cours (calcul ou attente du verrou), par instance : chacun garde une connexion du pool (SEC-116).
  let bilansEnCours = 0;
  const comparaisons = creerFileAttente(COMPARAISONS_ENSEMBLE);

  // `Cache-Control: no-store` : posé par le hook global de /api (SEC-70, SEC-118, D-413 (3)).

  app.post('/api/arretes', { preHandler: requireMontants }, async (request, reply) => {
    // D-433 point 6 : le contrôleur de gestion enregistre un arrêté seulement si l'administrateur l'a permis.
    const user = request.user!;
    if (
      user.role === 'controleur_gestion' &&
      !(await lireReglage(pool, user.id)).peut_enregistrer_arretes
    ) {
      return reply.code(403).send({ erreur: 'Interdit' });
    }
    const body = corps.safeParse(request.body);
    if (!body.success || !dateReelle(body.data.date_arrete)) return reply.code(400).send(INVALIDE);
    const { nom, date_arrete: date } = body.data;
    if (date > jourDuServeur()) {
      return reply.code(422).send({ erreur: "Date d'arrêté future", code: 'date_future' });
    }
    // Au plus `MAX_BILANS_EN_COURS` bilans prennent une connexion (un calcule, les autres attendent le verrou) ;
    // au-delà, 503 immédiat, sans connexion : le pool n'est jamais épuisé par des bilans (SEC-116, D-412 (5)).
    if (bilansEnCours >= MAX_BILANS_EN_COURS) {
      return reply.code(503).header('Retry-After', '5').send({ erreur: 'Service occupé' });
    }
    bilansEnCours += 1;
    let r;
    try {
      // Monnaie de l'instance lue en mémoire (D-376), écrite avec le bilan.
      const { monnaie } = await app.parametres.lire();
      // D-418 point 35 : imputations automatiques rattrapées jusqu'à aujourd'hui avant le gel du contenu
      await rattraper(pool, jourDuServeur());
      r = await enregistrerArrete(pool, request.user!, nom, date, monnaie, delaiVerrouCalcul);
    } catch (err) {
      // Verrou des arrêtés tenu trop longtemps : 503 ; la connexion d'attente est détruite par `transactionSerialisee` (SEC-67, D-410 (5), SEC-116).
      if (err instanceof ErreurVerrouOccupe) {
        return reply.code(503).header('Retry-After', '5').send({ erreur: 'Service occupé' });
      }
      throw err;
    } finally {
      bilansEnCours -= 1;
    }
    if ('code' in r) {
      const refus = {
        nom_existant: { erreur: 'Nom déjà utilisé', code: 'nom_existant' },
        aucun_projet: { erreur: 'Aucun projet', code: 'aucun_projet' },
        plafond_arretes: { erreur: 'Trop de bilans', code: 'plafond_arretes' },
      } as const;
      return reply.code(422).send(refus[r.code]);
    }
    return reply.code(201).send(r.resume);
  });

  app.get('/api/arretes', { preHandler: requireMontants }, async (request) =>
    enInstantane(pool, (db) => listerArretes(db, request.user!)),
  );

  app.get<{
    Params: { id: string };
    Querystring: { debut?: unknown; equipe?: unknown; fin?: unknown };
  }>('/api/arretes/:id', { preHandler: requireMontants }, async (request, reply) => {
    const p = lireParametresPlan(request.user!.role, request.query);
    if ('erreur' in p) return reply.code(p.statut).send({ erreur: p.erreur });
    const id = identifiant(request.params.id);
    if (id === null) return reply.code(404).send(INTROUVABLE);
    const l = await enInstantane(pool, (db) =>
      lireArrete(db, request.user!, id, { debut: p.debut, filtre: p.filtre, n: p.n }),
    );
    return l ?? reply.code(404).send(INTROUVABLE);
  });

  app.delete<{ Params: { id: string } }>(
    '/api/arretes/:id',
    { preHandler: requireAdmin },
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null || !(await supprimerArrete(pool, id))) {
        return reply.code(404).send(INTROUVABLE);
      }
      return reply.code(204).send();
    },
  );

  app.get<{ Params: { id: string } }>(
    '/api/arretes/:id/export',
    { preHandler: requireMontants },
    async (request, reply) => {
      const id = identifiant(request.params.id);
      if (id === null) return reply.code(404).send(INTROUVABLE);
      const parametres = await app.parametres.lire();
      const textes = textesRequete(request.user!, parametres);
      const libelles = libellesDans(textes, libellesDeEtat(parametres));
      const e = await enInstantane(pool, (db) =>
        exporterArrete(db, request.user!, id, libelles, textes),
      );
      if (!e) return reply.code(404).send(INTROUVABLE);
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', enteteFichier(`arrete-${e.date}-${id}.csv`))
        .send(produireCsv(e.entetes, e.lignes));
    },
  );

  // Bilan comparé à la situation en direct (points 52 à 55, D-522).
  const comparer = async (request: FastifyRequest<{ Params: { id: string } }>) => {
    const id = identifiant(request.params.id);
    if (id === null) return null;
    const parametres = await app.parametres.lire();
    const c = await comparaisons(
      () =>
        enInstantane(pool, (db) =>
          comparerArrete(db, request.user!, id, {
            aujourdhui: jourDuServeur(),
            monnaie: parametres.monnaie,
          }),
        ),
      () => request.raw.socket.destroyed,
    );
    return c && { c, parametres };
  };

  app.get<{ Params: { id: string } }>(
    '/api/arretes/:id/comparaison',
    { preHandler: requireMontants },
    async (request, reply) => (await comparer(request))?.c ?? reply.code(404).send(INTROUVABLE),
  );

  app.get<{ Params: { id: string } }>(
    '/api/arretes/:id/comparaison/export',
    { preHandler: requireMontants },
    async (request, reply) => {
      const lu = await comparer(request);
      if (!lu) return reply.code(404).send(INTROUVABLE);
      const textes = textesRequete(request.user!, lu.parametres);
      const { entetes, lignes } = tableauExport(
        lu.c,
        libellesDans(textes, libellesDeEtat(lu.parametres)),
        textes,
      );
      const { date_arrete: date, id } = lu.c.arrete;
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', enteteFichier(`comparaison-${date}-${id}.csv`))
        .send(produireCsv(entetes, lignes));
    },
  );
}

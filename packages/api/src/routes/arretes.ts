import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppDeps } from '../app.js';
import { enregistrerArrete } from '../arretes/photo.js';
import { exporterArrete, listerArretes, lireArrete, supprimerArrete } from '../arretes/lecture.js';
import { enInstantane } from '../db/transaction.js';
import { produireCsv } from '../export/csv.js';
import { identifiant } from '../planning/identifiant.js';
import { requireAdmin } from './acces.js';
import { requireMontants } from '../droits/montants.js';
import { libellesDeEtat } from '../parametres/cache.js';
import { lireParametresPlan } from './plan-de-charge.js';
import { jourDuServeur as jourParDefaut } from '../jour.js';

const INVALIDE = { erreur: 'Données invalides' };
const INTROUVABLE = { erreur: 'Introuvable' };

const corps = z.strictObject({ nom: z.string().trim().min(1).max(100), date_arrete: z.string() });

/** Date réelle AAAA-MM-JJ, année de 2000 à 2099. */
function dateReelle(brut: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(brut);
  if (!m) return false;
  const [a, mois, j] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (a < 2000 || a > 2099) return false;
  const d = new Date(Date.UTC(a, mois - 1, j));
  return d.getUTCFullYear() === a && d.getUTCMonth() === mois - 1 && d.getUTCDate() === j;
}

/** `/api/arretes` (SPEC §12.7 points 11 et 12, D-341) : enregistrer, lister, lire, supprimer, exporter. */
export function arretesRoutes(app: FastifyInstance, { pool, aujourdhui }: AppDeps): void {
  const jourDuServeur = aujourdhui ?? (() => jourParDefaut());

  app.post('/api/arretes', { preHandler: requireMontants }, async (request, reply) => {
    const body = corps.safeParse(request.body);
    if (!body.success || !dateReelle(body.data.date_arrete)) return reply.code(400).send(INVALIDE);
    const { nom, date_arrete: date } = body.data;
    if (date > jourDuServeur()) {
      return reply.code(422).send({ erreur: "Date d'arrêté future", code: 'date_future' });
    }
    // Monnaie de l'instance lue en mémoire (D-376), écrite avec le bilan.
    const { monnaie } = await app.parametres.lire();
    const r = await enregistrerArrete(pool, request.user!, nom, date, monnaie);
    if ('code' in r) {
      return reply
        .code(422)
        .send(
          r.code === 'nom_existant'
            ? { erreur: 'Nom déjà utilisé', code: 'nom_existant' }
            : { erreur: 'Aucun projet', code: 'aucun_projet' },
        );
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
      const libelles = libellesDeEtat(await app.parametres.lire());
      const e = await enInstantane(pool, (db) => exporterArrete(db, request.user!, id, libelles));
      if (!e) return reply.code(404).send(INTROUVABLE);
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="arrete-${e.date}-${id}.csv"`)
        .send(produireCsv(e.entetes, e.lignes));
    },
  );
}

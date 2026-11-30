import type { FastifyInstance } from 'fastify';
import { lireChargeFine } from '../charge/donnees.js';
import { detailParActivite, synthese } from '../charge/regroupement.js';
import { exporterPlanDeCharge, type VueCharge } from '../export/plan.js';
import type { FiltreEquipe } from '../planning/plan-de-charge.js';
import type { AppDeps } from '../app.js';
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

/** Paramètre `vue` des présélections (D-317, point 4) : absent = synthèse ; valeur inconnue : null (400). */
export function lireVue(vue: unknown): VueCharge | null {
  if (vue === undefined || vue === 'synthese') return 'synthese';
  if (vue === 'detail-activite') return 'detail-activite';
  return null;
}

type Requete = { Querystring: { debut?: unknown; equipe?: unknown; vue?: unknown } };

/**
 * Plan de charge (lot 6d, D-154 (2)), son export CSV (lot 6f, D-160 (3)) et les données fines (D-317) : lecture
 * seule. Les trois routes lisent les données fines (brique 1) ; les présélections les regroupent (brique 2).
 */
export function planDeChargeRoutes(app: FastifyInstance, { pool }: AppDeps): void {
  app.get<Requete>('/api/charge', { preHandler: requireUser }, async (request, reply) => {
    const user = request.user!;
    const p = lireParametresPlan(user.role, request.query);
    if ('erreur' in p) return reply.code(p.statut).send({ erreur: p.erreur });
    return lireChargeFine(pool, user, p);
  });

  app.get<Requete>('/api/plan-de-charge', { preHandler: requireUser }, async (request, reply) => {
    const user = request.user!;
    const p = lireParametresPlan(user.role, request.query);
    if ('erreur' in p) return reply.code(p.statut).send({ erreur: p.erreur });
    const vue = lireVue(request.query.vue);
    if (vue === null) return reply.code(400).send({ erreur: 'Données invalides' });
    const fines = await lireChargeFine(pool, user, p);
    return vue === 'synthese' ? synthese(fines) : detailParActivite(fines);
  });

  app.get<Requete>(
    '/api/plan-de-charge/export',
    { preHandler: requireUser },
    async (request, reply) => {
      const user = request.user!;
      const p = lireParametresPlan(user.role, request.query);
      if ('erreur' in p) return reply.code(p.statut).send({ erreur: p.erreur });
      const vue = lireVue(request.query.vue);
      if (vue === null) return reply.code(400).send({ erreur: 'Données invalides' });
      const corps = await exporterPlanDeCharge(pool, await lireChargeFine(pool, user, p), vue);
      const nom = vue === 'synthese' ? 'plan-de-charge' : 'plan-de-charge-detail';
      return reply
        .header('Content-Type', 'text/csv; charset=utf-8')
        .header('Content-Disposition', `attachment; filename="${nom}-${p.debut}.csv"`)
        .send(corps);
    },
  );
}

import { roleVoitFinances, type Role } from '../src/auth/user.js';
import { lireChargeFine } from '../src/charge/donnees.js';
import { detailParActivite, synthese } from '../src/charge/regroupement.js';
import { exporterCoutsPilotage } from '../src/export/couts-pilotage.js';
import { exporterPlanDeCharge, type VueCharge } from '../src/export/plan.js';
import { lireCoutsPilotage } from '../src/planning/couts-pilotage.js';
import { lireParametresPlan } from '../src/routes/plan-de-charge.js';
import type { TestCtx } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';

/**
 * Oracle de tests (D-345) : les routes `GET /api/plan-de-charge*` et `GET /api/couts*` sont retirées
 * (SPEC §12.7 point 5, RTE-1 à RTE-4) ; leurs modules de lecture restent lus par les tests qui s'en
 * servent comme référence de calcul. Cette aide rejoue la route : mêmes paramètres, même lecture, même
 * corps, sans HTTP. Les refus propres à la route (401, 403 du leader métier sur les coûts) ne sont
 * plus rejoués : ils ne sont plus servis.
 */
export interface ReponseAncienne {
  statusCode: number;
  body: string;
  json: () => unknown;
}

const reponse = (statusCode: number, corps: unknown): ReponseAncienne => {
  const body = typeof corps === 'string' ? corps : JSON.stringify(corps);
  return { statusCode, body, json: () => JSON.parse(body) };
};

const lireVue = (vue: unknown): VueCharge | null =>
  vue === undefined || vue === 'synthese'
    ? 'synthese'
    : vue === 'detail-activite'
      ? 'detail-activite'
      : null;

export async function ancienne(
  ctx: TestCtx,
  qui: Pick<Acteur, 'id'>,
  adresse: string,
): Promise<ReponseAncienne> {
  const url = new URL(adresse, 'http://localhost');
  const query = Object.fromEntries(url.searchParams);
  const { rows } = await ctx.pool.query<{ role: Role }>(
    'SELECT role FROM utilisateur WHERE id = $1',
    [qui.id],
  );
  const user = { id: qui.id, role: rows[0]!.role };
  const couts = url.pathname.startsWith('/api/couts');
  const csv = url.pathname.endsWith('/export');
  if (couts && !roleVoitFinances(user.role)) return reponse(403, { erreur: 'Interdit' });
  const p = lireParametresPlan(user.role, query);
  if ('erreur' in p) return reponse(p.statut, { erreur: p.erreur });
  if (couts) {
    return csv
      ? reponse(200, await exporterCoutsPilotage(ctx.pool, user, p.debut, p.filtre))
      : reponse(200, await lireCoutsPilotage(ctx.pool, user, p.debut, p.filtre));
  }
  const vue = lireVue(query.vue);
  if (vue === null) return reponse(400, { erreur: 'Données invalides' });
  const fines = await lireChargeFine(ctx.pool, user, p);
  if (csv) return reponse(200, await exporterPlanDeCharge(ctx.pool, fines, vue));
  return reponse(200, vue === 'synthese' ? synthese(fines) : detailParActivite(fines));
}

/** Corps JSON de l'ancienne route, statut 200 vérifié. */
export async function ancienneJson<T>(
  ctx: TestCtx,
  qui: Pick<Acteur, 'id'>,
  adresse: string,
): Promise<T> {
  const r = await ancienne(ctx, qui, adresse);
  if (r.statusCode !== 200) throw new Error(`${adresse} : ${r.statusCode} ${r.body}`);
  return r.json() as T;
}

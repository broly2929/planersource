// Jeu TR de SPEC §4 « Imputation automatique au temps restant (imputation-auto-4, D-423) », point 53.
import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import type { TestCtx } from './helpers.js';
import { affecter, appel, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import { creerActivite } from './lot1-t2-helpers.js';
import { absence, j } from './imputation-auto-helpers.js';

export interface MondeTR {
  admin: Acteur;
  alice: Acteur;
  projets: { X: number; Y: number; C: number; Q: number };
  /** Assignations d'Alice sur « Développement X » et « Développement Y ». */
  x: number;
  y: number;
  coreActivite: number;
  /** Réponse du POST de l'assignation de Core Team. */
  creation: LightMyRequestResponse;
  /** Identifiant de l'assignation de Core Team (0 si la création a échoué). */
  core: number;
}

export interface OptionsTR {
  /** Taux de Core Team (100 par défaut). */
  taux?: number;
  /** Fin de l'affectation d'Alice à C (aucune par défaut). */
  finAffectationC?: string;
}

/** `PUT /api/feuilles` d'Alice. */
export function feuille(
  ctx: TestCtx,
  alice: Acteur,
  semaine: string,
  lignes: { assignation_id: number; imputations: { jour: string; charge: number }[] }[],
): Promise<LightMyRequestResponse> {
  return ctx.app.inject({
    method: 'PUT',
    url: `/api/feuilles?semaine=${semaine}`,
    headers: { cookie: alice.cookie },
    payload: { lignes },
  });
}

/** Jeu TR : saisies de X et Y, congé du 08/01, puis assignation de Core Team au temps restant. */
export async function jeuTR(ctx: TestCtx, o: OptionsTR = {}): Promise<MondeTR> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  await ctx.pool.query("UPDATE utilisateur SET nom = 'Alice' WHERE id = $1", [alice.id]);
  const ids: number[] = [];
  for (let k = 0; k < 4; k += 1) {
    const p = await creerProjet(ctx, admin, { date_debut: '2027-01-01' });
    ids.push(p.id);
  }
  const [X, Y, C, Q] = ids as [number, number, number, number];
  await affecter(ctx, X, alice.id);
  await affecter(ctx, Y, alice.id);
  await affecter(ctx, Q, alice.id);
  await ctx.pool.query(
    'INSERT INTO affectation_projet (projet_id, ressource_id, taux, date_fin) VALUES ($1, $2, 100, $3)',
    [C, alice.id, o.finAffectationC ?? null],
  );
  const assigner = async (projetId: number, nom: string): Promise<number> => {
    const a = await creerActivite(ctx, admin, projetId, { nom, mode: 'ASAP' });
    const r = await appel(ctx, admin).post(`/api/activites/${a.id}/assignations`, {
      ressource_id: alice.id,
      charge_assignee: 20,
    });
    expect(r.statusCode, r.body).toBe(201);
    return (r.json() as { id: number }).id;
  };
  const x = await assigner(X, 'Développement X');
  const y = await assigner(Y, 'Développement Y');
  const coreAct = await creerActivite(ctx, admin, C, {
    nom: 'Core Team',
    mode: 'REGUL',
    debut_valide: j(4),
    fin_valide: j(29),
  });
  const saisie = await feuille(ctx, alice, j(4), [
    {
      assignation_id: x,
      imputations: [
        { jour: j(4), charge: 1 },
        { jour: j(5), charge: 0.5 },
        { jour: j(7), charge: 0.3 },
      ],
    },
    { assignation_id: y, imputations: [{ jour: j(6), charge: 0.2 }] },
  ]);
  expect(saisie.statusCode, saisie.body).toBe(200);
  const conge = await absence(ctx, { admin, alice }, j(8));
  expect(conge.statusCode, conge.body).toBe(201);
  const creation = await appel(ctx, admin).post(`/api/activites/${coreAct.id}/assignations`, {
    ressource_id: alice.id,
    charge_assignee: 0,
    taux: o.taux ?? 100,
    imputation_auto: true,
    imputation_auto_mode: 'reste',
  });
  const core = creation.statusCode === 201 ? (creation.json() as { id: number }).id : 0;
  return {
    admin,
    alice,
    projets: { X, Y, C, Q },
    x,
    y,
    coreActivite: coreAct.id,
    creation,
    core,
  };
}

/** Total des imputations d'Alice par jour (texte, 2 décimales), jours portant une imputation seulement. */
export async function totauxParJour(
  ctx: TestCtx,
  ressourceId: number,
): Promise<Record<string, string>> {
  const { rows } = await ctx.pool.query<{ jour: string; total: string }>(
    `SELECT i.jour::text AS jour, sum(i.charge)::numeric(8, 2)::text AS total
       FROM imputation i JOIN assignation s ON s.id = i.assignation_id
      WHERE s.ressource_id = $1 GROUP BY i.jour ORDER BY i.jour`,
    [ressourceId],
  );
  return Object.fromEntries(rows.map((r) => [r.jour, r.total]));
}

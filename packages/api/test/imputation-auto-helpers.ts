// Jeu IA de SPEC §4 « Imputation automatique (imputation-auto, D-418) », point 43 (lot imputation-auto).
import { expect } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import type { TestCtx } from './helpers.js';
import { affecter, appel, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import { creerActivite } from './lot1-t2-helpers.js';

export const j = (n: number): string => `2027-01-${String(n).padStart(2, '0')}`;

/** Date du jour du serveur des tests : modifiable par chaque test, J = vendredi 15/01/2027 par défaut. */
export const horloge = { jour: j(15) };

export interface MondeIA {
  admin: Acteur;
  alice: Acteur;
  projetId: number;
  activiteId: number;
  /** Réponse du POST de l'assignation. */
  creation: LightMyRequestResponse;
  /** Identifiant de l'assignation (0 si la création a échoué). */
  id: number;
}

export interface OptionsIA {
  taux?: number;
  debut?: string;
  fin?: string;
  capacite?: number;
  /** Case « Imputation automatique » cochée à la création (vrai par défaut). */
  auto?: boolean;
  /** Préparation avant la création de l'assignation (absences, fériés). */
  avant?: (m: Omit<MondeIA, 'creation' | 'id'>) => Promise<void>;
}

/** Jeu IA : Alice capacité 1, lundi à vendredi, affectée à P (début 01/01/2027) ; REGUL du 04/01 au 29/01. */
export async function jeuIA(ctx: TestCtx, o: OptionsIA = {}): Promise<MondeIA> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  await ctx.pool.query("UPDATE utilisateur SET nom = 'Alice' WHERE id = $1", [alice.id]);
  if (o.capacite !== undefined) {
    await ctx.pool.query('UPDATE utilisateur SET capacite = $2 WHERE id = $1', [
      alice.id,
      o.capacite,
    ]);
  }
  const p = await creerProjet(ctx, admin, { date_debut: '2027-01-01' });
  await affecter(ctx, p.id, alice.id);
  const act = await creerActivite(ctx, admin, p.id, {
    nom: 'Pilotage',
    mode: 'REGUL',
    debut_valide: o.debut ?? j(4),
    fin_valide: o.fin ?? j(29),
  });
  const base = { admin, alice, projetId: p.id, activiteId: act.id };
  await o.avant?.(base);
  const creation = await appel(ctx, admin).post(`/api/activites/${act.id}/assignations`, {
    ressource_id: alice.id,
    charge_assignee: 0,
    taux: o.taux ?? 30,
    charge_depuis_taux: true,
    ...(o.auto === false ? {} : { imputation_auto: true }),
  });
  const id = creation.statusCode === 201 ? (creation.json() as { id: number }).id : 0;
  return { ...base, creation, id };
}

/** Absence posée par l'administrateur (201 attendu). */
export async function absence(
  ctx: TestCtx,
  m: { admin: Acteur; alice: Acteur },
  debut: string,
  portion: 'journee' | 'matin' | 'apres_midi' = 'journee',
  fin = debut,
): Promise<LightMyRequestResponse> {
  return appel(ctx, m.admin).post('/api/absences', {
    ressource_id: m.alice.id,
    debut,
    fin,
    portion,
    motif: 'conge',
  });
}

/** Jour férié au calendrier d'Alice. */
export async function ferie(ctx: TestCtx, ressourceId: number, jour: string): Promise<void> {
  await ctx.pool.query(
    `INSERT INTO calendrier_ferie (calendrier_id, jour)
     SELECT calendrier_id, $2::date FROM utilisateur WHERE id = $1`,
    [ressourceId, jour],
  );
}

export interface LigneImputation {
  jour: string;
  charge: string;
  automatique: boolean;
}

/** Imputations de l'assignation, triées par jour (charge en texte, 2 décimales). */
export async function imputations(ctx: TestCtx, assignationId: number): Promise<LigneImputation[]> {
  const { rows } = await ctx.pool.query<LigneImputation>(
    `SELECT jour::text AS jour, charge::text AS charge, automatique FROM imputation
      WHERE assignation_id = $1 ORDER BY jour`,
    [assignationId],
  );
  return rows;
}

/** Charge réelle de l'assignation (texte, 2 décimales). */
export async function reel(ctx: TestCtx, assignationId: number): Promise<string> {
  const { rows } = await ctx.pool.query<{ r: string }>(
    'SELECT charge_reelle::text AS r FROM assignation WHERE id = $1',
    [assignationId],
  );
  return rows[0]!.r;
}

/** Lignes automatiques attendues : une par jour, même charge. */
export const auto = (jours: string[], charge: string): LigneImputation[] =>
  jours.map((jour) => ({ jour, charge, automatique: true }));

/** Jours ouvrés du jeu IA, du 04 au 15/01/2027. */
export const OUVRES_04_15 = [4, 5, 6, 7, 8, 11, 12, 13, 14, 15].map(j);

export function cree(m: MondeIA): void {
  expect(m.creation.statusCode, m.creation.body).toBe(201);
}

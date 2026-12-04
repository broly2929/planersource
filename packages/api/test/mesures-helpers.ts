// Jeu de données de SPEC §12.7 point 16 (lot arretes-1, D-338) : taux de §12.6 point 11, projets PT et Q,
// imputations et travail planifié des cas ARC-1 à ARC-5. Valeurs recopiées de la SPEC.
import { expect } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import type { TestCtx } from './helpers.js';
import { affecter, appel, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import { creerActivite, creerAssignation } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { poserTaux } from './couts-helpers.js';

export const LEADER = 'leader_metier' as unknown as 'ressource';

/** Date du jour du serveur des cas ARC-1 (valeurs de la SPEC) et de ARC-4. */
export const J_FEVRIER = '2027-02-15';
export const J_DIRECT = '2027-02-20';

export interface MondeMesures {
  adm: Acteur;
  c: Acteur;
  h: Acteur;
  k: Acteur;
  l: Acteur;
  alice: Acteur;
  dave: Acteur;
  erin: Acteur;
  dev: number;
  ops: number;
  pt: { id: number };
  q: { id: number };
  a1: { id: number; assignation: number };
  a2: { id: number; assignation: number };
  b1: { id: number; assignation: number };
}

async function nommer(ctx: TestCtx, a: Acteur, nom: string): Promise<Acteur> {
  await ctx.pool.query('UPDATE utilisateur SET nom = $2, capacite = 1 WHERE id = $1', [a.id, nom]);
  return a;
}

async function equipe(ctx: TestCtx, nom: string): Promise<number> {
  const { rows } = await ctx.pool.query<{ id: number }>(
    'INSERT INTO equipe (nom) VALUES ($1) RETURNING id',
    [nom],
  );
  return rows[0]!.id;
}

export async function planifier(ctx: TestCtx, assignation: number, jour: string, charge: number) {
  await ctx.pool.query(
    'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, $3)',
    [assignation, jour, charge],
  );
}

/** Feuille du lundi de `jour` (statut donné), validée pour le projet si `validee`, puis l'imputation. */
export async function imputer(
  ctx: TestCtx,
  ressource: Acteur,
  assignation: number,
  projetId: number,
  jour: string,
  statut: 'brouillon' | 'soumise' | 'validee',
  validateur: Acteur,
) {
  const { rows } = await ctx.pool.query<{ id: number }>(
    `INSERT INTO feuille_temps (ressource_id, lundi, statut) VALUES ($1, date_trunc('week', $2::date)::date, $3)
     ON CONFLICT (ressource_id, lundi) DO UPDATE SET statut = feuille_temps.statut RETURNING id`,
    [ressource.id, jour, statut],
  );
  if (statut === 'validee') {
    await ctx.pool.query(
      `INSERT INTO validation_feuille (feuille_id, projet_id, validateur_id, date) VALUES ($1, $2, $3, $4)
       ON CONFLICT DO NOTHING`,
      [rows[0]!.id, projetId, validateur.id, jour],
    );
  }
  await ctx.pool.query('INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, $2, 1)', [
    assignation,
    jour,
  ]);
}

export async function activite(
  ctx: TestCtx,
  par: Acteur,
  projetId: number,
  ressource: Acteur,
  nom: string,
  champs: Record<string, unknown> = {},
): Promise<{ id: number; assignation: number }> {
  const a = await creerActivite(ctx, par, projetId, { nom, ...champs });
  await ctx.pool.query(
    `INSERT INTO affectation_projet (projet_id, ressource_id, taux) VALUES ($1, $2, 100)
     ON CONFLICT DO NOTHING`,
    [projetId, ressource.id],
  );
  const s = await creerAssignation(ctx, par, a.id, ressource.id, { charge_assignee: 1 });
  return { id: a.id, assignation: s.id };
}

/**
 * SPEC §12.7 point 16 : équipe Dev 400 € du 01/01/2027 au 30/06/2027, Ops 300 € dès le 01/01/2027 ; Alice (Dev)
 * 600 € en 01/2027 et 700 € en 03/2027 ; Dave (Dev) et Erin (sans équipe) sans taux propre. PT « Projet test »
 * (OTP-T, chef C) : A1 « Conception » (vendu 6), A2 « Réalisation » (vendu 3). Q « Projet Q » (chef H) : B1 « Support ».
 */
export async function creerMondeMesures(ctx: TestCtx): Promise<MondeMesures> {
  const adm = await nommer(ctx, await creerActeur(ctx, 'adm@mes.test', 'administrateur'), 'Adm');
  const c = await nommer(ctx, await creerActeur(ctx, 'c@mes.test', 'chef_de_projet'), 'C');
  const h = await nommer(ctx, await creerActeur(ctx, 'h@mes.test', 'chef_de_projet'), 'H');
  const k = await nommer(ctx, await creerActeur(ctx, 'k@mes.test', 'chef_de_projet'), 'K');
  const l = await nommer(ctx, await creerActeur(ctx, 'l@mes.test', LEADER), 'L');
  const dev = await equipe(ctx, 'Dev');
  const ops = await equipe(ctx, 'Ops');
  await ctx.pool.query(
    `INSERT INTO taux_equipe (equipe_id, debut, fin, montant) VALUES ($1, '2027-01-01', '2027-06-30', 400), ($2, '2027-01-01', NULL, 300)`,
    [dev, ops],
  );
  const alice = await nommer(
    ctx,
    await creerActeur(ctx, 'alice@mes.test', 'ressource', true),
    'Alice',
  );
  const dave = await nommer(
    ctx,
    await creerActeur(ctx, 'dave@mes.test', 'ressource', true),
    'Dave',
  );
  const erin = await nommer(
    ctx,
    await creerActeur(ctx, 'erin@mes.test', 'ressource', true),
    'Erin',
  );
  await ctx.pool.query('UPDATE utilisateur SET equipe_id = $1 WHERE id = ANY($2::int[])', [
    dev,
    [alice.id, dave.id],
  ]);
  await poserTaux(ctx, alice.id, [
    ['2027-01-01', '2027-01-31', 600],
    ['2027-03-01', '2027-03-31', 700],
  ]);

  const pt = await creerProjet(ctx, adm, {
    code: 'PT',
    nom: 'Projet test',
    otp: 'OTP-T',
    chef_id: c.id,
  });
  const q = await creerProjet(ctx, adm, { code: 'Q', nom: 'Projet Q', chef_id: h.id });
  const a1 = await activite(ctx, adm, pt.id, alice, 'Conception', { charge_vendue: 6 });
  const a2 = await activite(ctx, adm, pt.id, dave, 'Réalisation', { charge_vendue: 3 });
  const b1 = await activite(ctx, adm, q.id, erin, 'Support');

  await imputer(ctx, alice, a1.assignation, pt.id, '2027-01-15', 'validee', adm);
  await imputer(ctx, alice, a1.assignation, pt.id, '2027-02-12', 'soumise', adm);
  await imputer(ctx, alice, a1.assignation, pt.id, '2027-02-17', 'brouillon', adm);
  await planifier(ctx, a1.assignation, '2027-02-22', 0.5);
  await planifier(ctx, a1.assignation, '2027-03-15', 1);
  await imputer(ctx, dave, a2.assignation, pt.id, '2027-01-14', 'validee', adm);
  await imputer(ctx, dave, a2.assignation, pt.id, '2027-01-15', 'validee', adm);
  await planifier(ctx, a2.assignation, '2027-03-15', 1);
  await planifier(ctx, a2.assignation, '2027-07-15', 1);
  await imputer(ctx, erin, b1.assignation, q.id, '2027-02-10', 'validee', adm);

  return { adm, c, h, k, l, alice, dave, erin, dev, ops, pt, q, a1, a2, b1 };
}

/** Chef lecteur de PT : chef sans écriture sur PT, affecté en ressource à PT (D-148 (9)). */
export async function chefLecteurDePt(ctx: TestCtx, m: MondeMesures): Promise<Acteur> {
  const lecteur = await creerActeur(ctx, 'lecteur@mes.test', 'chef_de_projet', true);
  await affecter(ctx, m.pt.id, lecteur.id);
  return lecteur;
}

/** Statut attendu, base inchangée (empreinte de toutes les tables, sessions exceptées). */
export async function sansEffet(
  ctx: TestCtx,
  statut: number,
  requete: () => Promise<LightMyRequestResponse>,
  libelle = '',
): Promise<LightMyRequestResponse> {
  const avant = await empreinte(ctx);
  const res = await requete();
  expect(res.statusCode, `${libelle} ${res.body}`.trim()).toBe(statut);
  expect(await empreinte(ctx), `base inchangée ${libelle}`.trim()).toEqual(avant);
  return res;
}

export { appel };

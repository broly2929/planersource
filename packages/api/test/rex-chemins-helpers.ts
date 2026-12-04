// Jeu de SPEC « Chemin des parents : Accueil et Pilotage (rex-chemins, D-343) », cas CRA et CRP : projet « Alpha »
// (CH1, chef A) : « Phase » 1 (« Étude » 1.1, « Maquette » 1.2), « Lot » 2 > « Sous-lot » 2.1 > « Test » 2.1.1 ;
// sous-projet « Beta » (CH2, chef B) : « Réalisation » 1 ; les quatre activités feuilles assignées à Alice.
// Débuts planifiés : Étude 04/01/2027, Test 05/01, Maquette 06/01, Réalisation 07/01. Travail planifié de 01/2027 :
// Étude 3, Maquette 2, Test 1, Réalisation 4.
import type { TestCtx } from './helpers.js';
import { creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import { creerActivite } from './lot1-t2-helpers.js';
import { LEADER, activite, planifier } from './mesures-helpers.js';

export interface MondeChemins {
  adm: Acteur;
  chefA: Acteur;
  chefB: Acteur;
  leader: Acteur;
  alice: Acteur;
  alpha: { id: number };
  beta: { id: number };
  etude: { id: number; assignation: number };
  maquette: { id: number; assignation: number };
  test: { id: number; assignation: number };
  realisation: { id: number; assignation: number };
}

async function nommer(ctx: TestCtx, a: Acteur, nom: string): Promise<Acteur> {
  await ctx.pool.query('UPDATE utilisateur SET nom = $2, capacite = 1 WHERE id = $1', [a.id, nom]);
  return a;
}

const poserDates = (ctx: TestCtx, id: number, jour: string) =>
  ctx.pool.query('UPDATE activite SET debut_planifie = $1, fin_planifiee = $1 WHERE id = $2', [
    jour,
    id,
  ]);

export async function creerMondeChemins(ctx: TestCtx): Promise<MondeChemins> {
  const adm = await nommer(ctx, await creerActeur(ctx, 'adm@chm.test', 'administrateur'), 'Adm');
  const chefA = await nommer(ctx, await creerActeur(ctx, 'a@chm.test', 'chef_de_projet'), 'ChefA');
  const chefB = await nommer(ctx, await creerActeur(ctx, 'b@chm.test', 'chef_de_projet'), 'ChefB');
  const leader = await nommer(ctx, await creerActeur(ctx, 'l@chm.test', LEADER), 'Leader');
  const alice = await nommer(
    ctx,
    await creerActeur(ctx, 'alice@chm.test', 'ressource', true),
    'Alice',
  );
  const alpha = await creerProjet(ctx, adm, { code: 'CH1', nom: 'Alpha', chef_id: chefA.id });
  const phase = await creerActivite(ctx, adm, alpha.id, { nom: 'Phase' });
  const lot = await creerActivite(ctx, adm, alpha.id, { nom: 'Lot' });
  const sousLot = await creerActivite(ctx, adm, alpha.id, { nom: 'Sous-lot', parent_id: lot.id });
  const etude = await activite(ctx, adm, alpha.id, alice, 'Étude', { parent_id: phase.id });
  const maquette = await activite(ctx, adm, alpha.id, alice, 'Maquette', { parent_id: phase.id });
  const test = await activite(ctx, adm, alpha.id, alice, 'Test', { parent_id: sousLot.id });
  const beta = await creerProjet(ctx, adm, {
    code: 'CH2',
    nom: 'Beta',
    chef_id: chefB.id,
    parent_id: alpha.id,
  });
  const realisation = await activite(ctx, adm, beta.id, alice, 'Réalisation');
  await poserDates(ctx, etude.id, '2027-01-04');
  await poserDates(ctx, test.id, '2027-01-05');
  await poserDates(ctx, maquette.id, '2027-01-06');
  await poserDates(ctx, realisation.id, '2027-01-07');
  await planifier(ctx, etude.assignation, '2027-01-05', 3);
  await planifier(ctx, maquette.assignation, '2027-01-06', 2);
  await planifier(ctx, test.assignation, '2027-01-07', 1);
  await planifier(ctx, realisation.assignation, '2027-01-08', 4);
  return { adm, chefA, chefB, leader, alice, alpha, beta, etude, maquette, test, realisation };
}

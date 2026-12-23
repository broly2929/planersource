// Lot sur-mesure-1 (D-508) : jeu de données de SPEC §12.8 point 11 (SPM-A à SPM-G). J = 15/02/2027, exercice en avril.
import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import type { TestCtx } from './helpers.js';
import { appel, creerActeur, type Acteur } from './lot1-helpers.js';
import { LEADER } from './droits-helpers.js';
import { equipe, imputer, nommer, planifier } from './pilotage-helpers.js';

export const J = '2027-02-15';
export const INVALIDE = { erreur: 'Données invalides' };
export const INTERDIT = { erreur: 'Interdit' };
export const NON_AUTH = { erreur: 'Non authentifié' };

export interface Reponse {
  date_lecture: string;
  dimensions: string[];
  colonnes: { cle: string; libelle: string | null }[];
  lignes: { libelles: (string | null)[]; valeurs: number[]; total: number }[];
  totaux: number[];
  total: number;
  nb_lignes: number;
}

/** Activité (ou sous-activité) posée par SQL ; renvoie son identifiant. */
export async function activite(
  ctx: TestCtx,
  projetId: number,
  nom: string,
  rang: number,
  parentId: number | null = null,
): Promise<number> {
  const { rows } = await ctx.pool.query<{ id: number }>(
    `INSERT INTO element (projet_id, type, parent_id, rang, nom) VALUES ($1, 'activite', $2, $3, $4) RETURNING id`,
    [projetId, parentId, rang, nom],
  );
  await ctx.pool.query('INSERT INTO activite (id) VALUES ($1)', [rows[0]!.id]);
  return rows[0]!.id;
}

/** Assigne (et affecte si besoin) une personne à une activité, par SQL ; renvoie l'assignation. */
export async function assigner(
  ctx: TestCtx,
  projetId: number,
  activiteId: number,
  ressourceId: number,
): Promise<number> {
  await ctx.pool.query(
    `INSERT INTO affectation_projet (projet_id, ressource_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
    [projetId, ressourceId],
  );
  const { rows } = await ctx.pool.query<{ id: number }>(
    `INSERT INTO assignation (activite_id, projet_id, ressource_id, charge_assignee, reste_a_faire)
     VALUES ($1, $2, $3, 1, 1) RETURNING id`,
    [activiteId, projetId, ressourceId],
  );
  return rows[0]!.id;
}

export async function creerProjetSql(
  ctx: TestCtx,
  code: string,
  nom: string,
  chefId: number,
  o: { otp?: string; parent?: number; modele?: boolean } = {},
): Promise<number> {
  const { rows } = await ctx.pool.query<{ id: number }>(
    `INSERT INTO projet (code, nom, chef_id, date_debut, otp, parent_id, est_modele)
     VALUES ($1, $2, $3, '2026-01-01', $4, $5, $6) RETURNING id`,
    [code, nom, chefId, o.otp ?? null, o.parent ?? null, o.modele ?? false],
  );
  return rows[0]!.id;
}

export interface MondeSurMesure {
  admin: Acteur;
  chef: Acteur;
  autreChef: Acteur;
  leader: Acteur;
  controleur: Acteur;
  alice: Acteur;
  bob: Acteur;
  carol: Acteur;
  dev: number;
  ops: number;
  p1: number;
  p2: number;
  noyau: number;
}

export async function mondeSurMesure(ctx: TestCtx): Promise<MondeSurMesure> {
  const acteur = async (nom: string, role: Parameters<typeof creerActeur>[2], ressource = false) =>
    nommer(ctx, await creerActeur(ctx, `${nom.toLowerCase()}@spm.test`, role, ressource), nom);
  const admin = await acteur('Admin', 'administrateur');
  const chef = await acteur('Chefdep', 'chef_de_projet');
  const autreChef = await acteur('Autrechef', 'chef_de_projet');
  const leader = await acteur('Leader', LEADER);
  const controleur = await acteur('Controleur', 'controleur_gestion' as unknown as typeof LEADER);
  const alice = await acteur('Alice', 'ressource', true);
  const bob = await acteur('Bob', 'ressource', true);
  const carol = await acteur('Carol', 'ressource', true);
  const reglage = await appel(ctx, admin).patch('/api/parametres', { exercice_debut: 4 });
  expect(reglage.statusCode, reglage.body).toBe(200);
  const dev = await equipe(ctx, 'Dev');
  const ops = await equipe(ctx, 'Ops');
  await ctx.pool.query('UPDATE utilisateur SET equipe_id = $2 WHERE id = $1', [alice.id, dev]);
  await ctx.pool.query('UPDATE utilisateur SET equipe_id = $2 WHERE id = $1', [bob.id, ops]);

  const p1 = await creerProjetSql(ctx, 'P1', 'Projet un', chef.id, { otp: 'OTP-A' });
  const p2 = await creerProjetSql(ctx, 'P2', 'Projet deux', chef.id);
  const developpement = await activite(ctx, p1, 'Développement', 1);
  const noyau = await activite(ctx, p1, 'Noyau', 1, developpement);
  const ecran = await activite(ctx, p1, 'Écran', 2, developpement);
  const recette = await activite(ctx, p1, 'Recette', 2);
  const etude = await activite(ctx, p2, 'Étude', 1);

  const noyauAlice = await assigner(ctx, p1, noyau, alice.id);
  await imputer(ctx, noyauAlice, '2027-01-11', 2);
  await imputer(ctx, noyauAlice, '2027-02-10', 3);
  await imputer(ctx, noyauAlice, '2027-02-20', 1);
  await planifier(ctx, noyauAlice, '2027-03-10', 4);
  await planifier(ctx, noyauAlice, '2027-04-12', 2);
  await imputer(ctx, await assigner(ctx, p1, noyau, bob.id), '2027-01-12', 1);
  await planifier(ctx, await assigner(ctx, p1, ecran, bob.id), '2027-04-20', 5);
  const recetteCarol = await assigner(ctx, p1, recette, carol.id);
  await imputer(ctx, recetteCarol, '2027-02-01', 2.5);
  await planifier(ctx, recetteCarol, '2027-03-01', 1.5);
  const etudeAlice = await assigner(ctx, p2, etude, alice.id);
  await imputer(ctx, etudeAlice, '2026-12-15', 1);
  await planifier(ctx, etudeAlice, '2027-05-03', 3);
  return { admin, chef, autreChef, leader, controleur, alice, bob, carol, dev, ops, p1, p2, noyau };
}

export const lire = (ctx: TestCtx, qui: Acteur | undefined, requete: string) =>
  appel(ctx, qui).get(`/api/pilotage/sur-mesure?${requete}`);

export const corps = (r: LightMyRequestResponse): Reponse => {
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Reponse;
};

/** Forme compacte d'un tableau : colonnes, puis [libellés…, valeurs…, total] par ligne, puis totaux. */
export const compact = (r: Reponse) => ({
  colonnes: r.colonnes.map((c) => c.libelle ?? c.cle),
  lignes: r.lignes.map((l) => [...l.libelles, ...l.valeurs, l.total]),
  totaux: [...r.totaux, r.total],
});

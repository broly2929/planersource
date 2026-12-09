// Révision (D-271, D-416) : `CLES_MODELE` gagne `periode` (MDV-3-r1, MDV-4-r1, MDV-5-r1).
// Lot vues-1 (D-354) : aides des tests MDV-n. Valeurs de SPEC §12.7 points 18 à 21.
import type { LightMyRequestResponse } from 'fastify';
import { expect } from 'vitest';
import type { TestCtx } from './helpers.js';
import { appel, creerActeur, type Acteur, type Corps } from './lot1-helpers.js';
import { LEADER } from './droits-helpers.js';
import { empreinte } from './lot2a-helpers.js';

export const CLES_MODELE = [
  'affichage',
  'colonnes',
  'cree_le',
  'equipe',
  'id',
  'modifie_le',
  'nom',
  'periode',
  'regroupement',
];
export const INVALIDE = { erreur: 'Données invalides' };
export const INTERDIT = { erreur: 'Interdit' };
export const NON_AUTH = { erreur: 'Non authentifié' };
export const INTROUVABLE = { erreur: 'Modèle de vue introuvable' };
export const NOM_EXISTANT = { erreur: 'Nom déjà utilisé', code: 'nom_existant' };
export const PLAFOND = { erreur: 'Plafond de modèles atteint', code: 'plafond_atteint' };

export interface Modele {
  id: number;
  nom: string;
  affichage: string;
  regroupement: string;
  colonnes: string[];
  equipe: number | 'aucune' | null;
  cree_le: string;
  modifie_le: string;
}

export const contenu = (o: Corps = {}): Corps => ({
  affichage: 'charge',
  regroupement: 'ressource',
  colonnes: [],
  ...o,
});

export const complet = (nom: string, o: Corps = {}): Corps => ({ nom, ...contenu(o) });

export interface Comptes {
  admin: Acteur;
  chef: Acteur;
  leader: Acteur;
  ressource: Acteur;
}

/** Quatre comptes : administrateur, chef de projet, leader métier, ressource. */
export async function comptes(ctx: TestCtx): Promise<Comptes> {
  return {
    admin: await creerActeur(ctx, 'admin@example.test', 'administrateur'),
    chef: await creerActeur(ctx, 'chef@example.test', 'chef_de_projet'),
    leader: await creerActeur(ctx, 'leader@example.test', LEADER, true),
    ressource: await creerActeur(ctx, 'res@example.test', 'ressource', true),
  };
}

/** POST /api/modeles-vue, 201 attendu. */
export async function creer(
  ctx: TestCtx,
  qui: Acteur,
  nom: string,
  o: Corps = {},
): Promise<Modele> {
  const r = await appel(ctx, qui).post('/api/modeles-vue', complet(nom, o));
  expect(r.statusCode, r.body).toBe(201);
  return r.json() as Modele;
}

/** Insère n modèles en base pour un compte (hors API) : « M01 », « M02 »… */
export async function remplir(ctx: TestCtx, compte: number, n: number): Promise<void> {
  await ctx.pool.query(
    `INSERT INTO modele_vue (compte, nom, affichage, regroupement, colonnes)
     SELECT $1, 'M' || lpad(g::text, 2, '0'), 'charge', 'ressource', '{}' FROM generate_series(1, $2) g`,
    [compte, n],
  );
}

/** Refus : code, corps exact, base entière inchangée. */
export async function refus(
  ctx: TestCtx,
  envoi: () => Promise<LightMyRequestResponse>,
  code: number,
  attendu: Corps,
  libelle: string,
): Promise<void> {
  const avant = await empreinte(ctx);
  const res = await envoi();
  expect(res.statusCode, `${libelle} ${res.body}`).toBe(code);
  expect(res.json(), libelle).toEqual(attendu);
  expect(await empreinte(ctx), `base inchangée : ${libelle}`).toEqual(avant);
}

// Lots interco (D-533 à D-536) : aides communes des tests de SPEC §14.
import { expect } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import type { TestCtx } from './helpers.js';
import { appel, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import { LEADER } from './droits-helpers.js';
import { creerActivite, creerAssignation, creerJalon } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';

export const JOUR = '2027-01-15';
export const V1 = '/api/v1/planning';
export const CONTROLEUR = 'controleur_gestion' as unknown as Parameters<typeof creerActeur>[2];

export interface Source {
  admin: Acteur;
  chef: Acteur;
  leader: Acteur;
  controleur: Acteur;
  alice: Acteur;
  /** Racine donnée, son sous-projet, une autre racine. */
  p: { id: number };
  sous: { id: number };
  autre: { id: number };
  jalon: { id: number };
}

/** Racine P (activité, 5 j dont 2 réalisés ; jalon au 10/02/2027), sous-projet (3 j), autre racine avec un jalon. */
export async function creerSource(ctx: TestCtx): Promise<Source> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
  const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
  const controleur = await creerActeur(ctx, 'ctg@example.test', CONTROLEUR);
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const p = await creerProjet(ctx, admin, { code: 'SRC', nom: 'Socle', chef_id: chef.id });
  const sous = await creerProjet(ctx, admin, {
    code: 'SRC-1',
    nom: 'Lot un',
    chef_id: chef.id,
    parent_id: p.id,
  });
  const autre = await creerProjet(ctx, admin, { code: 'AUT', nom: 'Secret', chef_id: chef.id });
  for (const x of [p, sous]) {
    const r = await appel(ctx, admin).post(`/api/projets/${x.id}/affectations`, {
      ressource_id: alice.id,
    });
    expect(r.statusCode, r.body).toBe(201);
  }
  const a = await creerActivite(ctx, admin, p.id, { nom: 'Analyse confidentielle' });
  const s = await creerAssignation(ctx, admin, a.id, alice.id, { charge_assignee: 5 });
  await ctx.pool.query(
    'UPDATE assignation SET charge_reelle = 2, reste_a_faire = 3 WHERE id = $1',
    [s.id],
  );
  const b = await creerActivite(ctx, admin, sous.id, { nom: 'Suite' });
  await creerAssignation(ctx, admin, b.id, alice.id, { charge_assignee: 3 });
  const jalon = await creerJalon(ctx, admin, p.id, {
    nom: 'Livraison',
    type: 'fixe',
    date_validee: '2027-02-10',
  });
  await creerJalon(ctx, admin, autre.id, { nom: 'Autre jalon' });
  return { admin, chef, leader, controleur, alice, p, sous, autre, jalon };
}

export interface Jeton {
  id: number;
  nom: string;
  expire_le: string;
  jeton: string;
}

export async function donnerAcces(
  ctx: TestCtx,
  s: Source,
  champs: Record<string, unknown> = {},
): Promise<Jeton> {
  const r = await appel(ctx, s.admin).post('/api/jetons-instance', {
    nom: 'Site B',
    expire_le: '2027-12-31',
    projets: [s.p.id],
    ...champs,
  });
  expect(r.statusCode, r.body).toBe(201);
  return r.json() as Jeton;
}

/** Refus : statut, corps attendu, base inchangée. */
export async function refus(
  ctx: TestCtx,
  statut: number,
  envoyer: () => Promise<LightMyRequestResponse>,
  attendu?: Record<string, unknown>,
  libelle = '',
): Promise<void> {
  const avant = await empreinte(ctx);
  const res = await envoyer();
  expect(res.statusCode, `${libelle} ${res.body}`).toBe(statut);
  if (attendu) expect(res.json(), libelle).toMatchObject(attendu);
  expect(await empreinte(ctx), `base inchangée ${libelle}`).toEqual(avant);
}

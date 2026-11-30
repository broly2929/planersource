import { expect } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import type { TestCtx } from './helpers.js';
import {
  affecter,
  appel,
  creerActeur,
  creerProjet,
  type Acteur,
  type Corps,
} from './lot1-helpers.js';
import { creerActivite, creerAssignation } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';

/** Lot plan-de-charge-detail (D-317) : jeux de données communs aux tests VCF et VCP. */

export const LEADER = 'leader_metier' as unknown as 'ressource';
export const MOIS_2027 = [
  '2027-01',
  '2027-02',
  '2027-03',
  '2027-04',
  '2027-05',
  '2027-06',
  '2027-07',
  '2027-08',
  '2027-09',
  '2027-10',
  '2027-11',
  '2027-12',
];
/** Disponible d'une ressource de capacité 1, calendrier par défaut (exemple de D-160 point 3). */
export const DISPONIBLE_2027 = [21, 20, 23, 22, 21, 22, 22, 22, 22, 21, 22, 23];

let n = 0;

/** Utilisateur de nom donné ; ressource par défaut, actif, capacité 1, calendrier par défaut. */
export async function utilisateur(
  ctx: TestCtx,
  nom: string,
  role: 'administrateur' | 'chef_de_projet' | 'ressource' = 'ressource',
  options: { ressource?: boolean; actif?: boolean; equipe?: number | null } = {},
): Promise<Acteur> {
  n += 1;
  const a = await creerActeur(
    ctx,
    `vc${n}@vc.test`,
    role,
    options.ressource ?? role === 'ressource',
  );
  await ctx.pool.query(
    'UPDATE utilisateur SET nom = $2, capacite = 1, actif = $3, equipe_id = $4 WHERE id = $1',
    [a.id, nom, options.actif ?? true, options.equipe ?? null],
  );
  return a;
}

export const admin = (ctx: TestCtx) => utilisateur(ctx, 'Admin', 'administrateur');

export async function equipe(ctx: TestCtx, nom: string): Promise<number> {
  const { rows } = await ctx.pool.query<{ id: number }>(
    'INSERT INTO equipe (nom) VALUES ($1) RETURNING id',
    [nom],
  );
  return rows[0]!.id;
}

export async function projet(
  ctx: TestCtx,
  par: Acteur,
  code: string,
  nom: string,
  champs: Corps = {},
): Promise<{ id: number; code: string; nom: string }> {
  const p = await creerProjet(ctx, par, { code, nom, chef_id: par.id, ...champs });
  return { id: p.id, code, nom };
}

/** Activité de nom donné dans le projet, assignée à la ressource ; renvoie l'activité et l'assignation. */
export async function activite(
  ctx: TestCtx,
  par: Acteur,
  projetId: number,
  ressource: Acteur,
  nom: string,
  champs: Corps = {},
): Promise<{ element_id: number; assignation: number }> {
  await ctx.pool.query(
    `INSERT INTO affectation_projet (projet_id, ressource_id, taux) VALUES ($1, $2, 100)
     ON CONFLICT DO NOTHING`,
    [projetId, ressource.id],
  );
  const a = await creerActivite(ctx, par, projetId, { nom, ...champs });
  const s = await creerAssignation(ctx, par, a.id as number, ressource.id, { charge_assignee: 1 });
  return { element_id: a.id as number, assignation: s.id as number };
}
export { affecter };

export const planifier = (ctx: TestCtx, assignation: number, jour: string, charge: number) =>
  ctx.pool.query(
    'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, $3)',
    [assignation, jour, charge],
  );

export const imputer = async (
  ctx: TestCtx,
  ressource: Acteur,
  assignation: number,
  lundi: string,
  jour: string,
  charge: number,
) => {
  await ctx.pool.query(
    `INSERT INTO feuille_temps (ressource_id, lundi, statut) VALUES ($1, $2, 'brouillon')
     ON CONFLICT DO NOTHING`,
    [ressource.id, lundi],
  );
  await ctx.pool.query(
    'INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, $2, $3)',
    [assignation, jour, charge],
  );
};

/**
 * Jeu de l'exemple de D-160 point 3, P1 en deux activités (SPEC « Vues de charge », point 7) :
 * Alice (équipe « Dev ») ; P1 « Projet un » : « Analyse » planifié 1,5 le 05/01/2027, « Recette » imputé 0,5
 * le 12/01/2027 ; P2 « Projet deux » : « Développement » planifié 19,5 le 06/01/2027.
 */
export async function jeuExemple(ctx: TestCtx) {
  const a = await admin(ctx);
  const dev = await equipe(ctx, 'Dev');
  const alice = await utilisateur(ctx, 'Alice', 'ressource', { equipe: dev });
  const p1 = await projet(ctx, a, 'P1', 'Projet un');
  const p2 = await projet(ctx, a, 'P2', 'Projet deux');
  const analyse = await activite(ctx, a, p1.id, alice, 'Analyse');
  const recette = await activite(ctx, a, p1.id, alice, 'Recette');
  const dvt = await activite(ctx, a, p2.id, alice, 'Développement');
  await planifier(ctx, analyse.assignation, '2027-01-05', 1.5);
  await planifier(ctx, dvt.assignation, '2027-01-06', 19.5);
  await imputer(ctx, alice, recette.assignation, '2027-01-11', '2027-01-12', 0.5);
  return { admin: a, dev, alice, p1, p2, analyse, recette, dvt };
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

export { appel, creerActeur };

// Lot param-1 (D-376) : aides des tests des paramètres (PRM, LGO, MON, BAN).
import { createHash } from 'node:crypto';
import type { LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { expect, vi } from 'vitest';
import { creerActeur, type Acteur } from './lot1-helpers.js';
import { releve, type TestCtx } from './helpers.js';

export interface Acteurs {
  adm: Acteur;
  chef: Acteur;
  res: Acteur;
}

export async function creerActeurs(ctx: TestCtx): Promise<Acteurs> {
  const adm = await creerActeur(ctx, 'adm@param.fr', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@param.fr', 'chef_de_projet');
  const res = await creerActeur(ctx, 'res@param.fr', 'ressource', true);
  return { adm, chef, res };
}

export const publique = (ctx: TestCtx, entetes: Record<string, string> = {}) =>
  ctx.app.inject({ method: 'GET', url: '/api/parametres/public', headers: entetes });

export const lire = (ctx: TestCtx, qui?: Acteur) =>
  ctx.app.inject({
    method: 'GET',
    url: '/api/parametres',
    headers: qui ? { cookie: qui.cookie } : {},
  });

export const patcher = (ctx: TestCtx, qui: Acteur | undefined, corps: unknown) =>
  ctx.app.inject({
    method: 'PATCH',
    url: '/api/parametres',
    headers: qui ? { cookie: qui.cookie } : {},
    payload: corps as object,
  });

export const envoyerLogo = (
  ctx: TestCtx,
  qui: Acteur | undefined,
  variante: 'clair' | 'sombre',
  octets: Buffer,
) =>
  ctx.app.inject({
    method: 'PUT',
    url: `/api/parametres/logo/${variante}`,
    headers: {
      'content-type': 'application/octet-stream',
      ...(qui ? { cookie: qui.cookie } : {}),
    },
    payload: octets,
  });

export const retirer = (ctx: TestCtx, qui: Acteur | undefined, url: string) =>
  ctx.app.inject({ method: 'DELETE', url, headers: qui ? { cookie: qui.cookie } : {} });

/** Nombre de requêtes SQL qui touchent la table `parametres` pendant `action` (toute connexion du processus). */
export async function lecturesParametres(action: () => Promise<unknown>): Promise<number> {
  const original = pg.Client.prototype.query;
  let n = 0;
  const espion = vi
    .spyOn(pg.Client.prototype, 'query')
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    .mockImplementation(function (this: pg.Client, ...args: any[]) {
      const sql = typeof args[0] === 'string' ? args[0] : String(args[0]?.text ?? '');
      if (/\bparametres\b/i.test(sql)) n += 1;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return (original as any).apply(this, args);
    } as typeof original);
  try {
    await action();
  } finally {
    espion.mockRestore();
  }
  return n;
}

const SIGNATURE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const SIGNATURE_JPEG = Buffer.from([0xff, 0xd8, 0xff]);

/** Fichier de `taille` octets commençant par la signature donnée ; `graine` distingue deux contenus. */
function fichier(signature: Buffer, taille: number, graine = 0): Buffer {
  const b = Buffer.alloc(taille, graine);
  signature.copy(b);
  return b;
}
export const png = (taille = 200, graine = 1) => fichier(SIGNATURE_PNG, taille, graine);
export const jpeg = (taille = 200, graine = 1) => fichier(SIGNATURE_JPEG, taille, graine);
export function webp(taille = 200, graine = 1): Buffer {
  const b = Buffer.alloc(taille, graine);
  b.write('RIFF', 0, 'latin1');
  b.write('WEBP', 8, 'latin1');
  return b;
}

export const version = (octets: Buffer) =>
  createHash('sha256').update(octets).digest('hex').slice(0, 16);

/** Relevé de la table `parametres` et de l'historique : base inchangée après un refus (D-142 (2)). */
export const etatBase = async (ctx: TestCtx) => ({
  parametres: await releve(ctx, 'parametres'),
  historique: await releve(ctx, 'historique'),
});

/**
 * Refus sans effet : statut attendu, base (paramètres et historique) identique, et cache intact : une
 * lecture publique faite après le refus ne relit pas la table.
 */
export async function refusParametres(
  ctx: TestCtx,
  statut: number,
  requete: () => Promise<LightMyRequestResponse>,
  libelle = '',
): Promise<LightMyRequestResponse> {
  await publique(ctx); // cache chaud
  const avant = await etatBase(ctx);
  const reponse = await requete();
  expect(reponse.statusCode, libelle).toBe(statut);
  expect(await etatBase(ctx), `base inchangée ${libelle}`.trim()).toEqual(avant);
  const lectures = await lecturesParametres(() => publique(ctx));
  expect(lectures, `cache non invalidé ${libelle}`.trim()).toBe(0);
  return reponse;
}

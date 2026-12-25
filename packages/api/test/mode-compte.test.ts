// Lot projet-code-mode (D-524) : mode d'affichage gardé sur le compte (SPEC §8 « Paramètres » point 7), MOC-1 et MOC-2.
import { describe, expect, it } from 'vitest';
import { MOT_DE_PASSE, useTestApp } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import { creerActeurs } from './parametres-helpers.js';

describe('Mode d’affichage du compte (SPEC §8 point 7)', () => {
  const ctx = useTestApp(() => '2026-12-24');

  const moi = async (qui: Acteur) =>
    (
      await ctx.app.inject({
        method: 'GET',
        url: '/api/auth/me',
        headers: { cookie: qui.cookie },
      })
    ).json() as { mode: string | null };
  const choisir = (qui: Acteur | undefined, corps: unknown, origin?: string) =>
    ctx.app.inject({
      method: 'PATCH',
      url: '/api/auth/mode',
      headers: { ...(qui ? { cookie: qui.cookie } : {}), ...(origin ? { origin } : {}) },
      payload: corps as object,
    });
  const modes = async () =>
    (await ctx.pool.query('SELECT id, mode_affichage FROM utilisateur ORDER BY id')).rows;

  it('MOC-1 : choisi, retiré, rendu par la connexion et `me`, propre à chaque compte', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    expect((await moi(chef)).mode).toBeNull();
    for (const mode of ['origine', 'organisation', 'sombre']) {
      const r = await choisir(chef, { mode });
      expect(r.statusCode, r.body).toBe(204);
      expect((await moi(chef)).mode).toBe(mode);
    }
    expect((await moi(res)).mode).toBeNull();
    const connexion = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'chef@param.fr', mot_de_passe: MOT_DE_PASSE },
    });
    expect(connexion.json().mode).toBe('sombre');
    const liste = await ctx.app.inject({
      method: 'GET',
      url: '/api/utilisateurs',
      headers: { cookie: adm.cookie },
    });
    for (const u of liste.json() as object[]) {
      expect(u).not.toHaveProperty('mode');
      expect(u).not.toHaveProperty('mode_affichage');
    }
    expect((await choisir(chef, { mode: null })).statusCode).toBe(204);
    expect((await moi(chef)).mode).toBeNull();
  });

  it('MOC-2 : refus, rien n’est écrit ; un compte supprimé ne garde pas son mode', async () => {
    const { adm, chef, res } = await creerActeurs(ctx);
    expect((await choisir(res, { mode: 'sombre' })).statusCode).toBe(204);
    const avant = await modes();
    const statut = async (...a: Parameters<typeof choisir>) => (await choisir(...a)).statusCode;
    expect(await statut(undefined, { mode: 'sombre' })).toBe(401);
    for (const corps of [{}, { mode: 'clair' }, { mode: 1 }, { mode: 'sombre', id: 1 }]) {
      expect(await statut(chef, corps), JSON.stringify(corps)).toBe(400);
    }
    expect(await statut(chef, { mode: 'sombre' }, 'https://ailleurs.test')).toBe(403);
    await ctx.pool.query('UPDATE utilisateur SET doit_changer_mot_de_passe = true WHERE id = $1', [
      chef.id,
    ]);
    expect(await statut(chef, { mode: 'sombre' })).toBe(403);
    expect(await modes()).toEqual(avant);

    const r = await ctx.app.inject({
      method: 'DELETE',
      url: `/api/utilisateurs/${res.id}`,
      headers: { cookie: adm.cookie },
    });
    expect(r.statusCode, r.body).toBe(204);
    expect((await modes()).find((u) => u.id === res.id)).toMatchObject({ mode_affichage: null });
  });
});

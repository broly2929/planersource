// Lot interco-1 (D-533) : ICO-4 et ICO-5. SPEC §14 point 2 : `GET /api/v1/planning`, lecture par jeton.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel } from './lot1-helpers.js';
import { creerSource, donnerAcces, JOUR, refus, V1 } from './interco-helpers.js';

const REFUSE = { erreur: 'Jeton refusé' };

describe('API v1 entre instances (SPEC §14 point 2)', () => {
  const horloge = { jour: JOUR };
  const ctx = useTestApp(() => horloge.jour);
  const lire = (autorisation?: string, entetes: Record<string, string> = {}) =>
    ctx.app.inject({
      method: 'GET',
      url: V1,
      headers: { ...(autorisation ? { authorization: autorisation } : {}), ...entetes },
    });

  it('ICO-4 : forme exacte, sous-projets compris ; ni autre projet, ni activité, ni personne, ni montant', async () => {
    const s = await creerSource(ctx);
    await ctx.pool.query(
      `UPDATE projet SET debut_planifie = '2027-01-04', fin_planifiee = '2027-02-10' WHERE id = $1`,
      [s.p.id],
    );
    const { jeton } = await donnerAcces(ctx, s);
    const r = await lire(`Bearer ${jeton}`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({
      version: 1,
      instance: null,
      lu_le: expect.stringMatching(/^\d{4}-\d\d-\d\dT[\d:.]+Z$/) as string,
      projets: [
        {
          id: s.p.id,
          code: 'SRC',
          nom: 'Socle',
          parent_id: null,
          debut: '2027-01-04',
          fin: '2027-02-10',
          clos: false,
          charge: 5,
          reel: 2,
          reste: 3,
          jalons: [{ id: s.jalon.id, nom: 'Livraison', date: '2027-02-10' }],
        },
        {
          id: s.sous.id,
          code: 'SRC-1',
          nom: 'Lot un',
          parent_id: s.p.id,
          debut: null,
          fin: null,
          clos: false,
          charge: 3,
          reel: 0,
          reste: 3,
          jalons: [],
        },
      ],
    });
    for (const absent of ['AUT', 'Secret', 'Analyse', 'alice', 'ressource']) {
      expect(r.body).not.toContain(absent);
    }
    expect(r.headers['cache-control']).toBe('no-store');
    expect(r.headers['x-planersource-version']).toBeUndefined();
  });

  it('ICO-5 : jeton absent, mal formé, inconnu, expiré, révoqué, session seule : même 401 ; échecs répétés 429 ; dernier usage', async () => {
    horloge.jour = JOUR;
    const s = await creerSource(ctx);
    const { id, jeton } = await donnerAcces(ctx, s);
    const inconnu = `psi_${'A'.repeat(43)}`;
    await refus(ctx, 401, () => lire(), REFUSE);
    await refus(ctx, 401, () => lire(jeton), REFUSE);
    await refus(ctx, 401, () => lire('Bearer x'), REFUSE);
    await refus(ctx, 401, () => lire(`Bearer ${inconnu}`), REFUSE);
    await refus(ctx, 401, () => lire(undefined, { cookie: s.admin.cookie }), REFUSE);

    const usage = async () =>
      (await ctx.pool.query<{ u: Date | null }>('SELECT dernier_usage AS u FROM jeton_instance'))
        .rows[0]!.u;
    expect(await usage()).toBeNull();
    horloge.jour = '2027-12-31';
    expect((await lire(`Bearer ${jeton}`)).statusCode).toBe(200);
    expect(await usage()).not.toBeNull();
    horloge.jour = '2028-01-01';
    await refus(ctx, 401, () => lire(`Bearer ${jeton}`), REFUSE);
    horloge.jour = JOUR;
    // un jeton n'ouvre que l'API v1
    const autre = await ctx.app.inject({
      url: '/api/projets',
      headers: { authorization: `Bearer ${jeton}` },
    });
    expect(autre.statusCode).toBe(401);
    expect((await appel(ctx, s.admin).delete(`/api/jetons-instance/${id}`)).statusCode).toBe(204);
    await refus(ctx, 401, () => lire(`Bearer ${jeton}`), REFUSE);

    for (let i = 0; i < 5; i += 1) await lire(`Bearer ${inconnu}`);
    const bloque = await lire(`Bearer ${inconnu}`);
    expect(bloque.statusCode).toBe(429);
    expect(Number(bloque.headers['retry-after'])).toBeGreaterThan(0);
  });
});

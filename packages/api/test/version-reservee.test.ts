// Lot securite-5 (D-410 (2)), révise D-231 : version réservée aux personnes connectées. VSR-1, VSR-2.
import { describe, expect, it } from 'vitest';
import { login, MOT_DE_PASSE, releve, seedUser, useTestApp } from './helpers.js';

describe('Version réservée aux personnes connectées (D-410 (2))', () => {
  const ctx = useTestApp();

  it('VSR-1 : sans session, aucun numéro ni commit, ni dans le corps ni dans l’en-tête', async () => {
    await seedUser(ctx.pool, { email: 'alice@vsr.test', role: 'administrateur' });
    const avant = await releve(ctx, 'session');
    const reponses = [
      await ctx.app.inject({ method: 'GET', url: '/api/version' }),
      await ctx.app.inject({ method: 'GET', url: '/api/projets' }),
      await ctx.app.inject({ method: 'GET', url: '/api/inconnue' }),
      await ctx.app.inject({
        method: 'POST',
        url: '/api/auth/login',
        payload: { identifiant: 'alice@vsr.test', mot_de_passe: 'faux' },
      }),
    ];
    expect(reponses[0]!.statusCode).toBe(200);
    expect(reponses[0]!.json()).not.toHaveProperty('version');
    expect(reponses[0]!.json()).not.toHaveProperty('commit');
    expect(await releve(ctx, 'session')).toEqual(avant);
    const ok = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifiant: 'alice@vsr.test', mot_de_passe: MOT_DE_PASSE },
    });
    expect(ok.statusCode).toBe(200);
    reponses.push(ok);
    for (const r of reponses) {
      expect(r.headers['x-planersource-version'], r.body).toBeUndefined();
      expect(r.body).not.toMatch(/\d+\.\d+\.\d+/);
      expect(r.body).not.toContain('commit');
    }
  });

  it('VSR-2 : avec session, version et commit inchangés ; en-tête sur 200, 403 et 404', async () => {
    await seedUser(ctx.pool, { email: 'alice@vsr.test', role: 'administrateur' });
    const { cookie } = await login(ctx.app, 'alice@vsr.test');
    const headers = { cookie: cookie! };
    const v = await ctx.app.inject({ method: 'GET', url: '/api/version', headers });
    expect(v.statusCode).toBe(200);
    const corps = v.json() as { version: string; commit: string };
    expect(corps.version).toMatch(/^\d+\.\d+\.\d+$/);
    expect(typeof corps.commit).toBe('string');
    expect(v.headers['x-planersource-version']).toBe(corps.version);
    const inconnue = await ctx.app.inject({ method: 'GET', url: '/api/inconnue', headers });
    expect(inconnue.statusCode).toBe(404);
    expect(inconnue.headers['x-planersource-version']).toBe(corps.version);
    await ctx.pool.query('UPDATE utilisateur SET doit_changer_mot_de_passe = true');
    const bloque = await ctx.app.inject({ method: 'GET', url: '/api/projets', headers });
    expect(bloque.statusCode).toBe(403);
    expect(bloque.headers['x-planersource-version']).toBe(corps.version);
  });
});

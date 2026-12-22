// Lot rapidite-1 (D-412 (5), SEC-116) : BAT-1. Au plus 3 bilans prennent une connexion en même temps (1 qui calcule,
// 2 qui attendent le verrou) ; au-delà, 503 « Service occupé » immédiat, sans connexion : le pool n'est jamais épuisé.
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { releve, testConfig, testDbUrl, useTestApp } from './helpers.js';
import { J_FEVRIER, mondeArretes } from './arretes-helpers.js';

const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Lot rapidite-1 : bilans en attente du verrou (D-412 (5), SEC-116)', () => {
  const ctx = useTestApp(() => J_FEVRIER);

  it('BAT-1-r1 : 10 bilans simultanés sous verrou tenu : 3 au plus en attente, les autres 503 sans attendre, pool jamais épuisé', async () => {
    const m = await mondeArretes(ctx);
    const pool = new pg.Pool({ connectionString: testDbUrl() });
    const app = buildApp({
      pool,
      config: testConfig(),
      aujourdhui: () => J_FEVRIER,
      delaiVerrouCalcul: 2000,
    });
    await app.ready();
    const verrou = new pg.Client({ connectionString: testDbUrl() });
    await verrou.connect();
    const tables = async () => [
      ...(await releve(ctx, 'arrete')),
      ...(await releve(ctx, 'arrete_projet')),
      ...(await releve(ctx, 'arrete_ligne')),
    ];
    try {
      await verrou.query("SELECT pg_advisory_lock(hashtext('arretes'))");
      const avant = await tables();
      const debut = Date.now();
      const durees: number[] = [];
      const demandes = Array.from({ length: 10 }, (_, i) =>
        app
          .inject({
            method: 'POST',
            url: '/api/arretes',
            headers: { cookie: m.adm.cookie },
            payload: { nom: `Bilan ${i}`, date_arrete: J_FEVRIER },
          })
          .then((r) => {
            durees.push(Date.now() - debut);
            return r;
          }),
      );
      await attendre(700);
      // Pendant l'attente : au plus 3 connexions prises par les bilans, aucune demande en file, une autre route répond.
      expect(pool.totalCount - pool.idleCount).toBeLessThanOrEqual(3);
      expect(pool.waitingCount).toBe(0);
      const autre = await app.inject({
        method: 'GET',
        url: '/api/projets',
        headers: { cookie: m.adm.cookie },
      });
      expect(autre.statusCode).toBe(200);
      expect(Date.now() - debut).toBeLessThan(1900);
      const reponses = await Promise.all(demandes);
      expect(reponses.map((r) => r.statusCode)).toEqual(Array(10).fill(503));
      for (const r of reponses) expect(r.json()).toEqual({ erreur: 'Service occupé' });
      // révision -r1 (D-453), SPEC §8 rapidite-1 point 4
      for (const r of reponses) expect(r.headers['retry-after']).toBe('5');
      // 7 refus immédiats (moins d'1 s), 3 refus après le délai d'attente du verrou
      durees.sort((a, b) => a - b);
      expect(durees.slice(0, 7).every((d) => d < 1000)).toBe(true);
      expect(durees.slice(7).every((d) => d >= 1900)).toBe(true);
      expect(await tables()).toEqual(avant);
    } finally {
      await verrou.end();
      await app.close();
      await pool.end();
    }
  }, 20000);
});

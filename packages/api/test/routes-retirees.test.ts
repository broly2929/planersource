import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { appel, creerActeur } from './lot1-helpers.js';
import { empreinte } from './lot2a-helpers.js';

/**
 * Anciennes routes retirées (D-345, SPEC §12.7 point 5) : RTE-1 à RTE-4.
 * Chaque adresse répond 404 à un administrateur connecté, base inchangée.
 */
describe('routes retirées (D-345)', () => {
  const ctx = useTestApp();
  const cas: [string, string][] = [
    ['RTE-1', '/api/plan-de-charge?debut=2027-01'],
    ['RTE-2', '/api/plan-de-charge/export?debut=2027-01'],
    ['RTE-3', '/api/couts?debut=2027-01'],
    ['RTE-4', '/api/couts/export?debut=2027-01'],
  ];
  for (const [id, adresse] of cas) {
    it(`${id} : GET ${adresse.split('?')[0]} répond 404, base inchangée`, async () => {
      const admin = await creerActeur(ctx, 'admin-rte@exemple.fr', 'administrateur');
      const avant = await empreinte(ctx);
      const res = await appel(ctx, admin).get(adresse);
      expect(res.statusCode, res.body).toBe(404);
      expect(await empreinte(ctx)).toEqual(avant);
    });
  }
});

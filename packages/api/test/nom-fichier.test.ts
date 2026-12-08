// Lot securite-4 (D-407), SEC-11 : nom de fichier des exports. CDF-1 à CDF-3.
import { describe, expect, it } from 'vitest';
import { enteteFichier } from '../src/export/nom-fichier.js';
import { appel } from './lot1-helpers.js';
import { creerMondeCouts, JOUR } from './couts-helpers.js';
import { useTestApp } from './helpers.js';

describe('Nom de fichier des exports (SEC-11)', () => {
  const ctx = useTestApp(() => JOUR);

  it('CDF-1 : export des coûts d’un projet au code « Test€"x » : 200, nom ASCII assaini et filename* encodé', async () => {
    const m = await creerMondeCouts(ctx);
    await ctx.pool.query('UPDATE projet SET code = $2 WHERE id = $1', [m.projet.id, 'Test€"x']);
    const res = await appel(ctx, m.admin).get(`/api/projets/${m.projet.id}/couts/export`);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['content-disposition']).toBe(
      `attachment; filename="couts-Test__x-${JOUR}.csv"; filename*=UTF-8''couts-Test%E2%82%AC%22x-${JOUR}.csv`,
    );
  });

  it('CDF-2 : code ordinaire et export des imputations : en-tête identique à avant, sans filename*', async () => {
    const m = await creerMondeCouts(ctx);
    const couts = await appel(ctx, m.chef).get(`/api/projets/${m.projet.id}/couts/export`);
    expect(couts.headers['content-disposition']).toBe(
      'attachment; filename="couts-PCOUT-2027-01-15.csv"',
    );
    const imp = await appel(ctx, m.admin).get(
      '/api/imputations/export?du=2027-01-04&au=2027-01-10',
    );
    expect(imp.statusCode, imp.body).toBe(200);
    expect(imp.headers['content-disposition']).toBe(
      'attachment; filename="imputations-2027-01-04-2027-01-10.csv"',
    );
  });

  it('CDF-3 : enteteFichier : assainit, encode, laisse un nom sûr tel quel, aucun CR ni LF', () => {
    expect(enteteFichier('ecarts-A€"B-2027-01-15.csv')).toBe(
      'attachment; filename="ecarts-A__B-2027-01-15.csv"; ' +
        "filename*=UTF-8''ecarts-A%E2%82%AC%22B-2027-01-15.csv",
    );
    expect(enteteFichier('arrete-2027-01-15-3.csv')).toBe(
      'attachment; filename="arrete-2027-01-15-3.csv"',
    );
    const piege = enteteFichier('a\r\nSet-Cookie: x=1;é\u2028.csv');
    expect(piege).not.toMatch(/[\r\n\u2028]/);
    expect(piege).toMatch(
      /^attachment; filename="[A-Za-z0-9._-]+"; filename\*=UTF-8''[A-Za-z0-9._%-]+$/,
    );
    expect(piege).toContain('%0D%0A');
  });
});

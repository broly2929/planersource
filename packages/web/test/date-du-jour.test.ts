import { afterEach, describe, expect, it } from 'vitest';
import { dateDuJour } from '../src/dateDuJour.js';

/*
 * Lot fuseau (D-375) : une seule fonction « date du jour locale » du navigateur (composants locaux, jamais
 * `toISOString`). FUSW-1 à FUSW-3.
 */
const TZ_AVANT = process.env.TZ;
afterEach(() => {
  if (TZ_AVANT === undefined) delete process.env.TZ;
  else process.env.TZ = TZ_AVANT;
});

describe('dateDuJour (D-375)', () => {
  it('FUSW-1 : date locale AAAA-MM-JJ, zéros de tête', () => {
    expect(dateDuJour(new Date(2027, 0, 4, 0, 5))).toBe('2027-01-04');
    expect(dateDuJour(new Date(2027, 0, 13, 23, 30))).toBe('2027-01-13');
  });

  it('FUSW-2 : TZ=Europe/Paris, 23:30 UTC en hiver : le lendemain ; 22:30 UTC en été : le lendemain', () => {
    process.env.TZ = 'Europe/Paris';
    expect(dateDuJour(new Date('2026-12-14T23:30:00Z'))).toBe('2026-12-15');
    expect(dateDuJour(new Date('2026-06-14T22:30:00Z'))).toBe('2026-06-15');
  });

  it('FUSW-3 : TZ=UTC : la date UTC', () => {
    process.env.TZ = 'UTC';
    expect(dateDuJour(new Date('2026-12-14T23:30:00Z'))).toBe('2026-12-14');
  });
});

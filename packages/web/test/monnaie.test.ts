import { describe, expect, it } from 'vitest';
import { formatMontant } from '../src/couts.js';

/* Lot param-1 (D-376) : MON-5. Format actuel conservé à l'octet en EUR (SPEC §8 point 4, D-374 (3)). */
const NBSP = '\u00a0';

describe('formatMontant (MON-5)', () => {
  it('EUR par défaut : identique au format actuel', () => {
    expect(formatMontant(0)).toBe(`0,00${NBSP}€`);
    expect(formatMontant(400)).toBe(`400,00${NBSP}€`);
    expect(formatMontant(1234.5)).toBe(`1${NBSP}234,50${NBSP}€`);
    expect(formatMontant(1234.5, 'EUR')).toBe(`1${NBSP}234,50${NBSP}€`);
  });
  it('monnaie en paramètre : symbole de la monnaie, chiffres inchangés', () => {
    expect(formatMontant(1234.5, 'USD')).toBe(`1${NBSP}234,50${NBSP}$US`);
    expect(formatMontant(600, 'PLN')).toBe(`600,00${NBSP}PLN`);
  });
});

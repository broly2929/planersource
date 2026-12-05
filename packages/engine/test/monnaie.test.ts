import { afterEach, describe, expect, it, vi } from 'vitest';

/*
 * Lot param-1 (D-376) : fonction pure de format de monnaie (SPEC §8 « Paramètres (param, D-374) » point 4).
 * Valeurs : « 1 234,50 € » (U+00A0 pour les milliers et avant le symbole) ; symboles fr-FR de D-374 (2) et (3).
 */
const NBSP = '\u00a0';

afterEach(() => {
  vi.restoreAllMocks();
  vi.resetModules();
});

describe('formaterMonnaie (MON-1 à MON-4)', () => {
  it('MON-1 : EUR identique au format actuel, négatif, jamais « -0,00 »', async () => {
    const { formaterMonnaie } = await import('../src/index.js');
    expect(formaterMonnaie(0)).toBe(`0,00${NBSP}€`);
    expect(formaterMonnaie(600)).toBe(`600,00${NBSP}€`);
    expect(formaterMonnaie(1234.5)).toBe(`1${NBSP}234,50${NBSP}€`);
    expect(formaterMonnaie(1234567.891, 'EUR')).toBe(`1${NBSP}234${NBSP}567,89${NBSP}€`);
    expect(formaterMonnaie(-1234.5)).toBe(`-1${NBSP}234,50${NBSP}€`);
    expect(formaterMonnaie(-0)).toBe(`0,00${NBSP}€`);
    expect(formaterMonnaie(-0.001)).toBe(`0,00${NBSP}€`);
    expect(formaterMonnaie(999999.99)).toBe(`999${NBSP}999,99${NBSP}€`);
  });

  it('MON-2 : symboles des dix monnaies, après le montant', async () => {
    const { formaterMonnaie } = await import('../src/index.js');
    const attendus: Record<string, string> = {
      EUR: '€',
      USD: '$US',
      GBP: '£GB',
      CHF: 'CHF',
      CAD: '$CA',
      AUD: '$AU',
      SEK: 'SEK',
      NOK: 'NOK',
      DKK: 'DKK',
      PLN: 'PLN',
    };
    for (const [code, symbole] of Object.entries(attendus)) {
      expect(formaterMonnaie(1234.5, code), code).toBe(`1${NBSP}234,50${NBSP}${symbole}`);
    }
  });

  it('MON-3 : un seul Intl.NumberFormat créé par monnaie', async () => {
    const espion = vi.spyOn(Intl, 'NumberFormat');
    const { formaterMonnaie } = await import('../src/index.js');
    for (let i = 0; i < 50; i++) {
      formaterMonnaie(i, 'USD');
      formaterMonnaie(i, 'EUR');
      formaterMonnaie(i);
    }
    expect(espion.mock.calls.length).toBeLessThanOrEqual(2);
  });

  it('MON-4 : liste fermée de dix codes, EUR défaut ; estMonnaie', async () => {
    const { MONNAIES, MONNAIE_DEFAUT, estMonnaie } = await import('../src/index.js');
    expect([...MONNAIES]).toEqual([
      'EUR',
      'USD',
      'GBP',
      'CHF',
      'CAD',
      'AUD',
      'SEK',
      'NOK',
      'DKK',
      'PLN',
    ]);
    expect(MONNAIE_DEFAUT).toBe('EUR');
    expect(estMonnaie('USD')).toBe(true);
    expect(estMonnaie('JPY')).toBe(false);
    expect(estMonnaie('eur')).toBe(false);
    expect(estMonnaie(3)).toBe(false);
  });
});

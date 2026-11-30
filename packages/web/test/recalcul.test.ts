import { describe, expect, it } from 'vitest';
import * as auto from '../src/calcul/auto.js';
import { CLE_RECALCUL_AUTO } from '../src/calcul/auto.js';

/*
 * Lot 3d-4 (D-101) : file et préférence du recalcul automatique.
 * Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; la file
 * (`etatInitialFile`, `evenementFile`) et la lecture ou l'écriture de la préférence (`lireRecalculAuto`,
 * `ecrireRecalculAuto`) n'existent plus. Seule reste la clé, pour supprimer la préférence (CGW-3).
 */

describe('File du recalcul automatique (RECALC-1)', () => {
  for (const id of ['a', 'b', 'c', 'd', 'e', 'f']) {
    it(`RECALC-1${id}-r1 : file du recalcul automatique absente (D-318)`, () => {
      expect('etatInitialFile' in auto).toBe(false);
      expect('evenementFile' in auto).toBe(false);
    });
  }
});

describe('Préférence du recalcul automatique (RECALC-2)', () => {
  it('RECALC-2a : la clé est planersource.recalculAuto', () => {
    expect(CLE_RECALCUL_AUTO).toBe('planersource.recalculAuto');
  });

  for (const id of ['b', 'c', 'd']) {
    it(`RECALC-2${id}-r1 : préférence ni lue ni écrite (D-318)`, () => {
      expect('lireRecalculAuto' in auto).toBe(false);
      expect('ecrireRecalculAuto' in auto).toBe(false);
    });
  }
});

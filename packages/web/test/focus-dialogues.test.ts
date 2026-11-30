import { describe, expect, it } from 'vitest';
import { creerDemandeFocus, focusPris } from '../src/components/focus-dialogue';

/* Lot focus-dialogues (D-309 B) : FDW-1, FDW-2. */

describe('FDW-1 : focusPris', () => {
  it('cible qui prend le focus : vrai', () => {
    let actif: unknown = null;
    const cible = {
      focus: () => {
        actif = cible;
      },
    };
    expect(focusPris(cible, () => actif)).toBe(true);
  });
  it('cible désactivée (le focus ne bouge pas) : faux', () => {
    const autre = {};
    const cible = { focus: () => undefined };
    expect(focusPris(cible, () => autre)).toBe(false);
  });
});

describe('FDW-2 : creerDemandeFocus', () => {
  it('deux instances sont indépendantes', () => {
    const a = creerDemandeFocus();
    const b = creerDemandeFocus();
    a.demander();
    expect(b.consommer()).toBe(false);
    expect(a.consommer()).toBe(true);
  });
  it('deux demandes de suite ne se consomment qu’une fois', () => {
    const a = creerDemandeFocus();
    a.demander();
    a.demander();
    expect(a.consommer()).toBe(true);
    expect(a.consommer()).toBe(false);
  });
});

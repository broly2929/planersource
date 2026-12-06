import { describe, expect, it } from 'vitest';
import {
  actionClavier,
  annuler,
  creerHistorique,
  etape,
  retablir,
  vider,
} from '../src/historiqueCouleurs.js';

/*
 * Lot param-5 (D-393) : annuler et rétablir dans la rubrique « Couleurs » (SPEC §8 « Paramètres (param, D-374) »
 * point 6, marque D-393), UND-1 à UND-6. Logique pure : l'écran garde la saisie, l'historique garde les étapes.
 */
describe('historique des couleurs (UND-1 à UND-6)', () => {
  it('UND-1 : une étape = une valeur valide différente de la précédente', () => {
    let h = creerHistorique('#111111');
    h = etape(h, '#222222', true);
    expect(h.passe).toEqual(['#111111']);
    // Valeur identique : aucune étape.
    const identique = etape(h, '#222222', true);
    expect(identique.passe).toEqual(['#111111']);
    // Valeur invalide (saisie en cours) : aucune étape, l'engagé ne change pas.
    const invalide = etape(h, '#22', false);
    expect(invalide.passe).toEqual(['#111111']);
    expect(invalide.engage).toBe('#222222');
    // Retour à la valeur valide précédente : une étape de plus.
    h = etape(h, '#111111', true);
    expect(h.passe).toEqual(['#111111', '#222222']);
  });

  it('UND-2 : annuler et rétablir restituent les saisies dans l’ordre', () => {
    let h = creerHistorique('A');
    h = etape(h, 'B', true);
    h = etape(h, 'C', true);
    const u1 = annuler(h);
    expect(u1?.valeur).toBe('B');
    const u2 = annuler(u1!.historique);
    expect(u2?.valeur).toBe('A');
    expect(annuler(u2!.historique)).toBeNull();
    const r1 = retablir(u2!.historique);
    expect(r1?.valeur).toBe('B');
    const r2 = retablir(r1!.historique);
    expect(r2?.valeur).toBe('C');
    expect(retablir(r2!.historique)).toBeNull();
  });

  it('UND-3 : une nouvelle modification après une annulation vide la pile de rétablissement', () => {
    let h = creerHistorique('A');
    h = etape(h, 'B', true);
    h = annuler(h)!.historique;
    expect(h.futur).toEqual(['B']);
    h = etape(h, 'D', true);
    expect(h.futur).toEqual([]);
    expect(retablir(h)).toBeNull();
    // Une valeur invalide ou identique ne vide pas la pile de rétablissement.
    let k = creerHistorique('A');
    k = etape(k, 'B', true);
    k = annuler(k)!.historique;
    k = etape(k, 'A', true);
    expect(k.futur).toEqual(['B']);
    k = etape(k, 'x', false);
    expect(k.futur).toEqual(['B']);
  });

  it('UND-4 : vider supprime les deux piles et fixe la valeur engagée', () => {
    let h = creerHistorique('A');
    h = etape(h, 'B', true);
    h = etape(h, 'C', true);
    h = annuler(h)!.historique;
    const v = vider(h, 'Z');
    expect(v.passe).toEqual([]);
    expect(v.futur).toEqual([]);
    expect(v.engage).toBe('Z');
    expect(annuler(v)).toBeNull();
    expect(retablir(v)).toBeNull();
  });

  it('UND-5 : annuler ou rétablir sans étape renvoie null, l’état est inchangé', () => {
    const h = creerHistorique('A');
    expect(annuler(h)).toBeNull();
    expect(retablir(h)).toBeNull();
    expect(h).toEqual({ passe: [], futur: [], engage: 'A' });
  });

  it('UND-6 : actionClavier reconnaît Ctrl+Z, Cmd+Z, Ctrl+Y, Ctrl+Maj+Z, Cmd+Maj+Z', () => {
    const k = (
      key: string,
      o: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean }>,
    ) =>
      actionClavier({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...o });
    expect(k('z', { ctrlKey: true })).toBe('annuler');
    expect(k('Z', { ctrlKey: true })).toBe('annuler');
    expect(k('z', { metaKey: true })).toBe('annuler');
    expect(k('y', { ctrlKey: true })).toBe('retablir');
    expect(k('z', { ctrlKey: true, shiftKey: true })).toBe('retablir');
    expect(k('Z', { ctrlKey: true, shiftKey: true })).toBe('retablir');
    expect(k('z', { metaKey: true, shiftKey: true })).toBe('retablir');
    expect(k('z', {})).toBeNull();
    expect(k('y', {})).toBeNull();
    expect(k('a', { ctrlKey: true })).toBeNull();
    expect(k('z', { ctrlKey: true, altKey: true })).toBeNull();
  });
});

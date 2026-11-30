import { describe, expect, it } from 'vitest';
import { creerSuiviChargements } from '../src/screens/projet/chargements.js';

/*
 * Lot dep-robustesse (D-311), contrat :
 *   screens/projet/chargements.ts : creerSuiviChargements() → { lancer(): () => boolean, modifier(): boolean }
 *     lancer() au début d'un chargement ; la fonction rendue, appelée à la réponse, dit si elle s'applique ;
 *     modifier() à une mise à jour locale : vrai si un chargement en cours est périmé (relance à faire).
 * Règle : D-209 (7) (dernier chargement seul appliqué), D-209 (3) (mise à jour locale pendant un chargement).
 */

describe('useListe : ordre des chargements (D-209 (7), D-311)', () => {
  it('DRW-3 : deux chargements sans mise à jour locale, réponses dans l’ordre inverse : seule la dernière est appliquée ; D-209 inchangé', () => {
    const s = creerSuiviChargements();
    const premier = s.lancer();
    const second = s.lancer();
    // réponse du second reçue d'abord, puis celle du premier
    expect(second()).toBe(true);
    expect(premier()).toBe(false);
    // D-209 : une mise à jour locale pendant un chargement le périme (relance demandée)
    const avant = s.lancer();
    expect(s.modifier()).toBe(true);
    const relance = s.lancer();
    expect(avant()).toBe(false);
    expect(relance()).toBe(true);
    // aucun chargement en cours : pas de relance
    expect(s.modifier()).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import {
  adresseExportEcarts,
  ecrireProjetEcarts,
  libelleVersion,
  lireProjetEcarts,
  ongletPilotage,
  valeurEcart,
} from '../src/ecarts/logique.js';

/*
 * Lot reference (D-325), écran (SPEC §7 « Planning de référence et écarts », point 6) : REFW-1 à REFW-3.
 *   ecarts/logique.ts : ongletPilotage, libelleVersion, valeurEcart, adresseExportEcarts, lireProjetEcarts,
 *   ecrireProjetEcarts (clé `planersource.pilotage.ecarts.<id>`).
 */

function memoire(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    contenu: m,
  };
}
const enPanne = {
  getItem: (): string | null => {
    throw new Error('stockage indisponible');
  },
  setItem: (): void => {
    throw new Error('stockage indisponible');
  },
};

describe('Onglet Écarts : logique (D-325)', () => {
  it('REFW-1 : libellé de version, valeurs de cellule', () => {
    expect(libelleVersion('Initiale', '2027-01-15T10:00:00.000Z')).toBe('Initiale (15/01/2027)');
    expect(libelleVersion('Tard', '2027-01-15T23:30:00.000Z')).toBe('Tard (15/01/2027)');
    expect(valeurEcart(null)).toBe('—');
    expect(valeurEcart(14.5)).toBe('14,5');
    expect(valeurEcart(-1)).toBe('-1');
    expect(valeurEcart(0)).toBe('0');
    expect(valeurEcart(2.25)).toBe('2,25');
    expect(valeurEcart('2027-01-29')).toBe('29/01/2027');
  });

  it('REFW-2 : projet choisi gardé par compte ; illisible, absent ou en panne : null', () => {
    const s = memoire();
    expect(lireProjetEcarts(s, 7)).toBeNull();
    ecrireProjetEcarts(s, 7, 42);
    expect(s.contenu.has('planersource.pilotage.ecarts.7')).toBe(true);
    expect(lireProjetEcarts(s, 7)).toBe(42);
    expect(lireProjetEcarts(s, 8)).toBeNull();
    expect(lireProjetEcarts(memoire({ 'planersource.pilotage.ecarts.7': 'xx' }), 7)).toBeNull();
    expect(lireProjetEcarts(memoire({ 'planersource.pilotage.ecarts.7': '"3"' }), 7)).toBeNull();
    expect(lireProjetEcarts(null, 7)).toBeNull();
    expect(lireProjetEcarts(enPanne, 7)).toBeNull();
    expect(() => ecrireProjetEcarts(enPanne, 7, 1)).not.toThrow();
    expect(() => ecrireProjetEcarts(null, 7, 1)).not.toThrow();
  });

  it('REFW-3 : adresse de l’export ; onglet du Pilotage selon le rôle', () => {
    expect(adresseExportEcarts(4, 9)).toBe('/api/ecarts/export?projet=4&reference=9');
    expect(ongletPilotage('ecarts', false)).toBe('ecarts');
    expect(ongletPilotage('ecarts', true)).toBe('ecarts');
    expect(ongletPilotage('couts', false)).toBe('couts');
    expect(ongletPilotage('couts', true)).toBe('charge');
    expect(ongletPilotage('charge', true)).toBe('charge');
    expect(ongletPilotage(null, false)).toBe('charge');
    expect(ongletPilotage('autre', false)).toBe('charge');
  });
});

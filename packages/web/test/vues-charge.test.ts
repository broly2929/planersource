import { describe, expect, it } from 'vitest';
import { adresseExportPlan } from '../src/export/logique.js';
import { ecrireVue, lireVue } from '../src/plan-de-charge/vue.js';

/*
 * Lot plan-de-charge-detail (D-317), écran (SPEC §7 « Vues de charge », point 5), contrat :
 *   plan-de-charge/vue.ts :
 *     lireVue(stockage, utilisateurId) → 'synthese' | 'detail-activite' : lu sous la clé
 *       `planersource.pilotage.vue.<id>` ; valeur inconnue, illisible, stockage absent ou en panne : 'synthese'.
 *     ecrireVue(stockage, utilisateurId, vue) : écrit la vue sous cette clé ; stockage absent ou en panne : ignoré.
 *   export/logique.ts :
 *     adresseExportPlan(debut, equipe, vue?) : `&vue=detail-activite` pour le détail, rien pour la synthèse.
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

describe('Vues de charge : choix de la vue (D-317)', () => {
  it('VCW-1 : choix gardé par compte, sous `planersource.pilotage.vue.<id>`', () => {
    const s = memoire();
    expect(lireVue(s, 7)).toBe('synthese');
    ecrireVue(s, 7, 'detail-activite');
    expect(s.contenu.get('planersource.pilotage.vue.7')).toBeDefined();
    expect(lireVue(s, 7)).toBe('detail-activite');
    expect(lireVue(s, 8)).toBe('synthese');
    ecrireVue(s, 8, 'synthese');
    expect(lireVue(s, 7)).toBe('detail-activite');
    expect(lireVue(s, 8)).toBe('synthese');
    ecrireVue(s, 7, 'synthese');
    expect(lireVue(s, 7)).toBe('synthese');
  });

  it('VCW-2 : valeur inconnue, illisible, stockage absent ou en panne : synthèse, aucune erreur', () => {
    for (const brut of ['autre', '', '{', 'null', '"detail-activite-x"', 'detail']) {
      expect(lireVue(memoire({ 'planersource.pilotage.vue.3': brut }), 3), brut).toBe('synthese');
    }
    expect(lireVue(null, 3)).toBe('synthese');
    expect(lireVue(enPanne, 3)).toBe('synthese');
    expect(() => ecrireVue(enPanne, 3, 'detail-activite')).not.toThrow();
    expect(() => ecrireVue(null, 3, 'detail-activite')).not.toThrow();
  });

  it('VCW-3 : adresse d’export : rien pour la synthèse, `&vue=detail-activite` pour le détail', () => {
    expect(adresseExportPlan('2027-01', 'toutes')).toBe('/api/plan-de-charge/export?debut=2027-01');
    expect(adresseExportPlan('2027-01', 'toutes', 'synthese')).toBe(
      '/api/plan-de-charge/export?debut=2027-01',
    );
    expect(adresseExportPlan('2027-01', 4, 'detail-activite')).toBe(
      '/api/plan-de-charge/export?debut=2027-01&equipe=4&vue=detail-activite',
    );
    expect(adresseExportPlan('2027-01', 'aucune', 'detail-activite')).toBe(
      '/api/plan-de-charge/export?debut=2027-01&equipe=aucune&vue=detail-activite',
    );
  });
});

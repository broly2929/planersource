import { describe, expect, it } from 'vitest';
import { colonnesAffichees } from '../src/gantt/disposition.js';
import { lireInitiales, lireZoom } from '../src/gantt/echelle.js';

/* Lot gantt-defaut (D-502, SPEC §6) : affichage des Gantt sans réglage. */
describe('Affichage par défaut des Gantt (GDF-1 à GDF-3)', () => {
  it('GDF-1 : zoom absent ou inconnu : mois ; valeurs connues relues telles quelles', () => {
    for (const v of [null, '', 'annee']) expect(lireZoom(v)).toBe('mois');
    for (const v of ['jour', 'semaine', 'mois'] as const) expect(lireZoom(v)).toBe(v);
  });

  it('GDF-2 : initiales affichées sauf « initiales=0 »', () => {
    for (const v of [null, '', '1', 'oui']) expect(lireInitiales(v)).toBe(true);
    expect(lireInitiales('0')).toBe(false);
  });

  it('GDF-3 : colonne Ressources masquée par défaut (projet, Accueil) ; un choix enregistré prime', () => {
    const vendu = { vendu: true };
    expect(colonnesAffichees('projet', {}, vendu)).toEqual(['wbs', 'nom', 'debut', 'fin']);
    expect(colonnesAffichees('accueil', {}, vendu)).toEqual(['nom', 'debut', 'fin']);
    const cochee = { colonnes: { ressources: true } };
    expect(colonnesAffichees('projet', cochee, vendu)).toContain('ressources');
    expect(colonnesAffichees('accueil', cochee, vendu)).toContain('ressources');
  });
});

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { attributsSansRessource, sansRessourceDeLigne } from '../src/gantt/sansRessource.js';

/*
 * Lot rex-accueil (D-316), contrat :
 *   gantt/sansRessource.ts :
 *     attributsSansRessource(sans) → { 'data-sans-ressource': 'true' } si sans === true, sinon {}
 *     sansRessourceDeLigne(ligne) → booléen : ligne d'arbre { type: 'projet', projet } ou
 *       { type: 'element', element } ; vrai si l'objet porte `sans_ressource: true` ; faux pour un jalon,
 *       quelle que soit la valeur reçue ; faux si le champ est absent.
 *   index.css : jeton `--fond-sans-ressource`.
 * Règle : SPEC « Lignes sans ressource » points 1 et 3.
 */

describe('lignes sans ressource (D-316)', () => {
  it('SRW-1 : attribut data-sans-ressource="true" si vrai, rien sinon', () => {
    expect(attributsSansRessource(true)).toEqual({ 'data-sans-ressource': 'true' });
    expect(attributsSansRessource(false)).toEqual({});
    expect(attributsSansRessource(undefined)).toEqual({});
  });

  it('SRW-2 : projet et activité selon le champ ; jalon jamais', () => {
    const projet = (sans?: boolean) => ({
      type: 'projet' as const,
      profondeur: 0,
      projet: { sans_ressource: sans },
    });
    const element = (type: string, sans?: boolean) => ({
      type: 'element' as const,
      profondeur: 1,
      element: { type, sans_ressource: sans },
    });
    expect(sansRessourceDeLigne(projet(true))).toBe(true);
    expect(sansRessourceDeLigne(projet(false))).toBe(false);
    expect(sansRessourceDeLigne(projet())).toBe(false);
    expect(sansRessourceDeLigne(element('activite', true))).toBe(true);
    expect(sansRessourceDeLigne(element('activite', false))).toBe(false);
    expect(sansRessourceDeLigne(element('jalon', true))).toBe(false);
    expect(sansRessourceDeLigne(element('jalon', false))).toBe(false);
  });

  it('SRW-3 : jeton --fond-sans-ressource défini dans index.css', () => {
    const css = readFileSync(new URL('../src/index.css', import.meta.url), 'utf8');
    expect(css).toMatch(/--fond-sans-ressource\s*:/);
  });
});

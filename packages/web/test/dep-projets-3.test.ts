import { describe, expect, it } from 'vitest';
import { libelleRepere, type LienExterne } from '../src/gantt/reperes.js';

/*
 * Lot dep-projets-3 (D-305), contrat :
 *   gantt/reperes.ts : libelleRepere(lien: LienExterne) → texte du nom accessible et de l'infobulle d'un repère.
 * Textes recopiés de SPEC §6 « Dépendances entre projets (dep-projets, D-303) » point 3.
 */

const autre = (champs: Partial<NonNullable<LienExterne['autre']>> = {}): LienExterne['autre'] => ({
  projet_id: 1,
  projet_code: 'PRJ-P',
  element_id: 10,
  nom: 'Étude',
  type_element: 'activite',
  debut_planifie: '2027-01-04',
  fin_planifiee: '2027-01-08',
  ...champs,
});
const lien = (champs: Partial<LienExterne> = {}): LienExterne => ({
  id: 1,
  type: 'FD',
  delai: 0,
  drapeaux: [],
  element_id: 20,
  sens: 'apres',
  peut_modifier: true,
  autre: autre(),
  ...champs,
});

describe('DPW-1 : libellé du repère (SPEC §6 dep-projets point 3)', () => {
  it('« Après » en FD et en FF : date de fin de l’autre élément', () => {
    expect(libelleRepere(lien({ type: 'FD' }))).toBe('Après Étude (PRJ-P), fin le 08/01/2027');
    expect(libelleRepere(lien({ type: 'FF' }))).toBe('Après Étude (PRJ-P), fin le 08/01/2027');
  });

  it('« Après » en DD : date de début de l’autre élément', () => {
    expect(libelleRepere(lien({ type: 'DD' }))).toBe('Après Étude (PRJ-P), début le 04/01/2027');
  });

  it('« Après » sans date planifiée de l’autre élément : sans date', () => {
    const sans = autre({ debut_planifie: null, fin_planifiee: null });
    expect(libelleRepere(lien({ type: 'FD', autre: sans }))).toBe('Après Étude (PRJ-P)');
    expect(libelleRepere(lien({ type: 'DD', autre: sans }))).toBe('Après Étude (PRJ-P)');
  });

  it('jalon : sa date planifiée en début et en fin', () => {
    const jalon = autre({
      type_element: 'jalon',
      debut_planifie: '2027-01-06',
      fin_planifiee: '2027-01-06',
    });
    expect(libelleRepere(lien({ type: 'FD', autre: jalon }))).toBe(
      'Après Étude (PRJ-P), fin le 06/01/2027',
    );
    expect(libelleRepere(lien({ type: 'DD', autre: jalon }))).toBe(
      'Après Étude (PRJ-P), début le 06/01/2027',
    );
  });

  it('« Avant » : sans date, quel que soit le type', () => {
    for (const type of ['FD', 'DD', 'FF'] as const) {
      expect(libelleRepere(lien({ sens: 'avant', type }))).toBe('Avant Étude (PRJ-P)');
    }
  });

  it('autre projet illisible (`autre` null) : « Autre projet », sans nom ni date, dans les deux sens', () => {
    expect(libelleRepere(lien({ autre: null }))).toBe('Autre projet');
    expect(libelleRepere(lien({ autre: null, sens: 'avant', type: 'DD' }))).toBe('Autre projet');
  });
});

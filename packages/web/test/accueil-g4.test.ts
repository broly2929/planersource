import { describe, expect, it } from 'vitest';
import { nomsElementsCharges } from '../src/accueil/logique.js';
import * as logique from '../src/calcul/logique.js';
import { messageRefus } from '../src/calcul/logique.js';

/*
 * G4 (D-080 point 8) : résolution des noms d'un refus parmi les éléments chargés sur l'Accueil, et projets
 * cochés par défaut du dialogue « Calculer le planning ».
 */
const element = (id: number, nom: string) => ({
  id,
  type: 'activite' as const,
  parent_id: null,
  rang: id,
  wbs: String(id),
  nom,
  drapeaux: [],
});

describe('ACC-13 noms des éléments chargés', () => {
  const charges = new Map([
    [1, [element(11, 'Alpha'), element(12, 'Beta')]],
    [2, [element(21, 'Gamma')]],
  ]);

  it('tous projets chargés confondus', () => {
    expect(nomsElementsCharges(charges)).toEqual(
      new Map([
        [11, 'Alpha'],
        [12, 'Beta'],
        [21, 'Gamma'],
      ]),
    );
  });

  it('cycle : noms résolus, « élément <id> » sinon', () => {
    expect(
      messageRefus(
        { status: 422, code: 'cycle_dependances', ids: [11, 21, 999] },
        nomsElementsCharges(charges),
      ),
    ).toBe('Calcul impossible : cycle de dépendances entre Alpha, Gamma, élément 999.');
  });

  it('données incomplètes : noms résolus, « élément <id> » sinon', () => {
    expect(
      messageRefus(
        { status: 422, code: 'entree_invalide', ids: [12, 888] },
        nomsElementsCharges(charges),
      ),
    ).toBe('Calcul impossible : données incomplètes sur Beta, élément 888.');
  });

  it('aucun élément chargé', () => {
    expect(
      messageRefus(
        { status: 422, code: 'cycle_dependances', ids: [11] },
        nomsElementsCharges(new Map()),
      ),
    ).toBe('Calcul impossible : cycle de dépendances entre élément 11.');
  });
});

describe('ACC-14-r1 projets cochés par défaut : sans objet (D-318)', () => {
  // Révision D-318 (règle (b), SPEC « Calcul global » point 6) : dialogue sans cases ; plus de projets cochés.
  it("'tous', précoché, aucun précoché : plus de cases initiales", () => {
    expect('casesInitiales' in logique).toBe(false);
  });
});

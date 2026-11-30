import { describe, expect, it } from 'vitest';
import * as logique from '../src/calcul/logique.js';
import { lignesAvertissements, messageRefus } from '../src/calcul/logique.js';

/*
 * Lot 3c-E (D-074 5, 7, 8 ; D-075 3, 5) : logique pure du dialogue « Calculer le planning ».
 *   messageRefus({ status, code?, ids? }, noms) → texte du refus
 *   lignesAvertissements(avertissements, noms) → une ligne par avertissement reste_non_pose
 * Révision D-318 : projetsListes, racineDe, libelleProjet et casesInitiales retirés (dialogue sans cases,
 * calcul global) ; CLC-1, CLC-2, CLC-3 et CLC-6 à CLC-10 vérifient leur absence.
 */
describe('Dialogue Calculer : logique pure (lot 3c-E)', () => {
  it('CLC-1-r1 : plus de liste de projets à cocher (D-318)', () => {
    // Révision D-318 (règle (b), SPEC « Calcul global » points 6 et 9) : dialogue sans cases, racine
    // d'écriture sans objet ; la logique des cases n'existe plus.
    expect('projetsListes' in logique).toBe(false);
  });

  it('CLC-2-r1 : plus de racine d’écriture (D-318)', () => {
    // Révision D-318 (règle (b), SPEC « Calcul global » points 6 et 9) : dialogue sans cases, racine
    // d'écriture sans objet ; la logique des cases n'existe plus.
    expect('racineDe' in logique).toBe(false);
  });

  it('CLC-3-r1 : plus de libellé de case « <code> — <nom> » (D-318)', () => {
    // Révision D-318 (règle (b), SPEC « Calcul global » points 6 et 9) : dialogue sans cases, racine
    // d'écriture sans objet ; la logique des cases n'existe plus.
    expect('libelleProjet' in logique).toBe(false);
  });

  it('CLC-4 : textes des refus (cycle, données incomplètes, 409, autre) ; identifiant inconnu : « élément <id> »', () => {
    const noms = new Map([
      [1, 'A'],
      [2, 'B'],
    ]);
    expect(messageRefus({ status: 422, code: 'cycle_dependances', ids: [1, 2] }, noms)).toBe(
      'Calcul impossible : cycle de dépendances entre A, B.',
    );
    expect(messageRefus({ status: 422, code: 'entree_invalide', ids: [1, 999] }, noms)).toBe(
      'Calcul impossible : données incomplètes sur A, élément 999.',
    );
    expect(messageRefus({ status: 409 }, noms)).toBe(
      'Un calcul est déjà en cours. Réessayez dans un instant.',
    );
    const autre = 'Calcul impossible pour le moment. Réessayez.';
    expect(messageRefus({ status: 500 }, noms)).toBe(autre);
    expect(messageRefus({ status: 422, code: 'mode_non_calcule', ids: [1] }, noms)).toBe(autre);
    expect(messageRefus({ status: 0 }, noms)).toBe(autre);
  });
  it('CLC-5 : lignes d’avertissement, virgule décimale ; assignation introuvable : « assignation <id> » ; autres codes ignorés', () => {
    const noms = new Map([
      [10, { activite: 'Act A', ressource: 'Alice' }],
      [11, { activite: 'Act B', ressource: 'Bob' }],
    ]);
    expect(
      lignesAvertissements(
        [
          { code: 'reste_non_pose', assignation_id: 10, reste: 1.5 },
          { code: 'reste_non_pose', assignation_id: 11, reste: 0.25 },
          { code: 'reste_non_pose', assignation_id: 12, reste: 3 },
          { code: 'autre_code', assignation_id: 10, reste: 9 },
        ],
        noms,
      ),
    ).toEqual([
      'Act A — Alice : 1,5 j non posé',
      'Act B — Bob : 0,25 j non posé',
      'assignation 12 : 3 j non posé',
    ]);
  });
});

describe('Dialogue Calculer : racine d’écriture (lot 3g)', () => {
  it('CLC-6-r1 : racine d’écriture sans objet, sous-projet sous une racine en lecture seule (D-318)', () => {
    // Révision D-318 (règle (b), SPEC « Calcul global » points 6 et 9) : dialogue sans cases, racine
    // d'écriture sans objet ; la logique des cases n'existe plus.
    expect('projetsListes' in logique).toBe(false);
    expect('racineDe' in logique).toBe(false);
  });

  it('CLC-7-r1 : racine d’écriture sans objet, parent absent de la liste (D-318)', () => {
    // Révision D-318 (règle (b), SPEC « Calcul global » points 6 et 9) : dialogue sans cases, racine
    // d'écriture sans objet ; la logique des cases n'existe plus.
    expect('projetsListes' in logique).toBe(false);
    expect('racineDe' in logique).toBe(false);
  });

  it('CLC-8-r1 : racine d’écriture sans objet, racine close (D-318)', () => {
    // Révision D-318 (règle (b), SPEC « Calcul global » points 6 et 9) : dialogue sans cases, racine
    // d'écriture sans objet ; la logique des cases n'existe plus.
    expect('projetsListes' in logique).toBe(false);
    expect('racineDe' in logique).toBe(false);
  });

  it('CLC-9-r1 : racine d’écriture sans objet, sous-sous-projet (D-318)', () => {
    // Révision D-318 (règle (b), SPEC « Calcul global » points 6 et 9) : dialogue sans cases, racine
    // d'écriture sans objet ; la logique des cases n'existe plus.
    expect('projetsListes' in logique).toBe(false);
    expect('racineDe' in logique).toBe(false);
  });

  it('CLC-10-r1 : plus de cases initiales (D-318)', () => {
    // Révision D-318 (règle (b), SPEC « Calcul global » points 6 et 9) : dialogue sans cases, racine
    // d'écriture sans objet ; la logique des cases n'existe plus.
    expect('projetsListes' in logique).toBe(false);
    expect('racineDe' in logique).toBe(false);
    expect('casesInitiales' in logique).toBe(false);
  });
});

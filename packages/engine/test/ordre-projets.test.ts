import { describe, expect, it } from 'vitest';
import { calculer } from '../src/index.js';
import type { Projet, Saisie, Sortie } from '../src/index.js';
import { activite, ALICE, at, entree, J, projet, tache, trav } from './helpers.js';

/**
 * Ordre des projets (SPEC §5.10, D-287). L'ordre de projet est fourni au moteur : suite des rangs
 * depuis la racine (`ordre`). Les identifiants de projet sont choisis à l'inverse des rangs (P1 = 2,
 * P2 = 1) pour que l'ancien départage par identifiant de projet ne donne pas le résultat attendu.
 */
const avecOrdre = (p: Projet, ordre: number[]): Projet => Object.assign(p, { ordre });

const P2 = 1;
const P1 = 2;

function pose(s: Sortie, assignationId: number, jours: Record<number, number>): void {
  expect(trav(s, assignationId)).toEqual(at(jours));
}

/** ORD-1 : P1 rang 1, P2 rang 2 ; a1 (id 1) dans P1, a2 (id 2) dans P2, Alice 2 j chacune. */
function ord1(
  over: {
    rangP1?: number;
    rangP2?: number;
    prioriteA2?: number;
    prioritesProjet?: [number, number];
  } = {},
) {
  const { rangP1 = 1, rangP2 = 2, prioriteA2 = 500, prioritesProjet } = over;
  const p1 = avecOrdre(projet(P1), [rangP1]);
  const p2 = avecOrdre(projet(P2), [rangP2]);
  if (prioritesProjet) {
    Object.assign(p1, { priorite: prioritesProjet[0] });
    Object.assign(p2, { priorite: prioritesProjet[1] });
  }
  return entree({
    projets: [p2, p1],
    taches: [
      tache(1, ALICE, 2, { projetId: P1, rang: 1 }),
      tache(2, ALICE, 2, { projetId: P2, rang: 1, priorite: prioriteA2 }),
    ],
  });
}

describe('ordre des projets (SPEC §5.10, D-287)', () => {
  it('ORD-1 : P1 rang 1, P2 rang 2 : a1 les 04 et 05/01, a2 les 06 et 07/01', () => {
    const s = calculer(ord1());
    pose(s, 1, { 4: 100, 5: 100 });
    pose(s, 2, { 6: 100, 7: 100 });
  });

  it('ORD-2-r1 : P2 rang 1, P1 rang 2 (identifiants P1 = 1, P2 = 2, à l’inverse des rangs) : a2 les 04 et 05/01, a1 les 06 et 07/01', () => {
    // D-289 (0) : avec P2 = 1 et P1 = 2, l'ordre des identifiants donnait déjà le résultat attendu.
    const p1 = avecOrdre(projet(1), [2]);
    const p2 = avecOrdre(projet(2), [1]);
    const s = calculer(
      entree({
        projets: [p1, p2],
        taches: [
          tache(1, ALICE, 2, { projetId: 1, rang: 1 }),
          tache(2, ALICE, 2, { projetId: 2, rang: 1 }),
        ],
      }),
    );
    pose(s, 2, { 4: 100, 5: 100 });
    pose(s, 1, { 6: 100, 7: 100 });
  });

  it('ORD-3 : comme ORD-1, a2 priorité d’activité 400 : a2 les 04 et 05/01, a1 les 06 et 07/01', () => {
    const s = calculer(ord1({ prioriteA2: 400 }));
    pose(s, 2, { 4: 100, 5: 100 });
    pose(s, 1, { 6: 100, 7: 100 });
  });

  it('ORD-4 : comme ORD-1, priorité de projet P1 = 900, P2 = 100 : a1 les 04 et 05/01, a2 les 06 et 07/01 (priorité de projet ignorée)', () => {
    const s = calculer(ord1({ prioritesProjet: [900, 100] }));
    pose(s, 1, { 4: 100, 5: 100 });
    pose(s, 2, { 6: 100, 7: 100 });
  });

  it('ORD-5 : P1 rang 1 (S1 rang 2, S2 rang 1), P2 rang 2 ; a0, a1, a2, b Alice 1 j : a0 le 04/01, a2 le 05/01, a1 le 06/01, b le 07/01', () => {
    // identifiants à l'inverse de l'ordre attendu : P2 = 1, S2 = 3, S1 = 4, P1 = 5
    const P1b = 5;
    const S1 = 4;
    const S2 = 3;
    const s = calculer(
      entree({
        projets: [
          avecOrdre(projet(P2), [2]),
          avecOrdre(projet(S2, { parentId: P1b }), [1, 1]),
          avecOrdre(projet(S1, { parentId: P1b }), [1, 2]),
          avecOrdre(projet(P1b), [1]),
        ],
        taches: [
          tache(1, ALICE, 1, { projetId: P2, rang: 1 }), // b
          tache(2, ALICE, 1, { projetId: S2, rang: 1 }), // a2
          tache(3, ALICE, 1, { projetId: S1, rang: 1 }), // a1
          tache(4, ALICE, 1, { projetId: P1b, rang: 1 }), // a0
        ],
      }),
    );
    pose(s, 4, { 4: 100 });
    pose(s, 2, { 5: 100 });
    pose(s, 3, { 6: 100 });
    pose(s, 1, { 7: 100 });
  });

  it('ORD-6 : MAN de P1 (rang 1) et de P2 (rang 2), Alice 1 j le même jour : la surcharge est portée par l’activité de P2', () => {
    const journee = (assignationId: number): Saisie[] => [
      { assignationId, jour: J(5), demiJournee: 'matin', charge: 50 },
      { assignationId, jour: J(5), demiJournee: 'apres_midi', charge: 50 },
    ];
    const s = calculer(
      entree({
        projets: [avecOrdre(projet(P2), [2]), avecOrdre(projet(P1), [1])],
        taches: [
          tache(1, ALICE, 1, { projetId: P1, rang: 1, mode: 'MAN' }),
          tache(2, ALICE, 1, { projetId: P2, rang: 1, mode: 'MAN' }),
        ],
        saisies: [...journee(1), ...journee(2)],
      }),
    );
    const surcharge = (id: number) =>
      s.travail.filter((t) => t.assignationId === id).map((t) => [t.jour, t.surcharge]);
    expect(surcharge(1)).toEqual([[J(5), 0]]);
    expect(surcharge(2)).toEqual([[J(5), 100]]);
    expect(activite(s, 1).drapeaux).toEqual([]);
    expect(activite(s, 2).drapeaux).toEqual(['surcharge']);
  });
});

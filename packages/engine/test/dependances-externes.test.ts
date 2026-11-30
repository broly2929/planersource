import { describe, expect, it } from 'vitest';
import { calculer } from '../src/index.js';
import type { Dependance, Entree, Jour } from '../src/index.js';
import {
  act,
  activite,
  ALICE,
  at,
  BOB,
  dep,
  entree,
  erreur,
  J,
  projet,
  tache,
  trav,
} from './helpers.js';

/**
 * Dépendances entre projets (SPEC §5.1, §5.3, §5.7 « Dépendances entre projets », D-303, D-304).
 * Jeu de 5.5 ; D0 = lundi 04/01/2027. P (id 1) et Q (id 2) sont deux projets racines ; Alice est
 * affectée à 100 % à P, Bob à 100 % à Q. « A externe » = élément de P, P hors de l'entrée.
 */

const P = 1;
const Q = 2;
/** A externe (élément de P) et B (élément de Q). */
const A = 10;
const B = 20;

interface Externe {
  id: number;
  debut?: Jour;
  fin?: Jour;
}

const projetP = projet(P, { affectations: [{ ressourceId: ALICE, taux: 10000 }] });
const projetQ = projet(Q, { affectations: [{ ressourceId: BOB, taux: 10000 }] });

/** Q seul dans l'entrée, B (Q) ASAP Bob 2 j (sauf `b`), dépendance A → B, prédécesseurs externes donnés. */
function qSeul(
  externes: Externe[],
  dependances: Dependance[],
  b = tache(B, BOB, 2, { projetId: Q }),
): Entree {
  return Object.assign(entree({ projets: [projetQ], taches: [b], dependances }), {
    predecesseursExternes: externes,
  });
}

describe('dépendances entre projets, moteur (SPEC §5.7, D-303)', () => {
  it('DEPX-1 : Q seul ; A externe du lun 04/01 au ven 08/01 ; B (Q) ASAP Bob 2 j ; FD A → B, délai 0 → B les 11 et 12/01', () => {
    const s = calculer(qSeul([{ id: A, debut: J(4), fin: J(8) }], [dep(A, B, 'FD', 0)]));
    expect(trav(s, B)).toEqual(at({ 11: 100, 12: 100 }));
  });

  it('DEPX-2 : DEPX-1 avec délai 2 → B les 13 et 14/01', () => {
    const s = calculer(qSeul([{ id: A, debut: J(4), fin: J(8) }], [dep(A, B, 'FD', 2)]));
    expect(trav(s, B)).toEqual(at({ 13: 100, 14: 100 }));
  });

  it('DEPX-3 : Q seul ; A externe du mer 06/01 au mar 12/01 ; DD A → B, délai 1 → B les 07 et 08/01', () => {
    const s = calculer(qSeul([{ id: A, debut: J(6), fin: J(12) }], [dep(A, B, 'DD', 1)]));
    expect(trav(s, B)).toEqual(at({ 7: 100, 8: 100 }));
  });

  it('DEPX-4 : Q seul ; A externe du lun 04/01 au ven 08/01 ; FF A → B, délai 0 → B les 07 et 08/01', () => {
    const s = calculer(qSeul([{ id: A, debut: J(4), fin: J(8) }], [dep(A, B, 'FF', 0)]));
    expect(trav(s, B)).toEqual(at({ 7: 100, 8: 100 }));
  });

  it('DEPX-5 : Q seul ; A externe sans dates enregistrées ; FD A → B → dépendance ignorée : B les 04 et 05/01, aucun drapeau', () => {
    const s = calculer(qSeul([{ id: A }], [dep(A, B, 'FD', 0)]));
    expect(trav(s, B)).toEqual(at({ 4: 100, 5: 100 }));
    expect(activite(s, B).drapeaux).toEqual([]);
    expect(s.dependances).toEqual([{ predecesseurId: A, successeurId: B, drapeaux: [] }]);
  });

  it('DEPX-6 : P et Q dans l’entrée ; A (P) ASAP Alice 3 j ; B (Q) ASAP Bob 2 j ; FD A → B, délai 0 → A du 04 au 06/01, B les 07 et 08/01', () => {
    const s = calculer(
      entree({
        projets: [projetP, projetQ],
        taches: [tache(A, ALICE, 3, { projetId: P }), tache(B, BOB, 2, { projetId: Q })],
        dependances: [dep(A, B, 'FD', 0)],
      }),
    );
    expect(trav(s, A)).toEqual(at({ 4: 100, 5: 100, 6: 100 }));
    expect(trav(s, B)).toEqual(at({ 7: 100, 8: 100 }));
  });

  it('DEPX-7 : P et Q dans l’entrée ; A (P) → B (Q) → A, FD → erreur `cycle_dependances`', () => {
    const e = erreur(
      entree({
        projets: [projetP, projetQ],
        taches: [tache(A, ALICE, 3, { projetId: P }), tache(B, BOB, 2, { projetId: Q })],
        dependances: [dep(A, B), dep(B, A)],
      }),
    );
    expect(e.code).toBe('cycle_dependances');
    expect(e.ids).toEqual([A, B]);
  });

  it('DEPX-8 : Q seul ; A externe du lun 04/01 au mer 06/01 ; B (Q) REGUL fenêtre 04–08/01, Bob 2 j ; FD A → B → B 0,4 j par jour du 04 au 08/01 ; drapeau sur B et sur la dépendance', () => {
    const s = calculer(
      qSeul(
        [{ id: A, debut: J(4), fin: J(6) }],
        [dep(A, B, 'FD', 0)],
        tache(B, BOB, 2, { projetId: Q, mode: 'REGUL', debutValide: J(4), finValide: J(8) }),
      ),
    );
    expect(trav(s, B)).toEqual(at({ 4: 40, 5: 40, 6: 40, 7: 40, 8: 40 }));
    expect(activite(s, B).drapeaux).toContain('dependance_non_respectee');
    expect(s.dependances).toEqual([
      { predecesseurId: A, successeurId: B, drapeaux: ['dependance_non_respectee'] },
    ]);
  });

  it('DEPX-9 : Q seul ; jalon J externe de P, date planifiée enregistrée le jeu 07/01 ; FD J → B → B les 08 et 11/01', () => {
    const s = calculer(qSeul([{ id: A, debut: J(7), fin: J(7) }], [dep(A, B, 'FD', 0)]));
    expect(trav(s, B)).toEqual(at({ 8: 100, 11: 100 }));
  });
});

describe('prédécesseurs externes : entrée (SPEC §5.1, D-303)', () => {
  it('DEPX-E1 : identifiant externe en double dans la liste → `entree_invalide` (id de l’entrée externe)', () => {
    const e = erreur(
      qSeul(
        [
          { id: A, debut: J(4), fin: J(8) },
          { id: A, debut: J(4), fin: J(8) },
        ],
        [dep(A, B)],
      ),
    );
    expect(e.code).toBe('entree_invalide');
    expect(e.ids).toEqual([A]);
  });

  it('DEPX-E2 : identifiant externe égal à celui d’un élément de l’entrée → `entree_invalide`', () => {
    const e = erreur(
      Object.assign(
        entree({
          projets: [projetQ],
          taches: [tache(B, BOB, 2, { projetId: Q }), tache(A, BOB, 1, { projetId: Q })],
          dependances: [dep(A, B)],
        }),
        { predecesseursExternes: [{ id: A, debut: J(4), fin: J(8) }] },
      ),
    );
    expect(e.code).toBe('entree_invalide');
    expect(e.ids).toEqual([A]);
  });

  it('DEPX-E3 : une seule des deux dates → `entree_invalide`', () => {
    const debutSeul = erreur(qSeul([{ id: A, debut: J(4) }], [dep(A, B)]));
    expect(debutSeul.code).toBe('entree_invalide');
    expect(debutSeul.ids).toEqual([A]);
    const finSeule = erreur(qSeul([{ id: A, fin: J(8) }], [dep(A, B)]));
    expect(finSeule.code).toBe('entree_invalide');
    expect(finSeule.ids).toEqual([A]);
  });

  it('DEPX-E4 : `fin` antérieure à `debut` → `entree_invalide`', () => {
    const e = erreur(qSeul([{ id: A, debut: J(8), fin: J(4) }], [dep(A, B)]));
    expect(e.code).toBe('entree_invalide');
    expect(e.ids).toEqual([A]);
  });

  it('DEPX-E5 : dépendance dont le successeur n’est pas un élément de l’entrée (externe déclaré) → `entree_invalide`', () => {
    const e = erreur(qSeul([{ id: A, debut: J(4), fin: J(8) }], [dep(B, A)]));
    expect(e.code).toBe('entree_invalide');
    expect(e.ids).toEqual([A]);
  });

  it('DEPX-E6 : entrée externe qu’aucune dépendance ne cite : ignorée, B les 04 et 05/01', () => {
    const s = calculer(qSeul([{ id: A, debut: J(4), fin: J(8) }], []));
    expect(trav(s, B)).toEqual(at({ 4: 100, 5: 100 }));
    expect(s.activites.map((a) => a.id)).toEqual([B]);
    expect(s.dependances).toEqual([]);
  });
});

describe('prédécesseurs externes mal formés non cités (SPEC §5.1, D-305)', () => {
  it('DEPX-E7 : entrée externe mal formée qu’aucune dépendance ne cite → `entree_invalide` ; bien formée non citée → ignorée', () => {
    const cas: { nom: string; externes: Externe[]; ids: number[] }[] = [
      { nom: 'fin avant début', externes: [{ id: A, debut: J(8), fin: J(4) }], ids: [A] },
      { nom: 'début seul', externes: [{ id: A, debut: J(4) }], ids: [A] },
      { nom: 'fin seule', externes: [{ id: A, fin: J(8) }], ids: [A] },
      {
        nom: 'identifiant en double',
        externes: [
          { id: A, debut: J(4), fin: J(8) },
          { id: A, debut: J(4), fin: J(8) },
        ],
        ids: [A],
      },
    ];
    for (const c of cas) {
      const e = erreur(qSeul(c.externes, []));
      expect(e.code, c.nom).toBe('entree_invalide');
      expect(e.ids, c.nom).toEqual(c.ids);
    }
    const egalElement = erreur(
      Object.assign(entree({ projets: [projetQ], taches: [tache(B, BOB, 2, { projetId: Q })] }), {
        predecesseursExternes: [{ id: B, debut: J(4), fin: J(8) }],
      }),
    );
    expect(egalElement.code).toBe('entree_invalide');
    expect(egalElement.ids).toEqual([B]);
    const bienFormee = calculer(qSeul([{ id: A, debut: J(4), fin: J(8) }], []));
    expect(trav(bienFormee, B)).toEqual(at({ 4: 100, 5: 100 }));
  });
});

describe('SEC-33 : parcours itératifs du moteur (D-304)', () => {
  const N = 10_000;

  it('DPA-24 : chaîne de 10 000 dépendances → calcul sans débordement de pile ; cycle fermé au bout → `cycle_dependances` ; 10 000 parents imbriqués → calcul', () => {
    const elements = Array.from({ length: N }, (_, i) => act(i + 1));
    const chaine = Array.from({ length: N - 1 }, (_, i) => dep(i + 1, i + 2));
    const s = calculer(entree({ elements, dependances: chaine }));
    expect(s.activites).toHaveLength(N);
    const e = erreur(entree({ elements, dependances: [...chaine, dep(N, 1)] }));
    expect(e.code).toBe('cycle_dependances');
    expect(e.ids).toHaveLength(N);

    const imbriques = Array.from({ length: N }, (_, i) =>
      act(i + 1, { parentId: i === 0 ? null : i, rang: 1 }),
    );
    const t = calculer(entree({ elements: imbriques }));
    expect(t.activites).toHaveLength(N);
  }, 60_000);
});

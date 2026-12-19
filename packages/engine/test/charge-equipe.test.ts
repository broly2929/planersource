import { describe, expect, it } from 'vitest';
import { calculer } from '../src/index.js';
import type { Activite, Assignation, Entree, Ressource, Sortie } from '../src/index.js';
import {
  act,
  activite,
  ALICE,
  ass,
  at,
  BOB,
  cs,
  dep,
  entree,
  erreur,
  J,
  projet,
  tache,
  trav,
} from './helpers.js';

/**
 * Mode EQUIPE, charge d'équipe (SPEC §5.6 « EQUIPE — charge d'équipe (charge-equipe-1, D-445) », cas CEQ-1 à
 * CEQ-22). Jeu de §5.5 ; X = activité 10 ; assignation 11 = Alice, 12 = Bob. Valeurs recopiées de la SPEC.
 */
const X = 10;
const AA = 11;
const AB = 12;

/** Activité EQUIPE d'id `id`, charge commune restante `jours`. */
function equipe(id: number, jours: number | undefined, over: Partial<Activite> = {}): Activite {
  const base = { mode: 'EQUIPE', ...(jours === undefined ? {} : { resteCommun: cs(jours) }) };
  return act(id, { ...(base as unknown as Partial<Activite>), ...over });
}

const assA = (over: Partial<Assignation> = {}) => ass(AA, X, ALICE, 0, over);
const assB = (over: Partial<Assignation> = {}) => ass(AB, X, BOB, 0, over);

type Periode = { debut?: string; fin?: string; valeur: number };
function ressources(alice: Periode[] = [], bob: Periode[] = [], extraBob = {}): Ressource[] {
  return [
    { id: ALICE, capacite: 100, calendrierId: 1, efficacites: alice },
    { id: BOB, capacite: 100, calendrierId: 1, efficacites: bob, ...extraBob },
  ] as unknown as Ressource[];
}

function jeu(
  x: Activite,
  assignations: Assignation[],
  over: Partial<Entree> & { taches?: ReturnType<typeof tache>[] } = {},
): Entree {
  return entree({ elements: [x, ...(over.elements ?? [])], assignations, ...over });
}

type SortieCharge = { id: number; reste: number; charge?: number };
const sortieDe = (s: Sortie, id: number): SortieCharge =>
  (s.assignations as SortieCharge[]).find((a) => a.id === id)!;

type Avert = { code: string; activiteId?: number; assignationId?: number; reste?: number };
const avertissements = (s: Sortie): Avert[] => s.avertissements as unknown as Avert[];

describe('mode EQUIPE, charge d’équipe (SPEC §5.6, D-445, CEQ-n)', () => {
  it('CEQ-1 : 6 j, Alice et Bob : 1 j/jour les 04, 05, 06/01 ; charge 3 j, reste 3 j chacune ; X 6 j', () => {
    const s = calculer(jeu(equipe(X, 6), [assA(), assB()]));
    expect(trav(s, AA)).toEqual(at({ 4: 100, 5: 100, 6: 100 }));
    expect(trav(s, AB)).toEqual(at({ 4: 100, 5: 100, 6: 100 }));
    expect([activite(s, X).debut, activite(s, X).fin]).toEqual([J(4), J(6)]);
    expect(sortieDe(s, AA)).toEqual({ id: AA, reste: cs(3), charge: cs(3) });
    expect(sortieDe(s, AB)).toEqual({ id: AB, reste: cs(3), charge: cs(3) });
    expect(activite(s, X).charge).toBe(cs(6));
  });

  it('CEQ-2 : 5 j : Alice 04, 05, 06/01 ; Bob 04, 05/01 ; X du 04 au 06/01', () => {
    const s = calculer(jeu(equipe(X, 5), [assA(), assB()]));
    expect(trav(s, AA)).toEqual(at({ 4: 100, 5: 100, 6: 100 }));
    expect(trav(s, AB)).toEqual(at({ 4: 100, 5: 100 }));
    expect([activite(s, X).debut, activite(s, X).fin]).toEqual([J(4), J(6)]);
  });

  it('CEQ-3 : efficacité de Bob 0,5 : 1 j/jour du 04 au 07/01 chacun ; X 8 j ; fin 07/01', () => {
    const s = calculer(
      jeu(equipe(X, 6), [assA(), assB()], { ressources: ressources([], [{ valeur: 50 }]) }),
    );
    expect(trav(s, AA)).toEqual(at({ 4: 100, 5: 100, 6: 100, 7: 100 }));
    expect(trav(s, AB)).toEqual(at({ 4: 100, 5: 100, 6: 100, 7: 100 }));
    expect(activite(s, X).charge).toBe(cs(8));
    expect(activite(s, X).fin).toBe(J(7));
  });

  it('CEQ-4 : efficacité de Bob 0,5 jusqu’au 05/01 : Alice 04 à 07/01 ; Bob 04 à 06/01', () => {
    const s = calculer(
      jeu(equipe(X, 6), [assA(), assB()], {
        ressources: ressources([], [{ fin: J(5), valeur: 50 }]),
      }),
    );
    expect(trav(s, AA)).toEqual(at({ 4: 100, 5: 100, 6: 100, 7: 100 }));
    expect(trav(s, AB)).toEqual(at({ 4: 100, 5: 100, 6: 100 }));
    expect(activite(s, X).fin).toBe(J(7));
  });

  it('CEQ-5 : Alice taux 50 % : Alice 0,5 j/jour, Bob 1 j/jour du 04 au 07/01', () => {
    const s = calculer(jeu(equipe(X, 6), [assA({ taux: 5000 }), assB()]));
    expect(trav(s, AA)).toEqual(at({ 4: 50, 5: 50, 6: 50, 7: 50 }));
    expect(trav(s, AB)).toEqual(at({ 4: 100, 5: 100, 6: 100, 7: 100 }));
    expect(activite(s, X).fin).toBe(J(7));
  });

  it('CEQ-6 : Bob absent le 05/01 : Alice 04 à 07/01 ; Bob 04 et 06/01', () => {
    const s = calculer(
      jeu(equipe(X, 6), [assA(), assB()], {
        ressources: ressources([], [], { absences: [{ jour: J(5), portion: 'journee' }] }),
      }),
    );
    expect(trav(s, AA)).toEqual(at({ 4: 100, 5: 100, 6: 100, 7: 100 }));
    expect(trav(s, AB)).toEqual(at({ 4: 100, 6: 100 }));
    expect(activite(s, X).fin).toBe(J(7));
  });

  it('CEQ-7 : 1 j, efficacité 0,3 : 1 j les 04, 05, 06/01, 0,34 j le 07/01', () => {
    const s = calculer(jeu(equipe(X, 1), [assA()], { ressources: ressources([{ valeur: 30 }]) }));
    expect(trav(s, AA)).toEqual(at({ 4: 100, 5: 100, 6: 100, 7: 34 }));
  });

  it('CEQ-8 : FD A → X : A 04, 05/01 ; X 06, 07/01 pour Alice et Bob', () => {
    const s = calculer(
      jeu(equipe(X, 4), [assA(), assB()], {
        taches: [tache(1, ALICE, 2)],
        dependances: [dep(1, X)],
      }),
    );
    expect(trav(s, 1)).toEqual(at({ 4: 100, 5: 100 }));
    expect(trav(s, AA)).toEqual(at({ 6: 100, 7: 100 }));
    expect(trav(s, AB)).toEqual(at({ 6: 100, 7: 100 }));
  });

  it('CEQ-9 : FD X → B : X 04, 05/01 ; B le 06/01', () => {
    const s = calculer(
      jeu(equipe(X, 4), [assA(), assB()], { taches: [tache(1, BOB, 1)], dependances: [dep(X, 1)] }),
    );
    expect([activite(s, X).debut, activite(s, X).fin]).toEqual([J(4), J(5)]);
    expect(trav(s, 1)).toEqual(at({ 6: 100 }));
  });

  it('CEQ-10 : FF A → X : A du 04 au 08/01 ; Bob 07 et 08/01', () => {
    const s = calculer(
      jeu(equipe(X, 2), [assB()], {
        taches: [tache(1, ALICE, 5)],
        dependances: [dep(1, X, 'FF')],
      }),
    );
    expect([activite(s, 1).debut, activite(s, 1).fin]).toEqual([J(4), J(8)]);
    expect(trav(s, AB)).toEqual(at({ 7: 100, 8: 100 }));
  });

  it('CEQ-11 : FF A (2 j) → X 3 j : repli au plus tôt, Bob 04, 05, 06/01, aucun drapeau', () => {
    const s = calculer(
      jeu(equipe(X, 3), [assB()], {
        taches: [tache(1, ALICE, 2)],
        dependances: [dep(1, X, 'FF')],
      }),
    );
    expect(trav(s, AB)).toEqual(at({ 4: 100, 5: 100, 6: 100 }));
    expect(activite(s, X).drapeaux).toEqual([]);
  });

  it('CEQ-12 : fin validée 05/01 : du 04 au 06/01, drapeau retard', () => {
    const s = calculer(jeu(equipe(X, 6, { finValide: J(5) }), [assA(), assB()]));
    expect([activite(s, X).debut, activite(s, X).fin]).toEqual([J(4), J(6)]);
    expect(activite(s, X).drapeaux).toEqual(['retard']);
  });

  it('CEQ-13 : début validé 06/01 : Alice et Bob 1 j le 06/01', () => {
    const s = calculer(jeu(equipe(X, 2, { debutValide: J(6) }), [assA(), assB()]));
    expect(trav(s, AA)).toEqual(at({ 6: 100 }));
    expect(trav(s, AB)).toEqual(at({ 6: 100 }));
  });

  it('CEQ-14 : aucune assignation : barre le 04/01, charge 0, avertissement reste_non_pose 3 j', () => {
    const s = calculer(jeu(equipe(X, 3), []));
    expect([activite(s, X).debut, activite(s, X).fin]).toEqual([J(4), J(4)]);
    expect(activite(s, X).charge).toBe(0);
    expect(avertissements(s)).toEqual([{ code: 'reste_non_pose', activiteId: X, reste: cs(3) }]);
  });

  it('CEQ-15 : horizon 05/01 : 1 j les 04, 05/01 chacun ; avertissement reste 2 j', () => {
    const s = calculer(jeu(equipe(X, 6), [assA(), assB()], { horizon: J(5) }));
    expect(trav(s, AA)).toEqual(at({ 4: 100, 5: 100 }));
    expect(trav(s, AB)).toEqual(at({ 4: 100, 5: 100 }));
    expect(avertissements(s)).toEqual([{ code: 'reste_non_pose', activiteId: X, reste: cs(2) }]);
  });

  it('CEQ-16 : D0 06/01, réel d’Alice 04 et 05/01 : 1 j le 06/01 chacun ; charges et dates', () => {
    const s = calculer(
      jeu(equipe(X, 2), [assA({ chargeReelle: cs(2) }), assB()], {
        d0: J(6),
        travailReel: [
          { assignationId: AA, jour: J(4), charge: 100 },
          { assignationId: AA, jour: J(5), charge: 100 },
        ],
      }),
    );
    expect(trav(s, AA)).toEqual(at({ 6: 100 }));
    expect(trav(s, AB)).toEqual(at({ 6: 100 }));
    expect([activite(s, X).debut, activite(s, X).fin]).toEqual([J(4), J(6)]);
    expect(sortieDe(s, AA)).toEqual({ id: AA, reste: cs(1), charge: cs(3) });
    expect(sortieDe(s, AB)).toEqual({ id: AB, reste: cs(1), charge: cs(1) });
    const x = activite(s, X);
    expect([x.charge, x.reel, x.reste]).toEqual([cs(4), cs(2), cs(2)]);
  });

  it('CEQ-17 : Alice à 50 % au projet : 1 j 04, 05 ; 0,5 j 06 ; 1 j 11 ; 0,5 j 12/01', () => {
    const s = calculer(
      jeu(equipe(X, 4), [assA()], {
        projets: [projet(1, { affectations: [{ ressourceId: ALICE, taux: 5000 }] })],
      }),
    );
    expect(trav(s, AA)).toEqual(at({ 4: 100, 5: 100, 6: 50, 11: 100, 12: 50 }));
  });

  it('CEQ-18 : X (WBS 1) puis Y (WBS 2, ASAP Alice 1 j) : X le 04/01, Y le 05/01', () => {
    const y = tache(20, ALICE, 1);
    const s = calculer(jeu(equipe(X, 2, { rang: 1 }), [assA(), assB()], { taches: [y] }));
    expect([activite(s, X).debut, activite(s, X).fin]).toEqual([J(4), J(4)]);
    expect(trav(s, 20)).toEqual(at({ 5: 100 }));
  });

  it('CEQ-19 : charge et reste d’entrée ignorés : 1 j 04, 05/01 ; reste 2 j, charge 2 j', () => {
    const s = calculer(jeu(equipe(X, 2), [assA({ charge: cs(10), resteAFaire: cs(10) })]));
    expect(trav(s, AA)).toEqual(at({ 4: 100, 5: 100 }));
    expect(sortieDe(s, AA)).toEqual({ id: AA, reste: cs(2), charge: cs(2) });
  });

  it('CEQ-20 : efficacité ignorée hors EQUIPE : ASAP Bob 2 j les 04 et 05/01', () => {
    const s = calculer(
      entree({ taches: [tache(1, BOB, 2)], ressources: ressources([], [{ valeur: 50 }]) }),
    );
    expect(trav(s, 1)).toEqual(at({ 4: 100, 5: 100 }));
  });

  describe('CEQ-21 : entree_invalide', () => {
    const invalide = (e: Entree) => {
      const x = erreur(e);
      return [x.code, x.ids];
    };
    it('sans charge commune', () => {
      expect(invalide(jeu(equipe(X, undefined), [assA()]))).toEqual(['entree_invalide', [X]]);
    });
    it('charge commune −1 ou 1,5 centième', () => {
      const moins = equipe(X, 0, { resteCommun: -1 } as unknown as Partial<Activite>);
      const demi = equipe(X, 0, { resteCommun: 1.5 } as unknown as Partial<Activite>);
      expect(invalide(jeu(moins, [assA()]))).toEqual(['entree_invalide', [X]]);
      expect(invalide(jeu(demi, [assA()]))).toEqual(['entree_invalide', [X]]);
    });
    it('efficacité 0 ou 10,01', () => {
      for (const valeur of [0, 1001]) {
        const e = jeu(equipe(X, 1), [assA()], { ressources: ressources([], [{ valeur }]) });
        expect(invalide(e)).toEqual(['entree_invalide', [BOB]]);
      }
    });
    it('périodes qui se chevauchent ; période à fin antérieure au début', () => {
      const chev = ressources(
        [],
        [
          { fin: J(8), valeur: 50 },
          { debut: J(8), valeur: 80 },
        ],
      );
      expect(invalide(jeu(equipe(X, 1), [assA()], { ressources: chev }))).toEqual([
        'entree_invalide',
        [BOB],
      ]);
      const envers = ressources([], [{ debut: J(8), fin: J(5), valeur: 50 }]);
      expect(invalide(jeu(equipe(X, 1), [assA()], { ressources: envers }))).toEqual([
        'entree_invalide',
        [BOB],
      ]);
    });
  });

  it('CEQ-22 : X close, réel d’Alice le 04/01, D0 06/01 : rien posé, X le 04/01, reste 0', () => {
    const s = calculer(
      jeu(equipe(X, 5, { close: true }), [assA({ chargeReelle: cs(1) })], {
        d0: J(6),
        travailReel: [{ assignationId: AA, jour: J(4), charge: 100 }],
      }),
    );
    expect(trav(s, AA)).toEqual({});
    expect([activite(s, X).debut, activite(s, X).fin]).toEqual([J(4), J(4)]);
    expect(activite(s, X).reste).toBe(0);
  });
});

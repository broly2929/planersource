import { describe, expect, it } from 'vitest';
import { calculer } from '../src/index.js';
import type { Activite, Assignation, Entree, Ressource, Sortie } from '../src/index.js';
import {
  activite,
  ALICE,
  at,
  BOB,
  cs,
  dep,
  entree,
  erreur,
  J,
  jal,
  jalon,
  projet,
  tache,
  trav,
} from './helpers.js';
import type { Tache } from './helpers.js';

/**
 * Mode ETAL, étalé entre deux éléments (SPEC §5.6 « ETAL », D-296, cas ETAL-1 à ETAL-13 ; §5.1 entrée).
 * Jeu de §5.5 ; J1 = jalon fixe du ven 08/01 (id 10), J2 = jalon fixe du ven 22/01 (id 11) ; X = activité
 * ETAL d'id 1 (assignation d'id 1).
 */
const J1 = 10;
const J2 = 11;
const jalonFixe = (id: number, jour: number) =>
  jal(id, { nature: 'fixe', dateValidee: J(jour), rang: id });
const JALONS = [jalonFixe(J1, 8), jalonFixe(J2, 22)];

const bornes = (apres: number, avant: number): Partial<Activite> => ({
  mode: 'ETAL',
  borneApres: apres,
  borneAvant: avant,
});

/** X : activité ETAL d'id 1 entre `apres` et `avant`, assignée à `ressource` pour `jours`. */
const x = (
  apres: number,
  avant: number,
  ressource: number,
  jours: number,
  a: Partial<Assignation> = {},
  el: Partial<Activite> = {},
): Tache => tache(1, ressource, jours, { ...bornes(apres, avant), ...el }, a);

const VRAI = { chargeDepuisTaux: true } as unknown as Partial<Assignation>;
type SortieCharge = { id: number; reste: number; charge?: number };
const sortieDe = (s: Sortie, id: number): SortieCharge =>
  (s.assignations as SortieCharge[]).find((a) => a.id === id)!;
const dates = (s: Sortie, id: number) => [activite(s, id).debut, activite(s, id).fin];

const DEMI_11_21 = at({ 11: 50, 12: 50, 13: 50, 14: 50, 15: 50, 18: 50, 19: 50, 20: 50, 21: 50 });

describe('mode ETAL (SPEC §5.6 « ETAL », D-296)', () => {
  it('ETAL-1 : X après J1, avant J2, Alice 4,5 j : 0,5 j/jour du 11 au 21/01', () => {
    const s = calculer(entree({ taches: [x(J1, J2, ALICE, 4.5)], elements: JALONS }));
    expect(trav(s, 1)).toEqual(DEMI_11_21);
    expect(dates(s, 1)).toEqual([J(11), J(21)]);
    expect(activite(s, 1).drapeaux).toEqual([]);
  });

  it('ETAL-2 : A ASAP Alice 5 j ; X après A, avant J2, Bob 4,5 j', () => {
    const s = calculer(
      entree({
        taches: [x(2, J2, BOB, 4.5), tache(2, ALICE, 5)],
        elements: JALONS,
      }),
    );
    expect(trav(s, 2)).toEqual(at({ 4: 100, 5: 100, 6: 100, 7: 100, 8: 100 }));
    expect(trav(s, 1)).toEqual(DEMI_11_21);
  });

  it('ETAL-3 : ETAL-2 avec A Alice 10 j et X Bob 3 j : X 0,75 j/jour du 18 au 21/01', () => {
    const s = calculer(
      entree({
        taches: [x(2, J2, BOB, 3), tache(2, ALICE, 10)],
        elements: JALONS,
      }),
    );
    expect(dates(s, 2)).toEqual([J(4), J(15)]);
    expect(trav(s, 1)).toEqual(at({ 18: 75, 19: 75, 20: 75, 21: 75 }));
  });

  it('ETAL-4 : avant un jalon fixe du mar 12/01, Alice 3 j : 11, 12, 13/01, retard', () => {
    const s = calculer(
      entree({ taches: [x(J1, 12, ALICE, 3)], elements: [jalonFixe(J1, 8), jalonFixe(12, 12)] }),
    );
    expect(trav(s, 1)).toEqual(at({ 11: 100, 12: 100, 13: 100 }));
    expect(activite(s, 1).fin).toBe(J(13));
    expect(activite(s, 1).drapeaux).toEqual(['retard']);
  });

  it('ETAL-5 : avant un jalon fixe du lun 11/01, Alice 2 j : fenêtre vide, 11 et 12/01, retard', () => {
    const s = calculer(
      entree({ taches: [x(J1, 12, ALICE, 2)], elements: [jalonFixe(J1, 8), jalonFixe(12, 11)] }),
    );
    expect(trav(s, 1)).toEqual(at({ 11: 100, 12: 100 }));
    expect(activite(s, 1).drapeaux).toEqual(['retard']);
  });

  it('ETAL-6 : D0 = 13/01, réel 1 j le 11/01, reste 3,5 j : 0,5 j/jour du 13 au 21/01, dates du 11 au 21/01', () => {
    const s = calculer(
      entree({
        d0: J(13),
        taches: [x(J1, J2, ALICE, 4.5, { chargeReelle: cs(1), resteAFaire: cs(3.5) })],
        elements: JALONS,
        travailReel: [{ assignationId: 1, jour: J(11), charge: cs(1) }],
      }),
    );
    expect(trav(s, 1)).toEqual(at({ 13: 50, 14: 50, 15: 50, 18: 50, 19: 50, 20: 50, 21: 50 }));
    expect(dates(s, 1)).toEqual([J(11), J(21)]);
  });

  it('ETAL-7 : X après le parent P1, avant le parent P2, Bob 4 j : 0,5 j/jour du 06 au 15/01', () => {
    const s = calculer(
      entree({
        taches: [
          x(20, 22, BOB, 4, {}, { rang: 3 }),
          tache(21, ALICE, 2, { parentId: 20, rang: 1 }),
          tache(23, ALICE, 1, { parentId: 22, rang: 1, mode: 'START', debutValide: J(18) }),
        ],
        elements: [
          { ...tache(20, null).el, rang: 1 },
          { ...tache(22, null).el, rang: 2 },
        ],
      }),
    );
    expect(trav(s, 21)).toEqual(at({ 4: 100, 5: 100 }));
    expect(trav(s, 23)).toEqual(at({ 18: 100 }));
    expect(trav(s, 1)).toEqual(at({ 6: 50, 7: 50, 8: 50, 11: 50, 12: 50, 13: 50, 14: 50, 15: 50 }));
  });

  it('ETAL-8 : Alice taux 20 %, charge depuis le taux : charge 1,8 j, reste 1,8 j, 0,2 j/jour du 11 au 21/01', () => {
    const s = calculer(
      entree({ taches: [x(J1, J2, ALICE, 0, { taux: 2000, ...VRAI })], elements: JALONS }),
    );
    expect(sortieDe(s, 1)).toEqual({ id: 1, reste: cs(1.8), charge: cs(1.8) });
    expect(trav(s, 1)).toEqual(
      at({ 11: 20, 12: 20, 13: 20, 14: 20, 15: 20, 18: 20, 19: 20, 20: 20, 21: 20 }),
    );
  });

  it('ETAL-9 : ETAL-8 avec « Avant » = jalon fixe du ven 15/01 : charge 0,8 j, 0,2 j/jour du 11 au 14/01', () => {
    const s = calculer(
      entree({
        taches: [x(J1, 12, ALICE, 0, { taux: 2000, ...VRAI })],
        elements: [jalonFixe(J1, 8), jalonFixe(12, 15)],
      }),
    );
    expect(sortieDe(s, 1).charge).toBe(cs(0.8));
    expect(trav(s, 1)).toEqual(at({ 11: 20, 12: 20, 13: 20, 14: 20 }));
  });

  it('ETAL-10 : taux 50 %, charge depuis le taux, absente le 13/01, réel 0,5 j le 19/01 : charge 4 j, reste 3,5 j', () => {
    const s = calculer(
      entree({
        taches: [x(J1, J2, ALICE, 0, { taux: 5000, chargeReelle: cs(0.5), ...VRAI })],
        elements: JALONS,
        travailReel: [{ assignationId: 1, jour: J(19), charge: cs(0.5) }],
        ressources: [
          {
            id: ALICE,
            capacite: 100,
            calendrierId: 1,
            absences: [{ jour: J(13), portion: 'journee' }],
          },
          { id: BOB, capacite: 100, calendrierId: 1 },
        ] as Ressource[],
      }),
    );
    expect(sortieDe(s, 1)).toEqual({ id: 1, reste: cs(3.5), charge: cs(4) });
  });

  it('ETAL-11 : A ASAP Bob 7 j, FD A → X : A du 04 au 12/01, X inchangé, dependance_non_respectee', () => {
    const s = calculer(
      entree({
        taches: [x(J1, J2, ALICE, 4.5), tache(2, BOB, 7)],
        elements: JALONS,
        dependances: [dep(2, 1)],
      }),
    );
    expect(dates(s, 2)).toEqual([J(4), J(12)]);
    expect(trav(s, 1)).toEqual(DEMI_11_21);
    expect(activite(s, 1).drapeaux).toEqual(['dependance_non_respectee']);
    expect(s.dependances).toEqual([
      { predecesseurId: 2, successeurId: 1, drapeaux: ['dependance_non_respectee'] },
    ]);
  });

  it('ETAL-12 : Y ASAP WBS 1 Alice 10 j ; X WBS 2 Alice 4,5 j : X 1 j du 18 au 21/01 puis 0,5 j le 22/01, retard', () => {
    const s = calculer(
      entree({
        taches: [x(J1, J2, ALICE, 4.5, {}, { rang: 2 }), tache(2, ALICE, 10, { rang: 1 })],
        elements: JALONS,
      }),
    );
    expect(dates(s, 2)).toEqual([J(4), J(15)]);
    expect(trav(s, 1)).toEqual(at({ 18: 100, 19: 100, 20: 100, 21: 100, 22: 50 }));
    expect(activite(s, 1).drapeaux).toEqual(['retard']);
  });

  it('ETAL-13 : X après J1, avant A ; FD X → A : erreur cycle_dependances', () => {
    const e = entree({
      taches: [x(J1, 2, ALICE, 1), tache(2, BOB, 2)],
      elements: [jalonFixe(J1, 8)],
      dependances: [dep(1, 2)],
    });
    expect(erreur(e).code).toBe('cycle_dependances');
  });

  it('ETAL sans assignation : barre des jours ouvrés de la fenêtre (11 au 21/01)', () => {
    const s = calculer(entree({ taches: [tache(1, null, 0, bornes(J1, J2))], elements: JALONS }));
    expect(dates(s, 1)).toEqual([J(11), J(21)]);
    expect(activite(s, 1).drapeaux).toEqual([]);
  });

  it('J2 lu après X : les dates du jalon ne dépendent pas de X', () => {
    const s = calculer(entree({ taches: [x(J1, J2, ALICE, 4.5)], elements: JALONS }));
    expect(jalon(s, J2).date).toBe(J(22));
  });
});

describe('mode ETAL, entrée (SPEC §5.1, D-296)', () => {
  const base = (el: Partial<Activite>): Entree =>
    entree({ taches: [tache(1, ALICE, 1, el)], elements: JALONS });

  it('feuille ouverte ETAL sans « Avant » : entree_invalide (id de l’activité)', () => {
    const e = base({ mode: 'ETAL', borneApres: J1 });
    expect([erreur(e).code, erreur(e).ids]).toEqual(['entree_invalide', [1]]);
  });

  it('borne qui n’est pas un élément de l’entrée : entree_invalide', () => {
    const e = base(bornes(J1, 99));
    expect([erreur(e).code, erreur(e).ids]).toEqual(['entree_invalide', [1]]);
  });

  it('bornes d’une activité close ou hors ETAL : ignorées', () => {
    const close = calculer(base({ ...bornes(J1, 99), close: true }));
    expect(activite(close, 1).debut).toBeNull();
    const asap = calculer(base({ borneApres: 99, borneAvant: 98 }));
    expect(dates(asap, 1)).toEqual([J(4), J(4)]);
  });
});

/** CT-27 à CT-29 (SPEC §4 point 12 et §5.6 « ETAL », D-459) : cible bornée par l'affectation au projet. */
describe('mode ETAL, dates d’affectation (D-459)', () => {
  const affecte = (alice: { debut?: string; fin?: string }) => ({
    projets: [projet(1, { affectations: [{ ressourceId: ALICE, taux: 10000, ...alice }] })],
    elements: JALONS,
  });

  it('CT-27 : taux 50 %, charge depuis le taux, Alice affectée du 01/01 au 15/01 : charge 2,5 j, 0,5 j/jour du 11 au 15/01', () => {
    const s = calculer(
      entree({
        taches: [x(J1, J2, ALICE, 0, { taux: 5000, ...VRAI })],
        ...affecte({ debut: '2027-01-01', fin: J(15) }),
      }),
    );
    expect(sortieDe(s, 1)).toEqual({ id: 1, reste: cs(2.5), charge: cs(2.5) });
    expect(trav(s, 1)).toEqual(at({ 11: 50, 12: 50, 13: 50, 14: 50, 15: 50 }));
    expect(activite(s, 1).drapeaux).toEqual([]);
    expect(s.avertissements).toEqual([]);
  });

  it('CT-28 : charge saisie de 2 j, taux 100 %, même affectation : 0,4 j/jour du 11 au 15/01', () => {
    const s = calculer(
      entree({
        taches: [x(J1, J2, ALICE, 2)],
        ...affecte({ debut: '2027-01-01', fin: J(15) }),
      }),
    );
    expect(trav(s, 1)).toEqual(at({ 11: 40, 12: 40, 13: 40, 14: 40, 15: 40 }));
    expect(activite(s, 1).drapeaux).toEqual([]);
    expect(s.avertissements).toEqual([]);
  });

  it('CT-29 : CT-27, Alice affectée à partir du 18/01 : charge 2 j, 0,5 j/jour du 18 au 21/01', () => {
    const s = calculer(
      entree({
        taches: [x(J1, J2, ALICE, 0, { taux: 5000, ...VRAI })],
        ...affecte({ debut: J(18) }),
      }),
    );
    expect(sortieDe(s, 1)).toEqual({ id: 1, reste: cs(2), charge: cs(2) });
    expect(trav(s, 1)).toEqual(at({ 18: 50, 19: 50, 20: 50, 21: 50 }));
    expect(activite(s, 1).drapeaux).toEqual([]);
  });
});

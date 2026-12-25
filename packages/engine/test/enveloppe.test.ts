import { describe, expect, it } from 'vitest';
import { calculer } from '../src/index.js';
import type { Activite, Assignation, Entree, Sortie } from '../src/index.js';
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
  projetSortie,
  tache,
  trav,
} from './helpers.js';

/**
 * Enveloppe : charge globale et détail (SPEC §5.6, imbrication-1, D-516), cas IMB-1 à IMB-20. Jeu de §5.5 ;
 * X = enveloppe 10 (WBS 1), assignations 11 = Alice, 12 = Bob ; A = 20, sous-activité ASAP. Valeurs recopiées
 * de la SPEC.
 */
const X = 10;
const AA = 11;
const AB = 12;
const A = 20;
const G = 15;
const B = 30;
const Z = 40;
const DEPASSE = 'depassement_enveloppe';

function enveloppe(jours: number | undefined, over: Partial<Activite> = {}): Activite {
  const pot = jours === undefined ? {} : { resteCommun: cs(jours) };
  return act(X, { mode: 'EQUIPE', rang: 1, ...pot, ...over });
}
const surAlice = (over: Partial<Assignation> = {}) => ass(AA, X, ALICE, 0, over);
const surBob = (over: Partial<Assignation> = {}) => ass(AB, X, BOB, 0, over);
const detail = (jours: number, el: Partial<Activite> = {}, a: Partial<Assignation> = {}) =>
  tache(A, ALICE, jours, { parentId: X, rang: 1, ...el }, a);

type Options = Partial<Entree> & { taches?: ReturnType<typeof tache>[] };
function jeu(x: Activite, a: ReturnType<typeof tache>, over: Options = {}): Entree {
  const { taches = [], elements = [], assignations, ...reste } = over;
  return entree({
    taches: [a, ...taches],
    elements: [x, ...elements],
    assignations: assignations ?? [surAlice(), surBob()],
    ...reste,
  });
}

const dates = (s: Sortie, id: number) => [activite(s, id).debut, activite(s, id).fin];
const sortieAss = (s: Sortie, id: number) => s.assignations.find((a) => a.id === id);

function attendreImb1(s: Sortie, drapeaux: string[] = []): void {
  expect(trav(s, A)).toEqual(at({ 4: 100, 5: 100 }));
  expect(trav(s, AA)).toEqual(at({ 6: 100 }));
  expect(trav(s, AB)).toEqual(at({ 4: 100, 5: 100, 6: 100 }));
  expect(activite(s, X)).toEqual({
    id: X,
    debut: J(4),
    fin: J(6),
    charge: cs(6),
    reel: 0,
    reste: cs(6),
    drapeaux,
  });
}

describe('enveloppe : charge globale et détail (SPEC §5.6, D-516, IMB-n)', () => {
  it('IMB-1 : X 6 j, A Alice 2 j : le reste occupe l’équipe, fin 06/01, charge 6 j comptée une fois', () => {
    const s = calculer(jeu(enveloppe(6), detail(2)));
    attendreImb1(s);
    expect(sortieAss(s, AA)).toEqual({ id: AA, reste: cs(1), charge: cs(1) });
    expect(sortieAss(s, AB)).toEqual({ id: AB, reste: cs(3), charge: cs(3) });
    expect(projetSortie(s, 1)).toMatchObject({ debut: J(4), fin: J(6), charge: cs(6) });
    expect(s.avertissements).toEqual([]);
  });

  it('IMB-2 : X 3 j, A 4 j : rien de posé sur X, dépassement signalé', () => {
    const s = calculer(jeu(enveloppe(3), detail(4)));
    expect(trav(s, AA)).toEqual({});
    expect(trav(s, AB)).toEqual({});
    expect(dates(s, X)).toEqual([J(4), J(7)]);
    expect(activite(s, X).charge).toBe(cs(4));
    expect(activite(s, X).drapeaux).toEqual([DEPASSE]);
    expect(sortieAss(s, AA)).toEqual({ id: AA, reste: 0, charge: 0 });
    expect(sortieAss(s, AB)).toEqual({ id: AB, reste: 0, charge: 0 });
  });

  it('IMB-3 : X 4 j, A 4 j : rien de posé sur X, aucun drapeau', () => {
    const s = calculer(jeu(enveloppe(4), detail(4)));
    expect(trav(s, AB)).toEqual({});
    expect(activite(s, X).charge).toBe(cs(4));
    expect(activite(s, X).drapeaux).toEqual([]);
  });

  it('IMB-4 : réel sur X et sur A : part non détaillée 3 j, X réel 2 j, reste 4 j', () => {
    const s = calculer(
      jeu(enveloppe(5), detail(2, {}, { chargeReelle: cs(1), resteAFaire: cs(1) }), {
        d0: J(6),
        assignations: [surAlice(), surBob({ charge: cs(1), chargeReelle: cs(1) })],
        travailReel: [
          { assignationId: AB, jour: J(4), charge: cs(1) },
          { assignationId: A, jour: J(4), charge: cs(1) },
        ],
      }),
    );
    expect(trav(s, A)).toEqual(at({ 6: 100 }));
    expect(trav(s, AA)).toEqual(at({ 7: 100 }));
    expect(trav(s, AB)).toEqual(at({ 6: 100, 7: 100 }));
    expect(activite(s, X)).toEqual({
      id: X,
      debut: J(4),
      fin: J(7),
      charge: cs(6),
      reel: cs(2),
      reste: cs(4),
      drapeaux: [],
    });
  });

  it('IMB-5 : efficacité de Bob 0,5 : lue pour la part non détaillée seulement', () => {
    const s = calculer(
      jeu(enveloppe(6), detail(2), {
        ressources: [
          { id: ALICE, capacite: 100, calendrierId: 1 },
          { id: BOB, capacite: 100, calendrierId: 1, efficacites: [{ valeur: 50 }] },
        ],
      }),
    );
    expect(trav(s, AA)).toEqual(at({ 6: 100, 7: 100 }));
    expect(trav(s, AB)).toEqual(at({ 4: 100, 5: 100, 6: 100, 7: 100 }));
    expect(activite(s, X).charge).toBe(cs(8));
    expect(activite(s, X).fin).toBe(J(7));
  });

  it('IMB-6 : FD X → B : B attend la fin de la part non détaillée', () => {
    const s = calculer(
      jeu(enveloppe(6), detail(2), {
        taches: [tache(B, BOB, 1, { rang: 2 })],
        dependances: [dep(X, B)],
      }),
    );
    expect(trav(s, B)).toEqual(at({ 7: 100 }));
  });

  it('IMB-7 : FD Z → X : le détail et la part non détaillée attendent Z', () => {
    const s = calculer(
      jeu(enveloppe(6), detail(2), {
        taches: [tache(Z, ALICE, 1, { rang: 2 })],
        dependances: [dep(Z, X)],
      }),
    );
    expect(trav(s, Z)).toEqual(at({ 4: 100 }));
    expect(trav(s, A)).toEqual(at({ 5: 100, 6: 100 }));
    expect(trav(s, AA)).toEqual(at({ 7: 100 }));
    expect(trav(s, AB)).toEqual(at({ 5: 100, 6: 100, 7: 100 }));
    expect(dates(s, X)).toEqual([J(5), J(7)]);
  });

  it('IMB-8 : détail confié à une personne hors de l’équipe : pris sur la charge commune', () => {
    const s = calculer(jeu(enveloppe(4), detail(2), { assignations: [surBob()] }));
    expect(trav(s, AB)).toEqual(at({ 4: 100, 5: 100 }));
    expect(activite(s, X).charge).toBe(cs(4));
  });

  it('IMB-9 : début validé de X 06/01 : retient la part non détaillée, pas le détail', () => {
    const s = calculer(jeu(enveloppe(6, { debutValide: J(6) }), detail(2)));
    expect(trav(s, A)).toEqual(at({ 4: 100, 5: 100 }));
    expect(trav(s, AA)).toEqual(at({ 6: 100, 7: 100 }));
    expect(trav(s, AB)).toEqual(at({ 6: 100, 7: 100 }));
    expect(dates(s, X)).toEqual([J(4), J(7)]);
  });

  it('IMB-10 : fin validée de X 05/01 : retard', () => {
    attendreImb1(calculer(jeu(enveloppe(6, { finValide: J(5) }), detail(2))), ['retard']);
  });

  it('IMB-11 : détail à deux niveaux', () => {
    const s = calculer(
      jeu(enveloppe(6), detail(2, { parentId: G }), {
        elements: [act(G, { parentId: X, rang: 1 })],
      }),
    );
    attendreImb1(s);
    expect(dates(s, G)).toEqual([J(4), J(5)]);
    expect(activite(s, G).charge).toBe(cs(2));
  });

  it('IMB-12 : une activité parente EQUIPE sous une enveloppe reste une parente ordinaire', () => {
    const g = act(G, { parentId: X, rang: 1, mode: 'EQUIPE', resteCommun: cs(1) });
    const s = calculer(jeu(enveloppe(6), detail(2, { parentId: G }), { elements: [g] }));
    attendreImb1(s);
    expect(dates(s, G)).toEqual([J(4), J(5)]);
    expect(activite(s, G).charge).toBe(cs(2));
    expect(activite(s, G).drapeaux).toEqual([]);
  });

  it('IMB-13 : la part non détaillée suit la priorité et le WBS de X', () => {
    const avec = (priorite: number) =>
      calculer(jeu(enveloppe(6), detail(2), { taches: [tache(B, BOB, 1, { rang: 2, priorite })] }));
    const s = avec(500);
    attendreImb1(s);
    expect(trav(s, B)).toEqual(at({ 7: 100 }));
    const t = avec(100);
    expect(trav(t, B)).toEqual(at({ 4: 100 }));
    expect(trav(t, AB)).toEqual(at({ 5: 100, 6: 100 }));
    expect(trav(t, AA)).toEqual(at({ 6: 100, 7: 100 }));
  });

  it('IMB-14 : sans charge commune ni assignation, parente ordinaire ; sans assignation, avertissement', () => {
    const s = calculer(jeu(enveloppe(undefined), detail(2), { assignations: [] }));
    expect(dates(s, X)).toEqual([J(4), J(5)]);
    expect(activite(s, X)).toMatchObject({ charge: cs(2), drapeaux: [] });
    expect(s.avertissements).toEqual([]);
    const t = calculer(jeu(enveloppe(6), detail(2), { assignations: [] }));
    expect(dates(t, X)).toEqual([J(4), J(5)]);
    expect(activite(t, X)).toMatchObject({ charge: cs(2), drapeaux: [] });
    expect(t.avertissements).toEqual([{ code: 'reste_non_pose', activiteId: X, reste: cs(4) }]);
  });

  it('IMB-15 : X et A closes : réel seul, agrégé', () => {
    const fait = { charge: cs(1), chargeReelle: cs(1), resteAFaire: 0 };
    const s = calculer(
      jeu(enveloppe(6, { close: true }), detail(1, { close: true }, fait), {
        d0: J(6),
        assignations: [surAlice(), surBob(fait)],
        travailReel: [
          { assignationId: AB, jour: J(4), charge: cs(1) },
          { assignationId: A, jour: J(5), charge: cs(1) },
        ],
      }),
    );
    expect(s.travail).toEqual([]);
    expect(dates(s, X)).toEqual([J(4), J(5)]);
    expect(activite(s, X)).toMatchObject({ reel: cs(2), reste: 0, drapeaux: [] });
  });

  it('IMB-16 : charge commune restante négative ou non entière : entree_invalide', () => {
    for (const resteCommun of [-1, 1.5]) {
      const x = enveloppe(undefined, { resteCommun });
      const e = erreur(jeu(x, detail(2)));
      expect([e.code, e.ids]).toEqual(['entree_invalide', [X]]);
    }
  });

  it('IMB-17 : détail au temps restant : compté pour son réel, drapeau après la passe C', () => {
    const regul: Partial<Activite> = { mode: 'REGUL', debutValide: J(4), finValide: J(5) };
    const s = calculer(
      jeu(enveloppe(1), detail(0, regul, { tempsRestant: true }), { assignations: [surBob()] }),
    );
    expect(trav(s, AB)).toEqual(at({ 4: 100 }));
    expect(trav(s, A)).toEqual(at({ 4: 100, 5: 100 }));
    expect(activite(s, X)).toMatchObject({ charge: cs(3), drapeaux: [DEPASSE] });
  });

  it('IMB-18 : FF Z → X : la part non détaillée se place à rebours, avant le détail', () => {
    const a = tache(A, BOB, 2, { parentId: X, rang: 1 });
    const s = calculer(
      jeu(enveloppe(4), a, {
        taches: [tache(Z, ALICE, 5, { rang: 2 })],
        dependances: [dep(Z, X, 'FF')],
        assignations: [surBob()],
      }),
    );
    expect(trav(s, A)).toEqual(at({ 7: 100, 8: 100 }));
    expect(trav(s, AB)).toEqual(at({ 5: 100, 6: 100 }));
    expect(dates(s, X)).toEqual([J(5), J(8)]);
  });

  it('IMB-19 : X assignée sans charge commune : rien de posé, aucun drapeau', () => {
    const s = calculer(jeu(enveloppe(undefined), detail(2)));
    expect(trav(s, AA)).toEqual({});
    expect(trav(s, AB)).toEqual({});
    expect(activite(s, X)).toMatchObject({ charge: cs(2), drapeaux: [] });
  });

  it('IMB-20 : réel d’un détail au temps restant : retiré de la part non détaillée', () => {
    const regul: Partial<Activite> = { mode: 'REGUL', debutValide: J(4), finValide: J(6) };
    const a = detail(1, regul, { tempsRestant: true, chargeReelle: cs(1), resteAFaire: 0 });
    const s = calculer(
      jeu(enveloppe(3), a, {
        d0: J(5),
        assignations: [surBob()],
        travailReel: [{ assignationId: A, jour: J(4), charge: cs(1) }],
      }),
    );
    expect(trav(s, AB)).toEqual(at({ 5: 100, 6: 100 }));
    expect(trav(s, A)).toEqual(at({ 5: 100, 6: 100 }));
    expect(activite(s, X)).toMatchObject({ charge: cs(5), drapeaux: [] });
  });
});

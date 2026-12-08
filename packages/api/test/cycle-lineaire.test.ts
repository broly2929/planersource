// Lot rapidite-1 (D-412 (4), SEC-32, SEC-37) : CYC-1 et CYC-2. Le contrôle de cycle (§3 Cycles, §5.2) ne construit
// plus un arc vers chaque descendant du successeur d'une dépendance : même verdict, coût linéaire.
import { describe, expect, it } from 'vitest';
import { aUnCycle, nombreArcs, type Graphe } from '../src/planning/bornes.js';
import { aUnCycleAncien } from './reference-rapidite.js';

/** Générateur déterministe (congruence linéaire), sans hasard d'une exécution à l'autre. */
function generateur(graine: number) {
  let x = graine;
  return (n: number) => {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x % n;
  };
}

function graphe(graine: number): Graphe {
  const hasard = generateur(graine);
  const n = 5 + hasard(36);
  const parents = new Map<number, number | null>();
  for (let id = 1; id <= n; id += 1) {
    // forêt : le parent a un identifiant plus petit (aucun cycle de parenté)
    parents.set(id, id > 1 && hasard(3) > 0 ? 1 + hasard(id - 1) : null);
  }
  const dependances: Graphe['dependances'] = [];
  for (let k = hasard(n); k > 0; k -= 1) {
    const de = 1 + hasard(n);
    const vers = 1 + hasard(n);
    if (de !== vers) dependances.push({ de, vers });
  }
  const bornes: Graphe['bornes'] = [];
  for (let k = hasard(3); k > 0; k -= 1) {
    const borne = 1 + hasard(n);
    const activite = 1 + hasard(n);
    if (borne !== activite) bornes.push({ borne, activite });
  }
  return { parents, dependances, bornes };
}

describe('Lot rapidite-1 : contrôle de cycle linéaire (D-412 (4))', () => {
  it('CYC-1 : même verdict que l’ancien calcul sur 300 graphes générés', () => {
    let avecCycle = 0;
    for (let graine = 1; graine <= 300; graine += 1) {
      const g = graphe(graine);
      const attendu = aUnCycleAncien(g);
      expect(aUnCycle(g), `graine ${graine}`).toBe(attendu);
      if (attendu) avecCycle += 1;
    }
    // les deux verdicts sont représentés
    expect(avecCycle).toBeGreaterThan(30);
    expect(avecCycle).toBeLessThan(270);
    // cycle par l'agrégation d'un parent (SEC-35) : Par → B, B → Enf, Enf enfant de Par
    const parAgregation: Graphe = {
      parents: new Map([
        [1, null],
        [2, 1],
        [3, null],
      ]),
      dependances: [
        { de: 1, vers: 3 },
        { de: 3, vers: 2 },
      ],
      bornes: [],
    };
    expect(aUnCycleAncien(parAgregation)).toBe(true);
    expect(aUnCycle(parAgregation)).toBe(true);
    // dépendance vers un parent : son descendant suit le prédécesseur, sans cycle
    const versParent: Graphe = {
      parents: new Map([
        [1, null],
        [2, 1],
        [3, null],
      ]),
      dependances: [{ de: 3, vers: 1 }],
      bornes: [{ borne: 3, activite: 2 }],
    };
    expect(aUnCycleAncien(versParent)).toBe(false);
    expect(aUnCycle(versParent)).toBe(false);
  });

  it('CYC-2 : au plus 3 × éléments + dépendances + bornes arcs construits', () => {
    // un parent à 2 000 descendants (deux niveaux), 1 000 éléments sans parent dépendant chacun de lui
    const parents = new Map<number, number | null>([[1, null]]);
    for (let id = 2; id <= 41; id += 1) parents.set(id, 1);
    for (let id = 42; id <= 2001; id += 1) parents.set(id, 2 + ((id - 42) % 40));
    const dependances: Graphe['dependances'] = [];
    for (let id = 3001; id <= 4000; id += 1) {
      parents.set(id, null);
      dependances.push({ de: id, vers: 1 });
    }
    const g: Graphe = { parents, dependances, bornes: [{ borne: 3001, activite: 42 }] };
    const borne = 3 * parents.size + dependances.length + g.bornes.length;
    expect(nombreArcs(g)).toBeLessThanOrEqual(borne);
    expect(aUnCycle(g)).toBe(false);
    expect(aUnCycleAncien(g)).toBe(false);
  });
});

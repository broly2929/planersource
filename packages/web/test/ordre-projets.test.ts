import { describe, expect, it } from 'vitest';
import { lignesAccueil, type ProjetAccueil } from '../src/accueil/logique.js';
import { racines, sousProjets } from '../src/projets/arbre.js';
import { corpsOrdre, deplacer, inserer, limites } from '../src/projets/ordre.js';

/*
 * Lot ordre-projets-2 (D-289, SPEC §5.10 points 7 et 8) : ordre affiché par `rang`, gestes d'ordre.
 * Fonctions pures. Les codes et les identifiants sont choisis à l'inverse des rangs.
 */
interface P {
  id: number;
  code: string;
  nom: string;
  parent_id: number | null;
  peut_ecrire: boolean;
  est_modele: boolean;
  rang?: number;
  clos?: boolean;
}

const projet = (id: number, code: string, parent: number | null, extra: Partial<P> = {}): P => ({
  id,
  code,
  nom: `Nom ${code}`,
  parent_id: parent,
  peut_ecrire: true,
  est_modele: false,
  ...extra,
});

const ids = (l: { id: number }[]) => l.map((p) => p.id);

describe('Ordre affiché par rang (SPEC §5.10 point 7)', () => {
  it('ORE-1 : racines et sous-projets triés par rang (codes et identifiants à l’inverse) ; sans rang : par code ; ligne sans rang après les lignes à rang', () => {
    const projets = [
      projet(1, 'A', null, { rang: 3 }),
      projet(2, 'B', null, { rang: 1 }),
      projet(3, 'C', null, { rang: 2 }),
      projet(4, 'X', 1, { rang: 2 }),
      projet(5, 'Y', 1, { rang: 1 }),
    ];
    expect(ids(racines(projets))).toEqual([2, 3, 1]);
    expect(ids(sousProjets(projets, 1))).toEqual([5, 4]);
    const sansRang = [projet(1, 'b', null), projet(2, 'A', null), projet(3, 'c', null)];
    expect(ids(racines(sansRang))).toEqual([2, 1, 3]);
    const mixte = [projet(1, 'A', null), projet(2, 'Z', null, { rang: 1 }), projet(3, 'B', null)];
    expect(ids(racines(mixte))).toEqual([2, 1, 3]);
  });

  it('ORE-6 : l’arbre de l’Accueil suit le rang, projets clos masqués ; les rangs des autres projets sont conservés', () => {
    const base = { date_debut: '2027-01-04', debut_planifie: null, fin_planifiee: null };
    const projets: (P & ProjetAccueil)[] = [
      { ...projet(1, 'A', null, { rang: 3 }), clos: false, ...base },
      { ...projet(2, 'B', null, { rang: 1 }), clos: true, ...base },
      { ...projet(3, 'C', null, { rang: 2 }), clos: false, ...base },
      { ...projet(4, 'D', 3, { rang: 2 }), clos: false, ...base },
      { ...projet(5, 'E', 3, { rang: 1 }), clos: false, ...base },
    ];
    const lignes = lignesAccueil(projets, new Set([3]), new Map());
    expect(lignes.map((l) => (l.type === 'projet' ? l.projet.id : -1))).toEqual([3, 5, 4, 1]);
  });
});

describe('Gestes d’ordre (SPEC §5.10 point 8)', () => {
  // Fratrie des racines, par rang : 4 (1), 3 (2, clos, masqué), 2 (3), 1 (4) ; sous-projets de 1 : 6 (1), 5 (2).
  const projets: P[] = [
    projet(1, 'A', null, { rang: 4 }),
    projet(2, 'B', null, { rang: 3 }),
    projet(3, 'C', null, { rang: 2, clos: true }),
    projet(4, 'D', null, { rang: 1 }),
    projet(5, 'E', 1, { rang: 2 }),
    projet(6, 'F', 1, { rang: 1 }),
    projet(7, 'M', null, { rang: 1, est_modele: true }),
  ];
  const visibles = new Set([1, 2, 4, 5, 6]);

  it('ORE-2 : monter et descendre passent devant ou derrière le frère visible, le clos masqué garde sa place ; sans effet aux bornes', () => {
    expect(deplacer(projets, 2, 'monter', visibles)).toEqual({
      parent_id: null,
      ids: [2, 4, 3, 1],
    });
    expect(deplacer(projets, 4, 'descendre', visibles)).toEqual({
      parent_id: null,
      ids: [3, 2, 4, 1],
    });
    expect(deplacer(projets, 1, 'monter', visibles)).toEqual({
      parent_id: null,
      ids: [4, 3, 1, 2],
    });
    expect(deplacer(projets, 4, 'monter', visibles)).toBeNull();
    expect(deplacer(projets, 1, 'descendre', visibles)).toBeNull();
    expect(deplacer(projets, 5, 'monter', visibles)).toEqual({ parent_id: 1, ids: [5, 6] });
  });

  it('ORE-3 : glisser : inséré avant la cible venant d’en dessous, après venant d’au-dessus ; autre parent : sans effet', () => {
    // 1 (rang 4) glissé sur 4 (rang 1) : vient d'en dessous → avant.
    expect(inserer(projets, 1, 4)).toEqual({ parent_id: null, ids: [1, 4, 3, 2] });
    // 4 (rang 1) glissé sur 2 (rang 3) : vient d'au-dessus → après.
    expect(inserer(projets, 4, 2)).toEqual({ parent_id: null, ids: [3, 2, 4, 1] });
    expect(inserer(projets, 5, 4)).toBeNull();
    expect(inserer(projets, 1, 1)).toBeNull();
  });

  it('ORE-4 : corps = fratrie complète (clos compris, modèles jamais), parent_id null pour les racines ordinaires', () => {
    const r = deplacer(projets, 2, 'monter', visibles)!;
    expect(r.ids).toHaveLength(4);
    expect(r.ids).not.toContain(7);
    expect(corpsOrdre(r)).toEqual({ parent_id: null, ids: [2, 4, 3, 1] });
    expect(Object.keys(corpsOrdre(r)).sort()).toEqual(['ids', 'parent_id']);
  });

  it('ORE-5 : limites : premier et dernier frère visible ; frère unique : les deux', () => {
    expect(limites(projets, 4, visibles)).toEqual({ premier: true, dernier: false });
    expect(limites(projets, 1, visibles)).toEqual({ premier: false, dernier: true });
    expect(limites(projets, 2, visibles)).toEqual({ premier: false, dernier: false });
    const seul = [projet(1, 'A', null, { rang: 1 })];
    expect(limites(seul, 1, new Set([1]))).toEqual({ premier: true, dernier: true });
  });
});

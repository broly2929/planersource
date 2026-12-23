// Lot sur-mesure-4 (D-511) : graphiques empilés de l'onglet « Sur mesure » (SPEC §12.8 point 15), SMW-7 et SMW-8.
import { describe, expect, it } from 'vitest';
import { definitionValide, type Definition } from '../../api/src/charge/sur-mesure';
import {
  echelle,
  empiler,
  personnesEmpilees,
  seriesGraphique,
  traceAire,
  unTitreSur,
} from '../src/plan-de-charge/graphique';
import { avecDecoupage, avecGraphique, EXEMPLES } from '../src/plan-de-charge/sur-mesure';

const D: Definition = { lignes: ['projet'], valeur: 'impute', colonnes: 'projet' };

describe('Graphiques sur mesure (§12.8 point 15)', () => {
  it('SMW-7 : graphique et découpage liés, exemples', () => {
    expect(avecGraphique(D, 'aires')).toEqual({ ...D, colonnes: 'mois', graphique: 'aires' });
    expect(avecGraphique({ ...D, colonnes: 'exercice' }, 'histogramme')).toEqual({
      ...D,
      colonnes: 'exercice',
      graphique: 'histogramme',
    });
    const jalons: Definition = { ...D, colonnes: 'jalon', maturite: ['Alpha'] };
    expect(avecGraphique(jalons, 'aires')).toEqual({ ...D, colonnes: 'mois', graphique: 'aires' });
    const aires = avecGraphique(D, 'aires');
    expect(avecGraphique(aires, null)).toEqual({ ...D, colonnes: 'mois' });
    expect(avecDecoupage(aires, 'exercice').graphique).toBe('aires');
    expect(avecDecoupage(aires, 'projet')).toEqual(D);

    const attendus = [
      ['Personnes par projet et par mois', 'projet', 'aires'],
      ['Personnes par équipe et par mois', 'equipe', 'histogramme'],
      ['Personnes par poste et par mois', 'poste', 'histogramme'],
    ].map(([nom, ligne, graphique]) => [
      nom,
      { lignes: [ligne], valeur: 'personnes', colonnes: 'mois', periode: 'exercice', graphique },
    ]);
    const personnes = EXEMPLES.filter((e) => e.definition.valeur === 'personnes');
    expect(personnes.map((e) => [e.nom, e.definition])).toEqual(attendus);
    for (const e of EXEMPLES) {
      expect(definitionValide(e.definition), e.nom).toEqual(e.definition);
    }
  });

  it('SMW-8 : séries, empilement, note, échelle et tracés', () => {
    const lignes = [1, 9, 2, 8, 3, 7, 4, 6, 5, 10].map((v, i) => ({
      libelle: `L${i}`,
      valeurs: [v, 0],
    }));
    // 10 lignes : L0 (1) et L2 (2) sont les plus faibles ; ordre du tableau gardé, couleurs dans l'ordre.
    const series = seriesGraphique(lignes, 10)!;
    expect(series.map((s) => s.libelle)).toEqual([
      'L1',
      'L3',
      'L4',
      'L5',
      'L6',
      'L7',
      'L8',
      'L9',
      null,
    ]);
    expect(series.map((s) => s.couleur)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 0]);
    expect(series.at(-1)).toMatchObject({ autres: 2, valeurs: [3, 0] });
    // Lignes au-delà de celles reçues (1 000) : les plus fortes sont inconnues, pas de graphique.
    expect(seriesGraphique(lignes, 1500)).toBeNull();
    const deux = seriesGraphique(lignes.slice(0, 2), 2)!;
    expect(deux.map((s) => [s.libelle, s.couleur])).toEqual([
      ['L0', 1],
      ['L1', 2],
    ]);
    expect(empiler(deux)).toEqual([
      { bas: [0, 0], haut: [1, 0] },
      { bas: [1, 0], haut: [10, 0] },
    ]);
    expect(personnesEmpilees(deux, [10, 0])).toBe(false);
    expect(personnesEmpilees(deux, [9, 0])).toBe(true);

    expect(echelle(10, false)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(echelle(3, true)).toEqual([0, 1, 2, 3]);
    expect(echelle(1, true)).toEqual([0, 1]);
    expect(echelle(47.5, false)).toEqual([0, 10, 20, 30, 40, 50]);
    expect(echelle(0.7, false)).toEqual([0, 0.2, 0.4, 0.6, 0.8]);
    expect(echelle(0, false)).toEqual([0, 1]);

    // Un titre sur `n` : place du titre le plus long, élargie aux bords d'une aire.
    expect(unTitreSur(['2026/01', '2026/02'], 60, false)).toBe(1);
    expect(unTitreSur(['2026/01', '2026/02'], 60, true)).toBe(2);
    expect(unTitreSur(['Exercice 2026-2027'], 60, false)).toBe(3);

    const id = (n: number) => n;
    expect(traceAire({ bas: [0, 1], haut: [2, 3] }, (i) => i * 10, id)).toBe('0,2 10,3 10,1 0,0');
  });
});

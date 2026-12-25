// Lot bilan-direct (D-522) : tableau partagé par l'écran et l'export (SPEC §12.7 point 56), CBD-8.
import { describe, expect, it } from 'vitest';
import {
  construireComparaison,
  type LectureComparaison,
  type MesuresComparees,
} from '../src/charge/comparaison.js';

const m = (realise: number, reste: number, taux: number): MesuresComparees => ({
  realise,
  reste,
  terminaison: realise + reste,
  realise_cout: realise * taux,
  reste_cout: reste * taux,
  terminaison_cout: (realise + reste) * taux,
  taux_manquant: false,
});

const lecture: LectureComparaison = {
  arrete: {
    id: 1,
    nom: 'B',
    date_arrete: '2027-02-15',
    cree_le: '2027-02-15T10:00:00.000Z',
    auteur: { id: 1, nom: 'Adm' },
  },
  date_lecture: '2027-02-20',
  monnaie: 'EUR',
  monnaie_directe: 'EUR',
  projets: [
    { projet_id: 1, code: 'A', nom: 'Alpha' },
    { projet_id: 2, code: 'B', nom: 'Bêta' },
  ],
  activites: [
    { element_id: 11, projet_id: 1, wbs: '1', nom: 'Une' },
    { element_id: 12, projet_id: 1, wbs: '2', nom: 'Deux' },
    { element_id: 21, projet_id: 2, wbs: '1', nom: 'Trois' },
  ],
  ressources: [
    { ressource_id: 101, nom: 'Alice', actif: true },
    { ressource_id: 102, nom: 'Bob', actif: false },
  ],
  lignes: [
    { projet_id: 1, element_id: 11, ressource_id: 101, bilan: m(1, 2, 100), direct: m(2, 2, 100) },
    { projet_id: 1, element_id: 11, ressource_id: 102, bilan: m(1, 1, 100), direct: m(1, 1, 100) },
    { projet_id: 1, element_id: 12, ressource_id: 101, bilan: m(3, 0, 100), direct: m(3, 0, 100) },
    // mêmes jours, taux changé depuis : modifiée en Coût seulement
    { projet_id: 2, element_id: 21, ressource_id: 102, bilan: m(1, 1, 100), direct: m(1, 1, 200) },
  ],
};
const resume = (t: ReturnType<typeof construireComparaison>) =>
  t.lignes.map((l) => [l.niveau, l.libelle, l.mesures.map((x) => x.ecart)]);

describe('Tableau de comparaison (SPEC §12.7 point 56)', () => {
  it('CBD-8 : arbre, totaux et lignes modifiées', () => {
    const t = construireComparaison(lecture, { cout: false, modifiees: false });
    expect(resume(t)).toEqual([
      ['projet', 'A · Alpha', [1, 0, 1]],
      ['activite', '1 Une', [1, 0, 1]],
      ['ressource', 'Alice', [1, 0, 1]],
      ['ressource', 'Bob (inactif)', [0, 0, 0]],
      ['activite', '2 Deux', [0, 0, 0]],
      ['ressource', 'Alice', [0, 0, 0]],
      ['projet', 'B · Bêta', [0, 0, 0]],
      ['activite', '1 Trois', [0, 0, 0]],
      ['ressource', 'Bob (inactif)', [0, 0, 0]],
    ]);
    expect(t.total).toEqual([
      { bilan: 6, direct: 7, ecart: 1 },
      { bilan: 4, direct: 4, ecart: 0 },
      { bilan: 10, direct: 11, ecart: 1 },
    ]);
    const jours = construireComparaison(lecture, { cout: false, modifiees: true });
    expect(jours.lignes.map((l) => l.libelle)).toEqual(['A · Alpha', '1 Une', 'Alice']);
    // le total reste celui de tout le bilan
    expect(jours.total).toEqual(t.total);
    const cout = construireComparaison(lecture, { cout: true, modifiees: true });
    expect(resume(cout)).toEqual([
      ['projet', 'A · Alpha', [100, 0, 100]],
      ['activite', '1 Une', [100, 0, 100]],
      ['ressource', 'Alice', [100, 0, 100]],
      ['projet', 'B · Bêta', [100, 100, 200]],
      ['activite', '1 Trois', [100, 100, 200]],
      ['ressource', 'Bob (inactif)', [100, 100, 200]],
    ]);
  });
});

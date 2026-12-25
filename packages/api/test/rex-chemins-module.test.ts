// Lot rex-chemins (D-343) : module partagé du chemin des parents, CRC-1 à CRC-6 (SPEC, section « Chemin des parents :
// Accueil et Pilotage (rex-chemins, D-343) », points 1, 2 et 4). Fonctions pures, sans base.
import { describe, expect, it } from 'vitest';
import {
  cheminAAfficher,
  cheminsPilotage,
  regrouperParChemin,
  type Parent,
} from '../src/charge/chemin.js';
import type { LigneTableau } from '../src/charge/tableau.js';

const PHASE: Parent = { id: 10, wbs: '1', nom: 'Phase' };
const LOT: Parent = { id: 20, wbs: '2', nom: 'Lot' };
const SOUS_LOT: Parent = { id: 21, wbs: '2.1', nom: 'Sous-lot' };

const ALPHA = { id: 1, nom: 'Alpha' };
const BETA = { id: 2, nom: 'Beta' };

describe('Chemin des parents : module partagé (SPEC point 4)', () => {
  it('CRC-1 : activité sans parent : le projet seul', () => {
    const vus = new Set<string>();
    expect(cheminAAfficher(BETA, [], vus)).toEqual([
      { cle: 'p-2', type: 'projet', retrait: 0, libelle: 'Beta' },
    ]);
  });

  it('CRC-2 : deux sœurs : le parent et le projet une seule fois', () => {
    const vus = new Set<string>();
    expect(cheminAAfficher(ALPHA, [PHASE], vus).map((c) => c.libelle)).toEqual([
      'Alpha',
      '1 Phase',
    ]);
    expect(cheminAAfficher(ALPHA, [PHASE], vus)).toEqual([]);
  });

  it('CRC-3 : un sous-projet est un projet à part entière, sans son projet parent', () => {
    const vus = new Set<string>();
    cheminAAfficher(ALPHA, [PHASE], vus);
    const beta = cheminAAfficher(BETA, [], vus);
    expect(beta.map((c) => c.libelle)).toEqual(['Beta']);
  });

  it('CRC-4 : regrouperParChemin : ordre de première apparition, retraits 0, 1, 1, 1, 2', () => {
    const lignes = [
      { nom: 'Étude', wbs: '1.1', projet: ALPHA, parents: [PHASE] },
      { nom: 'Test', wbs: '2.1.1', projet: ALPHA, parents: [LOT, SOUS_LOT] },
      { nom: 'Maquette', wbs: '1.2', projet: ALPHA, parents: [PHASE] },
      { nom: 'Réalisation', wbs: '1', projet: BETA, parents: [] },
    ];
    const r = regrouperParChemin(lignes, (l) => ({ projet: l.projet, parents: l.parents }));
    expect(
      r.map((e) => (e.genre === 'chemin' ? e.ligne.libelle : `${e.item.wbs} ${e.item.nom}`)),
    ).toEqual([
      'Alpha',
      '1 Phase',
      '1.1 Étude',
      '1.2 Maquette',
      '2 Lot',
      '2.1 Sous-lot',
      '2.1.1 Test',
      'Beta',
      '1 Réalisation',
    ]);
    const retraits = r.flatMap((e) => (e.genre === 'chemin' ? [e.ligne.retrait] : []));
    expect(retraits).toEqual([0, 1, 1, 2, 0]);
  });

  it('CRC-5 : ligne masquée seule à sa place, sans chemin', () => {
    const lignes = [
      { nom: 'a', projet: ALPHA, parents: [PHASE] },
      { nom: 'masquée', projet: null, parents: [] },
      { nom: 'b', projet: ALPHA, parents: [PHASE] },
    ];
    const r = regrouperParChemin(lignes, (l) => ({ projet: l.projet, parents: l.parents }));
    expect(r.map((e) => (e.genre === 'chemin' ? `> ${e.ligne.libelle}` : e.item.nom))).toEqual([
      '> Alpha',
      '> 1 Phase',
      'a',
      'b',
      'masquée',
    ]);
  });
});

const ligne = (cle: string, niveau: LigneTableau['niveau'], parent: string | null, el?: number) =>
  ({ cle, niveau, parent, element_id: el ?? null }) as unknown as LigneTableau;

describe('Chemin des parents dans Pilotage (SPEC point 2)', () => {
  const parents = new Map<number, Parent[]>([
    [101, [PHASE]],
    [102, [PHASE]],
    [103, [LOT, SOUS_LOT]],
    [201, []],
  ]);
  const pdp = (id: number) => parents.get(id);

  it('CRC-6 : lignes grises insérées avant la première activité qui en dépend, une fois par ligne de projet', () => {
    const visibles = [
      ligne('r1', 'ressource', null),
      ligne('r1/p1', 'projet', 'r1'),
      ligne('r1/p1/a101', 'activite', 'r1/p1', 101),
      ligne('r1/p1/a102', 'activite', 'r1/p1', 102),
      ligne('r1/p1/a103', 'activite', 'r1/p1', 103),
      ligne('r1/p2', 'projet', 'r1'),
      ligne('r1/p2/a201', 'activite', 'r1/p2', 201),
    ];
    const r = cheminsPilotage(visibles, pdp);
    const libelles = r.map((e) => ('chemin' in e ? `> ${e.chemin.libelle}` : e.cle));
    expect(libelles).toEqual([
      'r1',
      'r1/p1',
      '> 1 Phase',
      'r1/p1/a101',
      'r1/p1/a102',
      '> 2 Lot',
      '> 2.1 Sous-lot',
      'r1/p1/a103',
      'r1/p2',
      'r1/p2/a201',
    ]);
    const retraits = r.flatMap((e) => ('chemin' in e ? [e.chemin.retrait] : []));
    expect(retraits).toEqual([1, 1, 2]);
    expect(
      r.filter((e) => 'chemin' in e).every((e) => 'chemin' in e && e.chemin.type === 'parent'),
    ).toBe(true);
  });

  it('CRC-7 : activité repliée : aucune ligne grise ; sans `parents` (arrêté) : aucune ligne grise', () => {
    const replie = [ligne('p1', 'projet', null)];
    expect(cheminsPilotage(replie, pdp)).toEqual(replie);
    const ouvert = [ligne('p1', 'projet', null), ligne('p1/a101', 'activite', 'p1', 101)];
    expect(cheminsPilotage(ouvert, () => undefined)).toEqual(ouvert);
  });

  it('CRC-8 : un même parent sous deux lignes de projet de deux ressources : une fois chacune', () => {
    const visibles = [
      ligne('r1/p1/a101', 'activite', 'r1/p1', 101),
      ligne('r2/p1/a101', 'activite', 'r2/p1', 101),
    ];
    const r = cheminsPilotage(visibles, pdp);
    expect(r.filter((e) => 'chemin' in e)).toHaveLength(2);
  });
  it('IMW-7 : activité parente déjà affichée (enveloppe, D-518) : pas de ligne grise en double', () => {
    const visibles = [
      ligne('p1', 'projet', null),
      ligne('p1/a10', 'activite', 'p1', 10),
      ligne('p1/a101', 'activite', 'p1', 101),
    ];
    expect(cheminsPilotage(visibles, pdp)).toEqual(visibles);
  });
});

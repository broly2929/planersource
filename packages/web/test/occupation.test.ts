// Lot occupation (D-527) : fonctions pures de l'onglet « Occupation » (SPEC §12.9), OCC-1 à OCC-3. Valeurs recopiées
// du point 6.
import { describe, expect, it } from 'vitest';
import type { ChargeFine } from '../../api/src/charge/regroupement';
import {
  adresseOccupation,
  caseTaux,
  construireOccupation,
  parametresOccupation,
} from '../src/plan-de-charge/occupation';

const JAN = '2027-01';
const FEV = '2027-02';
const [ALICE, BOB, CAROL, DAN] = [1, 2, 3, 4];

/** Charges et disponibles [janvier, février] par personne ; une charge partagée entre planifié et réalisé. */
function fines(
  personnes: { id: number; nom: string; actif?: boolean; equipe: number | null }[],
  valeurs: Record<number, { charge: [number, number]; disponible: [number, number] }>,
): ChargeFine {
  const mois = [JAN, FEV];
  return {
    mois,
    ressources: personnes.map((p) => ({
      ressource_id: p.id,
      nom: p.nom,
      actif: p.actif ?? true,
      equipe_id: p.equipe,
    })),
    projets: [],
    activites: [],
    disponibles: personnes.flatMap((p) =>
      mois.map((m, i) => ({
        ressource_id: p.id,
        mois: m,
        disponible: valeurs[p.id]?.disponible[i] ?? 0,
      })),
    ),
    lignes: personnes.flatMap((p) =>
      mois.flatMap((m, i) => {
        const charge = valeurs[p.id]?.charge[i] ?? 0;
        const ligne = { ressource_id: p.id, projet_id: 1, mois: m };
        return charge === 0
          ? []
          : [
              { ...ligne, element_id: 1, planifie: charge - 0.5, reel: 0 },
              { ...ligne, element_id: 2, planifie: 0, reel: 0.5 },
            ];
      }),
    ),
  };
}
const CAS = fines(
  [
    { id: ALICE, nom: 'Alice', equipe: 7 },
    { id: BOB, nom: 'Bob', equipe: 7 },
    { id: CAROL, nom: 'Carol', equipe: null },
    { id: DAN, nom: 'Dan', actif: false, equipe: 7 },
  ],
  {
    [ALICE]: { charge: [10, 0], disponible: [20, 0] },
    [BOB]: { charge: [0, 1], disponible: [20, 0] },
    [CAROL]: { charge: [15, 0], disponible: [10, 20] },
    [DAN]: { charge: [5, 0], disponible: [20, 20] },
  },
);
const EQUIPES = [{ id: 7, nom: 'Dev' }];

describe('Occupation (§12.9)', () => {
  it('OCC-1 : taux et personnes sans activité du point 6', () => {
    const o = construireOccupation(CAS, EQUIPES);
    const taux = (l: { cases: Parameters<typeof caseTaux>[0][] }) =>
      l.cases.map((c) => caseTaux(c).texte);
    expect(o.mois).toEqual([JAN, FEV]);
    const lignes = o.equipes.flatMap((e) => [
      [e.nom, ...taux(e)],
      ...e.personnes.map((p) => [p.nom, ...taux(p)]),
    ]);
    expect(lignes).toEqual([
      ['Dev', '25 %', 'Surcharge', '28 %'],
      ['Alice', '50 %', '—', '50 %'],
      ['Bob', '0 %', 'Surcharge', '5 %'],
      ['Sans équipe', '150 %', '0 %', '50 %'],
      ['Carol', '150 %', '0 %', '50 %'],
    ]);
    expect(taux(o.total)).toEqual(['50 %', '5 %', '37 %']);
    expect(o.equipes.map((e) => [e.nom, ...e.sansActivite])).toEqual([
      ['Dev', ['Bob'], [], []],
      ['Sans équipe', [], ['Carol'], []],
    ]);
    expect(o.total.sansActivite).toEqual([['Bob'], ['Carol'], []]);

    const dev = o.equipes[0]!;
    expect(caseTaux(dev.cases[0]!)).toEqual({
      texte: '25 %',
      titre: 'Charge 10 j, disponible 40 j',
      surcharge: false,
    });
    expect(caseTaux(dev.cases[1]!).surcharge).toBe(true);
    expect(caseTaux({ charge: 20.05, disponible: 20 })).toMatchObject({
      texte: '100 %',
      surcharge: true,
    });
    expect(caseTaux({ charge: 20, disponible: 20 }).surcharge).toBe(false);
  });

  it('OCC-2 : équipes par nom, « Sans équipe » en dernier ; aucune personne active', () => {
    const p = (id: number, nom: string, equipe: number | null) => ({ id, nom, equipe });
    const o = construireOccupation(
      fines([p(1, 'Zoé', null), p(2, 'Max', 1), p(3, 'Léa', 2), p(4, 'Ana', 1)], {}),
      [
        { id: 1, nom: 'ops' },
        { id: 2, nom: 'Dev' },
        { id: 3, nom: 'Vide' },
      ],
    );
    // les personnes gardent l'ordre de l'API
    expect(o.equipes.map((e) => [e.nom, e.personnes.map((x) => x.nom)])).toEqual([
      ['Dev', ['Léa']],
      ['ops', ['Max', 'Ana']],
      ['Sans équipe', ['Zoé']],
    ]);
    const inactif = fines([{ id: 1, nom: 'Dan', actif: false, equipe: 1 }], {});
    expect(construireOccupation(inactif, []).equipes).toEqual([]);
  });

  it('OCC-3 : adresse', () => {
    const lire = (q: string) => parametresOccupation(new URLSearchParams(q), '2027-01');
    expect(lire('onglet=occupation&debut=2027-03&equipe=7')).toEqual({
      debut: '2027-03',
      equipe: 7,
      corrige: false,
    });
    expect(lire('onglet=occupation&debut=2027-03&equipe=aucune').equipe).toBe('aucune');
    expect(lire('onglet=occupation')).toEqual({
      debut: '2027-01',
      equipe: 'toutes',
      corrige: true,
    });
    expect(lire('onglet=occupation&debut=2027-13&equipe=x')).toMatchObject({
      debut: '2027-01',
      equipe: 'toutes',
      corrige: true,
    });
    expect(adresseOccupation({ debut: '2027-03', equipe: 7 })).toBe(
      '/pilotage?onglet=occupation&debut=2027-03&equipe=7',
    );
    expect(adresseOccupation({ debut: '2027-03', equipe: 'toutes' })).toBe(
      '/pilotage?onglet=occupation&debut=2027-03',
    );
  });
});

import { describe, expect, it } from 'vitest';
import {
  construireTableau,
  lignesExport,
  type EntreeCharge,
  type LigneTableau,
} from '../src/charge/tableau.js';

/*
 * D-361 : cas de `synthese` et `detailParActivite` (VCR-1 à VCR-5, retirés avec `charge/regroupement.ts`),
 * recouverts sur le regroupement du tableau de Pilotage (`charge/tableau.ts`, SPEC §12.7 points 6 à 9), qui est
 * le regroupement en service. Jeu fixe de D-317 (exemple de D-160 point 3), valeurs recopiées des cas retirés :
 * charge 21,5, disponible 21, 20, 23…, écart -0,5, P1 2, P2 19,5. Le partage réel/planifié d'un mois n'est pas
 * une cellule du tableau : il reste dans les lignes de `GET /api/charge` (RCH-1 à RCH-5, VCF).
 */

const MOIS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);
const DISPO = [21, 20, 23, 22, 21, 22, 22, 22, 22, 21, 22, 23];
const ALICE = 10;
const P1 = 1;
const P2 = 2;

type Fine = Pick<EntreeCharge, 'ressources' | 'disponibles' | 'lignes'> & {
  projets: { projet_id: number; code: string; nom: string; parent_id?: number | null }[];
  activites: { element_id: number; projet_id: number; wbs: string; nom: string }[];
};

const exemple = (): Fine => ({
  ressources: [{ ressource_id: ALICE, nom: 'Alice', actif: true, equipe_id: 5 }],
  projets: [
    { projet_id: P1, code: 'P1', nom: 'Projet un' },
    { projet_id: P2, code: 'P2', nom: 'Projet deux' },
  ],
  activites: [
    { element_id: 11, projet_id: P1, wbs: '1', nom: 'Analyse' },
    { element_id: 12, projet_id: P1, wbs: '2', nom: 'Recette' },
    { element_id: 21, projet_id: P2, wbs: '1', nom: 'Développement' },
  ],
  disponibles: MOIS.map((mois, i) => ({ ressource_id: ALICE, mois, disponible: DISPO[i]! })),
  lignes: [
    {
      ressource_id: ALICE,
      projet_id: P2,
      element_id: 21,
      mois: '2027-01',
      planifie: 19.5,
      reel: 0,
    },
    { ressource_id: ALICE, projet_id: P1, element_id: 12, mois: '2027-01', planifie: 0, reel: 0.5 },
    { ressource_id: ALICE, projet_id: P1, element_id: 11, mois: '2027-01', planifie: 1.5, reel: 0 },
  ],
});

const entree = (f: Fine): EntreeCharge => ({
  mois: MOIS,
  date_lecture: '2027-01-31',
  ressources: f.ressources,
  projets: f.projets.map((p) => ({
    parent_id: null,
    otp_effectif: null,
    chef: null,
    debut_planifie: null,
    fin_planifiee: null,
    clos: false,
    ...p,
  })),
  activites: f.activites.map((a) => ({
    otp_effectif: null,
    debut_planifie: null,
    fin_planifiee: null,
    ...a,
  })),
  disponibles: f.disponibles,
  lignes: f.lignes,
  mesures: [],
});

const tableau = (f: Fine, regroupement: 'ressource' | 'projet' = 'ressource') =>
  construireTableau({
    affichage: 'charge',
    regroupement,
    charge: entree(f),
    couts: null,
    equipes: [{ id: 5, nom: 'Dev' }],
    finances: false,
  });

/** Valeurs des 12 mois d'une ligne. */
const valeurs = (l: LigneTableau): number[] => l.mois.map((m) => m.valeur);
/** Mois à zéro sauf janvier. */
const janvier = (v: number): number[] => MOIS.map((_, i) => (i === 0 ? v : 0));
const exporte = (f: Fine) => lignesExport(tableau(f), []).lignes;

describe('Regroupement du tableau : cas de synthese et detailParActivite (D-361)', () => {
  it('RCH-6 : jeu de l’exemple (VCR-1) : charge 21,5, disponible, écart -0,5, P1 2, P2 19,5, projets dans l’ordre des codes', () => {
    expect(exporte(exemple())).toEqual([
      ['Alice', '', '', ...janvier(21.5)],
      ['Alice', 'Disponible', '', ...DISPO],
      ['Alice', 'Écart', '', ...DISPO.map((d, i) => (i === 0 ? -0.5 : d))],
      ['Alice', 'P1 · Projet un', '', ...janvier(2)],
      ['Alice', 'P1 · Projet un', '1 Analyse', ...janvier(1.5)],
      ['Alice', 'P1 · Projet un', '2 Recette', ...janvier(0.5)],
      ['Alice', 'P2 · Projet deux', '', ...janvier(19.5)],
      ['Alice', 'P2 · Projet deux', '1 Développement', ...janvier(19.5)],
    ]);
  });

  it('RCH-7 : détail par activité du même jeu (VCR-2) : ressource › projet › activité, valeurs par activité', () => {
    const t = tableau(exemple());
    const arbre = t.lignes.map((l) => [
      l.niveau,
      l.profondeur,
      l.libelle,
      ...valeurs(l).slice(0, 1),
    ]);
    expect(arbre).toEqual([
      ['ressource', 0, 'Alice', 21.5],
      ['disponible', 0, 'Disponible', 21],
      ['projet', 1, 'Projet un', 2],
      ['activite', 2, '1 Analyse', 1.5],
      ['activite', 2, '2 Recette', 0.5],
      ['projet', 1, 'Projet deux', 19.5],
      ['activite', 2, '1 Développement', 19.5],
    ]);
  });

  it('RCH-8 : totaux de ressource et de projet égaux à la somme de leurs lignes (VCR-3), deux ressources, trois projets, plusieurs mois', () => {
    const f = exemple();
    f.ressources.push({ ressource_id: 20, nom: 'Bob', actif: false, equipe_id: null });
    f.projets.push({ projet_id: 3, code: 'P3', nom: 'Projet trois' });
    f.activites.push(
      { element_id: 31, projet_id: 3, wbs: '1', nom: 'A' },
      { element_id: 32, projet_id: 3, wbs: '1.1', nom: 'B' },
    );
    f.disponibles.push(...MOIS.map((mois) => ({ ressource_id: 20, mois, disponible: 10 })));
    f.lignes.push(
      { ressource_id: 20, projet_id: 3, element_id: 31, mois: '2027-02', planifie: 1.25, reel: 0 },
      { ressource_id: 20, projet_id: 3, element_id: 32, mois: '2027-02', planifie: 0.1, reel: 0.2 },
      { ressource_id: 20, projet_id: 3, element_id: 32, mois: '2027-05', planifie: 0, reel: 3.33 },
      { ressource_id: 20, projet_id: P1, element_id: 11, mois: '2027-12', planifie: 0.07, reel: 0 },
      { ressource_id: ALICE, projet_id: 3, element_id: 31, mois: '2027-03', planifie: 4, reel: 1 },
    );
    const t = tableau(f);
    const parent = (cle: string | null) => t.lignes.find((x) => x.cle === cle)!;
    // Valeurs attendues de VCR-3 : charge de Bob (centièmes) et de Alice sur P3.
    expect(valeurs(parent('r:20'))).toEqual([0, 1.55, 0, 0, 3.33, 0, 0, 0, 0, 0, 0, 0.07]);
    expect(valeurs(parent('r:10'))[2]).toBe(5);
    const enfants = t.lignes.filter((l) => l.enfants.length > 0 && l.niveau !== 'disponible');
    expect(enfants.length).toBeGreaterThan(0);
    for (const l of enfants) {
      const somme = (cles: string[]) =>
        MOIS.map(
          (_, i) => Math.round(cles.reduce((s, c) => s + parent(c).mois[i]!.valeur * 100, 0)) / 100,
        );
      const fils = l.enfants.filter((c) => parent(c).niveau !== 'disponible');
      expect(somme(fils), l.cle).toEqual(valeurs(l));
    }
  });

  it('RCH-9 : activités dans l’ordre WBS quel que soit l’ordre d’entrée ; projets dans l’ordre des codes, casse ignorée (VCR-4)', () => {
    const f = exemple();
    f.projets.unshift(
      { projet_id: 7, code: 'b-2', nom: 'Bê' },
      { projet_id: 8, code: 'A-1', nom: 'A' },
    );
    f.activites = [
      { element_id: 71, projet_id: 7, wbs: '1.10', nom: 'dix' },
      { element_id: 72, projet_id: 7, wbs: '2', nom: 'deux' },
      { element_id: 73, projet_id: 7, wbs: '1', nom: 'un' },
      { element_id: 74, projet_id: 7, wbs: '1.2', nom: 'un-deux' },
      { element_id: 81, projet_id: 8, wbs: '1', nom: 'a' },
      ...f.activites,
    ];
    for (const e of [71, 72, 73, 74]) {
      f.lignes.push({
        ressource_id: ALICE,
        projet_id: 7,
        element_id: e,
        mois: '2027-04',
        planifie: 1,
        reel: 0,
      });
    }
    f.lignes.push({
      ressource_id: ALICE,
      projet_id: 8,
      element_id: 81,
      mois: '2027-04',
      planifie: 1,
      reel: 0,
    });
    const t = tableau(f);
    expect(t.lignes.filter((l) => l.niveau === 'projet').map((l) => l.titre)).toEqual([
      'A-1',
      'b-2',
      'P1',
      'P2',
    ]);
    const projetB = t.lignes.find((l) => l.niveau === 'projet' && l.titre === 'b-2')!;
    expect(projetB.enfants.map((c) => t.lignes.find((l) => l.cle === c)!.activite!.wbs)).toEqual([
      '1',
      '1.2',
      '1.10',
      '2',
    ]);
  });

  it('RCH-10 : activité d’un sous-projet sous le sous-projet, jamais sous le parent (VCR-5)', () => {
    const f = exemple();
    f.projets.splice(1, 0, {
      projet_id: 4,
      code: 'P1.1',
      nom: 'Sous-projet un',
      parent_id: P1,
    });
    f.activites.push({ element_id: 41, projet_id: 4, wbs: '1', nom: 'Tâche du sous-projet' });
    f.lignes.push({
      ressource_id: ALICE,
      projet_id: 4,
      element_id: 41,
      mois: '2027-01',
      planifie: 1,
      reel: 0,
    });
    const t = tableau(f);
    const projets = t.lignes.filter((l) => l.niveau === 'projet');
    expect(
      projets.map((p) => [
        p.titre,
        p.enfants.map((c) => t.lignes.find((l) => l.cle === c)!.libelle),
      ]),
    ).toEqual([
      ['P1', ['1 Analyse', '2 Recette']],
      ['P1.1', ['1 Tâche du sous-projet']],
      ['P2', ['1 Développement']],
    ]);
    expect(valeurs(projets[0]!)[0]).toBe(2);
    expect(valeurs(projets[1]!)[0]).toBe(1);
  });
});

import { describe, expect, it } from 'vitest';
import { detailParActivite, synthese, type ChargeFine } from '../src/charge/regroupement.js';

/*
 * Lot plan-de-charge-detail (D-317), brique 2 : regroupement pur (SPEC §7 « Vues de charge », point 3).
 * Jeu fixe : exemple de D-160 point 3, P1 en deux activités (point 7) ; valeurs recopiées de la SPEC :
 * charge 21,5, disponible 21, 20, 23…, écart -0,5, P1 2 (réel 0,5, planifié 1,5), P2 19,5.
 */

const MOIS = [
  '2027-01',
  '2027-02',
  '2027-03',
  '2027-04',
  '2027-05',
  '2027-06',
  '2027-07',
  '2027-08',
  '2027-09',
  '2027-10',
  '2027-11',
  '2027-12',
];
const DISPO = [21, 20, 23, 22, 21, 22, 22, 22, 22, 21, 22, 23];
const ALICE = 10;
const P1 = 1;
const P2 = 2;

const exemple = (): ChargeFine => ({
  mois: MOIS,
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

/** Mois à zéro sauf janvier. */
const moisProjet = (reel: number, planifie: number) =>
  MOIS.map((mois, i) =>
    i === 0
      ? { mois, reel, planifie, charge: reel + planifie }
      : { mois, reel: 0, planifie: 0, charge: 0 },
  );

const moisAlice = MOIS.map((mois, i) =>
  i === 0
    ? { mois, disponible: 21, reel: 0.5, planifie: 21, charge: 21.5, ecart: -0.5 }
    : { mois, disponible: DISPO[i]!, reel: 0, planifie: 0, charge: 0, ecart: DISPO[i]! },
);

describe('Vues de charge : regroupement pur (D-317, brique 2)', () => {
  it('VCR-1 : synthèse du jeu de l’exemple : forme et valeurs de GET /api/plan-de-charge', () => {
    expect(synthese(exemple())).toEqual({
      mois: MOIS,
      ressources: [
        {
          ressource_id: ALICE,
          nom: 'Alice',
          actif: true,
          equipe_id: 5,
          mois: moisAlice,
          projets: [
            { projet_id: P1, code: 'P1', nom: 'Projet un', mois: moisProjet(0.5, 1.5) },
            { projet_id: P2, code: 'P2', nom: 'Projet deux', mois: moisProjet(0, 19.5) },
          ],
        },
      ],
    });
  });

  it('VCR-2 : détail par activité du même jeu : ressource › projet › activité', () => {
    expect(detailParActivite(exemple())).toEqual({
      mois: MOIS,
      ressources: [
        {
          ressource_id: ALICE,
          nom: 'Alice',
          actif: true,
          equipe_id: 5,
          mois: moisAlice,
          projets: [
            {
              projet_id: P1,
              code: 'P1',
              nom: 'Projet un',
              mois: moisProjet(0.5, 1.5),
              activites: [
                { element_id: 11, wbs: '1', nom: 'Analyse', mois: moisProjet(0, 1.5) },
                { element_id: 12, wbs: '2', nom: 'Recette', mois: moisProjet(0.5, 0) },
              ],
            },
            {
              projet_id: P2,
              code: 'P2',
              nom: 'Projet deux',
              mois: moisProjet(0, 19.5),
              activites: [
                { element_id: 21, wbs: '1', nom: 'Développement', mois: moisProjet(0, 19.5) },
              ],
            },
          ],
        },
      ],
    });
  });

  it('VCR-3 : totaux de ressource et de projet du détail égaux à ceux de la synthèse', () => {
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
    const s = synthese(f);
    const d = detailParActivite(f);
    expect(d.mois).toEqual(s.mois);
    expect(d.ressources.map(({ projets: _p, ...r }) => r)).toEqual(
      s.ressources.map(({ projets: _p, ...r }) => r),
    );
    expect(d.ressources.map((r) => r.projets.map(({ activites: _a, ...p }) => p))).toEqual(
      s.ressources.map((r) => r.projets),
    );
    // Chaque projet du détail est la somme de ses activités.
    for (const r of d.ressources) {
      for (const p of r.projets) {
        p.mois.forEach((m, i) => {
          const somme = p.activites.reduce((t, a) => t + a.mois[i]!.charge * 100, 0) / 100;
          expect(somme).toBeCloseTo(m.charge, 10);
        });
      }
    }
  });

  it('VCR-4 : activités dans l’ordre WBS quel que soit l’ordre d’entrée ; projets dans l’ordre de la synthèse', () => {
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
    const d = detailParActivite(f);
    const s = synthese(f);
    expect(d.ressources[0]!.projets.map((p) => p.code)).toEqual(['A-1', 'b-2', 'P1', 'P2']);
    expect(s.ressources[0]!.projets.map((p) => p.code)).toEqual(['A-1', 'b-2', 'P1', 'P2']);
    expect(d.ressources[0]!.projets[1]!.activites.map((a) => a.wbs)).toEqual([
      '1',
      '1.2',
      '1.10',
      '2',
    ]);
  });

  it('VCR-5 : activité d’un sous-projet sous le sous-projet, jamais sous le parent', () => {
    const f = exemple();
    f.projets.splice(1, 0, { projet_id: 4, code: 'P1.1', nom: 'Sous-projet un' });
    f.activites.push({ element_id: 41, projet_id: 4, wbs: '1', nom: 'Tâche du sous-projet' });
    f.lignes.push({
      ressource_id: ALICE,
      projet_id: 4,
      element_id: 41,
      mois: '2027-01',
      planifie: 1,
      reel: 0,
    });
    const projets = detailParActivite(f).ressources[0]!.projets;
    expect(projets.map((p) => [p.code, p.activites.map((a) => a.nom)])).toEqual([
      ['P1', ['Analyse', 'Recette']],
      ['P1.1', ['Tâche du sous-projet']],
      ['P2', ['Développement']],
    ]);
    expect(projets[0]!.mois[0]!.charge).toBe(2);
    expect(projets[1]!.mois[0]!.charge).toBe(1);
  });
});

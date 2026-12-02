// Planning de référence et écarts (D-325) : ECA-1 à ECA-6, module pur. Valeurs recopiées de SPEC §7 « Planning de
// référence et écarts (reference, D-325) », points 4, 5 et 8.
import { describe, expect, it } from 'vitest';
import {
  calculerEcarts,
  ecartJoursOuvres,
  ecartPourcent,
  type Calendrier,
  type Cote,
  type ElementCote,
} from '../src/ecarts/calcul.js';
import { exporterEcarts } from '../src/ecarts/export.js';

/** Calendrier par défaut du point 8 : lundi à vendredi, férié le 21/01/2027. */
const CAL: Calendrier = { travailles: [1, 2, 3, 4, 5], feries: ['2027-01-21'] };

const P1 = { projet_id: 1, code: 'P1', nom: 'Projet un' };
const P11 = { projet_id: 2, code: 'P1.1', nom: 'Sous-projet un' };

const el = (
  element_id: number,
  parent_id: number | null,
  projet_id: number,
  wbs: string,
  nom: string,
  fin: string | null,
  type: 'activite' | 'jalon' = 'activite',
): ElementCote => ({ element_id, parent_id, projet_id, type, wbs, nom, fin });

/** Version « Initiale » du point 8. */
const REFERENCE: Cote = {
  projets: [P1, P11],
  elements: [
    el(10, null, 1, '1', 'Analyse', '2027-01-08'),
    el(20, null, 1, '2', 'Réalisation', '2027-01-19'),
    el(21, 20, 1, '2.1', 'Développement', '2027-01-15'),
    el(22, 20, 1, '2.2', 'Tests', '2027-01-19'),
    el(30, null, 1, '3', 'Livraison', '2027-01-20', 'jalon'),
    el(40, null, 1, '4', 'Documentation', '2027-01-12'),
    el(60, null, 2, '1', 'Formation', '2027-01-11'),
  ],
  assignations: [
    { element_id: 10, charge: 3 },
    { element_id: 10, charge: 2 },
    { element_id: 21, charge: 4 },
    { element_id: 22, charge: 2 },
    { element_id: 40, charge: 1 },
    { element_id: 60, charge: 0 },
  ],
};

/** État actuel du point 8. */
const ACTUEL: Cote = {
  projets: [P1, P11],
  elements: [
    el(10, null, 1, '1', 'Analyse', '2027-01-11'),
    el(20, null, 1, '2', 'Réalisation', '2027-01-22'),
    el(21, 20, 1, '2.1', 'Développement', '2027-01-14'),
    el(22, 20, 1, '2.2', 'Tests', '2027-01-22'),
    el(30, null, 1, '3', 'Livraison', '2027-01-25', 'jalon'),
    el(50, null, 1, '4', 'Support', '2027-01-29'),
    el(60, null, 2, '1', 'Formation', '2027-01-11'),
  ],
  assignations: [
    { element_id: 10, charge: 3 },
    { element_id: 10, charge: 3 },
    { element_id: 21, charge: 4 },
    { element_id: 22, charge: 2.5 },
    { element_id: 50, charge: 2 },
    { element_id: 60, charge: 1 },
  ],
};

const v = (
  charge_reference: number | null,
  charge_actuelle: number | null,
  ecart_charge: number | null,
  ecart_pourcent: number | null,
  fin_reference: string | null,
  fin_actuelle: string | null,
  ecart_fin: number | null,
) => ({
  charge_reference,
  charge_actuelle,
  ecart_charge,
  ecart_pourcent,
  fin_reference,
  fin_actuelle,
  ecart_fin,
});

/** Tableau du point 8, recopié. */
const ATTENDU_SPEC = {
  projets: [
    {
      projet_id: 1,
      code: 'P1',
      nom: 'Projet un',
      etat: 'commune',
      ...v(12, 14.5, 2.5, 21, '2027-01-20', '2027-01-29', 6),
      elements: [
        {
          element_id: 10,
          type: 'activite',
          wbs: '1',
          nom: 'Analyse',
          etat: 'commune',
          ...v(5, 6, 1, 20, '2027-01-08', '2027-01-11', 1),
        },
        {
          element_id: 20,
          type: 'activite',
          wbs: '2',
          nom: 'Réalisation',
          etat: 'commune',
          ...v(6, 6.5, 0.5, 8, '2027-01-19', '2027-01-22', 2),
        },
        {
          element_id: 21,
          type: 'activite',
          wbs: '2.1',
          nom: 'Développement',
          etat: 'commune',
          ...v(4, 4, 0, 0, '2027-01-15', '2027-01-14', -1),
        },
        {
          element_id: 22,
          type: 'activite',
          wbs: '2.2',
          nom: 'Tests',
          etat: 'commune',
          ...v(2, 2.5, 0.5, 25, '2027-01-19', '2027-01-22', 2),
        },
        {
          element_id: 30,
          type: 'jalon',
          wbs: '3',
          nom: 'Livraison',
          etat: 'commune',
          ...v(null, null, null, null, '2027-01-20', '2027-01-25', 2),
        },
        {
          element_id: 50,
          type: 'activite',
          wbs: '4',
          nom: 'Support',
          etat: 'nouvelle',
          ...v(null, 2, null, null, null, '2027-01-29', null),
        },
        {
          element_id: 40,
          type: 'activite',
          wbs: '4',
          nom: 'Documentation',
          etat: 'retiree',
          ...v(1, null, null, null, '2027-01-12', null, null),
        },
      ],
    },
    {
      projet_id: 2,
      code: 'P1.1',
      nom: 'Sous-projet un',
      etat: 'commune',
      ...v(0, 1, 1, null, '2027-01-11', '2027-01-11', 0),
      elements: [
        {
          element_id: 60,
          type: 'activite',
          wbs: '1',
          nom: 'Formation',
          etat: 'commune',
          ...v(0, 1, 1, null, '2027-01-11', '2027-01-11', 0),
        },
      ],
    },
  ],
};

describe('Écarts : calcul pur (D-325)', () => {
  it('ECA-1 : jours ouvrés signés du calendrier par défaut (férié exclu), null si une date manque', () => {
    expect(ecartJoursOuvres('2027-01-08', '2027-01-11', CAL)).toBe(1);
    expect(ecartJoursOuvres('2027-01-15', '2027-01-14', CAL)).toBe(-1);
    expect(ecartJoursOuvres('2027-01-19', '2027-01-22', CAL)).toBe(2);
    expect(ecartJoursOuvres('2027-01-20', '2027-01-25', CAL)).toBe(2);
    expect(ecartJoursOuvres('2027-01-20', '2027-01-29', CAL)).toBe(6);
    expect(ecartJoursOuvres('2027-01-11', '2027-01-11', CAL)).toBe(0);
    expect(ecartJoursOuvres(null, '2027-01-11', CAL)).toBeNull();
    expect(ecartJoursOuvres('2027-01-11', null, CAL)).toBeNull();
  });

  it('ECA-2 : écart en %, arrondi à l’entier, moitié loin de zéro ; référence 0 : null', () => {
    expect(ecartPourcent(2.5, 12)).toBe(21);
    expect(ecartPourcent(-2.5, 100)).toBe(-3);
    expect(ecartPourcent(1, 3)).toBe(33);
    expect(ecartPourcent(1, 5)).toBe(20);
    expect(ecartPourcent(0.5, 6)).toBe(8);
    expect(ecartPourcent(1, 0)).toBeNull();
  });

  it('ECA-3 : cas du point 8 : projets, ordre, états et valeurs', () => {
    expect(calculerEcarts({ reference: REFERENCE, actuel: ACTUEL, calendrier: CAL })).toEqual(
      ATTENDU_SPEC,
    );
  });

  it('ECA-4 : projet seulement dans la référence après les projets actuels ; projet sans élément : aucune ligne ; projet nouveau : valeurs de référence null', () => {
    const P3 = { projet_id: 3, code: 'P3', nom: 'Vide' };
    const P4 = { projet_id: 4, code: 'P4', nom: 'Nouveau' };
    const reference: Cote = {
      projets: [P1, P11],
      elements: [
        el(10, null, 1, '1', 'Analyse', '2027-01-08'),
        el(60, null, 2, '1', 'Formation', '2027-01-11'),
      ],
      assignations: [{ element_id: 60, charge: 2 }],
    };
    const actuel: Cote = {
      projets: [P1, P3, P4],
      elements: [
        el(10, null, 1, '1', 'Analyse', '2027-01-08'),
        el(70, null, 4, '1', 'Lancement', '2027-02-01'),
      ],
      assignations: [{ element_id: 70, charge: 1 }],
    };
    const r = calculerEcarts({ reference, actuel, calendrier: CAL });
    expect(r.projets.map((p) => [p.projet_id, p.etat])).toEqual([
      [1, 'commune'],
      [4, 'nouvelle'],
      [2, 'retiree'],
    ]);
    const nouveau = r.projets[1]!;
    expect(nouveau).toMatchObject(v(null, 1, null, null, null, '2027-02-01', null));
    const retire = r.projets[2]!;
    expect(retire).toMatchObject({
      code: 'P1.1',
      nom: 'Sous-projet un',
      ...v(2, null, null, null, '2027-01-11', null, null),
    });
    expect(retire.elements).toEqual([
      {
        element_id: 60,
        type: 'activite',
        wbs: '1',
        nom: 'Formation',
        etat: 'retiree',
        ...v(2, null, null, null, '2027-01-11', null, null),
      },
    ]);
  });

  it('ECA-5 : ordre WBS segment par segment ; à WBS égal, l’élément actuel avant le retiré', () => {
    const actuel: Cote = {
      projets: [P1],
      elements: [
        el(1, null, 1, '10', 'Dix', null),
        el(2, null, 1, '9', 'Neuf', null),
        el(3, null, 1, '2', 'Deux', null),
        el(4, 3, 1, '2.10', 'Deux-dix', null),
        el(5, 3, 1, '2.9', 'Deux-neuf', null),
      ],
      assignations: [],
    };
    const reference: Cote = {
      projets: [P1],
      elements: [el(6, null, 1, '9', 'Ancien neuf', null)],
      assignations: [],
    };
    const r = calculerEcarts({ reference, actuel, calendrier: CAL });
    expect(r.projets[0]!.elements.map((e) => `${e.wbs} ${e.nom}`)).toEqual([
      '2 Deux',
      '2.9 Deux-neuf',
      '2.10 Deux-dix',
      '9 Neuf',
      '9 Ancien neuf',
      '10 Dix',
    ]);
  });

  it('ECA-6 : export CSV du cas du point 8', () => {
    const attendu =
      '﻿' +
      [
        'Projet;Élément;Charge de référence;Charge actuelle;Écart de charge (j);Écart de charge (%);Fin de référence;Fin actuelle;Écart de fin (j ouvrés)',
        'P1 · Projet un;Total;12;14,5;2,5;21;20/01/2027;29/01/2027;6',
        'P1 · Projet un;1 Analyse;5;6;1;20;08/01/2027;11/01/2027;1',
        'P1 · Projet un;2 Réalisation;6;6,5;0,5;8;19/01/2027;22/01/2027;2',
        'P1 · Projet un;2.1 Développement;4;4;0;0;15/01/2027;14/01/2027;-1',
        'P1 · Projet un;2.2 Tests;2;2,5;0,5;25;19/01/2027;22/01/2027;2',
        'P1 · Projet un;3 Livraison (jalon);;;;;20/01/2027;25/01/2027;2',
        'P1 · Projet un;4 Support (nouvelle);;2;;;;29/01/2027;',
        'P1 · Projet un;4 Documentation (retirée);1;;;;12/01/2027;;',
        'P1.1 · Sous-projet un;Total;0;1;1;;11/01/2027;11/01/2027;0',
        'P1.1 · Sous-projet un;1 Formation;0;1;1;;11/01/2027;11/01/2027;0',
      ]
        .map((l) => `${l}\r\n`)
        .join('');
    expect(exporterEcarts(ATTENDU_SPEC as never)).toBe(attendu);
  });
});

describe('Écarts : borne de coût (SEC-53)', () => {
  it('ECA-7 : 400 000 semaines entières, un férié → 1 999 999 jours ouvrés, en moins de 200 ms (SEC-53)', () => {
    const lunVen: Calendrier = { travailles: [1, 2, 3, 4, 5], feries: ['2027-01-05'] };
    const debut = performance.now();
    expect(ecartJoursOuvres('2027-01-04', '9693-02-23', lunVen)).toBe(1999999);
    expect(ecartJoursOuvres('9693-02-23', '2027-01-04', lunVen)).toBe(-1999999);
    expect(performance.now() - debut).toBeLessThan(200);
  });
});

// Lot arretes-3 (D-341) : conversion pure de la lecture d'un arrêté en entrées du tableau de Pilotage (SPEC §12.7
// points 6, 9 et 13), ARG-15. Valeurs recopiées de SPEC §12.7 point 16 (ARC-1, paire A1 × Alice ; ARC-7 : taux 400 équipe).
// Contrat : `entreesDepuisArrete(lecture: LectureArrete) → { charge: EntreeCharge, couts: EntreeCouts }`
// (`packages/api/src/charge/arrete-entrees.ts`, module pur, sans dépendance) ; `reel` = réalisé du mois, `planifie` =
// reste du mois ; `date_lecture` = date d'arrêté ; `taux_du_jour` = taux résolu à A ; coûts : montants en euros.
import { describe, expect, it } from 'vitest';
import { construireTableau, lignesExport } from '../src/charge/tableau.js';
import { entreesDepuisArrete, type LectureArrete } from '../src/charge/arrete-entrees.js';

const MOIS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);
const ligne = (
  mois: string,
  r: number,
  nv: number,
  reste: number,
  rc: number,
  nvc: number,
  resc: number,
) => ({
  ressource_id: 1,
  projet_id: 10,
  element_id: 100,
  mois,
  realise: r,
  realise_non_valide: nv,
  reste,
  charge: r + reste,
  realise_cout: rc,
  realise_non_valide_cout: nvc,
  reste_cout: resc,
  cout: rc + resc,
  taux_manquant: false,
});
const LECTURE: LectureArrete = {
  arrete: {
    id: 5,
    nom: 'Février',
    date_arrete: '2027-02-15',
    cree_le: '2027-02-15T10:00:00.000Z',
    auteur: { id: 1, nom: 'Adm' },
  },
  mois: MOIS,
  ressources: [
    {
      ressource_id: 1,
      nom: 'Alice',
      actif: true,
      equipe_id: 7,
      equipe_nom: 'Dev',
      taux: 400,
      taux_source: 'equipe',
    },
  ],
  projets: [
    {
      projet_id: 10,
      parent_id: null,
      code: 'PT',
      nom: 'Projet test',
      otp_effectif: 'OTP-T',
      chef: 'C',
      debut_planifie: null,
      fin_planifiee: null,
      clos: false,
      non_recalcule: true,
    },
  ],
  activites: [
    {
      element_id: 100,
      projet_id: 10,
      wbs: '1',
      nom: 'Conception',
      otp_effectif: 'OTP-T',
      debut_planifie: null,
      fin_planifiee: null,
      charge_vendue: 6,
    },
  ],
  disponibles: MOIS.map((m, i) => ({ ressource_id: 1, mois: m, disponible: [21, 20, 23][i] ?? 0 })),
  lignes: [
    ligne('2027-01', 1, 0, 0, 600, 0, 0),
    ligne('2027-02', 1, 1, 1.5, 400, 400, 600),
    ligne('2027-03', 0, 0, 1, 0, 0, 700),
  ],
  mesures: [
    {
      ressource_id: 1,
      projet_id: 10,
      element_id: 100,
      realise: 2,
      realise_non_valide: 1,
      reste: 2.5,
      terminaison: 4.5,
      realise_cout: 1000,
      realise_non_valide_cout: 400,
      reste_cout: 1300,
      terminaison_cout: 2300,
      taux_manquant: false,
    },
  ],
};

describe('Entrées du tableau depuis un arrêté (SPEC §12.7 points 9 et 13)', () => {
  it('ARG-15 : charge : réalisé → reel, reste → planifie, date de lecture = A ; coûts en euros ; taux résolu à A ; badge non recalculé ; vendu', () => {
    const { charge, couts } = entreesDepuisArrete(LECTURE);
    expect(charge.date_lecture).toBe('2027-02-15');
    expect(charge.mois).toEqual(MOIS);
    expect(charge.lignes.map((l) => [l.mois, l.reel, l.planifie])).toEqual([
      ['2027-01', 1, 0],
      ['2027-02', 1, 1.5],
      ['2027-03', 0, 1],
    ]);
    expect(charge.mesures[0]).toEqual({
      ressource_id: 1,
      projet_id: 10,
      element_id: 100,
      realise: 2,
      realise_non_valide: 1,
      reste: 2.5,
      terminaison: 4.5,
    });
    expect(charge.ressources).toEqual([
      { ressource_id: 1, nom: 'Alice', actif: true, equipe_id: 7 },
    ]);
    expect(charge.activites[0]!.charge_vendue).toBe(6);
    expect(charge.projets[0]!.non_recalcule).toBe(true);
    expect(couts.lignes[1]).toEqual({
      ressource_id: 1,
      projet_id: 10,
      element_id: 100,
      mois: '2027-02',
      realise: 400,
      realise_non_valide: 400,
      reste: 600,
      cout: 1000,
      taux_manquant: false,
    });
    expect(couts.mesures[0]).toEqual({
      ressource_id: 1,
      projet_id: 10,
      element_id: 100,
      realise: 1000,
      realise_non_valide: 400,
      reste: 1300,
      terminaison: 2300,
      taux_manquant: false,
    });
    expect(couts.taux_du_jour).toEqual([{ ressource_id: 1, montant: 400, source: 'equipe' }]);
  });

  it('ARG-16 : le tableau construit sur ces entrées donne les valeurs de ARC-1 et ARC-6, avec la marque de planning non recalculé', () => {
    const { charge, couts } = entreesDepuisArrete(LECTURE);
    const t = construireTableau({
      affichage: 'charge',
      regroupement: 'ressource',
      charge,
      couts: null,
      equipes: [{ id: 7, nom: 'Dev' }],
      finances: true,
    });
    const alice = lignesExport(t, ['ressource.disponible', 'ressource.ecart']).lignes[0]!;
    expect(alice.slice(0, 5)).toEqual(['Alice', '', '', 64, 59.5]);
    expect(alice.slice(5, 8)).toEqual([1, 2.5, 1]);
    const p = construireTableau({
      affichage: 'cout',
      regroupement: 'projet',
      charge,
      couts,
      equipes: [],
      finances: true,
    });
    const projet = p.lignes.find((l) => l.niveau === 'projet')!;
    expect(projet.mois.slice(0, 3).map((m) => m.valeur)).toEqual([600, 1000, 700]);
    expect(projet.nonRecalcule).toBe(true);
  });
});

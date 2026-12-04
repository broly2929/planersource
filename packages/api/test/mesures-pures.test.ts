// Lot arretes-1 (D-338) : fonctions pures de mesure et de valorisation, ARC-1 à ARC-5.
// Valeurs attendues recopiées de SPEC §12.7 point 16 (cas ARC-1 à ARC-5), jamais recalculées.
import { describe, expect, it } from 'vitest';
import {
  agregerVendu,
  ecartTerminaison,
  mesurerPaire,
  sommerMesures,
  valoriserPaire,
  type JourMesure,
} from '../src/charge/mesures.js';

const MOIS = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);

const imp = (jour: string, nonValide = false): JourMesure => ({
  jour,
  charge: 1,
  nature: 'imputation',
  non_valide: nonValide,
});
const plan = (jour: string, charge: number): JourMesure => ({
  jour,
  charge,
  nature: 'planifie',
  non_valide: false,
});

/** Taux de SPEC §12.7 point 16 : équipe Dev 400 € du 01/01/2027 au 30/06/2027 ; Alice 600 € en 01/2027, 700 € en 03/2027. */
const DEV = [{ debut: '2027-01-01', fin: '2027-06-30', montant: 400 }];
const ALICE = [
  { debut: '2027-01-01', fin: '2027-01-31', montant: 600 },
  { debut: '2027-03-01', fin: '2027-03-31', montant: 700 },
];

// A1 × Alice : imputations 15/01 (validée), 12/02 (non validée), 17/02 (non validée) ; planifié 22/02 (0,5), 15/03 (1).
const A1: JourMesure[] = [
  imp('2027-01-15'),
  imp('2027-02-12', true),
  imp('2027-02-17', true),
  plan('2027-02-22', 0.5),
  plan('2027-03-15', 1),
];
// A2 × Dave : imputations 14/01 et 15/01 (validées) ; planifié 15/03 (1), 15/07 (1).
const A2: JourMesure[] = [
  imp('2027-01-14'),
  imp('2027-01-15'),
  plan('2027-03-15', 1),
  plan('2027-07-15', 1),
];
// B1 × Erin : imputation 10/02 (validée).
const B1: JourMesure[] = [imp('2027-02-10')];

const jours = (j: JourMesure[], lecture: string) => mesurerPaire({ jours: j, lecture, mois: MOIS });
const euros = (j: JourMesure[], lecture: string, taux: typeof ALICE, equipe: typeof DEV = []) =>
  valoriserPaire({ jours: j, lecture, mois: MOIS, taux, taux_equipe: equipe });

const nonNuls = <T extends { mois: string }>(l: T[]) =>
  l.filter((m) =>
    Object.entries(m as Record<string, unknown>).some(
      ([k, v]) => k !== 'mois' && v !== 0 && v !== false,
    ),
  );

describe('Mesures et valorisation, fonctions pures (SPEC §12.7, arretes-1)', () => {
  it('ARC-1 : A1 × Alice, lecture 15/02/2027 : mois en jours et en euros, mesures de la paire', () => {
    const j = jours(A1, '2027-02-15');
    expect(nonNuls(j.mois)).toEqual([
      { mois: '2027-01', realise: 1, realise_non_valide: 0, reste: 0 },
      { mois: '2027-02', realise: 1, realise_non_valide: 1, reste: 1.5 },
      { mois: '2027-03', realise: 0, realise_non_valide: 0, reste: 1 },
    ]);
    expect(j.vie).toEqual({ realise: 2, realise_non_valide: 1, reste: 2.5, terminaison: 4.5 });

    const e = euros(A1, '2027-02-15', ALICE, DEV);
    expect(nonNuls(e.mois)).toEqual([
      {
        mois: '2027-01',
        realise: 600,
        realise_non_valide: 0,
        reste: 0,
        cout: 600,
        taux_manquant: false,
      },
      {
        mois: '2027-02',
        realise: 400,
        realise_non_valide: 400,
        reste: 600,
        cout: 1000,
        taux_manquant: false,
      },
      {
        mois: '2027-03',
        realise: 0,
        realise_non_valide: 0,
        reste: 700,
        cout: 700,
        taux_manquant: false,
      },
    ]);
    expect(e.vie).toEqual({
      realise: 1000,
      realise_non_valide: 400,
      reste: 1300,
      terminaison: 2300,
      taux_manquant: false,
    });
  });

  it('ARC-2 : A2 × Dave, lecture 15/02/2027 : 07/2027 sans taux, marqué incomplet', () => {
    const j = jours(A2, '2027-02-15');
    expect(nonNuls(j.mois)).toEqual([
      { mois: '2027-01', realise: 2, realise_non_valide: 0, reste: 0 },
      { mois: '2027-03', realise: 0, realise_non_valide: 0, reste: 1 },
      { mois: '2027-07', realise: 0, realise_non_valide: 0, reste: 1 },
    ]);
    const e = euros(A2, '2027-02-15', [], DEV);
    const m = (mois: string) => e.mois.find((x) => x.mois === mois)!;
    expect(m('2027-01')).toMatchObject({ realise: 800, taux_manquant: false });
    expect(m('2027-03')).toMatchObject({ reste: 400, taux_manquant: false });
    expect(m('2027-07')).toMatchObject({ reste: 0, cout: 0, taux_manquant: true });
    expect(e.vie).toEqual({
      realise: 800,
      realise_non_valide: 0,
      reste: 400,
      terminaison: 1200,
      taux_manquant: true,
    });
    expect(j.vie).toEqual({ realise: 2, realise_non_valide: 0, reste: 2, terminaison: 4 });
  });

  it('ARC-3 : agrégat du projet PT : sommes, taux manquant en OU, vendu 9 et écart à terminaison 0,5', () => {
    const a1 = euros(A1, '2027-02-15', ALICE, DEV).vie;
    const a2 = euros(A2, '2027-02-15', [], DEV).vie;
    expect(sommerMesures([a1, a2])).toEqual({
      realise: 1800,
      realise_non_valide: 400,
      reste: 1700,
      terminaison: 3500,
      taux_manquant: true,
    });
    const j1 = jours(A1, '2027-02-15').vie;
    const j2 = jours(A2, '2027-02-15').vie;
    expect(sommerMesures([j1, j2])).toEqual({
      realise: 4,
      realise_non_valide: 1,
      reste: 4.5,
      terminaison: 8.5,
    });
    expect(ecartTerminaison(6, j1.terminaison)).toBe(1.5);
    expect(ecartTerminaison(3, j2.terminaison)).toBe(-1);
    expect(
      agregerVendu([
        { vendu: 6, terminaison: j1.terminaison },
        { vendu: 3, terminaison: j2.terminaison },
      ]),
    ).toEqual({ vendu: 9, ecart_terminaison: 0.5 });
  });

  it('ARC-4 : lecture 20/02/2027, A1 × Alice : réalisé à date 3, non validé 2, reste 1,5 ; charge par mois inchangée', () => {
    const j = jours(A1, '2027-02-20');
    expect(j.vie).toEqual({ realise: 3, realise_non_valide: 2, reste: 1.5, terminaison: 4.5 });
    const e = euros(A1, '2027-02-20', ALICE, DEV).vie;
    expect(e).toEqual({
      realise: 1400,
      realise_non_valide: 800,
      reste: 900,
      terminaison: 2300,
      taux_manquant: false,
    });
    const charge = j.mois.map((m) => m.realise + m.reste).slice(0, 3);
    expect(charge).toEqual([1, 2.5, 1]);
  });

  it('ARC-5 : B1 × Erin sans taux : 0 €, pas incomplet ; sans vendu : écart et vendu null', () => {
    const e = euros(B1, '2027-02-15', [], []);
    expect(e.mois.find((m) => m.mois === '2027-02')).toMatchObject({
      realise: 0,
      taux_manquant: false,
    });
    expect(e.vie.taux_manquant).toBe(false);
    const j = jours(B1, '2027-02-15');
    expect(j.mois.find((m) => m.mois === '2027-02')).toMatchObject({ realise: 1 });
    expect(ecartTerminaison(null, j.vie.terminaison)).toBeNull();
    expect(agregerVendu([{ vendu: null, terminaison: j.vie.terminaison }])).toEqual({
      vendu: null,
      ecart_terminaison: null,
    });
  });
});

// Lot arretes-1 (D-338) : borne de la date de lecture, ARC-9. Valeurs de SPEC §12.7 point 16 (ARC-1 et ARC-4) :
// le réalisé compte les imputations datées « au plus J » (point 1), le 17/02/2027 étant imputé.
import { describe, expect, it } from 'vitest';
import { mesurerPaire, type JourMesure } from '../src/charge/mesures.js';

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
const A1: JourMesure[] = [
  imp('2027-01-15'),
  imp('2027-02-12', true),
  imp('2027-02-17', true),
  plan('2027-02-22', 0.5),
  plan('2027-03-15', 1),
];

describe('Borne de la date de lecture (SPEC §12.7 point 1)', () => {
  it('ARC-9 : imputation datée de la date de lecture : réalisé (valeurs de ARC-4) ; la veille : reste (valeurs de ARC-1) ; planifié daté avant la lecture : reste', () => {
    const jour = mesurerPaire({ jours: A1, lecture: '2027-02-17', mois: MOIS }).vie;
    expect(jour).toEqual({ realise: 3, realise_non_valide: 2, reste: 1.5, terminaison: 4.5 });
    const veille = mesurerPaire({ jours: A1, lecture: '2027-02-16', mois: MOIS }).vie;
    expect(veille).toEqual({ realise: 2, realise_non_valide: 1, reste: 2.5, terminaison: 4.5 });
    // Le travail planifié reste « reste à faire » même daté avant la lecture : le dernier calcul le laisse (point 1).
    const apres = mesurerPaire({ jours: A1, lecture: '2027-03-01', mois: MOIS }).vie;
    expect(apres).toEqual({ realise: 3, realise_non_valide: 2, reste: 1.5, terminaison: 4.5 });
  });
});

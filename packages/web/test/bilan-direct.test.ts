// Lot bilan-direct (D-522) : adresse de la comparaison (SPEC §12.7 point 56), CBDW-1.
import { describe, expect, it } from 'vitest';
import { adressePilotage, parametresPilotage } from '../src/plan-de-charge/adresse';

const lire = (q: string, peutCout = true) =>
  parametresPilotage(new URLSearchParams(q), '2027-02', peutCout);

describe('Adresse de la comparaison (SPEC §12.7 point 56)', () => {
  it('CBDW-1 : comparer=oui lue, écrite et corrigée', () => {
    const base = 'onglet=arretes&debut=2027-01&affichage=charge&regroupement=ressource&arrete=3';
    const p = lire(`${base}&comparer=oui`);
    expect(p).toMatchObject({ comparer: true, corrige: false });
    expect(adressePilotage(p)).toBe(`/pilotage?${base}&comparer=oui`);
    expect(lire(base).comparer).toBeUndefined();
    expect(adressePilotage(lire(base))).toBe(`/pilotage?${base}`);
    expect(lire(`${base}&comparer=x`)).toMatchObject({ corrige: true });
    expect(lire(`${base}&comparer=x`).comparer).toBeUndefined();
    const charge = lire(
      'onglet=charge&debut=2027-01&affichage=charge&regroupement=ressource&comparer=oui',
    );
    expect(charge.corrige).toBe(true);
    expect(charge.comparer).toBeUndefined();
  });
});

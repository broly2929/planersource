import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api.js';
import {
  lignePeriode,
  ligneReste,
  profilEnvoye,
  profilSaisi,
  resteLisse,
  texteRefusCalendrier,
} from '../src/profilConges.js';

/** Lot profil-conges (D-496), SPEC §4 « Profil de congés » point 7. Valeurs recopiées de la SPEC. */
describe('profil de congés, écran (D-496, PCGW-n)', () => {
  it('PCGW-1 : lignes, reste, corps envoyé, refus', () => {
    const aout = { du: '08-01', au: '08-21', jours: 15 };
    expect(lignePeriode(aout)).toBe('Du 1 août au 21 août : 15 jours');
    expect(resteLisse(20, [aout])).toBe(5);
    expect(resteLisse(15.3, [aout, { ...aout, jours: 0.3 }])).toBe(0);
    expect(profilEnvoye(profilSaisi([aout]))).toEqual([aout]);
    const refus = (code: string) =>
      texteRefusCalendrier(new ApiError(422, 'Profil de congés impossible', code));
    expect(refus('profil_dates')).toBe(
      'Une période doit rester dans l’année : coupez-la au 31 décembre.',
    );
    expect(refus('profil_chevauchement')).toBe('Deux périodes de congés se chevauchent.');
    expect(refus('profil_depasse_forfait')).toBe('Les périodes dépassent le forfait annuel.');
    expect(texteRefusCalendrier(new ApiError(500, 'x'))).toBeNull();
  });

  it('PCGW-2 : un jour au singulier (période, reste)', () => {
    const pont = { du: '05-14', au: '05-14', jours: 1 };
    expect(lignePeriode(pont)).toBe('Du 14 mai au 14 mai : 1 jour');
    expect(ligneReste(1)).toBe('Reste réparti sur toute l’année : 1 jour');
    expect(ligneReste(2.5)).toBe('Reste réparti sur toute l’année : 2,5 jours');
  });
});

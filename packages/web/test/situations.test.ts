import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api.js';
import { corpsSituation, texteRefusSituation } from '../src/situations.js';

/** Lot situation (D-495), SPEC §3 « Situation datée d'une personne » point 6. Valeurs recopiées de la SPEC. */
describe('situation datée, écran (D-495, SITW-n)', () => {
  it('SITW-1-r1 : corps envoyé et textes des refus', () => {
    expect(
      corpsSituation({
        debut: '2027-01-01',
        fin: '',
        statut: '',
        poste: ' ',
        equipe: '',
        site: ' ',
      }),
    ).toEqual({
      debut: '2027-01-01',
      fin: null,
      statut: null,
      poste: null,
      equipe_id: null,
      site: null,
    });
    expect(
      corpsSituation({
        debut: '2027-01-01',
        fin: '2027-02-01',
        statut: 'externe',
        poste: ' Testeur ',
        equipe: '4',
        site: ' Lyon ',
      }),
    ).toEqual({
      debut: '2027-01-01',
      fin: '2027-02-01',
      statut: 'externe',
      poste: 'Testeur',
      equipe_id: 4,
      site: 'Lyon',
    });
    const refus = (statut: number, erreur: string) =>
      texteRefusSituation(new ApiError(statut, erreur));
    expect(refus(409, 'Situation qui chevauche une autre')).toBe(
      'Cette période chevauche une autre situation.',
    );
    expect(refus(422, 'Situation vide')).toBe(
      'Renseignez au moins un champ : interne ou externe, poste, site d’origine ou équipe.',
    );
    expect(refus(422, 'La date de fin précède la date de début')).toBe(
      'La date de fin précède la date de début.',
    );
    expect(refus(422, 'Équipe inconnue')).toBe("Cette équipe n'existe plus.");
  });
});

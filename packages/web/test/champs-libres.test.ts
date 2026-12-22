import { describe, expect, it } from 'vitest';
import { ApiError } from '../src/api.js';
import { corpsValeurs, texteRefusChamp } from '../src/champsLibres.js';

/** Lot champs-libres (D-497), SPEC §3 « Champs libres d'une personne » points 3, 5 et 6. */
describe('champs libres, écran (D-497, CHLW-n)', () => {
  it('CHLW-1 : corps envoyé (champs changés seulement) et textes des refus', () => {
    const lus = [
      { champ_id: 1, nom: 'Badge', valeur: 'B1' },
      { champ_id: 2, nom: 'Site', valeur: null },
      { champ_id: 3, nom: 'Étage', valeur: '4' },
    ];
    expect(corpsValeurs(lus, { 1: '', 2: ' Lyon ', 3: '4' })).toEqual({
      valeurs: [
        { champ_id: 1, valeur: null },
        { champ_id: 2, valeur: 'Lyon' },
      ],
    });
    expect(corpsValeurs(lus, {})).toEqual({ valeurs: [] });
    const refus = (statut: number, erreur: string) => texteRefusChamp(new ApiError(statut, erreur));
    expect(refus(409, 'Champ déjà existant')).toBe('Ce champ existe déjà.');
    expect(refus(422, 'Limite de 30 champs atteinte')).toBe('30 champs au plus.');
  });
});

// Reste à faire par assignation (D-324) : RSW-1 à RSW-4. Valeurs : SPEC §6 « Reste à faire par assignation
// (reste-activite, D-324) » points 4 et 8.
import { describe, expect, it } from 'vitest';
import {
  MOTIF_RESTE_MAN,
  MOTIF_RESTE_TAUX,
  corpsModifAssignation,
  lierCharge,
  lierReste,
  motifResteCalcule,
} from '../src/resteActivite';
import { lignesModifiees, saisieInitiale, type LigneFeuille } from '../src/imputations/logique';

describe('Reste à faire : champs liés du dialogue « Modifier l’assignation » (D-324, point 8)', () => {
  it('RSW-1 : réel 2 ; reste « 1 » → charge « 3 » ; charge « 6 » → reste « 4 » ; charge « 1 » → reste vide', () => {
    expect(lierCharge(2, '1')).toBe('3');
    expect(lierCharge(2, '1,5')).toBe('3.5');
    expect(lierReste(2, '6')).toBe('4');
    expect(lierReste(2, '1')).toBe('');
    expect(lierReste(2, 'abc')).toBe('');
  });

  it('RSW-2 : seul le dernier champ saisi est envoyé', () => {
    expect(
      corpsModifAssignation({ dernier: 'reste', charge: '3', reste: '1', taux: '100' }),
    ).toEqual({ reste_a_faire: 1, taux: 100 });
    expect(
      corpsModifAssignation({ dernier: 'charge', charge: '6', reste: '4', taux: '50' }),
    ).toEqual({ charge_assignee: 6, taux: 50 });
  });

  it('RSW-3 : motif du reste calculé : MAN, charge depuis le taux, sinon null', () => {
    expect(motifResteCalcule('MAN', false)).toBe(MOTIF_RESTE_MAN);
    expect(motifResteCalcule('REGUL', true)).toBe(MOTIF_RESTE_TAUX);
    expect(motifResteCalcule('ASAP', false)).toBeNull();
    expect(MOTIF_RESTE_TAUX).toBe('Reste calculé depuis le taux à chaque calcul.');
    expect(MOTIF_RESTE_MAN).toBe('Reste calculé depuis le planning manuel à chaque calcul.');
  });
});

describe('Reste à faire : feuille de temps (D-324, point 4)', () => {
  it('RSW-4-r1 : `lignesModifiees` n’envoie jamais de reste (D-334 : la saisie ne porte plus de reste)', () => {
    const jours = ['2027-01-04'];
    const ligne: LigneFeuille = {
      assignation_id: 1,
      projet_id: 1,
      projet_code: 'P',
      activite_id: 1,
      activite_nom: 'A',
      wbs: '1',
      projet_nom: 'Projet',
      parents: [],
      planifie_semaine: 0,
      assignee: 5,
      reel_cumule: 0,
      reste: 5,
      modifiable: true,
      imputations: [],
    };
    const s = saisieInitiale([ligne], jours);
    expect(lignesModifiees([ligne], s)).toEqual([]);
    s[1]!.charges['2027-01-04'] = '1';
    const envoi = lignesModifiees([ligne], s);
    expect(envoi).toEqual([
      { assignation_id: 1, imputations: [{ jour: '2027-01-04', charge: 1 }] },
    ]);
    expect('reste' in envoi[0]!).toBe(false);
  });
});

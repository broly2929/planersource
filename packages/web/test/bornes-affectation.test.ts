import { describe, expect, it } from 'vitest';
import { candidatsAssignation, texteBornesAffectation } from '../src/bornesAffectation.js';

/**
 * Lot bornes-affectation (D-449), SPEC §4 « Absences et charge depuis le taux » point 15 (modifié par D-449) :
 * texte des bornes de l'affectation au projet dans le formulaire « Assigner une ressource ». Valeurs recopiées.
 */
const SUITE = " Rien n'est planifié ni imputé hors de ces dates.";

describe('bornes de l’affectation au projet (D-449)', () => {
  it('BAF-1 : du … au …, à partir du …, jusqu’au … ; aucun texte sans borne ni sans affectation', () => {
    expect(texteBornesAffectation({ date_debut: '2027-06-01', date_fin: '2027-12-31' })).toBe(
      `Affectation au projet : du 01/06/2027 au 31/12/2027.${SUITE}`,
    );
    expect(texteBornesAffectation({ date_debut: '2027-06-01', date_fin: null })).toBe(
      `Affectation au projet : à partir du 01/06/2027.${SUITE}`,
    );
    expect(texteBornesAffectation({ date_debut: null, date_fin: '2027-03-15' })).toBe(
      `Affectation au projet : jusqu'au 15/03/2027.${SUITE}`,
    );
    expect(texteBornesAffectation({ date_debut: null, date_fin: null })).toBeNull();
    expect(texteBornesAffectation(undefined)).toBeNull();
  });

  it('BAF-2 : candidats : déjà assignés et supprimés exclus, bornes de l’affectation portées', () => {
    const affectations = [
      { id: 1, ressource_id: 10, taux: 100, date_debut: '2027-06-01', date_fin: null },
      { id: 2, ressource_id: 11, taux: 100, date_debut: null, date_fin: null },
      { id: 3, ressource_id: 12, taux: 100, date_debut: null, date_fin: null },
      { id: 4, ressource_id: 13, taux: 100, date_debut: null, date_fin: '2027-03-15' },
    ];
    const annuaire = [{ id: 10 }, { id: 11 }, { id: 13 }];
    const c = candidatsAssignation(affectations, [11], annuaire, (id) => `R${id}`);
    expect(c).toEqual([
      { value: '10', label: 'R10', bornes: { date_debut: '2027-06-01', date_fin: null } },
      { value: '13', label: 'R13', bornes: { date_debut: null, date_fin: '2027-03-15' } },
    ]);
    // annuaire non chargé : personne n'est exclu à ce titre
    expect(candidatsAssignation(affectations, [], null, (id) => `R${id}`)).toHaveLength(4);
  });
});

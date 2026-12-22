import { describe, expect, it } from 'vitest';
import { AIDE_MON_EFFICACITE, lignesMonEfficacite } from '../src/efficacites.js';

/**
 * Lot efficacite-personne (D-451, SEC-156), SPEC §5.6 « Efficacité lue par la personne » point 3 : section
 * « Mon efficacité » de « Mes tâches ». Valeurs recopiées de la SPEC.
 */
describe('Mon efficacité (D-451, EFPW-n)', () => {
  it('EFPW-1 : lignes Du, Au, Valeur, triées par début ; aucune période : null ; aide du point 3', () => {
    const p = (id: number, debut: string, fin: string | null, valeur: number) => ({
      id,
      utilisateur_id: 1,
      debut,
      fin,
      valeur,
    });
    expect(
      lignesMonEfficacite([p(2, '2027-07-01', null, 1.25), p(1, '2027-01-01', '2027-06-30', 0.8)]),
    ).toEqual([
      { id: 1, du: '2027/01/01', au: '2027/06/30', valeur: '0,8' },
      { id: 2, du: '2027/07/01', au: '—', valeur: '1,25' },
    ]);
    expect(lignesMonEfficacite([])).toBeNull();
    expect(AIDE_MON_EFFICACITE).toBe(
      "Lue seulement par le mode « Charge d'équipe » : à 0,8, une journée occupée produit 0,8 j. 1 hors de ces périodes.",
    );
  });
});

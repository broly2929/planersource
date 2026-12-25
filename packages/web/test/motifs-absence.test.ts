import { describe, expect, it } from 'vitest';
import { libelleCase, libelleCaseNonModifiable, lettreAbsence } from '../src/absences/grille.js';
import type { AbsenceLue } from '../src/absences/logique.js';

// Lot motifs-absence (D-531), SPEC §4 « Absences » point 7 bis.
const masquee: AbsenceLue = {
  id: 1,
  ressource_id: 2,
  debut: '2027-01-14',
  fin: '2027-01-14',
  portion: 'journee',
};

describe('Case d’absence au motif masqué (D-531)', () => {
  it('MAB-3 : « • », nommée « Absence » ; motif lu : inchangé', () => {
    expect(lettreAbsence(masquee)).toBe('•');
    expect(libelleCase('Bob', masquee, '2027-01-14')).toBe('Bob, 2027/01/14, Absence, journée');
    expect(libelleCaseNonModifiable('Bob', masquee, '2027-01-14')).toBe(
      'Bob, 2027/01/14, Absence, journée, non modifiable',
    );
    const lue: AbsenceLue = { ...masquee, motif: 'conge' };
    expect(lettreAbsence(lue)).toBe('C');
    expect(libelleCase('Bob', lue, '2027-01-14')).toBe('Bob, 2027/01/14, Congé, journée');
  });
});

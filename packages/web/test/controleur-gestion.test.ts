// Lot controleur-2 (D-434) : CTGW-1 (docs/tests.md, section « Lot controleur-2 »). Règle recopiée de SPEC §2
// « Rôle contrôleur de gestion, écrans (controleur-2, D-434) », points 1 et 3 et cas CTGW-1 ; révisé par D-513 :
// montants de tous les projets pour le contrôleur.
import { describe, expect, it } from 'vitest';
import { joursAbsenceJournee, titreAbsence } from '../src/absences/logique';

type Droits = {
  litProjets: (role: string) => boolean;
  menuControleur: (role: string) => boolean;
  montantsProjet: (role: string, peutEcrire: boolean) => boolean;
};

const ROLES = [
  'administrateur',
  'chef_de_projet',
  'leader_metier',
  'ressource',
  'controleur_gestion',
  'inconnu',
];

describe('CTGW-1 droits d’écran du contrôleur de gestion', () => {
  it('CTGW-1-r1', async () => {
    const d = (await import('../src/droits')) as unknown as Droits;
    expect(ROLES.map((r) => d.menuControleur(r))).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
    ]);
    expect(ROLES.map((r) => d.litProjets(r))).toEqual([true, true, true, false, true, false]);
    // montantsProjet(role, peutEcrire)
    expect(ROLES.map((r) => d.montantsProjet(r, true))).toEqual([
      true,
      true,
      false,
      false,
      true,
      false,
    ]);
    expect(ROLES.map((r) => d.montantsProjet(r, false))).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
    ]);
  });
});

describe('absence sans motif (SPEC §2, D-513 point 8)', () => {
  it('CTGW-2 : jour grisé et titre « Absence » ; motif connu : « Absence (Congé) »', () => {
    const base = { id: 1, ressource_id: 2, debut: '2027-03-01', fin: '2027-03-01' };
    const jours = (absences: Parameters<typeof joursAbsenceJournee>[0]) =>
      joursAbsenceJournee(absences, '2027-03-01', '2027-03-31');
    expect([...jours([{ ...base, portion: 'journee' }])]).toEqual([['2027-03-01', null]]);
    expect([
      ...jours([
        { ...base, portion: 'matin' },
        { ...base, id: 3, portion: 'apres_midi' },
      ]),
    ]).toEqual([['2027-03-01', null]]);
    expect(titreAbsence(null)).toBe('Absence');
    expect(titreAbsence('conge')).toBe('Absence (Congé)');
  });
});

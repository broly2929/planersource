// Lot controleur-2 (D-434) : CTGW-1 (docs/tests.md, section « Lot controleur-2 »). Règle recopiée de SPEC §2
// « Rôle contrôleur de gestion, écrans (controleur-2, D-434) », points 1 et 3 et cas CTGW-1.
import { describe, expect, it } from 'vitest';

type Droits = {
  litProjets: (role: string) => boolean;
  menuControleur: (role: string) => boolean;
  montantsProjet: (role: string, peutEcrire: boolean, totaux: boolean) => boolean;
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
  it('CTGW-1', async () => {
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
    // montantsProjet(role, peutEcrire, totaux présent)
    expect(ROLES.map((r) => d.montantsProjet(r, true, true))).toEqual([
      true,
      true,
      false,
      false,
      true,
      false,
    ]);
    expect(ROLES.map((r) => d.montantsProjet(r, false, true))).toEqual([
      false,
      false,
      false,
      false,
      true,
      false,
    ]);
    expect(ROLES.map((r) => d.montantsProjet(r, true, false))).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ]);
  });
});

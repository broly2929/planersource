import { describe, expect, it } from 'vitest';
import type { EntreeAnnuaire } from '../src/annuaire.js';
import { optionsChefProjet } from '../src/projets/chef.js';

/*
 * Lot correctif-suppression (D-327 (2c)), SPEC §11.1 : liste du champ « Chef de projet » du dialogue
 * « Modifier <projet> ». Projet ordinaire : administrateurs, chefs de projet et leaders actifs, plus le chef actuel ;
 * modèle : administrateurs actifs, plus le chef actuel.
 */
const entree = (
  id: number,
  nom: string,
  role: EntreeAnnuaire['role'],
  actif = true,
): EntreeAnnuaire => ({ id, nom, role, est_ressource: false, actif });

const annuaire: EntreeAnnuaire[] = [
  entree(1, 'Admin A', 'administrateur'),
  entree(2, 'Admin B', 'administrateur'),
  entree(3, 'Admin inactif', 'administrateur', false),
  entree(4, 'Chef C', 'chef_de_projet'),
  entree(5, 'Leader L', 'leader_metier'),
  entree(6, 'Alice', 'ressource'),
];
const noms = (o: { label: string }[]) => o.map((x) => x.label);

describe('SUW-4 : choix du chef (D-327 (2c))', () => {
  it('projet ordinaire : administrateurs, chefs et leaders actifs, plus le chef actuel', () => {
    expect(noms(optionsChefProjet(annuaire, { chef_id: 4, est_modele: false }))).toEqual([
      'Admin A',
      'Admin B',
      'Chef C',
      'Leader L',
    ]);
    expect(noms(optionsChefProjet(annuaire, { chef_id: 3, est_modele: false }))).toEqual([
      'Admin A',
      'Admin B',
      'Admin inactif',
      'Chef C',
      'Leader L',
    ]);
  });

  it('modèle : administrateurs actifs, plus le chef actuel', () => {
    expect(noms(optionsChefProjet(annuaire, { chef_id: 1, est_modele: true }))).toEqual([
      'Admin A',
      'Admin B',
    ]);
    expect(noms(optionsChefProjet(annuaire, { chef_id: 3, est_modele: true }))).toEqual([
      'Admin A',
      'Admin B',
      'Admin inactif',
    ]);
    expect(optionsChefProjet(annuaire, { chef_id: 1, est_modele: true })[0]).toEqual({
      value: '1',
      label: 'Admin A',
    });
  });
});

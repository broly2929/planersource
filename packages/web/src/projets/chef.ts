import { aDroitsDeChef } from '../api';
import type { EntreeAnnuaire } from '../annuaire';

/**
 * Choix du champ « Chef de projet » du dialogue « Modifier <projet> » (D-327 (2c), SPEC §11.1). Projet ordinaire :
 * administrateurs, chefs de projet et leaders métiers actifs (D-028, D-265) ; modèle : administrateurs actifs. Le chef
 * actuel reste toujours proposé.
 */
export function optionsChefProjet(
  annuaire: EntreeAnnuaire[],
  projet: { chef_id: number; est_modele: boolean },
): { value: string; label: string }[] {
  return annuaire
    .filter(
      (u) =>
        u.id === projet.chef_id ||
        (u.actif && (u.role === 'administrateur' || (!projet.est_modele && aDroitsDeChef(u.role)))),
    )
    .map((u) => ({ value: String(u.id), label: u.nom }));
}

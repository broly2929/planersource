// Lot mes-taches (D-314) : localisateurs de l'écran « Mes tâches » groupé par projet.
import type { Page } from '@playwright/test';
import { tableauMesTaches } from './lot6b-helpers.js';

/** Bouton d'en-tête d'un groupe, de nom « <nom du projet> (<n>) ». */
export const enteteGroupe = (page: Page, nom: string) =>
  tableauMesTaches(page).getByRole('button', { name: nom, exact: true });

/** Lignes de tâche visibles (lignes qui ont des cellules de données ; les en-têtes de groupe n'en ont pas). */
export const lignesTaches = (page: Page) =>
  tableauMesTaches(page)
    .getByRole('row')
    .filter({ has: page.locator('td') });

/** Lignes du groupe désigné par l'`aria-controls` de son en-tête. */
export async function lignesDuGroupe(page: Page, nom: string) {
  const id = await enteteGroupe(page, nom).getAttribute('aria-controls');
  if (!id) throw new Error(`en-tête « ${nom} » sans aria-controls`);
  return page.locator(`[id="${id}"]`).locator('tr');
}

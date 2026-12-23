// Accueil replié au chargement (D-502, qui remplace D-218 (4), (9)) : les e2e qui supposent l'Accueil déplié
// partent de l'état obtenu par « Tout déplier ».
import { expect, type Page } from '@playwright/test';

const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });

/** Attend l'Accueil replié de son chargement (au moins un projet dépliable affiché). */
export async function accueilReplie(page: Page): Promise<void> {
  await expect(bouton(page, 'Tout déplier')).toBeVisible();
  await expect(page.getByRole('button', { name: /^Replier / })).toHaveCount(0);
}

/** Déplie tout l'Accueil et attend l'état déplié ; sans effet s'il l'est déjà. */
export async function deplierTout(page: Page): Promise<void> {
  const deplier = bouton(page, 'Tout déplier');
  const replier = bouton(page, 'Tout replier');
  await expect(deplier.or(replier)).toBeVisible();
  if (await deplier.isVisible()) await deplier.click();
  await expect(replier).toBeVisible();
  await expect(page.getByText('Chargement du contenu…')).toHaveCount(0);
}

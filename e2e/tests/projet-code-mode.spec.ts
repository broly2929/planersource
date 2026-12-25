// Lot projet-code-mode (D-524) : code facultatif à la création d'un projet, mode d'affichage suivi d'un poste à l'autre.
// E2E-1202 (SPEC §11.1 bis), E2E-1203 (SPEC §8 « Paramètres » point 7).
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(remettreAdminSeul6b);
test.afterEach(remettreAdminSeul6b);

test('E2E-1202 : projet créé sans code : code tiré du nom, lu dans la liste', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/projets');
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const d = page.getByRole('dialog', { name: 'Nouveau projet' });
  await expect(d.getByText('Facultatif : sans code, il est tiré du nom.')).toBeVisible();
  await d.getByLabel('Nom').fill('Étude 1202');
  await d.getByRole('button', { name: 'Créer' }).click();
  await expect(d).toBeHidden();
  await expect(page.getByRole('cell', { name: 'ETUDE-1202', exact: true })).toBeVisible();
});

test('E2E-1203 : mode sombre choisi sur un poste, appliqué à la connexion d’un autre navigateur', async ({
  page,
  browser,
  baseURL,
}) => {
  const html = (p: Page) => p.locator('html');
  const choisir = async (p: Page, nom: string) => {
    await p.getByRole('button', { name: 'Préférences', exact: true }).click();
    const enregistre = p.waitForResponse('**/api/auth/mode');
    await p
      .getByRole('group', { name: 'Mode d’affichage' })
      .getByRole('button', { name: nom, exact: true })
      .click();
    expect((await enregistre).status()).toBe(204);
  };
  await loginAsAdmin(page);
  await choisir(page, 'Sombre');
  await expect(html(page)).toHaveAttribute('data-mode', 'sombre');

  const autre = await browser.newContext(baseURL ? { baseURL } : {});
  const poste = await autre.newPage();
  await poste.goto('/connexion');
  await expect(html(poste)).toHaveAttribute('data-mode', 'clair');
  await loginAsAdmin(poste);
  await expect(html(poste)).toHaveAttribute('data-mode', 'sombre');
  await choisir(poste, 'Clair (couleurs PlanerSource)');
  await autre.close();

  await page.reload();
  await expect(html(page)).toHaveAttribute('data-choix', 'origine');
});

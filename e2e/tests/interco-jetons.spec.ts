// Lot interco-1 (D-533 ; SPEC §14 points 1, 2 et 7) : E2E-1210. Base « administrateur seul » avant et après le test ;
// horloge réelle : l'expiration est contrôlée par le serveur.
import { expect, request as requetes, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { nav } from './lot6b-helpers.js';
import { remettreInterco } from './interco-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreInterco();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreInterco);

test('E2E-1210 : Paramètres : accès créé, jeton montré une fois et utilisable, puis révoqué', async ({
  page,
  request,
  baseURL,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef Ico', 'chef@ico.test', 'chef_de_projet');
  await api.projet('ICA', 'Projet donné', chef.id);
  await api.projet('ICB', 'Projet gardé', chef.id);

  await loginAsAdmin(page);
  await nav(page).getByRole('link', { name: 'Paramètres', exact: true }).click();
  const partie = page.getByRole('region', { name: 'Accès donnés', exact: true });
  await expect(partie.getByText('Aucun accès donné.')).toBeVisible();
  await partie.getByRole('button', { name: 'Nouvel accès', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Nouvel accès', exact: true });
  await expect(d.getByRole('button', { name: 'Créer', exact: true })).toBeDisabled();
  await d.getByLabel('Nom', { exact: true }).fill('Site de Nantes');
  await d.getByLabel('ICA — Projet donné', { exact: true }).check();
  await d.getByRole('button', { name: 'Créer', exact: true }).click();

  const montre = page.getByRole('dialog', { name: 'Jeton de Site de Nantes', exact: true });
  const jeton = await montre.getByLabel('Jeton', { exact: true }).inputValue();
  expect(jeton).toMatch(/^psi_[A-Za-z0-9_-]{43}$/);
  await montre.getByRole('button', { name: 'Fermer', exact: true }).click();
  await expect(page.getByText(jeton)).toHaveCount(0);
  const ligne = partie.getByRole('row', { name: /Site de Nantes/ });
  await expect(ligne).toContainText('ICA');
  await expect(ligne).toContainText('Jamais');

  // l'autre instance : aucune session, le jeton seul
  const autre = await requetes.newContext({ baseURL: baseURL! });
  const lire = () =>
    autre.get('/api/v1/planning', { headers: { authorization: `Bearer ${jeton}` } });
  const lu = await lire();
  expect(lu.status(), await lu.text()).toBe(200);
  const { projets } = (await lu.json()) as { projets: { code: string }[] };
  expect(projets.map((p) => p.code)).toEqual(['ICA']);

  await ligne.getByRole('button', { name: 'Révoquer Site de Nantes', exact: true }).click();
  await page
    .getByRole('alertdialog', { name: 'Révoquer Site de Nantes ?' })
    .getByRole('button', { name: 'Révoquer', exact: true })
    .click();
  await expect(partie.getByText('Aucun accès donné.')).toBeVisible();
  expect((await lire()).status()).toBe(401);
  await autre.dispose();
});

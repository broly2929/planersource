// Lot interco-2 (D-534 ; SPEC §14 points 3, 4 et 7) : E2E-1211. Aucune instance réelle : une adresse de la boucle
// locale est refusée par la règle, ce qui donne un échec de lecture sans sortir de la machine.
import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { nav } from './lot6b-helpers.js';
import { enBase, remettreInterco } from './interco-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreInterco();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreInterco);

test('E2E-1211 : Paramètres : instance déclarée, échec de lecture montré, dernière copie datée, modifiée, supprimée', async ({
  page,
}) => {
  const jeton = `psi_${'D'.repeat(43)}`;
  await loginAsAdmin(page);
  await nav(page).getByRole('link', { name: 'Paramètres', exact: true }).click();
  const partie = page.getByRole('region', { name: 'Instances lues', exact: true });
  await expect(partie.getByText('Aucune instance lue.')).toBeVisible();
  await partie.getByRole('button', { name: 'Nouvelle instance', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Nouvelle instance', exact: true });
  await d.getByLabel('Nom', { exact: true }).fill('Site de Lyon');
  await d.getByLabel('Adresse', { exact: true }).fill('http://planer.test');
  await d.getByLabel('Jeton', { exact: true }).fill(jeton);
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d.getByRole('alert')).toContainText('commence par https://');
  await d.getByLabel('Adresse', { exact: true }).fill('https://127.0.0.1:9');
  await d.getByRole('button', { name: 'Tester la connexion', exact: true }).click();
  await expect(d.getByRole('alert').filter({ hasText: 'Adresse refusée' })).toBeVisible();
  expect(await enBase('SELECT 1 FROM instance_distante')).toEqual([]);
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);

  const ligne = partie.getByRole('row', { name: /Site de Lyon/ });
  await expect(ligne).toContainText('Jamais lue');
  await expect(ligne).toContainText('Adresse refusée');
  // une copie déjà lue reste, datée, après un nouvel échec
  await enBase(
    `UPDATE instance_distante SET lue_le = '2027-01-14T12:00:00Z', copie = '{"version":1,"instance":null,"lu_le":"x","projets":[]}'`,
  );
  await ligne.getByRole('button', { name: 'Actualiser Site de Lyon', exact: true }).click();
  await expect(ligne).toContainText('Données du 2027/01/14 à');
  await expect(ligne).toContainText('Adresse refusée');

  await ligne.getByRole('button', { name: 'Modifier Site de Lyon', exact: true }).click();
  const m = page.getByRole('dialog', { name: 'Modifier Site de Lyon', exact: true });
  await expect(m.getByLabel('Jeton', { exact: true })).toHaveValue('');
  await m.getByLabel('Nom', { exact: true }).fill('Site de Brest');
  await m.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(m).toHaveCount(0);
  await partie.getByRole('button', { name: 'Supprimer Site de Brest', exact: true }).click();
  await page
    .getByRole('alertdialog', { name: 'Supprimer Site de Brest ?' })
    .getByRole('button', { name: 'Supprimer', exact: true })
    .click();
  await expect(partie.getByText('Aucune instance lue.')).toBeVisible();
  expect(await enBase('SELECT 1 FROM instance_distante')).toEqual([]);
});

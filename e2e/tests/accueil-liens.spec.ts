// Lot accueil-liens (D-430, SPEC « Accueil : planning d'une ressource (lot 6e, D-157) » point 13) : E2E-1047.
// Base « administrateur seul » avant et après chaque test.
import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

test('E2E-1047 : planning d’une ressource : pas de colonne Projet, nom de l’activité en lien, dialogue ouvert, marge de 8 px', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const alice = await api.utilisateur('Alice 1047', 'alice-1047@liens.test', 'ressource', true);
  const chef = await api.utilisateur('Chef 1047', 'chef-1047@liens.test', 'chef_de_projet');
  const p = await api.projet('L1047', 'Projet 1047', chef.id);
  await api.affectation(p.id, alice.id);
  const a = await activiteAvec(request, p.id, 'Analyse');
  await api.assignation(a.id, alice.id, 2);
  await calculer(request, [p.id]);

  await loginAsAdmin(page);
  await page.goto(`/?ressource=${alice.id}`);
  const tableau = page.getByRole('region', {
    name: 'Tableau du planning de la ressource',
    exact: true,
  });
  const entetes = tableau.getByRole('columnheader');
  await expect(entetes.first()).toHaveText('Activité');
  await expect(tableau.getByRole('columnheader', { name: 'Projet', exact: true })).toHaveCount(0);
  // Aucun lien vers la fiche du projet dans le tableau.
  await expect(tableau.locator(`a[href="/projets/${p.id}"]`)).toHaveCount(0);

  const lien = tableau.getByRole('link', { name: '1 Analyse', exact: true });
  await expect(lien).toHaveAttribute('href', `/projets/${p.id}?onglet=gantt&activite=${a.id}`);
  const marge = await lien.evaluate((el) =>
    parseFloat(getComputedStyle(el.closest('td')!).paddingLeft),
  );
  expect(marge).toBeGreaterThanOrEqual(8);

  await lien.click();
  await expect(page.getByRole('dialog', { name: 'Modifier l’activité' })).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/projets/${p.id}\\?onglet=gantt$`));
});

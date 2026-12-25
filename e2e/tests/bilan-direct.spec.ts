// Lot bilan-direct (D-522 ; SPEC §12.7 point 56) : E2E-1200. Un bilan enregistré à l'écran, comparé à la situation en
// direct après une charge ajoutée. Base « administrateur seul » avant et après.
import { readFile } from 'node:fs/promises';
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const comparaison = (page: Page) => page.getByRole('table', { name: 'Comparaison' });
const ligne = (page: Page, nom: string) =>
  comparaison(page)
    .locator('tbody tr')
    .filter({ has: page.getByRole('rowheader', { name: nom }) });

test('E2E-1200 : bilan enregistré, charge ajoutée, « Comparer à la situation en direct » : écarts, lignes modifiées, rechargement, export', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 1200', 'chef-1200@bd.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice 1200', 'alice-1200@bd.test', 'ressource', true);
  const p = await api.projet('BD-1200', 'Projet 1200', chef.id);
  await api.affectation(p.id, alice.id);
  const etude = await activiteAvec(request, p.id, 'Étude 1200');
  await api.assignation(etude.id, alice.id, 2);
  const essais = await activiteAvec(request, p.id, 'Essais 1200');
  const a = await api.assignation(essais.id, alice.id, 3);
  await calculer(request, [p.id]);

  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=arretes');
  await page.getByRole('button', { name: 'Enregistrer un bilan' }).click();
  await page.getByRole('dialog').getByLabel('Nom').fill('Bilan 1200');
  await page.getByRole('dialog').getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Bilan' })).toBeVisible();

  const comparer = page.getByRole('checkbox', { name: 'Comparer à la situation en direct' });
  await comparer.check();
  await expect(page).toHaveURL(/&comparer=oui$/);
  await expect(page.getByRole('table', { name: 'Bilan' })).toHaveCount(0);
  await expect(page.getByLabel('Regroupement')).toHaveCount(0);
  await expect(ligne(page, 'Total').locator('td')).toHaveText([
    '0',
    '0',
    '0',
    '5',
    '5',
    '0',
    '5',
    '5',
    '0',
  ]);
  const modifiees = page.getByRole('checkbox', { name: 'Lignes modifiées seulement' });
  await modifiees.check();
  await expect(page.getByText("Rien n'a changé depuis ce bilan.")).toBeVisible();

  const r = await request.patch(`/api/assignations/${a.id}`, { data: { reste_a_faire: 7 } });
  expect(r.ok(), await r.text()).toBeTruthy();
  await calculer(request, [p.id]);
  await page.reload();
  await expect(comparer).toBeChecked();
  await expect(ligne(page, 'Total').locator('td')).toHaveText([
    '0',
    '0',
    '0',
    '5',
    '9',
    '+4',
    '5',
    '9',
    '+4, en hausse',
  ]);
  await modifiees.check();
  await page.getByRole('button', { name: 'Tout déplier' }).click();
  await expect(ligne(page, 'Essais 1200')).toHaveCount(1);
  await expect(ligne(page, 'Étude 1200')).toHaveCount(0);
  await expect(ligne(page, 'Alice 1200')).toHaveCount(1);
  await modifiees.uncheck();
  await expect(ligne(page, 'Étude 1200')).toHaveCount(1);

  const attente = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Exporter CSV' }).click();
  const fichier = await attente;
  expect(fichier.suggestedFilename()).toMatch(/^comparaison-\d{4}-\d{2}-\d{2}-\d+\.csv$/);
  expect(await readFile(await fichier.path(), 'utf8')).toContain(
    'BD-1200 · Projet 1200;2 Essais 1200;Alice 1200;0;0;0;3;7;4;3;7;4;',
  );

  await comparer.uncheck();
  await expect(page.getByRole('table', { name: 'Bilan' })).toBeVisible();
  await expect(page).not.toHaveURL(/comparer/);
});

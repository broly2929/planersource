// Lot reste-close (D-532 ; SPEC §6 « Reste à faire par assignation » point 6) : E2E-1209. Base « administrateur
// seul » avant et après chaque test ; horloge du navigateur figée au 14/01/2026.
import { expect, test } from '@playwright/test';
import { connecterAvec } from './lot1-helpers.js';
import { activiteAvec, monde3b } from './lot3b-helpers.js';
import { H14 } from './lot4b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.clock.setFixedTime(H14);
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

test('E2E-1209 : activité close : reste augmenté refusé avec la raison, dialogue ouvert, base inchangée', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1209', ['Alice']);
  const a = await activiteAvec(request, m.projet.id, 'Tâche A');
  await m.api.assignation(a.id, m.gens.Alice!.id, 5);
  const close = await request.patch(`/api/activites/${a.id}`, { data: { close: true } });
  expect(close.status(), await close.text()).toBe(200);

  await connecterAvec(page, m.emailChef);
  await page.goto(`/projets/${m.projet.id}`);
  await page.getByRole('tab', { name: 'Planning', exact: true }).click();
  await page.getByRole('button', { name: 'Modifier Tâche A', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  await d
    .getByRole('button', { name: "Modifier l'assignation de Alice E2E1209 à Tâche A", exact: true })
    .click();
  const modif = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  await modif.getByLabel('Reste à faire (j)').fill('6');
  await modif.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(
    modif.getByText('L’activité est close : rouvrez-la pour lui donner du reste à faire.'),
  ).toBeVisible();
  const lues = await request.get(`/api/projets/${m.projet.id}/assignations`);
  expect(await lues.json()).toMatchObject([{ charge_assignee: 5, reste_a_faire: 5 }]);
});

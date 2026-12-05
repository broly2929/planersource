// Lot fuseau (D-375, D-374 (9)) : E2E-960 à E2E-961. Navigateur à Europe/Paris, horloge à 23:30 UTC le
// 2027-01-05 (= 00:30 le 06/01 à Paris) : le trait « aujourd'hui » du Gantt et la date du dialogue de calcul sont
// ceux de Paris (2027-01-06), pas ceux d'UTC (2027-01-05). Base « administrateur seul » avant et après.
import { expect, test } from '@playwright/test';
import { connecterAvec } from './lot1-helpers.js';
import { activiteAvec, calculer, monde3b } from './lot3b-helpers.js';
import { ouvrirDialogueCalcul } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.use({ timezoneId: 'Europe/Paris' });
test.beforeEach(remettreAdminSeul6b);
test.afterEach(remettreAdminSeul6b);

const MINUIT_PARIS = '2027-01-05T23:30:00Z';

test('E2E-960 : à 0 h 30 heure de Paris, trait « aujourd’hui » du Gantt du projet à la date de Paris', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E960', ['Alice']);
  const a = await activiteAvec(request, m.projet.id, 'A');
  await m.api.assignation(a.id, m.gens.Alice!.id, 3);
  await calculer(request, [m.projet.id]);
  await connecterAvec(page, m.emailChef);
  await page.clock.setFixedTime(MINUIT_PARIS);
  await page.goto(`/projets/${m.projet.id}?onglet=gantt`);
  await expect(page.locator(`svg [data-element-id="${a.id}"]`)).toBeVisible();
  await expect(page.locator('svg [data-aujourdhui="2027-01-06"]')).toHaveCount(1);
  await expect(page.locator('svg [data-aujourdhui="2027-01-05"]')).toHaveCount(0);
});

test('E2E-961 : à 0 h 30 heure de Paris, « Date de début du calcul » préremplie à la date de Paris', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E961', ['Alice']);
  await activiteAvec(request, m.projet.id, 'A');
  await connecterAvec(page, m.emailChef);
  await page.clock.setFixedTime(MINUIT_PARIS);
  await page.goto(`/projets/${m.projet.id}?onglet=gantt`);
  const dialogue = await ouvrirDialogueCalcul(page);
  await expect(dialogue.getByLabel('Date de début du calcul')).toHaveValue('2027-01-06');
});

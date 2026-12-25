// Voie rapide D-350 (SPEC §12.7 points 6 et 13) : E2E-924. Noms et ordre des onglets du Pilotage, libellé du bouton
// « Enregistrer un bilan ». Base « administrateur seul » avant et après chaque test.
import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

test('E2E-924-r2 : onglets du Pilotage dans l’ordre « Plan de charge », « Bilan à date », « Analyse des écarts », « Sur mesure » (leader métier : sans « Bilan à date »), bouton « Enregistrer un bilan »', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Leader 924', 'leader-924@onglets.test', LEADER);

  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=charge&debut=2027-01');
  await expect(page.getByRole('tab')).toHaveText([
    'Plan de charge',
    'Bilan à date',
    'Analyse des écarts',
    'Occupation',
    'Sur mesure',
  ]);
  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  await expect(page).toHaveURL(/onglet=arretes/);
  await expect(
    page.getByRole('button', { name: 'Enregistrer un bilan', exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Analyse des écarts', exact: true }).click();
  await expect(page).toHaveURL(/onglet=ecarts/);

  await page.context().clearCookies();
  await connecterAvec(page, 'leader-924@onglets.test');
  await page.goto('/pilotage?onglet=charge&debut=2027-01');
  await expect(page.getByRole('tab')).toHaveText([
    'Plan de charge',
    'Analyse des écarts',
    'Occupation',
    'Sur mesure',
  ]);
});

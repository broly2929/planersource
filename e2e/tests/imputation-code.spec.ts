// Lot imputation-code (D-526) : E2E-1205. SPEC §12.2 point 9 : le code posé à l'écran sur une activité se lit dans la
// feuille de temps de la ressource.
import { expect, test } from '@playwright/test';
import { connecterAvec } from './lot1-helpers.js';
import {
  adresseFeuille,
  EMAIL_ALICE,
  EMAIL_CHEF_P,
  H14,
  ligneFeuille,
  monde4b,
  remettreAdminSeul4b,
  S,
} from './lot4b-helpers.js';

test.beforeEach(remettreAdminSeul4b);
test.afterEach(remettreAdminSeul4b);

test('E2E-1205 : code d’imputation posé sur une activité, lu dans la feuille de temps', async ({
  page,
  request,
}) => {
  const m = await monde4b(request);
  await connecterAvec(page, EMAIL_CHEF_P);
  await page.goto(`/projets/${m.p.id}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Modifier Tâche A', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await d.getByLabel("Code d'imputation", { exact: true }).fill('OTP-B');
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);

  await page.clock.setFixedTime(H14);
  await connecterAvec(page, EMAIL_ALICE);
  await page.goto(adresseFeuille(S));
  await expect(ligneFeuille(page, m.sa.id)).toContainText('1 Tâche A');
  await expect(
    ligneFeuille(page, m.sa.id).getByText("Code d'imputation : OTP-B", { exact: true }),
  ).toBeVisible();
  await expect(ligneFeuille(page, m.sb.id)).toContainText('1 Tâche B');
  await expect(ligneFeuille(page, m.sb.id)).not.toContainText("Code d'imputation");
});

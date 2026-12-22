// Lot efficacite-personne (D-451, SEC-156) : section « Mon efficacité » de « Mes tâches ». E2E-1069.
// Valeurs recopiées de SPEC §5.6 « Efficacité lue par la personne (efficacite-personne, D-451) » point 3. Base
// « administrateur seul » avant et après ; utilisateurs et efficacité préparés par l'API (la saisie à l'écran est
// couverte par E2E-1062-r2), la lecture faite à l'écran.
import { expect, test } from '@playwright/test';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const AIDE =
  "Lue seulement par le mode « Charge d'équipe » : à 0,8, une journée occupée produit 0,8 j. 1 hors de ces périodes.";

test('E2E-1069-r1 : « Mes tâches » d’Alice : région « Ma montée en compétence », 2027/01/01, —, 0,8 ; Bob sans efficacité : pas de région', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const alice = await api.utilisateur(
    'Alice E2E1069',
    'alice-e2e1069@example.test',
    'ressource',
    true,
  );
  await api.utilisateur('Bob E2E1069', 'bob-e2e1069@example.test', 'ressource', true);
  const r = await request.post(`/api/utilisateurs/${alice.id}/efficacites`, {
    data: { debut: '2027-01-01', valeur: 0.8 },
  });
  expect(r.status(), await r.text()).toBe(201);
  await connecterAvec(page, 'alice-e2e1069@example.test');
  await page.goto('/mes-taches');
  const region = page.getByRole('region', { name: 'Ma montée en compétence' });
  await expect(
    region.getByRole('heading', { name: 'Ma montée en compétence', level: 2 }),
  ).toBeVisible();
  await expect(region.getByText(AIDE)).toBeVisible();
  const cellules = region
    .getByRole('table', { name: 'Ma montée en compétence' })
    .locator('tbody tr td');
  await expect(cellules).toHaveText(['2027/01/01', '—', '0,8']);
  await page.context().clearCookies();
  await connecterAvec(page, 'bob-e2e1069@example.test');
  await page.goto('/mes-taches');
  await expect(page.getByRole('heading', { name: 'Mes tâches', level: 1 })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Ma montée en compétence' })).toHaveCount(0);
});

// Lot motifs-absence (D-531 ; SPEC §4 « Absences » point 7 bis) : E2E-1208. Base « administrateur seul » avant et
// après chaque test ; horloge du navigateur figée au vendredi 15/01/2027. Valeurs recopiées de la SPEC.
import { expect, test } from '@playwright/test';
import { nav, remettreAdminSeul6b } from './lot6b-helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime('2027-01-15T10:00:00');
});
test.afterEach(remettreAdminSeul6b);

test('E2E-1208 : chef, absence au motif masqué : case neutre, légende, portion modifiée sans toucher au motif', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef Mot', 'chef@mot.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice Mot', 'alice@mot.test', 'ressource', true);
  const p = await api.projet('MOT', 'Projet motif', chef.id);
  await api.affectation(p.id, alice.id);
  const r = await request.post('/api/absences', {
    data: {
      ressource_id: alice.id,
      debut: '2027-01-14',
      fin: '2027-01-14',
      portion: 'journee',
      motif: 'formation',
    },
  });
  expect(r.status(), await r.text()).toBe(201);

  await connecterAvec(page, 'chef@mot.test');
  await nav(page).getByRole('link', { name: 'Imputations', exact: true }).click();
  await page.getByRole('tab', { name: 'Absences', exact: true }).click();
  const grille = page.getByRole('table', { name: 'Absences de janvier 2027', exact: true });
  const caseAlice = grille.getByRole('button', {
    name: 'Alice Mot, 2027/01/14, Absence, journée',
    exact: true,
  });
  await expect(caseAlice).toHaveText('•');
  await expect(page.getByRole('list', { name: 'Légende', exact: true })).toContainText(
    'Absence, motif masqué',
  );

  await caseAlice.click();
  const d = page.getByRole('dialog', { name: "Modifier l'absence", exact: true });
  await expect(d.getByLabel('Motif').locator('option:checked')).toHaveText('Inchangé (masqué)');
  await expect(d.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
  await d.getByLabel('Portion').selectOption({ label: 'Matin' });
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(
    grille.getByRole('button', { name: 'Alice Mot, 2027/01/14, Absence, matin', exact: true }),
  ).toBeVisible();

  // relu par l'administrateur (session de l'API) : le motif n'a pas changé
  const lues = await request.get('/api/absences?du=2027-01-01&au=2027-01-31');
  expect(await lues.json()).toMatchObject([{ portion: 'matin', motif: 'formation' }]);
});

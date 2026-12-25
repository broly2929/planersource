// Lot corrections-1 (D-283 ; SPEC §4, « Absences et charge depuis le taux », point 26, marque « modifié par D-283 ») :
// E2E-737. Base « administrateur seul » avant et après chaque test. Données préparées par l'API ; tout est lu à
// l'écran. Horloge du navigateur figée au vendredi 15/01/2027. Valeurs attendues recopiées de la SPEC.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { remettreAdminSeul6b, nav } from './lot6b-helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';

const J15 = '2027-01-15T10:00:00';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J15);
});
test.afterEach(remettreAdminSeul6b);

const grille = (page: Page) =>
  page.getByRole('table', { name: 'Absences de janvier 2027', exact: true });
const ligne = (page: Page, nom: string): Locator =>
  grille(page)
    .locator('tbody tr')
    .filter({ has: page.getByRole('rowheader', { name: nom }) });

async function absenceApi(request: APIRequestContext, corps: Record<string, unknown>) {
  const r = await request.post('/api/absences', { data: corps });
  expect(r.status(), await r.text()).toBe(201);
}

test('E2E-737-r1 : chef, case d’absence non modifiable (ressource hors de sa portée) lue par le rôle img avec « non modifiable », non activable ; case modifiable inchangée', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef Nom', 'chef@nom.test', 'chef_de_projet');
  const hors = await api.utilisateur('Chef Hors', 'hors@nom.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice Nom', 'alice@nom.test', 'ressource', true);
  const bob = await api.utilisateur('Bob Nom', 'bob@nom.test', 'ressource', true);
  const p = await api.projet('PNM', 'Projet nom', chef.id);
  const q = await api.projet('QNM', 'Projet Q nom', hors.id);
  await api.affectation(p.id, alice.id);
  await api.affectation(q.id, bob.id);
  for (const r of [alice, bob]) {
    await absenceApi(request, {
      ressource_id: r.id,
      debut: '2027-01-14',
      fin: '2027-01-14',
      portion: 'journee',
      motif: 'conge',
    });
  }
  await connecterAvec(page, 'chef@nom.test');
  await nav(page).getByRole('link', { name: 'Imputations', exact: true }).click();
  await page.getByRole('tab', { name: 'Absences', exact: true }).click();
  await expect(grille(page)).toBeVisible();

  const nomBob = 'Bob Nom, 2027/01/14, Absence, journée, non modifiable';
  const caseBob = ligne(page, 'Bob Nom').getByRole('img', { name: nomBob, exact: true });
  await expect(caseBob).toBeVisible();
  await expect(caseBob).toHaveText('•');
  await expect(caseBob).toHaveAttribute('title', nomBob);
  await expect(ligne(page, 'Bob Nom').getByRole('button')).toHaveCount(0);

  const nomAlice = 'Alice Nom, 2027/01/14, Absence, journée';
  await expect(
    ligne(page, 'Alice Nom').getByRole('button', { name: nomAlice, exact: true }),
  ).toBeVisible();
  await expect(ligne(page, 'Alice Nom').getByRole('img', { name: /non modifiable/ })).toHaveCount(
    0,
  );
});

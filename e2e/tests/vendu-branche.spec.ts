// Lot vendu-branche (D-523) : détailler une activité qui porte une charge vendue, à l'écran. E2E-1201 (SPEC §3 « Vente
// d'une activité détaillée » points 2 et 4). Utilisateurs, projet et affectation préparés par l'API.
import { expect, test, type Page } from '@playwright/test';
import { connecterAvec } from './lot1-helpers.js';
import { activiteAvec, monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.clock.setFixedTime('2027-01-04T10:00:00');
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });

async function ouvrirCharge(page: Page, activite: string) {
  await bouton(page, `Modifier ${activite}`).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  return d;
}

test('E2E-1201 : activité vendue puis détaillée : vente gardée, marge de toute la branche ; champ absent quand le vendu vient des sous-activités', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1201', ['Alice']);
  await activiteAvec(request, m.projet.id, 'Lot client');
  const groupe = await activiteAvec(request, m.projet.id, 'Groupe');
  await activiteAvec(request, m.projet.id, 'Vendue seule', {
    parent_id: groupe.id,
    charge_vendue: 3,
  });
  await connecterAvec(page, m.emailChef);
  await page.goto(`/projets/${m.projet.id}`);
  await page.getByRole('tab', { name: 'Planning' }).click();

  // vente saisie, puis détail ajouté sous l'activité vendue
  let d = await ouvrirCharge(page, 'Lot client');
  await d.getByLabel('Charge vendue (j)').fill('10');
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toBeHidden();
  await bouton(page, 'Ajouter une sous-activité à Lot client').click();
  const sous = page.getByRole('dialog', { name: 'Nouvelle sous-activité' });
  await expect(sous.getByLabel('Activité parente', { exact: true })).toBeVisible();
  await sous.getByLabel('Nom').fill('Étude');
  await sous.getByRole('button', { name: 'Créer' }).click();
  await expect(sous).toBeHidden();
  await bouton(page, 'Assigner une ressource à Étude').click();
  const a = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await a.getByLabel('Ressource').selectOption({ label: 'Alice E2E1201' });
  await a.getByLabel('Charge assignée (j)').fill('4');
  await a.getByRole('button', { name: 'Assigner' }).click();
  await expect(a).toBeHidden();

  // la vente reste modifiable sur l'activité détaillée, la marge compte la branche
  d = await ouvrirCharge(page, 'Lot client');
  await expect(d.getByLabel('Charge vendue (j)')).toHaveValue('10');
  await expect(d.locator('[data-lecture="marge"]')).toHaveText('6 j');
  await d.getByLabel('Charge vendue (j)').fill('3');
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toBeHidden();
  d = await ouvrirCharge(page, 'Lot client');
  await expect(d.locator('[data-lecture="marge"]')).toHaveText('−1 j');
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toBeHidden();

  // le vendu de « Groupe » vient de sa sous-activité : rien à saisir
  d = await ouvrirCharge(page, 'Groupe');
  await expect(d.getByLabel('Charge vendue (j)')).toHaveCount(0);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toBeHidden();

  await page.getByRole('tab', { name: 'Gantt' }).click();
  await expect(page.getByText('Vendu 6 j · Assigné 4 j · Marge 2 j')).toBeVisible();
});

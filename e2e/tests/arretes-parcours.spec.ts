// Lot arretes-3 (D-341 ; SPEC §12.7 point 13 ; CLAUDE.md « Parcours IHM ») : E2E-914. Parcours complet, base où seul
// l'administrateur existe, tout à l'écran : ressource, projet, affectation, activité, assignation, calcul, puis arrêté
// enregistré à l'écran (date passée) et relu dans l'onglet « Bilan à date » (écran consommateur), en Charge et en Coût.
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { MOT_DE_PASSE } from './lot1-helpers.js';
import { allerA, J06, NOM_ADMIN, notification, ouvrirDialogueCalcul } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

async function calculerAEcran(page: Page, adresseProjet: string): Promise<void> {
  await page.goto(`${adresseProjet}?onglet=gantt`);
  const calcul = await ouvrirDialogueCalcul(page);
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(notification(page, 'Planning calculé.')).toBeVisible();
}

test('E2E-914-r2 : parcours complet, base « administrateur seul », tout à l’écran : ressource, projet, activité, assignation, calcul, puis arrêté enregistré et relu', async ({
  page,
}) => {
  const RESSOURCE = 'Zoé 914';
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const nu = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await nu.getByLabel('Nom').fill(RESSOURCE);
  await nu.getByLabel('Email').fill('zoe-914@arr.test');
  await nu.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE);
  await nu.getByLabel('Calendrier').selectOption({ label: 'Calendrier par défaut' });
  await nu.getByRole('button', { name: 'Créer' }).click();
  await expect(nu).toBeHidden();

  await allerA(page, 'Projets');
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const np = page.getByRole('dialog');
  await np.getByLabel('Code', { exact: true }).fill('P914');
  await np.getByLabel('Nom').fill('Projet 914');
  await np.getByLabel('Chef de projet').selectOption({ label: NOM_ADMIN });
  await np.getByLabel('Pas avant le').fill('2027-01-04');
  await np.getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('link', { name: 'Projet 914' }).click();
  await expect(page).toHaveURL(/\/projets\/\d+/);
  const adresseProjet = page.url().split('?')[0]!;
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await page.getByRole('button', { name: 'Affecter une ressource' }).click();
  const af = page.getByRole('dialog', { name: 'Affecter une ressource' });
  await af.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await af.getByRole('button', { name: 'Affecter' }).click();
  await expect(af).toBeHidden();
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  const na = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await na.getByLabel('Nom').fill('Étude 914');
  await na.getByRole('button', { name: 'Créer' }).click();
  await expect(na).toBeHidden();
  await page.getByRole('button', { name: 'Modifier Étude 914', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  await d.getByRole('button', { name: 'Assigner une ressource à Étude 914', exact: true }).click();
  const as = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await as.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await as.getByLabel('Charge assignée (j)').fill('4');
  await as.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(as).toBeHidden();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);
  await calculerAEcran(page, adresseProjet);

  // Arrêté enregistré à l'écran, à une date passée, puis relu dans l'onglet « Bilan à date ».
  await page.goto('/pilotage?onglet=charge&debut=2027-01');
  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  await page.getByRole('button', { name: 'Enregistrer un bilan', exact: true }).click();
  const dr = page.getByRole('dialog', { name: 'Enregistrer un bilan' });
  await dr.getByLabel('Nom').fill('Fin novembre');
  await dr.getByLabel('Date du bilan').fill('2026-11-30');
  await dr.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dr).toHaveCount(0);
  await expect(page.getByLabel('Bilan', { exact: true }).locator('option:checked')).toHaveText(
    'Fin novembre (30/11/2026)',
  );
  const table = page.getByRole('table', { name: 'Bilan', exact: true });
  const alice = table.locator('tbody tr').filter({ hasText: RESSOURCE }).first();
  await expect(alice.locator('th, td').nth(1)).toHaveText('4');
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await expect(table).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `largeur ${largeur}`,
    ).toBe(true);
  }
});

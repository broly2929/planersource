// Lot profil-conges (D-496) : périodes de congés saisies à l'écran. E2E-1164.
// Valeurs recopiées de SPEC §4 « Profil de congés (profil-conges, D-496) » points 7 et 8 (CPP-1).
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { ouvrirCalendriers } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

/** Le calendrier par défaut n'est pas remis à zéro par l'aide commune. */
async function remettre(): Promise<void> {
  await remettreAdminSeul6b();
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query(
      `UPDATE calendrier SET conges_annuels = 0, conges_connus_jusqu_au = NULL, profil_conges = '[]'
        WHERE est_defaut`,
    );
  } finally {
    await client.end();
  }
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettre);

test('E2E-1164 : trois périodes saisies sur le calendrier par défaut, relues, Plan de charge d’août réduit de 15 jours', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Alice PC', 'alice@profil-conges.test', 'ressource', true);
  await loginAsAdmin(page);
  await ouvrirCalendriers(page);
  await page.getByRole('link', { name: 'Calendrier par défaut', exact: true }).click();
  await page.getByRole('button', { name: 'Modifier le calendrier' }).click();
  const d = page.getByRole('dialog', { name: 'Modifier le calendrier' });
  await d.getByLabel('Congés prévisionnels (jours par an)').fill('24');
  const periodes: [string, string, string, string, string][] = [
    ['15', 'février', '21', 'février', '5'],
    ['1', 'août', '21', 'août', '15'],
    ['24', 'décembre', '31', 'décembre', '5'],
  ];
  for (const [i, [j1, m1, j2, m2, n]] of periodes.entries()) {
    await d.getByRole('button', { name: 'Ajouter une période' }).click();
    const g = d.getByRole('group', { name: `Période ${i + 1}`, exact: true });
    await g.getByLabel('Du, jour').fill(j1);
    await g.getByLabel('Du, mois').selectOption({ label: m1 });
    await g.getByLabel('Au, jour').fill(j2);
    await g.getByLabel('Au, mois').selectOption({ label: m2 });
    await g.getByLabel('Jours', { exact: true }).fill(n);
  }
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d.getByText('Les périodes dépassent le forfait annuel.')).toBeVisible();
  await d.getByLabel('Congés prévisionnels (jours par an)').fill('25');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toBeHidden();
  const section = page.getByRole('region', { name: 'Congés prévisionnels' });
  await expect(section).toContainText('Du 1 août au 21 août : 15 jours');
  await expect(section).toContainText('Du 24 décembre au 31 décembre : 5 jours');
  await expect(section).not.toContainText('Reste réparti');

  await page.goto('/pilotage?onglet=charge&debut=2027-01');
  const ligne = page
    .getByRole('table', { name: 'Plan de charge' })
    .locator('tbody tr')
    .filter({ hasText: 'Alice PC' });
  await expect(ligne.locator('[title*="disponible 7 j"]')).toHaveCount(1);
  await expect(ligne.locator('[title*="disponible 15 j"]')).toHaveCount(1);
});

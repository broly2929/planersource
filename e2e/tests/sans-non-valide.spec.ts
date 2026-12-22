// Lot bilan-libelles (D-402, SPEC §12.7 points 8 et 9 modifiés par D-402 ; CLAUDE.md « Parcours IHM ») : E2E-1005. Une
// ressource saisit une imputation à l'écran (feuille de temps), la soumet sans validation (imputation non validée) ; le
// tableau « Plan de charge » puis un « Bilan à date » enregistré à l'écran n'affichent que la valeur de « Réalisé à date »,
// sans « (dont non validé : X) » ; l'export téléchargé n'a plus de colonne « Dont non validé ». Données du monde par l'API
// (monde4b) : seule l'imputation, entité du test, est créée par l'écran.
import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec } from './lot1-helpers.js';
import {
  EMAIL_ALICE,
  H14,
  S,
  adresseFeuille,
  bouton,
  caseCharge,
  monde4b,
  remettreAdminSeul4b,
  statutFeuille,
} from './lot4b-helpers.js';

const A = '1 Tâche A';
const LUN = 'lun. 12 janv.';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul4b();
  await page.clock.setFixedTime(H14);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul4b);

/** Texte de la cellule de `colonne` (début de l'en-tête) sur la première ligne contenant `ligne`. */
async function cellule(table: Locator, ligne: string, colonne: string): Promise<string> {
  const entetes = await table.locator('thead tr').first().locator('th').allInnerTexts();
  const i = entetes.findIndex((t) => t.trim().startsWith(colonne));
  expect(i, `colonne « ${colonne} » parmi ${JSON.stringify(entetes)}`).toBeGreaterThanOrEqual(0);
  const l = table.locator('tbody tr').filter({ hasText: ligne }).first();
  return (await l.locator('th, td').nth(i).innerText()).trim();
}

async function choisirColonne(page: Page, nom: string): Promise<void> {
  await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
  const c = page.getByRole('menu').getByRole('menuitemcheckbox', { name: nom, exact: true });
  if ((await c.getAttribute('aria-checked')) !== 'true') await c.click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}

async function entetesExport(page: Page): Promise<string[]> {
  const lien = page.getByRole('link', { name: 'Exporter CSV', exact: true });
  const [t] = await Promise.all([page.waitForEvent('download'), lien.click()]);
  const texte = await readFile((await t.path())!, 'utf8');
  return texte.slice(1).split('\r\n')[0]!.split(';');
}

test('E2E-1005-r1 : imputation non validée saisie à l’écran : « Réalisé à date » du Plan de charge puis d’un Bilan à date n’affichent que la valeur ; export sans « Dont non validé »', async ({
  page,
  request,
}) => {
  await monde4b(request);
  // Alice saisit 1 j le 12/01/2026 à l'écran et soumet : feuille soumise, sans validation.
  await connecterAvec(page, EMAIL_ALICE);
  await page.goto(adresseFeuille(S));
  await caseCharge(page, A, LUN).fill('1');
  await bouton(page, 'Enregistrer').click();
  await expect(page.getByRole('status').filter({ hasText: 'Feuille enregistrée.' })).toBeVisible();
  await bouton(page, 'Soumettre').click();
  await expect(statutFeuille(page)).toHaveText('Soumise');

  // L'administrateur lit le Plan de charge de janvier 2026.
  await page.context().clearCookies();
  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=charge&debut=2026-01&affichage=charge&regroupement=ressource');
  const plan = page.getByRole('table', { name: 'Plan de charge', exact: true });
  await expect(plan).toBeVisible();
  await choisirColonne(page, 'Réalisé à date');
  await expect(plan.locator('thead')).toContainText('Réalisé à date');
  expect(await cellule(plan, 'Alice 4B', 'Réalisé à date')).toBe('1');
  await expect(plan).not.toContainText('non validé');
  expect(await entetesExport(page)).not.toContain('Dont non validé');

  // Bilan à date enregistré à l'écran (date passée du serveur, après l'imputation), puis relu.
  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  await page.getByRole('button', { name: 'Enregistrer un bilan', exact: true }).click();
  const dr = page.getByRole('dialog', { name: 'Enregistrer un bilan' });
  await dr.getByLabel('Nom').fill('Mi-janvier');
  await dr.getByLabel('Date du bilan').fill('2026-01-14');
  await dr.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dr).toHaveCount(0);
  const bilan = page.getByRole('table', { name: 'Bilan', exact: true });
  await expect(bilan).toBeVisible();
  await choisirColonne(page, 'Réalisé à date');
  expect(await cellule(bilan, 'Alice 4B', 'Réalisé à date')).toBe('1');
  await expect(bilan).not.toContainText('non validé');
  expect(await entetesExport(page)).not.toContain('Dont non validé');
});

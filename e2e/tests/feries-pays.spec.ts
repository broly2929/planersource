// Lot feries-pays (D-444 ; SPEC §4 « Jours fériés pré-remplis par pays (feries-pays, D-444) », point 5, FPV-2 et
// FPV-8) : E2E-1059 et E2E-1060. Base « administrateur seul » avant et après chaque test (calendriers autres que
// le calendrier par défaut supprimés). Calendrier créé et pré-rempli à l'écran, sans appel d'API. Textes et valeurs
// recopiés de la SPEC.
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { ouvrirCalendriers } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

async function creerCalendrier(page: Page, nom: string): Promise<void> {
  await ouvrirCalendriers(page);
  await page.getByRole('button', { name: 'Nouveau calendrier' }).click();
  const d = page.getByRole('dialog', { name: 'Nouveau calendrier' });
  await d.getByLabel('Nom').fill(nom);
  await d.getByRole('button', { name: 'Créer' }).click();
  await expect(d).toBeHidden();
  await page.getByRole('link', { name: nom, exact: true }).click();
  await expect(page.getByRole('heading', { name: nom, level: 1 })).toBeVisible();
}

async function preRemplir(page: Page, pays: string, de: string, a: string) {
  await page.getByRole('button', { name: 'Pré-remplir les jours fériés' }).click();
  const d = page.getByRole('dialog', { name: 'Pré-remplir les jours fériés' });
  await d.getByLabel('Pays').selectOption({ label: pays });
  await d.getByLabel("De l'année").fill(de);
  await d.getByLabel("À l'année").fill(a);
  await d.getByRole('button', { name: 'Pré-remplir' }).click();
  return d;
}

const tableau = (page: Page) => page.getByRole('table', { name: 'Jours fériés du calendrier' });

test('E2E-1059-r1 : France 2027 pré-remplie sur un nouveau calendrier ; onglet Calendriers à 10 jours fériés (FPV-2)', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await creerCalendrier(page, 'Paris');
  const d = await preRemplir(page, 'France', '2027', '2027');
  await expect(d).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'jours fériés ajoutés' })).toHaveText(
    '10 jours fériés ajoutés, 0 déjà présents.',
  );
  await expect(tableau(page).locator('tbody tr')).toHaveCount(10);
  await expect(tableau(page).locator('tbody tr').filter({ hasText: '2027/03/29' })).toContainText(
    'Lundi de Pâques',
  );

  await ouvrirCalendriers(page);
  const ligne = page
    .getByRole('table', { name: 'Liste des calendriers' })
    .locator('tbody tr')
    .filter({ has: page.getByRole('link', { name: 'Paris', exact: true }) });
  await expect(ligne.locator('td').nth(2)).toHaveText('10');
});

test('E2E-1060 : Inde (Bangalore) 2027 à 2028, liste partielle signalée ; 11 années au plus (FPV-8)', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await creerCalendrier(page, 'Bangalore');
  const d = await preRemplir(page, 'Inde (Bangalore)', '2027', '2028');
  await expect(d).toBeHidden();
  await expect(page.getByRole('status').filter({ hasText: 'jours fériés ajoutés' })).toHaveText(
    '31 jours fériés ajoutés, 0 déjà présents.',
  );
  await expect(page.getByRole('status').filter({ hasText: 'Liste partielle' })).toHaveText(
    'Liste partielle pour 2028 : seuls les jours fériés à date fixe ont été ajoutés. Complétez les autres à la main.',
  );
  await expect(tableau(page).locator('tbody tr')).toHaveCount(31);

  const d2 = await preRemplir(page, 'Inde (Bangalore)', '2027', '2040');
  await expect(d2.getByRole('alert')).toHaveText(
    'Données invalides : vérifiez le pays et les années (11 années au plus).',
  );
  await expect(d2).toBeVisible();
  // E2E-1060-r1 : le dialogue modal masque la page ; les lignes se comptent dialogue fermé.
  // E2E-1060-r2 : dialogue modifié, « Annuler » demande « Abandonner les modifications ? » (D-188).
  await d2.getByRole('button', { name: 'Annuler' }).click();
  await page
    .getByRole('dialog', { name: 'Abandonner les modifications ?' })
    .getByRole('button', { name: 'Abandonner' })
    .click();
  await expect(d2).toBeHidden();
  await expect(tableau(page).locator('tbody tr')).toHaveCount(31);
});

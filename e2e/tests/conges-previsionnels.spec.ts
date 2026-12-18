// Lot conges-previsionnels (D-441 ; SPEC §4 « Congés prévisionnels (conges-previsionnels, D-441) », points 5 et 6) :
// E2E-1057 et E2E-1058. Base « administrateur seul » avant et après chaque test ; le forfait du calendrier par
// défaut, que la remise à zéro commune ne touche pas, est remis à 0 et sans date. Le calendrier est réglé à l'écran ;
// Alice est préparée par l'API. Valeurs attendues recopiées de SPEC §4 (CPV-2 et textes du point 5).
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { ouvrirCalendriers } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

async function remettreForfait(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query(
      'UPDATE calendrier SET conges_annuels = 0, conges_connus_jusqu_au = NULL WHERE est_defaut',
    );
  } catch (err) {
    // Colonnes absentes avant la migration 047 (phase rouge, code 42703) : rien à remettre ; toute autre erreur remonte
    // (E2E-1057-r1, @reviewer : une remise à zéro manquée fausserait les disponibles des tests suivants du worker).
    if ((err as { code?: string }).code !== '42703') throw err;
  } finally {
    await client.end();
  }
}

async function remettre(): Promise<void> {
  await remettreAdminSeul6b();
  await remettreForfait();
}

test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettre);

const section = (page: Page) => page.getByRole('region', { name: 'Congés prévisionnels' });

async function infobulle(page: Page, nom: string, colonne: number): Promise<string | null> {
  const ligne = page
    .getByRole('table', { name: 'Plan de charge' })
    .locator('tbody tr')
    .filter({ hasText: nom });
  const cellule = ligne.locator('th, td').nth(colonne);
  return cellule.evaluate((el) => {
    for (const e of [el, ...Array.from(el.querySelectorAll('[title]'))]) {
      const t = e.getAttribute('title');
      if (t) return t;
    }
    return null;
  });
}

test('E2E-1057 : forfait de congés réglé à l’écran sur le calendrier par défaut ; Plan de charge réduit après la bascule (CPV-2)', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Alice CP', 'alice@conges-previsionnels.test', 'ressource', true);
  await loginAsAdmin(page);
  await ouvrirCalendriers(page);
  await page.getByRole('link', { name: 'Calendrier par défaut', exact: true }).click();
  await page.getByRole('button', { name: 'Modifier le calendrier' }).click();
  const d = page.getByRole('dialog', { name: 'Modifier le calendrier' });
  await d.getByLabel('Congés prévisionnels (jours par an)').fill('26.1');
  await d.getByLabel("Congés connus jusqu'au").fill('2027-06-30');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toBeHidden();
  await expect(section(page)).toContainText('Forfait : 26,1 jours par an');
  await expect(section(page)).toContainText("Congés connus jusqu'au 30/06/2027");

  await page.goto('/pilotage?onglet=charge&debut=2027-01');
  await expect
    .poll(() => infobulle(page, 'Alice CP', 7))
    .toBe('Charge 0 j, disponible 17,65 j, écart 17,65 j');
  await expect
    .poll(() => infobulle(page, 'Alice CP', 1))
    .toBe('Charge 0 j, disponible 21 j, écart 21 j');
});

test('E2E-1058 : nouveau calendrier avec forfait sans date ; calendrier par défaut sans forfait', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await ouvrirCalendriers(page);
  await page.getByRole('button', { name: 'Nouveau calendrier' }).click();
  const d = page.getByRole('dialog', { name: 'Nouveau calendrier' });
  await d.getByLabel('Nom').fill('Siège');
  await d.getByLabel('Congés prévisionnels (jours par an)').fill('10');
  await d.getByRole('button', { name: 'Créer' }).click();
  await expect(d).toBeHidden();
  await page.getByRole('link', { name: 'Siège', exact: true }).click();
  await expect(section(page)).toContainText('Forfait : 10 jours par an');
  await expect(section(page)).toContainText(
    "Aucune date de bascule : le forfait s'applique à toute la période.",
  );

  await ouvrirCalendriers(page);
  await page.getByRole('link', { name: 'Calendrier par défaut', exact: true }).click();
  await expect(section(page)).toContainText('Aucun forfait de congés.');
});

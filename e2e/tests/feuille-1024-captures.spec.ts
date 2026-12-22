// Captures de la Feuille de temps à 1024 px (E2E-809, D-310), sans assertion fonctionnelle :
// e2e/captures/feuille-1024-{choix,feuille,invalide}-{1440,1024}.png. Monde d'AUT-E, administrateur non ressource.
import { test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { cheminCapture } from './captures.js';
import { H14, S, caseCharge, remettreAdminSeul4b } from './lot4b-helpers.js';
import { adresseAutrui, mondeAutrui } from './autrui-e-helpers.js';

const LARGEURS = [1440, 1024];

test.beforeEach(remettreAdminSeul4b);
test.afterEach(remettreAdminSeul4b);

async function photographier(page: Page, nom: string) {
  for (const largeur of LARGEURS) {
    await page.setViewportSize({ width: largeur, height: 700 });
    await page.screenshot({ path: cheminCapture(`feuille-1024-${nom}-${largeur}.png`) });
  }
}

test('E2E-809 : captures de la Feuille de temps à 1440 et 1024 px (sans assertion fonctionnelle)', async ({
  page,
  request,
}) => {
  const m = await mondeAutrui(request);
  await page.clock.setFixedTime(H14);
  await loginAsAdmin(page);
  await page.goto(adresseAutrui(S));
  await page.getByText('Choisissez une ressource.').waitFor();
  await photographier(page, 'choix');
  await page.goto(adresseAutrui(S, m.alice.id));
  const c = caseCharge(page, '1 Tâche A', 'lun. 12 janv.');
  await c.waitFor();
  await photographier(page, 'feuille');
  await c.click();
  await c.fill('abc');
  await photographier(page, 'invalide');
});

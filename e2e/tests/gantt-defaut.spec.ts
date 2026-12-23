// Lot gantt-defaut (D-502 ; SPEC §6 points 1 et 5, Accueil points 2 et 4) : E2E-1175, E2E-1176.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { activiteAvec, calculer, monde3b } from './lot3b-helpers.js';
import { J06, remettreAdminSeul } from './lot3c-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul);

const caseInitiales = (page: Page) =>
  page.getByRole('checkbox', { name: 'Initiales', exact: true });
const enTete = (page: Page, nom: string) =>
  page.getByRole('columnheader', { name: nom, exact: true });

/** Activité « Étude » d'Alice (« AB »), planifiée. */
async function monde(request: APIRequestContext, suffixe: string) {
  const m = await monde3b(request, suffixe, ['Alice']);
  const r = await request.patch(`/api/utilisateurs/${m.gens.Alice!.id}`, {
    data: { initiales: 'AB' },
  });
  expect(r.ok()).toBeTruthy();
  const a = await activiteAvec(request, m.projet.id, 'Étude');
  await m.api.assignation(a.id, m.gens.Alice!.id, 3);
  await calculer(request, [m.projet.id]);
  return { ...m, a };
}

test('E2E-1175 : Accueil sans réglage : mois, initiales, sans colonne Ressources, projets repliés et non chargés ; « Tout déplier »', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E1175');
  const contenus: string[] = [];
  page.on('request', (r) => {
    if (/\/api\/projets\/\d+\/gantt$/.test(r.url())) contenus.push(r.url());
  });
  await loginAsAdmin(page);
  await expect(page.locator('svg[data-zoom]')).toHaveAttribute('data-zoom', 'mois');
  await expect(page.getByRole('button', { name: 'Mois', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(caseInitiales(page)).toBeChecked();
  await expect(enTete(page, 'Fin')).toBeVisible();
  await expect(enTete(page, 'Ressources')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Déplier Projet E1175' })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await page.waitForLoadState('networkidle');
  await expect(page.locator(`svg [data-element-id="${m.a.id}"]`)).toHaveCount(0);
  expect(contenus).toEqual([]);

  await page.getByRole('button', { name: 'Tout déplier' }).click();
  await expect(page.locator(`svg [data-element-id="${m.a.id}"]`)).toHaveCount(1);
  await expect(page.locator(`svg text[data-initiales-element="${m.a.id}"]`)).toHaveText('AB');
});

test('E2E-1176 : Gantt d’un projet sans réglage : mois, initiales affichées, sans colonne Ressources ; décocher met initiales=0', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E1176');
  await loginAsAdmin(page);
  await page.goto(`/projets/${m.projet.id}?onglet=gantt`);
  await expect(page.locator('svg[data-zoom]')).toHaveAttribute('data-zoom', 'mois');
  await expect(caseInitiales(page)).toBeChecked();
  const initiales = page.locator(`svg text[data-initiales-element="${m.a.id}"]`);
  await expect(initiales).toHaveText('AB');
  await expect(enTete(page, 'Fin')).toBeVisible();
  await expect(enTete(page, 'Ressources')).toHaveCount(0);

  await caseInitiales(page).uncheck();
  await expect(page).toHaveURL(/[?&]initiales=0(&|$)/);
  await expect(initiales).toHaveCount(0);
  await page.reload();
  await expect(caseInitiales(page)).not.toBeChecked();
  await caseInitiales(page).check();
  await expect(page).not.toHaveURL(/initiales=/);
  await expect(initiales).toHaveText('AB');
});

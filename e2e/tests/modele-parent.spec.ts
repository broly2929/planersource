// Lot modele-parent (D-490, SPEC §11.3) : projet parent choisi en créant un projet depuis un modèle.
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, ouvrirModeles, preparer } from './lot1-helpers.js';

const AUCUN = 'Aucun (projet racine)';

async function ouvrirCreation(page: Page, modele: string) {
  await ouvrirModeles(page);
  await page.getByRole('button', { name: `Créer un projet depuis ${modele}`, exact: true }).click();
  return page.getByRole('dialog');
}

const parentsLus = async (page: Page) =>
  (await (await page.request.get('/api/projets')).json()) as {
    id: number;
    code: string;
    parent_id: number | null;
  }[];

test('E2E-1150 : un chef crée un projet depuis un modèle sous un projet parent choisi à l’écran', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Chef E2E1150', 'chef-e2e1150@example.test', 'chef_de_projet');
  const autre = await api.utilisateur('Autre 1150', 'autre-e2e1150@example.test', 'chef_de_projet');
  await api.projet('X-1150', 'Projet autre 1150', autre.id);
  const modele = await api.modele('MOD-1150', 'Modèle 1150');
  await api.activite(modele.id, 'Étude 1150');

  await connecterAvec(page, 'chef-e2e1150@example.test');
  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  let dialog = page.getByRole('dialog');
  await dialog.getByLabel('Code', { exact: true }).fill('P-1150');
  await dialog.getByLabel('Nom', { exact: true }).fill('Programme 1150');
  await dialog.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(dialog).toHaveCount(0);

  dialog = await ouvrirCreation(page, 'Modèle 1150');
  const parent = dialog.getByLabel('Projet parent', { exact: true });
  await expect(parent.locator('option')).toHaveText([AUCUN, 'P-1150 — Programme 1150']);
  await expect(parent.locator('option:checked')).toHaveText(AUCUN);
  await dialog.getByLabel('Nom', { exact: true }).fill('Lot 1150');
  await dialog.getByLabel('Code', { exact: true }).fill('L-1150');
  await parent.selectOption({ label: 'P-1150 — Programme 1150' });
  await dialog.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Lot 1150', level: 1 })).toBeVisible();
  await expect(page.getByRole('row', { name: /1 Étude 1150/ })).toBeVisible();

  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await expect(page.getByRole('row', { name: /P-1150.*Programme 1150/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /L-1150.*Lot 1150/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Déplier Programme 1150', exact: true }).click();
  await expect(page.getByRole('row', { name: /L-1150.*Lot 1150/ })).toBeVisible();
});

test('E2E-1151 : projet parent clos refusé, dialogue ouvert ; puis création en projet racine', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 1151', 'chef-e2e1151@example.test', 'chef_de_projet');
  const clos = await api.projet('C-1151', 'Projet clos 1151', chef.id);
  const res = await request.patch(`/api/projets/${clos.id}`, { data: { clos: true } });
  expect(res.ok()).toBeTruthy();
  await api.modele('MOD-1151', 'Modèle 1151');

  await loginAsAdmin(page);
  const dialog = await ouvrirCreation(page, 'Modèle 1151');
  await dialog.getByLabel('Code', { exact: true }).fill('N-1151');
  const parent = dialog.getByLabel('Projet parent', { exact: true });
  await parent.selectOption({ label: 'C-1151 — Projet clos 1151' });
  await dialog.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(dialog.getByRole('alert')).toHaveText('Le projet parent est clos.');
  expect((await parentsLus(page)).some((p) => p.code === 'N-1151')).toBe(false);

  await parent.selectOption({ label: AUCUN });
  await dialog.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Copie de Modèle 1151', level: 1 })).toBeVisible();
  expect((await parentsLus(page)).find((p) => p.code === 'N-1151')?.parent_id).toBeNull();
});

test('E2E-1152 : « Copier » un projet ordinaire ne propose pas de projet parent', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 1152', 'chef-e2e1152@example.test', 'chef_de_projet');
  await api.projet('P-1152', 'Projet 1152', chef.id);
  await loginAsAdmin(page);
  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await page.getByRole('button', { name: 'Copier Projet 1152', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Code', { exact: true })).toBeVisible();
  await expect(dialog.getByLabel('Projet parent')).toHaveCount(0);
});

test('E2E-1153 : tant que les projets ne sont pas lus, « Projet parent » est inactif et le dit', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.modele('MOD-1153', 'Modèle 1153');
  await loginAsAdmin(page);
  await ouvrirModeles(page);
  let liberer = () => {};
  const attente = new Promise<void>((r) => (liberer = r));
  await page.route('**/api/projets', async (route) => {
    await attente;
    await route.continue();
  });
  await page
    .getByRole('button', { name: 'Créer un projet depuis Modèle 1153', exact: true })
    .click();
  const parent = page.getByRole('dialog').getByLabel('Projet parent', { exact: true });
  await expect(parent).toBeDisabled();
  await expect(parent.locator('option:checked')).toHaveText('Chargement des projets…');
  liberer();
  await expect(parent).toBeEnabled();
  await expect(parent.locator('option:checked')).toHaveText(AUCUN);
});

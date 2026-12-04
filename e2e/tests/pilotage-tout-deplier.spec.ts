// Voie rapide D-335 (SPEC §7 « Plan de charge » point 7, §7 « Vues de charge » point 6, §12.5 point 8) :
// E2E-894 à E2E-898. Bouton « Tout déplier » / « Tout replier » de la barre des filtres de Pilotage, avant
// « Exporter CSV ». Base « administrateur seul » avant et après chaque test, données posées par l'API, calcul depuis
// D0 = 04/01/2027.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const CHARGE = '/pilotage?onglet=charge&debut=2027-01';
// Révision D-339 : plus de liste « Vue » ni d'onglet « Coûts » ; Coût en « Par projet » (§12.7 points 6 à 10).
const COUTS = '/pilotage?onglet=charge&debut=2027-01&affichage=cout&regroupement=projet';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

const toutDeplier = (page: Page) => page.getByRole('button', { name: 'Tout déplier', exact: true });
const toutReplier = (page: Page) => page.getByRole('button', { name: 'Tout replier', exact: true });
const listeRegroupement = (page: Page) => page.getByLabel('Regroupement', { exact: true });

/** Alice et Bob, projets TD1 (Alice : Analyse) et TD2 (Alice : Développement ; Bob : Recette), calcul depuis D0. */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@td.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@td.test`, 'ressource', true);
  const bob = await api.utilisateur(`Bob ${s}`, `bob-${s}@td.test`, 'ressource', true);
  const p1 = await api.projet(`TD1-${s}`, `Projet un ${s}`, chef.id);
  const p2 = await api.projet(`TD2-${s}`, `Projet deux ${s}`, chef.id);
  for (const [p, nom, ressource] of [
    [p1, 'Analyse', alice],
    [p2, 'Développement', alice],
    [p2, 'Recette', bob],
  ] as const) {
    await api.affectation(p.id, ressource.id);
    const a = await activiteAvec(request, p.id, `${nom} ${s}`);
    await api.assignation(a.id, ressource.id, 2);
  }
  await calculer(request, [p1.id, p2.id]);
}

test('E2E-894 : Plan de charge, Synthèse : « Tout déplier » déplie toutes les ressources (aria-expanded), « Tout replier » les replie ; avant « Exporter CSV »', async ({
  page,
  request,
}) => {
  const s = '894';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(CHARGE);
  await expect(page.getByRole('table', { name: 'Plan de charge' })).toBeVisible();
  const alice = page.getByRole('button', { name: `Déplier Alice ${s}`, exact: true });
  const bob = page.getByRole('button', { name: `Déplier Bob ${s}`, exact: true });
  await expect(toutDeplier(page)).toHaveAttribute('aria-expanded', 'false');
  // Juste avant « Exporter CSV » dans la barre des filtres.
  const suivant = await toutDeplier(page).evaluate(
    (el) => el.nextElementSibling?.textContent ?? '',
  );
  expect(suivant).toContain('Exporter CSV');

  await toutDeplier(page).click();
  await expect(toutReplier(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(toutDeplier(page)).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: `Replier Alice ${s}`, exact: true }),
  ).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByRole('button', { name: `Replier Bob ${s}`, exact: true })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await expect(page.getByRole('row', { name: new RegExp(`Projet deux ${s}`) })).toHaveCount(2);

  await toutReplier(page).click();
  await expect(toutDeplier(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(alice).toHaveAttribute('aria-expanded', 'false');
  await expect(bob).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByRole('row', { name: new RegExp(`Projet deux ${s}`) })).toHaveCount(0);
});

test('E2E-895-r1 : Plan de charge, Par ressource : « Tout déplier » montre les projets et leurs activités de chaque ressource', async ({
  page,
  request,
}) => {
  const s = '895';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(CHARGE);
  await expect(page.getByRole('row', { name: new RegExp(`Projet un ${s}`) })).toHaveCount(0);

  await toutDeplier(page).click();
  await expect(toutReplier(page)).toBeVisible();
  const tableau = page.getByRole('table', { name: 'Plan de charge' });
  await expect(tableau.getByRole('row', { name: new RegExp(`Projet un ${s}`) })).toHaveCount(1);
  await expect(tableau.getByRole('row', { name: new RegExp(`Analyse ${s}`) })).toHaveCount(1);
  await expect(tableau.getByRole('row', { name: new RegExp(`Développement ${s}`) })).toHaveCount(1);
  await expect(tableau.getByRole('row', { name: new RegExp(`Recette ${s}`) })).toHaveCount(1);

  await toutReplier(page).click();
  await expect(tableau.getByRole('row', { name: new RegExp(`Projet un ${s}`) })).toHaveCount(0);
  await expect(tableau.getByRole('row', { name: new RegExp(`Analyse ${s}`) })).toHaveCount(0);
});

test('E2E-896-r1 : Coût, Par projet : « Tout déplier » déplie tous les projets, « Tout replier » les replie', async ({
  page,
  request,
}) => {
  const s = '896';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(COUTS);
  const region = page.getByRole('region', { name: 'Plan de charge', exact: true });
  await expect(region).toBeVisible();
  await expect(region.getByText(`Alice ${s}`, { exact: true })).toHaveCount(0);

  await toutDeplier(page).click();
  await expect(toutReplier(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(region.getByText(`Alice ${s}`, { exact: true })).toHaveCount(2);
  await expect(region.getByText(`Bob ${s}`, { exact: true })).toHaveCount(1);

  await toutReplier(page).click();
  await expect(toutDeplier(page)).toBeVisible();
  await expect(region.getByText(`Alice ${s}`, { exact: true })).toHaveCount(0);
});

test('E2E-897-r1 : le libellé revient à « Tout déplier » au changement de regroupement', async ({
  page,
  request,
}) => {
  const s = '897';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(CHARGE);
  await toutDeplier(page).click();
  await expect(toutReplier(page)).toBeVisible();
  await listeRegroupement(page).selectOption({ label: 'Par projet' });
  await expect(listeRegroupement(page)).toHaveValue('projet');
  await expect(toutDeplier(page)).toHaveAttribute('aria-expanded', 'false');
  await expect(toutReplier(page)).toHaveCount(0);
});

test('E2E-898-r1 : tableau vide (« Aucune ressource. », « Aucun coût sur la période. ») : bouton absent', async ({
  page,
}) => {
  await loginAsAdmin(page);
  for (const [adresse, vide] of [
    [CHARGE, 'Aucune ressource.'],
    [COUTS, 'Aucun coût sur la période.'],
  ] as const) {
    await page.goto(adresse);
    await expect(page.getByText(vide)).toBeVisible();
    await expect(toutDeplier(page)).toHaveCount(0);
    await expect(toutReplier(page)).toHaveCount(0);
  }
});

// Voie rapide D-336 : ligne « Disponible » sous chaque ressource (SPEC §7 « Plan de charge » point 7, « Vues de charge »
// point 6). Valeur de 01/2027 : 21 jours ouvrés × capacité 1, aucune absence (PCA-1 : 16 avec 5 jours d'absence).
async function verifierDispo(page: Page) {
  const lignes = page
    .getByRole('table', { name: 'Plan de charge' })
    .getByRole('row', { name: /^Disponible/ });
  await expect(lignes).toHaveCount(2);
  await expect(lignes.first().getByRole('rowheader')).toHaveText('Disponible');
  for (const i of [0, 1]) await expect(lignes.nth(i).getByRole('cell').first()).toHaveText('21');
}

test('E2E-899 : Plan de charge, Synthèse : ressource repliée, ligne « Disponible » visible (21 en 01/2027)', async ({
  page,
  request,
}) => {
  const s = '899';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(CHARGE);
  await expect(page.getByRole('button', { name: `Déplier Alice ${s}`, exact: true })).toBeVisible();
  await verifierDispo(page);
});

test('E2E-900-r1 : Plan de charge, Par ressource : ligne « Disponible » visible, ressource repliée', async ({
  page,
  request,
}) => {
  const s = '900';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(CHARGE);
  await expect(listeRegroupement(page)).toHaveValue('ressource');
  await verifierDispo(page);
});

test('E2E-901 : la ligne « Disponible » reste visible après « Tout déplier » puis « Tout replier »', async ({
  page,
  request,
}) => {
  const s = '901';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(CHARGE);
  await toutDeplier(page).click();
  await expect(toutReplier(page)).toBeVisible();
  await verifierDispo(page);
  await toutReplier(page).click();
  await expect(toutDeplier(page)).toBeVisible();
  await verifierDispo(page);
});

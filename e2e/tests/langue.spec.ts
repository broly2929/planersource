// Lot langue-1 (D-470 ; SPEC §8 « Paramètres (param, D-374) » point 12) : E2E-1100 à E2E-1102. Langues réglées et
// choisies à l'écran, effet vérifié à la connexion et dans la barre latérale. Le cache des paramètres de l'API est en
// mémoire : la remise à zéro de l'instance passe par l'API.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin, ouvrirPreferences } from './helpers.js';
import { MOT_DE_PASSE } from './lot1-helpers.js';
import { utilisateurApi } from './lot6a-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

async function remettre(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
  expect((await request.patch('/api/parametres', { data: { langue: 'fr' } })).ok()).toBeTruthy();
  expect((await request.patch('/api/auth/langue', { data: { langue: null } })).ok()).toBeTruthy();
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ request }) => remettre(request));
test.afterEach(async ({ request }) => remettre(request));

const html = (page: Page) => page.locator('html');

async function seConnecter(page: Page, identifiant: string, langue: 'fr' | 'en'): Promise<void> {
  const en = langue === 'en';
  await page.goto('/connexion');
  await expect(html(page)).toHaveAttribute('lang', langue);
  await page.getByLabel(en ? 'Username' : 'Identifiant').fill(identifiant);
  await page.getByLabel(en ? 'Password' : 'Mot de passe').fill(MOT_DE_PASSE);
  await page.getByRole('button', { name: en ? 'Sign in' : 'Se connecter' }).click();
}

test('E2E-1100-r1 : langue par défaut réglée à l’écran ; connexion et ressource sans choix en anglais', async ({
  page,
  browser,
  request,
}) => {
  await utilisateurApi(request, 'Alice', 'alice@langue.test');
  await loginAsAdmin(page);
  await page.goto('/parametres');
  const rubrique = page.getByRole('form', { name: 'Langue' });
  await rubrique.getByLabel('Langue par défaut').selectOption('English');
  await rubrique.getByRole('button', { name: 'Enregistrer' }).click();
  // L'administrateur n'a pas choisi sa langue : son écran suit l'instance.
  await expect(html(page)).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

  const autre = await browser.newContext();
  const poste = await autre.newPage();
  await seConnecter(poste, 'alice@langue.test', 'en');
  await expect(poste.getByRole('link', { name: 'My tasks' })).toBeVisible();
  await ouvrirPreferences(poste);
  await expect(poste.getByRole('button', { name: 'English' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await autre.close();
});

test('E2E-1101-r1 : une ressource choisit EN : gardé après rechargement et sur un autre poste, autre compte en français', async ({
  page,
  browser,
  request,
}) => {
  await utilisateurApi(request, 'Alice', 'alice@langue.test');
  await utilisateurApi(request, 'Bob', 'bob@langue.test');
  await seConnecter(page, 'alice@langue.test', 'fr');
  await expect(page.getByRole('link', { name: 'Mes tâches' })).toBeVisible();
  await ouvrirPreferences(page);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(html(page)).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('link', { name: 'My tasks' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('link', { name: 'My tasks' })).toBeVisible();

  const autre = await browser.newContext();
  const poste = await autre.newPage();
  await seConnecter(poste, 'alice@langue.test', 'fr');
  await expect(poste.getByRole('link', { name: 'My tasks' })).toBeVisible();
  // Même poste, autre compte : l'écran de connexion garde l'anglais, le compte de Bob ramène le français.
  await poste.getByRole('button', { name: 'Sign out' }).click();
  await expect(poste.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await seConnecter(poste, 'bob@langue.test', 'en');
  await expect(poste.getByRole('link', { name: 'Mes tâches' })).toBeVisible();
  await autre.close();

  await ouvrirPreferences(page);
  await page.getByRole('button', { name: 'Français' }).click();
  await expect(html(page)).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('link', { name: 'Mes tâches' })).toBeVisible();
});

test('E2E-1102-r1 : dictionnaire anglais demandé seulement par un écran en anglais', async ({
  page,
}) => {
  const demandes: string[] = [];
  page.on('request', (r) => {
    if (/\/assets\/en-[^/]*\.js$/.test(r.url())) demandes.push(r.url());
  });
  await loginAsAdmin(page);
  await expect(page.getByRole('link', { name: 'Paramètres' })).toBeVisible();
  expect(demandes).toEqual([]);
  await ouvrirPreferences(page);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(html(page)).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('link', { name: 'Settings' })).toBeVisible();
  expect(demandes).toHaveLength(1);
});

test('E2E-1103-r1 : en anglais, les textes gardés dans une constante de module sont traduits aussi', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await ouvrirPreferences(page);
  await page.getByRole('button', { name: 'English' }).click();
  await expect(html(page)).toHaveAttribute('lang', 'en');
  // Rôle du compte (constante `ROLE_LABELS`) dans la liste des utilisateurs.
  await page.getByRole('link', { name: 'Users' }).click();
  await expect(page.getByRole('cell', { name: 'Administrator', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Settings' }).click();
  // Mois de l'exercice et noms des monnaies.
  await expect(page.getByText('March', { exact: true }).first()).toBeAttached();
  await expect(page.getByText('mars', { exact: true })).toHaveCount(0);
  await expect(page.getByText('USD — US dollar').first()).toBeAttached();
});

test('E2E-1104-r1 : dictionnaire anglais injoignable : l’écran reste en français, sans rechargement en boucle', async ({
  page,
}) => {
  await loginAsAdmin(page);
  let chargements = 0;
  page.on('load', () => (chargements += 1));
  await page.route(/\/assets\/en-[^/]*\.js$/, (r) => r.abort());
  await ouvrirPreferences(page);
  await page.getByRole('button', { name: 'English' }).click();
  await expect.poll(() => chargements).toBe(1);
  await expect(page.getByRole('link', { name: 'Paramètres' })).toBeVisible();
  // Laisse la synchronisation relire le compte et les paramètres : aucun autre chargement.
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(1000);
  expect(chargements).toBe(1);
  await expect(html(page)).toHaveAttribute('lang', 'fr');
});

test('E2E-1105-r1 : écran de connexion dans la dernière langue du poste, sans commande : aucun compte modifié', async ({
  page,
  request,
}) => {
  await utilisateurApi(request, 'Alice', 'alice@langue.test');
  await page.goto('/connexion');
  await page.evaluate(() => localStorage.setItem('planersource-langue', 'en'));
  await page.reload();
  await expect(html(page)).toHaveAttribute('lang', 'en');
  await seConnecter(page, 'alice@langue.test', 'en');
  // Compte sans choix sur une instance en français : l'écran revient en français.
  await expect(html(page)).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('button', { name: 'Se déconnecter' })).toBeVisible();
  const moi = await page.request.get('/api/auth/me');
  expect(((await moi.json()) as { langue: string | null }).langue).toBeNull();
});

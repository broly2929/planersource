// Lot menu-preferences (D-500 ; SPEC §8 « Paramètres » point 14) : E2E-1171, E2E-1172.
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec } from './lot1-helpers.js';
import { utilisateurApi } from './lot6a-helpers.js';
import { E2E_ADMIN } from './credentials.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ request }) => {
  await remettreAdminSeul6b();
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
});
test.afterEach(async () => remettreAdminSeul6b());

const lateral = (page: Page) => page.getByRole('complementary');
const menu = (page: Page) =>
  lateral(page).getByRole('button', { name: 'Préférences', exact: true });
const motDePasse = (page: Page) =>
  page.getByRole('button', { name: 'Changer mon mot de passe', exact: true });
const mode = (page: Page) => page.getByRole('group', { name: 'Mode d’affichage' });
const langue = (page: Page) => page.getByRole('group', { name: 'Langue', exact: true });
const deconnexion = (page: Page) => page.getByRole('button', { name: 'Se déconnecter' });

test('E2E-1171 : écran de connexion sans choix de langue ni de mode ; langue et mode du poste gardés', async ({
  page,
}) => {
  await page.goto('/connexion');
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
  // Le bouton d'envoi est le seul bouton de l'écran.
  await expect(page.getByRole('button')).toHaveCount(1);
  await expect(page.getByRole('group')).toHaveCount(0);

  await page.evaluate(() => {
    localStorage.setItem('planersource-mode', 'sombre');
    localStorage.setItem('planersource-langue', 'en');
  });
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'sombre');
  await expect(page.getByRole('button')).toHaveCount(1);
});

test('E2E-1172 : « Préférences » fermé au chargement, déroulé au clic et au clavier ; « Se déconnecter » toujours visible', async ({
  page,
  request,
}) => {
  await utilisateurApi(request, 'Alice', 'alice@preferences.test');
  const verifier = async () => {
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(deconnexion(page)).toBeVisible();
    for (const c of [motDePasse, mode, langue]) await expect(c(page)).toHaveCount(0);

    await menu(page).click();
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'true');
    for (const c of [motDePasse, mode, langue, deconnexion]) await expect(c(page)).toBeVisible();
    const panneau = await menu(page).getAttribute('aria-controls');
    await expect(page.locator(`[id="${panneau}"]`)).toContainText('Changer mon mot de passe');

    // Clavier : Entrée referme, Espace rouvre, Tab mène à la première commande.
    await menu(page).focus();
    await page.keyboard.press('Enter');
    await expect(motDePasse(page)).toHaveCount(0);
    await page.keyboard.press('Space');
    await page.keyboard.press('Tab');
    await expect(motDePasse(page)).toBeFocused();

    // Fermé de base : un rechargement referme le menu.
    await page.reload();
    await expect(menu(page)).toHaveAttribute('aria-expanded', 'false');
    await expect(mode(page)).toHaveCount(0);
  };
  await loginAsAdmin(page);
  await verifier();
  await page.context().clearCookies();
  await page.goto('/connexion');
  await connecterAvec(page, 'alice@preferences.test');
  await verifier();
});

// Lot mdp-libre (D-322) : E2E-855 à E2E-857. SPEC §8, cas SC2-18.
// Base « administrateur seul » avant et après chaque test. Données préparées par l'API, sauf l'entité dont
// l'écran est l'objet du test. Valeurs attendues recopiées de la SPEC.
// Contrat des écrans (phase verte) : un mot de passe d'un caractère est accepté partout ; aucune aide ni
// message « 12 caractères » dans « Nouvel utilisateur », « Modifier <nom> », « Changer mon mot de passe » et
// la page « Changez votre mot de passe ».
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin, ouvrirPreferences } from './helpers.js';
import { connecterAvec, MOT_DE_PASSE, preparer } from './lot1-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const MENTION = /12 caractères/;
const titreForce = (page: Page) =>
  page.getByRole('heading', { name: 'Changez votre mot de passe', level: 1 });

async function seConnecter(page: Page, identifiant: string, motDePasse: string): Promise<void> {
  await page.goto('/connexion');
  await page.getByLabel('Identifiant').fill(identifiant);
  await page.getByLabel('Mot de passe').fill(motDePasse);
  await page.getByRole('button', { name: 'Se connecter' }).click();
}

test('E2E-855 : « Nouvel utilisateur » avec le mot de passe « a », sans aide « 12 caractères » ; l’utilisateur se connecte avec « a » (SC2-18, ML-R1)', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.getByRole('link', { name: 'Utilisateurs', exact: true }).click();
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(MENTION)).toHaveCount(0);
  await dialog.getByLabel('Nom', { exact: true }).fill('Un caractère');
  await dialog.getByLabel('Email').fill('un-855@mdp-libre.test');
  await dialog.getByLabel('Mot de passe', { exact: true }).fill('a');
  await dialog.getByRole('button', { name: 'Créer' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('row', { name: /Un caractère/ })).toBeVisible();

  await page.context().clearCookies();
  await seConnecter(page, 'un-855@mdp-libre.test', 'a');
  await expect(page).not.toHaveURL(/\/connexion/);
});

test('E2E-856-r1 : « Changer mon mot de passe » vers « b », reconnexion avec « b » (SC2-18, ML-R2)', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Chef 856', 'chef-856@mdp-libre.test', 'chef_de_projet');
  await connecterAvec(page, 'chef-856@mdp-libre.test');
  await ouvrirPreferences(page);
  await page
    .locator('aside')
    .getByRole('button', { name: 'Changer mon mot de passe', exact: true })
    .click();
  const dialog = page.getByRole('dialog', { name: 'Changer mon mot de passe' });
  await dialog.getByLabel('Mot de passe actuel', { exact: true }).fill(MOT_DE_PASSE);
  await dialog.getByLabel('Nouveau mot de passe', { exact: true }).fill('b');
  await dialog.getByLabel('Confirmation', { exact: true }).fill('b');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText('Mot de passe changé.')).toBeVisible();

  await page.context().clearCookies();
  await seConnecter(page, 'chef-856@mdp-libre.test', 'b');
  await expect(page).not.toHaveURL(/\/connexion/);
});

test('E2E-857-r1 : aucune mention « 12 caractères » dans les quatre écrans ; un caractère accepté dans la page forcée (SC2-18, ML-R3)', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Ress 857', 'ress-857@mdp-libre.test', 'ressource', true);
  await request.post('/api/utilisateurs', {
    data: {
      nom: 'Forcé 857',
      email: 'force-857@mdp-libre.test',
      mot_de_passe: MOT_DE_PASSE,
      role: 'ressource',
      doit_changer_mot_de_passe: true,
    },
  });

  // Modifier <nom> (administrateur).
  await loginAsAdmin(page);
  await page.getByRole('link', { name: 'Utilisateurs', exact: true }).click();
  await page.getByRole('button', { name: 'Modifier Ress 857' }).click();
  const modifier = page.getByRole('dialog');
  await expect(modifier.getByLabel('Nouveau mot de passe', { exact: true })).toBeVisible();
  await expect(modifier.getByText(MENTION)).toHaveCount(0);
  await modifier.getByRole('button', { name: 'Annuler' }).click();

  // Changer mon mot de passe.
  await ouvrirPreferences(page);
  await page
    .locator('aside')
    .getByRole('button', { name: 'Changer mon mot de passe', exact: true })
    .click();
  const changer = page.getByRole('dialog', { name: 'Changer mon mot de passe' });
  await expect(changer.getByLabel('Nouveau mot de passe', { exact: true })).toBeVisible();
  await expect(changer.getByText(MENTION)).toHaveCount(0);

  // Page « Changez votre mot de passe » : aucune mention, un caractère accepté.
  await page.context().clearCookies();
  await seConnecter(page, 'force-857@mdp-libre.test', MOT_DE_PASSE);
  await expect(titreForce(page)).toBeVisible();
  await expect(page.getByText(MENTION)).toHaveCount(0);
  await page.getByLabel('Mot de passe actuel', { exact: true }).fill(MOT_DE_PASSE);
  await page.getByLabel('Nouveau mot de passe', { exact: true }).fill('x');
  await page.getByLabel('Confirmation', { exact: true }).fill('x');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(titreForce(page)).toHaveCount(0);
});

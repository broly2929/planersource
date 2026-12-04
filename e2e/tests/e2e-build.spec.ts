// Les e2e tournent sur le build du front (D-333) : plus de serveur de développement, plus de double montage de
// `StrictMode`, plus de double GET. Le contrôle STRICT des dialogues reste actif dans ce build (`__CONTROLES__`).
// Base « administrateur seul » avant et après chaque test.
import { expect, test } from '@playwright/test';
import { dialogueNomme } from './garde-dialogue-helpers.js';
import { loginAsAdmin } from './helpers.js';
import { H14, remettreAdminSeul4b } from './lot4b-helpers.js';
import { ouvrirEquipes, remettreAdminSeul6a } from './lot6a-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul4b();
  await remettreAdminSeul6a();
  await page.clock.setFixedTime(H14);
  await page.setViewportSize({ width: 1440, height: 800 });
});
test.afterEach(async () => {
  await remettreAdminSeul4b();
  await remettreAdminSeul6a();
});

test('E2E-887 : le front servi aux tests est un build : aucune requête vers /@vite/client ni /src/, des scripts sous /assets/, /api répond par le proxy', async ({
  page,
}) => {
  const urls: string[] = [];
  page.on('request', (r) => urls.push(new URL(r.url()).pathname));
  await page.goto('/');
  await expect(page.getByLabel('Identifiant')).toBeVisible();
  const proxy = await page.request.get('/api/auth/me');
  expect([200, 401], `GET /api/auth/me : ${proxy.status()}`).toContain(proxy.status());

  expect(
    urls.filter((u) => u.startsWith('/@vite') || u.startsWith('/src/') || u.startsWith('/@react')),
    'requêtes du serveur de développement',
  ).toEqual([]);
  expect(
    urls.filter((u) => u.startsWith('/assets/') && u.endsWith('.js')).length,
    'scripts du build sous /assets/',
  ).toBeGreaterThan(0);
});

test('E2E-888 : contrôle STRICT actif dans le build des e2e : champ sans id dans un dialogue ouvert, fermeture demandée : erreur « champ actif sans id »', async ({
  page,
}) => {
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await loginAsAdmin(page);
  await ouvrirEquipes(page);
  await page.getByRole('button', { name: 'Nouvelle équipe' }).click();
  const dialogue = dialogueNomme(page, 'Nouvelle équipe');
  await expect(dialogue).toBeVisible();
  // première référence de la garde : premier geste dans un champ
  await dialogue.getByLabel('Nom').fill('Équipe E2E-888');
  await dialogue.evaluate((el) => {
    const champ = document.createElement('input');
    champ.type = 'text';
    (el.querySelector('form') ?? el).appendChild(champ);
  });
  await dialogue.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect
    .poll(() => erreurs.join(' | '), { message: 'erreurs de page' })
    .toMatch(/champ actif sans id/);
});

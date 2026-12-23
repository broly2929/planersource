import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { expect, type BrowserContext, type Page } from '@playwright/test';
import { ETAT_ADMIN } from '../etat-session.js';
import { E2E_ADMIN } from './credentials.js';

async function connexionParEcran(page: Page): Promise<void> {
  await page.goto('/connexion');
  await page.getByLabel('Identifiant').fill(E2E_ADMIN.email);
  await page.getByLabel('Mot de passe').fill(E2E_ADMIN.motDePasse);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL('/');
}

/** Cookies de l'état partagé, ou null si le fichier manque, est illisible ou corrompu (D-307 C1) : repli sur l'écran. */
function lireCookiesAdmin(): Parameters<BrowserContext['addCookies']>[0] | null {
  if (!existsSync(ETAT_ADMIN)) return null;
  try {
    const etat = JSON.parse(readFileSync(ETAT_ADMIN, 'utf8')) as {
      cookies?: Parameters<BrowserContext['addCookies']>[0];
    };
    return Array.isArray(etat.cookies) ? etat.cookies : null;
  } catch {
    return null;
  }
}

/**
 * Connecte l'administrateur. D'abord par la session partagée du global-setup (D-194 (4)) : le cookie
 * est posé puis « / » est ouvert. Si la session a été révoquée (déconnexion, changement de mot de passe
 * ou de rôle par une spec), repli sur la connexion par l'écran, puis l'état est réécrit.
 * `E2E_CONNEXION_ECRAN=1` force la connexion par l'écran, sans toucher à l'état.
 */
export async function loginAsAdmin(page: Page): Promise<void> {
  const forcee = process.env.E2E_CONNEXION_ECRAN === '1';
  const cookies = forcee ? null : lireCookiesAdmin();
  if (cookies) {
    await page.context().addCookies(cookies);
    await page.goto('/');
    const accueil = page.getByRole('link', { name: 'Accueil', exact: true });
    await accueil.or(page.getByLabel('Identifiant')).first().waitFor();
    if (await accueil.isVisible()) {
      await expect(page).toHaveURL('/');
      return;
    }
  }
  await connexionParEcran(page);
  if (!forcee) {
    mkdirSync(dirname(ETAT_ADMIN), { recursive: true });
    await page.context().storageState({ path: ETAT_ADMIN });
  }
}

/** Déroule le menu « Préférences » de la barre latérale (D-500) s'il est fermé ; il se referme à chaque page. */
export async function ouvrirPreferences(page: Page): Promise<void> {
  const bouton = page
    .getByRole('complementary')
    .getByRole('button', { name: /^(Préférences|Preferences)$/ });
  await bouton.waitFor();
  if ((await bouton.getAttribute('aria-expanded')) !== 'true') await bouton.click();
  await expect(bouton).toHaveAttribute('aria-expanded', 'true');
}

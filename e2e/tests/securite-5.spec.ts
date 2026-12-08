// Lot securite-5 (D-410) : E2E-1014 à E2E-1016. Le parcours e2e normal tourne sur `vite preview` (D-333), qui ne pose
// pas la CSP : ces tests démarrent l'API réelle (`buildApp` avec `dossierWeb` = le build des e2e) sur un port libre et
// la base du worker, et ouvrent le front servi par elle.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { AddressInfo } from 'node:net';
import { expect, test, type Page } from '@playwright/test';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { buildApp } from '../../packages/api/src/app.js';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { E2E_ADMIN } from './credentials.js';
import { remettreAdminSeul4b } from './lot4b-helpers.js';

const VERSION = (
  JSON.parse(readFileSync(resolve(import.meta.dirname, '../../package.json'), 'utf8')) as {
    version: string;
  }
).version;
const DOSSIER_WEB = resolve(import.meta.dirname, '../.piles/dist');

let pool: pg.Pool;
let app: FastifyInstance;
let url: string;

test.beforeAll(async () => {
  const base = exigerBaseTest(process.env);
  pool = new pg.Pool({ connectionString: base });
  app = buildApp({
    pool,
    config: {
      databaseUrl: base,
      port: 0,
      sessionSecret: 'secret-e2e-securite-5-au-moins-32-caracteres',
      nodeEnv: 'development',
    },
    dossierWeb: DOSSIER_WEB,
  });
  await app.listen({ port: 0, host: '127.0.0.1' });
  url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
});
test.afterAll(async () => {
  await app.close();
  await pool.end();
});
test.beforeEach(async ({ page }) => {
  await remettreAdminSeul4b();
  await page.setViewportSize({ width: 1440, height: 900 });
});

/** Violations CSP relevées : événement du navigateur et messages de la console. */
async function surveillerCsp(page: Page): Promise<string[]> {
  const violations: string[] = [];
  await page.exposeFunction('noterViolationCsp', (m: string) => violations.push(m));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      void (window as unknown as { noterViolationCsp: (m: string) => void }).noterViolationCsp(
        `${e.violatedDirective} : ${e.blockedURI}`,
      );
    });
  });
  page.on('console', (m) => {
    if (/content security policy|violates the following/i.test(m.text()))
      violations.push(`console : ${m.text()}`);
  });
  page.on('pageerror', (e) => {
    if (/content security policy/i.test(e.message)) violations.push(`erreur : ${e.message}`);
  });
  return violations;
}

async function connecter(page: Page): Promise<void> {
  await page.goto(`${url}/connexion`);
  await page.getByLabel('Identifiant').fill(E2E_ADMIN.email);
  await page.getByLabel('Mot de passe').fill(E2E_ADMIN.motDePasse);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page).toHaveURL(`${url}/`);
}

test('E2E-1014 : front servi par l’API sous la CSP : connexion, Accueil, Pilotage et Gantt sans violation', async ({
  page,
}) => {
  const violations = await surveillerCsp(page);
  const reponse = await page.goto(`${url}/connexion`);
  const csp = reponse!.headers()['content-security-policy'] ?? '';
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toMatch(/script-src[^;]*'sha256-/);
  await connecter(page);
  await expect(page.getByRole('link', { name: 'Accueil', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Pilotage', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Pilotage', exact: true })).toBeVisible();
  // Autres écrans à dialogues et à aperçus : les violations sont relevées sur tout le parcours.
  for (const chemin of ['/projets', '/utilisateurs', '/parametres', '/imputations']) {
    await page.goto(`${url}${chemin}`);
    await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible();
  }
  await page.goto(`${url}/utilisateurs?onglet=equipes`);
  await page.getByRole('button', { name: 'Nouvelle équipe' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  const creation = await page.request.post(`${url}/api/projets`, {
    data: { code: 'CSP', nom: 'Projet CSP', date_debut: '2027-01-04' },
  });
  expect(creation.status()).toBe(201);
  const { id } = (await creation.json()) as { id: number };
  const activite = await page.request.post(`${url}/api/projets/${id}/activites`, {
    data: { nom: 'Activité CSP' },
  });
  expect(activite.status()).toBe(201);
  const calcul = await page.request.post(`${url}/api/calcul`, { data: { d0: '2027-01-04' } });
  expect(calcul.ok()).toBeTruthy();
  await page.goto(`${url}/projets/${id}`);
  await page.getByRole('tab', { name: 'Gantt' }).click();
  await page.locator('svg[data-zoom]').waitFor();
  expect(violations, 'violations CSP').toEqual([]);
  await pool.query('DELETE FROM projet');
});

test('E2E-1015 : écran de connexion sans numéro de version ; une fois connecté, pied « v<version> · <commit> »', async ({
  page,
}) => {
  const avecEntete: string[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/api/') && r.headers()['x-planersource-version'] !== undefined)
      avecEntete.push(r.url());
  });
  await page.goto(`${url}/connexion`);
  await expect(page.getByLabel('Identifiant')).toBeVisible();
  expect(await page.locator('body').innerText()).not.toMatch(/\d+\.\d+\.\d+/);
  expect(avecEntete, 'réponses /api avec numéro avant connexion').toEqual([]);
  await connecter(page);
  await expect(
    page.locator('aside').getByText(new RegExp(`^v${VERSION.replaceAll('.', '\\.')} · \\S+$`)),
  ).toBeVisible();
});

test('E2E-1016 : connexion par l’écran sur la même origine acceptée ; Origin étranger refusé (403)', async ({
  page,
}) => {
  await connecter(page);
  const etranger = await page.request.post(`${url}/api/auth/logout`, {
    headers: { Origin: 'http://evil.example' },
  });
  expect(etranger.status()).toBe(403);
  const encore = await page.request.get(`${url}/api/auth/me`);
  expect(encore.status()).toBe(200);
  const propre = await page.request.post(`${url}/api/auth/logout`, { headers: { Origin: url } });
  expect(propre.status()).toBe(204);
});

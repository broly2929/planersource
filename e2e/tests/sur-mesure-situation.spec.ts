// Lots sur-mesure-2 et -5 (D-509, D-512 ; SPEC §12.8 point 13) : E2E-1190, E2E-1191-r1. Interne ou externe, poste et
// site d'origine dans l'onglet « Sur mesure ». Situation saisie à l'écran ; imputations passées par SQL (J est la date réelle du serveur).
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { activiteAvec } from './lot3b-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const ONGLET = '/pilotage?onglet=sur-mesure';
const PAR_SITE = `${ONGLET}&lignes=site,statut&valeur=impute&colonnes=aucun`;

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

const table = (page: Page) => page.getByRole('table', { name: 'Tableau sur mesure' });
const liste = (page: Page, nom: string) => page.getByLabel(nom, { exact: true });
const lignes = (page: Page) =>
  table(page)
    .locator('tr')
    .evaluateAll((trs) =>
      trs.map((tr) =>
        [...tr.querySelectorAll('th, td:not([aria-hidden])')].map((c) =>
          (c.textContent ?? '').trim(),
        ),
      ),
    );

async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef SI', 'chef@si.test', 'chef_de_projet');
  await api.utilisateur('Leader SI', 'leader@si.test', 'leader_metier' as unknown as Role);
  await api.utilisateur('Controle SI', 'controle@si.test', 'controleur_gestion' as unknown as Role);
  const alice = await api.utilisateur('Alice SI', 'alice@si.test', 'ressource', true);
  const p = await api.projet('SI1', 'Projet SI', chef.id);
  await api.affectation(p.id, alice.id);
  const a = await activiteAvec(request, p.id, 'Lot');
  const s = await api.assignation(a.id, alice.id, 4);
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, '2026-01-12', 2), ($1, '2026-02-10', 3)`,
      [s.id],
    );
  } finally {
    await client.end();
  }
}

test('E2E-1190 : site d’origine saisi dans la situation d’une personne, puis lu dans « Sur mesure »', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto('/utilisateurs');
  await page.getByRole('button', { name: 'Modifier Alice SI', exact: true }).click();
  const fiche = page.getByRole('dialog', { name: 'Modifier Alice SI' });
  const section = fiche.getByRole('region', { name: 'Situation' });
  await section.getByRole('button', { name: 'Ajouter une situation' }).click();
  const ajout = page.getByRole('dialog', { name: 'Nouvelle situation' });
  await ajout.getByLabel('Du', { exact: true }).fill('2026/02/01');
  await ajout.getByLabel('Interne ou externe').selectOption({ label: 'Externe' });
  await ajout.getByLabel('Site d’origine').fill('Lyon');
  await ajout.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(ajout).toBeHidden();
  await expect(section.getByRole('columnheader', { name: 'Site d’origine' })).toBeVisible();
  await expect(section.getByRole('row').nth(1)).toContainText('Lyon');
  await section.getByRole('button', { name: 'Modifier la situation du 2026/02/01' }).click();
  const modif = page.getByRole('dialog', { name: 'Modifier la situation' });
  await expect(modif.getByLabel('Site d’origine')).toHaveValue('Lyon');
  await modif.getByLabel('Site d’origine').fill('Nantes');
  await modif.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(modif).toBeHidden();
  await expect(section.getByRole('row').nth(1)).toContainText('Nantes');

  await page.goto(`${ONGLET}&lignes=projet&valeur=impute&colonnes=aucun`);
  await liste(page, 'Ajouter une ligne').selectOption({ label: 'Site d’origine' });
  await expect(table(page).getByRole('columnheader', { name: 'Site d’origine' })).toBeVisible();
  await liste(page, 'Ajouter une ligne').selectOption({ label: 'Interne ou externe' });
  await expect
    .poll(() => lignes(page))
    .toEqual([
      ['Projet', 'Site d’origine', 'Interne ou externe', 'Charge imputée à date'],
      ['SI1 · Projet SI', 'Nantes', 'Externe', '3'],
      ['SI1 · Projet SI', 'Non précisé', 'Non précisé', '2'],
      ['Total', '5'],
    ]);
});

test('E2E-1191-r1 : contrôleur de gestion et leader métier : lignes et exemple « interne ou externe » proposés, tableau affiché', async ({
  page,
  request,
}) => {
  await monde(request);
  for (const compte of ['controle@si.test', 'leader@si.test']) {
    await page.context().clearCookies();
    await connecterAvec(page, compte);
    await page.goto(PAR_SITE);
    await expect(table(page).getByRole('columnheader', { name: 'Site d’origine' })).toBeVisible();
    await expect(page).toHaveURL(/lignes=site,statut/);
    expect(await liste(page, 'Ajouter une ligne').locator('option').allTextContents()).toContain(
      'Poste',
    );
    await liste(page, 'Vue').selectOption({
      label: 'Temps imputé par équipe, interne ou externe, et par projet',
    });
    await expect(page).toHaveURL(/lignes=equipe,statut/);
    await expect(
      table(page).getByRole('columnheader', { name: 'Interne ou externe' }),
    ).toBeVisible();
    await expect(table(page).locator('tfoot tr')).toHaveText(/Total55/);
  }
});

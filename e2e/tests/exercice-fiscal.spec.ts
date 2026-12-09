// Révision E2E-1024-r1 (D-271, D-416) : en « Exercice 2027-2028 », Bob garde sa ligne (total 0), règle actuelle de « Par
// ressource » ; le test attendait l'absence de ligne.
// Lot exercice-fiscal (D-416 ; SPEC §8 « Paramètres (param, D-374) » point 11, §12.7 points 43 à 49 ; CLAUDE.md
// « Parcours IHM ») : E2E-1024 à E2E-1029. Le début de l'exercice est réglé à l'écran (rubrique « Exercice fiscal »),
// l'effet est vérifié dans le Pilotage, le Bilan à date, l'export et les vues. Monde de EXC-6 : calcul au 04/01/2027,
// horloge du navigateur figée au 15/12/2026 (mois courant 12/2026). Le cache des paramètres de l'API est en mémoire :
// la remise à zéro passe par l'API (jamais par la base).
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { equipeApi, utilisateurApi } from './lot6a-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { allerA } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const HORLOGE = '2026-12-15T10:00:00';

async function enBase<T>(f: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    return await f(client);
  } finally {
    await client.end();
  }
}

async function remettre(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
  await request.delete('/api/parametres/logo');
  const p = await request.patch('/api/parametres', {
    data: { nom_organisation: null, exercice_debut: 1 },
  });
  expect(p.ok(), `remise à zéro des paramètres : ${p.status()}`).toBeTruthy();
  await enBase(async (c) => {
    await c.query('DELETE FROM modele_vue');
    await c.query('DELETE FROM taux_journalier');
  });
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page, request }) => {
  await remettre(request);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(HORLOGE);
});
test.afterEach(async ({ request }) => {
  await remettre(request);
});

const rubrique = (page: Page): Locator => page.getByRole('form', { name: 'Exercice fiscal' });
const debutExercice = (page: Page) =>
  rubrique(page).getByLabel("Début de l'exercice", { exact: true });
const periode = (page: Page) => page.getByLabel('Période', { exact: true });
const exercice = (page: Page) => page.getByLabel('Exercice', { exact: true });
const choisie = (l: Locator) => l.locator('option:checked');
const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });
const lienExport = (page: Page) => page.getByRole('link', { name: 'Exporter CSV', exact: true });
const tableau = (page: Page, nom = 'Plan de charge') => page.getByRole('table', { name: nom });
const param = (page: Page, nom: string) => new URL(page.url()).searchParams.get(nom);

async function entetes(t: Locator): Promise<string[]> {
  return (await t.getByRole('columnheader').allTextContents()).map((x) => x.trim());
}
async function moisEntetes(t: Locator): Promise<string[]> {
  return (await entetes(t)).filter((x) => /^\d{2}\/\d{4}$/.test(x));
}
/** Valeur de la case (ligne dont le libellé contient `nom`, colonne d'en-tête `colonne`). */
async function valeur(t: Locator, nom: string, colonne: string): Promise<string> {
  const i = (await entetes(t)).indexOf(colonne);
  expect(i, colonne).toBeGreaterThan(0);
  const ligne = t.locator('tbody tr').filter({ hasText: nom }).first();
  return ((await ligne.locator('th, td').nth(i).textContent()) ?? '').trim();
}

/** Monde de EXC-6. */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const equipe = await equipeApi(request, `Dev ${s}`);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@ex.test`, 'chef_de_projet');
  const alice = await utilisateurApi(request, `Alice ${s}`, `alice-${s}@ex.test`, equipe);
  const bob = await api.utilisateur(`Bob ${s}`, `bob-${s}@ex.test`, 'ressource', true);
  const p1 = await api.projet(`TP1-${s}`, `Projet un ${s}`, chef.id);
  const p2 = await api.projet(`TP2-${s}`, `Projet deux ${s}`, chef.id);
  const patch = await request.fetch(`/api/projets/${p2.id}`, {
    method: 'PATCH',
    data: { date_debut: '2027-04-01' },
  });
  expect(patch.ok(), await patch.text()).toBeTruthy();
  for (const [p, nom, ressource, jours] of [
    [p1, 'Analyse', alice, 2],
    [p1, 'Étude', bob.id, 1],
    [p2, 'Suite', alice, 4],
  ] as const) {
    await api.affectation(p.id, ressource);
    const act = await activiteAvec(request, p.id, `${nom} ${s}`);
    await api.assignation(act.id, ressource, jours);
  }
  await calculer(request, [p1.id, p2.id]);
}

/** Début de l'exercice réglé à avril par l'écran Paramètres. */
async function reglerAvril(page: Page): Promise<void> {
  await allerA(page, 'Paramètres');
  await debutExercice(page).selectOption({ label: 'avril' });
  await rubrique(page).getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(rubrique(page).getByRole('status')).toHaveText('Paramètres enregistrés.');
}

async function choisirColonneTotal(page: Page): Promise<void> {
  await bouton(page, 'Colonnes').click();
  await page.getByRole('menuitemcheckbox', { name: 'Total de la période', exact: true }).click();
  await page.keyboard.press('Escape');
}

test('E2E-1024-r1 : Paramètres « Début de l’exercice » avril à l’écran, puis Pilotage « Exercice » : liste, flèches, 12 mois d’avril à mars, total', async ({
  page,
  request,
}) => {
  await monde(request, '1024');
  await loginAsAdmin(page);
  await allerA(page, 'Paramètres');
  const r = rubrique(page);
  await expect(choisie(debutExercice(page))).toHaveText('janvier');
  await expect(r.getByText('Fin : décembre', { exact: true })).toBeVisible();
  await expect(r.getByText('Exercice en cours : Exercice 2026', { exact: true })).toBeVisible();
  await debutExercice(page).selectOption({ label: 'avril' });
  await expect(r.getByText('Fin : mars', { exact: true })).toBeVisible();
  await expect(
    r.getByText('Exercice en cours : Exercice 2026-2027', { exact: true }),
  ).toBeVisible();
  await r.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(r.getByRole('status')).toHaveText('Paramètres enregistrés.');

  await allerA(page, 'Pilotage');
  await expect(tableau(page)).toBeVisible();
  await periode(page).selectOption({ label: 'Exercice' });
  await expect(page).toHaveURL(/debut=2026-04&periode=exercice/);
  expect(param(page, 'fin')).toBeNull();
  await expect(page.getByLabel('Mois de départ', { exact: true })).toHaveCount(0);
  expect((await exercice(page).locator('option').allTextContents()).map((t) => t.trim())).toEqual([
    'Exercice 2021-2022',
    'Exercice 2022-2023',
    'Exercice 2023-2024',
    'Exercice 2024-2025',
    'Exercice 2025-2026',
    'Exercice 2026-2027',
    'Exercice 2027-2028',
    'Exercice 2028-2029',
  ]);
  await expect(choisie(exercice(page))).toHaveText('Exercice 2026-2027');
  await choisirColonneTotal(page);
  const t = tableau(page);
  await expect.poll(async () => (await moisEntetes(t))[0]).toBe('04/2026');
  const mois = await moisEntetes(t);
  expect(mois).toHaveLength(12);
  expect(mois.at(-1)).toBe('03/2027');
  expect(await valeur(t, 'Alice 1024', 'Total de la période')).toBe('2');
  expect(await valeur(t, 'Bob 1024', 'Total de la période')).toBe('1');

  await bouton(page, 'Exercice suivant').click();
  await expect(page).toHaveURL(/debut=2027-04&periode=exercice/);
  await expect(choisie(exercice(page))).toHaveText('Exercice 2027-2028');
  await expect.poll(async () => (await moisEntetes(t))[0]).toBe('04/2027');
  expect((await moisEntetes(t)).at(-1)).toBe('03/2028');
  expect(await valeur(t, 'Alice 1024', 'Total de la période')).toBe('4');
  // Ressource sans charge sur la période : ligne gardée (règle actuelle de « Par ressource »), total 0.
  expect(await valeur(t, 'Bob 1024', 'Total de la période')).toBe('0');

  await bouton(page, 'Exercice précédent').click();
  await expect(page).toHaveURL(/debut=2026-04&periode=exercice/);
  await exercice(page).selectOption({ label: 'Exercice 2025-2026' });
  await expect(page).toHaveURL(/debut=2025-04&periode=exercice/);
  await expect.poll(async () => (await moisEntetes(t))[0]).toBe('04/2025');
});

test('E2E-1025 : Bilan à date en « Exercice » : liste « Période », 12 mois d’avril à mars, flèches', async ({
  page,
  request,
}) => {
  await monde(request, '1025');
  const a = await request.post('/api/arretes', {
    data: { nom: 'Bilan 1025', date_arrete: '2026-11-30' },
  });
  expect(a.status(), await a.text()).toBe(201);
  await loginAsAdmin(page);
  await reglerAvril(page);
  await allerA(page, 'Pilotage');
  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  const t = tableau(page, 'Bilan');
  await expect(t).toBeVisible();
  expect((await periode(page).locator('option').allTextContents()).map((x) => x.trim())).toEqual([
    '12 mois',
    'Exercice',
  ]);
  await expect(choisie(periode(page))).toHaveText('12 mois');
  await periode(page).selectOption({ label: 'Exercice' });
  await expect(page).toHaveURL(/onglet=arretes&debut=2026-04&periode=exercice/);
  await expect(choisie(exercice(page))).toHaveText('Exercice 2026-2027');
  await expect.poll(async () => (await moisEntetes(t))[0]).toBe('04/2026');
  const mois = await moisEntetes(t);
  expect(mois).toHaveLength(12);
  expect(mois.at(-1)).toBe('03/2027');
  expect(await valeur(t, 'Alice 1025', '01/2027')).toBe('2');
  await bouton(page, 'Exercice suivant').click();
  await expect(page).toHaveURL(/debut=2027-04&periode=exercice/);
  await expect(choisie(exercice(page))).toHaveText('Exercice 2027-2028');
});

test('E2E-1026 : export en « Exercice 2026-2027 » : pilotage-2026-04.csv, mois 04/2026 à 03/2027 ; Bilan à date : mêmes mois', async ({
  page,
  request,
}) => {
  await monde(request, '1026');
  const a = await request.post('/api/arretes', {
    data: { nom: 'Bilan 1026', date_arrete: '2026-11-30' },
  });
  expect(a.status(), await a.text()).toBe(201);
  await loginAsAdmin(page);
  await reglerAvril(page);
  await allerA(page, 'Pilotage');
  await periode(page).selectOption({ label: 'Exercice' });
  await expect(page).toHaveURL(/debut=2026-04&periode=exercice/);
  await expect(lienExport(page)).toHaveAttribute('href', /debut=2026-04&/);
  await expect(lienExport(page)).not.toHaveAttribute('href', /fin=|periode=/);
  const [f] = await Promise.all([page.waitForEvent('download'), lienExport(page).click()]);
  expect(f.suggestedFilename()).toBe('pilotage-2026-04.csv');
  const texte = await readFile((await f.path())!, 'utf8');
  const mois = texte
    .slice(1)
    .split('\r\n')[0]!
    .split(';')
    .filter((c) => /^\d{2}\/\d{4}$/.test(c));
  expect(mois).toHaveLength(12);
  expect(mois[0]).toBe('04/2026');
  expect(mois.at(-1)).toBe('03/2027');

  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  await expect(tableau(page, 'Bilan')).toBeVisible();
  await expect(choisie(periode(page))).toHaveText('Exercice');
  await expect(lienExport(page)).toHaveAttribute('href', /debut=2026-04&.*arrete=\d+/);
  await expect(lienExport(page)).not.toHaveAttribute('href', /fin=|periode=/);
});

test('E2E-1027 : vue enregistrée en « Exercice » rouverte sur l’exercice en cours ; vue sans période : période inchangée', async ({
  page,
  request,
}) => {
  await monde(request, '1027');
  const v = await request.post('/api/modeles-vue', {
    data: { nom: 'Vue projet', affichage: 'charge', regroupement: 'projet', colonnes: [] },
  });
  expect(v.status(), await v.text()).toBe(201);
  await loginAsAdmin(page);
  await reglerAvril(page);
  await allerA(page, 'Pilotage');
  await periode(page).selectOption({ label: 'Exercice' });
  await bouton(page, 'Exercice suivant').click();
  await expect(page).toHaveURL(/debut=2027-04&periode=exercice/);
  await bouton(page, 'Enregistrer la vue').click();
  const dialogue = page.getByRole('dialog', { name: 'Enregistrer la vue' });
  await dialogue.getByLabel('Nom').fill('Vue exercice');
  await dialogue.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dialogue).toBeHidden();
  const lignes = await enBase(
    async (c) =>
      (await c.query('SELECT nom, periode FROM modele_vue ORDER BY nom')).rows as {
        nom: string;
        periode: string | null;
      }[],
  );
  expect(lignes).toEqual([
    { nom: 'Vue exercice', periode: 'exercice' },
    { nom: 'Vue projet', periode: null },
  ]);

  await periode(page).selectOption({ label: '12 mois' });
  await expect(page).not.toHaveURL(/periode=/);
  await page.reload();
  await expect(tableau(page)).toBeVisible();
  await page.getByLabel('Vue', { exact: true }).selectOption({ label: 'Vue exercice' });
  await expect(page).toHaveURL(/debut=2026-04&periode=exercice/);
  await expect(choisie(periode(page))).toHaveText('Exercice');
  await expect(choisie(exercice(page))).toHaveText('Exercice 2026-2027');

  await page.getByLabel('Vue', { exact: true }).selectOption({ label: 'Vue projet' });
  await expect(page).toHaveURL(/regroupement=projet/);
  await expect(page).toHaveURL(/debut=2026-04&periode=exercice/);
  await expect(choisie(exercice(page))).toHaveText('Exercice 2026-2027');
});

test('E2E-1028 : « Rétablir l’organisation par défaut » ne change pas le début de l’exercice', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await reglerAvril(page);
  const nom = await request.patch('/api/parametres', { data: { nom_organisation: 'Acme' } });
  expect(nom.ok()).toBeTruthy();
  await page.reload();
  await page.getByRole('button', { name: "Rétablir l'organisation par défaut" }).click();
  await page
    .getByRole('dialog', { name: "Rétablir l'organisation par défaut ?" })
    .getByRole('button', { name: 'Rétablir', exact: true })
    .click();
  await expect(page.getByLabel("Nom de l'organisation")).toHaveValue('');
  await page.reload();
  await expect(choisie(debutExercice(page))).toHaveText('avril');
  await expect(rubrique(page).getByText('Fin : mars', { exact: true })).toBeVisible();
});

test('E2E-1029 : adresse : debut non aligné et fin corrigés sans rechargement ; sans periode, adresse inchangée', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await reglerAvril(page);
  await page.goto('/pilotage?onglet=charge&debut=2026-12&affichage=charge&regroupement=ressource');
  await expect(periode(page)).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { marqueur: number }).marqueur = 1024;
  });
  const changer = (u: string) =>
    page.evaluate((x) => {
      history.pushState(null, '', x);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }, u);
  await changer('/pilotage?onglet=charge&debut=2026-07&periode=exercice');
  await expect(page).toHaveURL(/debut=2026-04&periode=exercice/);
  await changer('/pilotage?onglet=charge&debut=2026-04&fin=2027-12&periode=exercice');
  await expect(page).toHaveURL(/debut=2026-04&periode=exercice/);
  await expect(page).not.toHaveURL(/fin=/);
  await expect(choisie(exercice(page))).toHaveText('Exercice 2026-2027');
  await changer('/pilotage?onglet=charge&debut=2026-07&affichage=charge&regroupement=ressource');
  await expect(page).toHaveURL(
    /\/pilotage\?onglet=charge&debut=2026-07&affichage=charge&regroupement=ressource$/,
  );
  await expect(page.getByLabel('Mois de départ', { exact: true })).toHaveValue('2026-07');
  expect(await page.evaluate(() => (window as unknown as { marqueur?: number }).marqueur)).toBe(
    1024,
  );
});

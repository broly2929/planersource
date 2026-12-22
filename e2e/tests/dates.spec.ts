// Lot dates (D-473 ; SPEC §8 point 13) : E2E-1106 à E2E-1109. Champs de date au format AAAA/MM/JJ, saisie à l'écran,
// effet vérifié dans la liste des jours fériés du calendrier.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin } from './helpers.js';
import { utilisateurApi } from './lot6a-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

async function connecter(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
}

async function remettre(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('DELETE FROM taux_journalier');
  } finally {
    await client.end();
  }
  await remettreAdminSeul6b();
}

test.beforeEach(remettre);
test.afterEach(async ({ request }) => {
  await connecter(request);
  expect((await request.patch('/api/auth/langue', { data: { langue: null } })).ok()).toBeTruthy();
  await remettre();
});

async function calendrier(request: APIRequestContext, nom: string): Promise<number> {
  await connecter(request);
  const r = await request.post('/api/calendriers', {
    data: { nom, jours_travailles: [1, 2, 3, 4, 5] },
  });
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { id: number }).id;
}

const feries = async (request: APIRequestContext, id: number) =>
  ((await (await request.get(`/api/calendriers/${id}`)).json()) as { feries: { jour: string }[] })
    .feries;

async function ouvrir(page: Page, id: number) {
  await loginAsAdmin(page);
  await page.goto(`/calendriers/${id}`);
  await page.getByRole('button', { name: 'Ajouter un jour férié' }).click();
  const dialogue = page.getByRole('dialog', { name: 'Ajouter un jour férié' });
  await expect(dialogue).toBeVisible();
  return { dialogue, champ: dialogue.getByLabel('Date', { exact: true }) };
}

test('E2E-1106 : jour férié saisi « 20270501 » : 2027/05/01 dans la case et la liste ; date impossible : message, rien n’est envoyé', async ({
  page,
  request,
}) => {
  const id = await calendrier(request, 'Calendrier 1106');
  const { dialogue, champ } = await ouvrir(page, id);
  const envois: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && r.url().endsWith('/feries')) envois.push(r.url());
  });
  await expect(champ).toHaveAttribute('placeholder', 'AAAA/MM/JJ');

  await champ.pressSequentially('20270230');
  await expect(champ).toHaveValue('2027/02/30');
  await dialogue.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(dialogue.getByText('Date attendue au format AAAA/MM/JJ.')).toBeVisible();
  await expect(champ).toHaveAttribute('aria-invalid', 'true');
  await expect(dialogue).toBeVisible();
  expect(envois).toEqual([]);
  expect(await feries(request, id)).toEqual([]);

  await champ.fill('');
  await champ.pressSequentially('20270501');
  await expect(champ).toHaveValue('2027/05/01');
  await dialogue.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(dialogue).toBeHidden();
  await expect(page.getByRole('cell', { name: '2027/05/01', exact: true })).toBeVisible();
  expect((await feries(request, id)).map((f) => f.jour)).toEqual(['2027-05-01']);
});

test('E2E-1107 : « Ouvrir le sélecteur » : la date choisie remplit la case ; Échap demande confirmation ; enregistrée', async ({
  page,
  request,
}) => {
  const id = await calendrier(request, 'Calendrier 1107');
  const { dialogue, champ } = await ouvrir(page, id);
  await dialogue.getByRole('button', { name: 'Ouvrir le sélecteur' }).click();
  // Le calendrier du navigateur est hors de la page : ses choix sont posés sur le champ natif qui le porte.
  const choisir = (jour: string) =>
    dialogue.locator('input[data-selecteur]').evaluate((el: HTMLInputElement, j) => {
      el.value = j;
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }, jour);
  await choisir('2027-07-14');
  await expect(champ).toHaveValue('2027/07/14');
  // Deux choix dans une même ouverture, dont un retour à la date de départ : la date montrée est celle enregistrée.
  await dialogue.getByRole('button', { name: 'Ouvrir le sélecteur' }).click();
  await choisir('2027-07-15');
  await expect(champ).toHaveValue('2027/07/15');
  await choisir('2027-07-14');
  await expect(champ).toHaveValue('2027/07/14');
  await champ.focus();
  await page.keyboard.press('Escape'); // ferme le calendrier s'il est resté ouvert
  const garde = page.getByText('Abandonner les modifications ?');
  if (!(await garde.isVisible())) await page.keyboard.press('Escape');
  await expect(garde).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(champ).toHaveValue('2027/07/14');
  await dialogue.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(page.getByRole('cell', { name: '2027/07/14', exact: true })).toBeVisible();
  expect((await feries(request, id)).map((f) => f.jour)).toEqual(['2027-07-14']);
});

test('E2E-1108 : en anglais : même format, rappel et message traduits ; « 01/05/2027 » compris comme le 1er mai', async ({
  page,
  request,
}) => {
  const id = await calendrier(request, 'Calendrier 1108');
  await loginAsAdmin(page); // écran attendu en français ; la langue du compte change ensuite
  expect((await request.patch('/api/auth/langue', { data: { langue: 'en' } })).ok()).toBeTruthy();
  await page.goto(`/calendriers/${id}`);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await page.getByRole('button', { name: 'Add a public holiday' }).click();
  const dialogue = page.getByRole('dialog');
  const champ = dialogue.getByLabel('Date', { exact: true });
  await expect(champ).toHaveAttribute('placeholder', 'YYYY/MM/DD');
  await champ.fill('tomorrow');
  await champ.blur();
  await expect(dialogue.getByText('Expected date format: YYYY/MM/DD.')).toBeVisible();
  await champ.fill('01/05/2027');
  await expect(champ).toHaveValue('2027/05/01');
  await dialogue.getByRole('button', { name: 'Add', exact: true }).click();
  await expect(page.getByRole('cell', { name: '2027/05/01', exact: true })).toBeVisible();
});

test('E2E-1109 : taux journalier : « Au » impossible ou incomplet : message, aucun taux sans fin enregistré ; corrigé, il l’est', async ({
  page,
  request,
}) => {
  await connecter(request);
  const id = await utilisateurApi(request, 'Alice 1109', 'alice1109@dates.test');
  const taux = async () =>
    (await (await request.get(`/api/utilisateurs/${id}/taux`)).json()) as {
      debut: string;
      fin: string | null;
    }[];
  const avant = await taux();
  await loginAsAdmin(page);
  await page.goto('/utilisateurs');
  await page.getByRole('button', { name: 'Modifier Alice 1109', exact: true }).click();
  const r = page.getByRole('dialog').getByRole('region', { name: 'Taux journaliers' });
  await r.getByLabel('Du', { exact: true }).fill('2027/01/01');
  await r.getByLabel('Au', { exact: true }).fill('2027/02/30');
  await r.getByLabel(/^Montant/).fill('500');
  await r.getByRole('button', { name: 'Ajouter le taux' }).click();
  await expect(r.getByText('Date attendue au format AAAA/MM/JJ.')).toBeVisible();
  await r.getByLabel(/^Montant/).press('Enter');
  await expect(r.getByLabel('Au', { exact: true })).toHaveValue('2027/02/30');
  expect(await taux()).toEqual(avant);

  // « 2027/6/3 » est complété par Entrée ; la seconde Entrée ajoute le taux, avec sa fin.
  await r.getByLabel('Au', { exact: true }).fill('2027/6/3');
  await r.getByLabel('Au', { exact: true }).press('Enter');
  await expect(r.getByLabel('Au', { exact: true })).toHaveValue('2027/06/03');
  expect(await taux()).toEqual(avant);
  await r.getByLabel('Au', { exact: true }).press('Enter');
  await expect(r.getByRole('cell', { name: '2027/06/03', exact: true })).toBeVisible();
  expect((await taux()).map((x) => [x.debut, x.fin])).toEqual([['2027-01-01', '2027-06-03']]);
});

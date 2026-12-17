// Lot selecteur-projet (D-437) : E2E-1053 à E2E-1055 (docs/tests.md, section « Lot selecteur-projet »). Règle recopiée
// de SPEC §3 « Fiche d'un projet : changer de projet (selecteur-projet, D-437) », points 1 à 5.
// Jeu : chef C, chef de P (SPA, racine), P1 (SPB, sous-projet de P) et Q (SPC, racine, créé après P) ; modèles M (SPM)
// et N (SPN) ; contrôleur K. Base « administrateur seul » avant et après chaque test.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LOGIN_C = 'c@spj.test';
const LOGIN_K = 'k@spj.test';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

interface Monde {
  p: number;
  p1: number;
  q: number;
  m: number;
  n: number;
}

async function monde(request: APIRequestContext): Promise<Monde> {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef C', LOGIN_C, 'chef_de_projet');
  const p = await api.projet('SPA', 'Projet P', chef.id);
  const r = await request.post('/api/projets', {
    data: {
      code: 'SPB',
      nom: 'Projet P1',
      chef_id: chef.id,
      date_debut: '2027-01-04',
      parent_id: p.id,
    },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  const p1 = (await r.json()) as { id: number };
  const q = await api.projet('SPC', 'Projet Q', chef.id);
  const m = await api.modele('SPM', 'Modèle M');
  const n = await api.modele('SPN', 'Modèle N');
  return { p: p.id, p1: p1.id, q: q.id, m: m.id, n: n.id };
}

const titre = (page: Page) => page.getByRole('heading', { level: 1 });
const boutonTitre = (page: Page, nom: string) =>
  titre(page).getByRole('button', { name: nom, exact: true });
const entrees = (page: Page) => page.getByRole('menuitemradio');

async function ouvrirMenu(page: Page, nom: string): Promise<void> {
  await boutonTitre(page, nom).click();
  await expect(page.getByRole('menu')).toBeVisible();
  await expect(page.getByText('Chargement…')).toHaveCount(0);
}

test('E2E-1053 : chef : fiche de P (Affectations) ; menu du titre P, P1, Q, P coché ; choix de Q : même onglet ; retour arrière : P', async ({
  page,
  request,
}) => {
  const w = await monde(request);
  await connecterAvec(page, LOGIN_C);
  await page.goto(`/projets/${w.p}?onglet=affectations`);
  await expect(titre(page)).toHaveText('Projet P');
  await expect(boutonTitre(page, 'Projet P')).toHaveAttribute('title', 'Changer de projet');
  await ouvrirMenu(page, 'Projet P');
  await expect(entrees(page)).toHaveText(['SPA — Projet P', 'SPB — Projet P1', 'SPC — Projet Q']);
  await expect(entrees(page).nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(entrees(page).nth(2)).toHaveAttribute('aria-checked', 'false');
  await entrees(page).nth(2).click();
  await expect(page).toHaveURL(new RegExp(`/projets/${w.q}\\?onglet=affectations$`));
  await expect(titre(page)).toHaveText('Projet Q');
  await expect(page.getByRole('tab', { name: 'Affectations', selected: true })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(new RegExp(`/projets/${w.p}\\?onglet=affectations$`));
  await expect(titre(page)).toHaveText('Projet P');
});

test('E2E-1054 : administrateur : fiche du modèle M ; menu : modèles seuls ; choix de N', async ({
  page,
  request,
}) => {
  const w = await monde(request);
  await loginAsAdmin(page);
  await page.goto(`/projets/${w.m}`);
  await expect(titre(page)).toHaveText('Modèle M');
  await ouvrirMenu(page, 'Modèle M');
  await expect(entrees(page)).toHaveText(['SPM — Modèle M', 'SPN — Modèle N']);
  await entrees(page).nth(1).click();
  await expect(page).toHaveURL(new RegExp(`/projets/${w.n}$`));
  await expect(titre(page)).toHaveText('Modèle N');
});

test('E2E-1055 : contrôleur : fiche de P (Gantt) ; menu présent avec P, P1, Q ; choix de Q, onglet Gantt', async ({
  page,
  request,
}) => {
  const w = await monde(request);
  const api = await preparer(request);
  await api.utilisateur('Contrôleur K', LOGIN_K, 'controleur_gestion' as unknown as Role);
  await connecterAvec(page, LOGIN_K);
  await page.goto(`/projets/${w.p}?onglet=gantt`);
  await expect(titre(page)).toHaveText('Projet P');
  await ouvrirMenu(page, 'Projet P');
  await expect(entrees(page)).toHaveText(['SPA — Projet P', 'SPB — Projet P1', 'SPC — Projet Q']);
  await entrees(page).nth(2).click();
  await expect(page).toHaveURL(new RegExp(`/projets/${w.q}\\?onglet=gantt$`));
  await expect(titre(page)).toHaveText('Projet Q');
  await expect(page.getByRole('tab', { name: 'Gantt', selected: true })).toBeVisible();
});

test('E2E-1056 : chef : menu ouvert une fois, puis « Modifier le projet » renomme P ; le menu rouvert affiche le nouveau nom', async ({
  page,
  request,
}) => {
  const w = await monde(request);
  await connecterAvec(page, LOGIN_C);
  await page.goto(`/projets/${w.p}`);
  await ouvrirMenu(page, 'Projet P');
  await expect(entrees(page).nth(0)).toHaveText('SPA — Projet P');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await page.getByRole('button', { name: 'Modifier le projet' }).click();
  const dialogue = page.getByRole('dialog');
  await dialogue.getByLabel('Nom').fill('Projet P renommé');
  await dialogue.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialogue).toHaveCount(0);
  await expect(titre(page)).toHaveText('Projet P renommé');
  await ouvrirMenu(page, 'Projet P renommé');
  await expect(entrees(page).nth(0)).toHaveText('SPA — Projet P renommé');
});

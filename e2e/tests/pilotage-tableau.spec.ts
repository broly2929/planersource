// Révisions -r2 (D-399, D-271) : E2E-902 passe de -r1 à -r2 (flèches : Charge, Réalisé / Reste, Coût) et E2E-907 passe de -r1 à -r2 (le leader métier voit la bascule, sans « Coût »).
// Lot arretes-2 (D-339 ; SPEC §12.7 points 6 à 10 et 14) : E2E-902 à E2E-908. Tableau unique de Pilotage : bascule
// « Afficher : Charge | Réalisé / Reste | Coût » (Réalisé / Reste depuis D-399), liste « Regroupement », menu « Colonnes », « Exporter CSV », adresses, largeur.
// Base « administrateur seul » avant et après chaque test, données posées par l'API, calcul depuis D0 = 04/01/2027.
// Monde : Alice (taux 600) : « Analyse » 2 j sur TB1 ; Bob (taux 400) : « Étude » 1 j sur TB1 (OTP-TB1) et « Recette » 2 j
// sur TB2. Janvier 2027 : TB1 = 3 j (1 200 € + 400 €), TB2 = 2 j (800 €).
// Contrat des écrans (phase verte) :
//   - bascule `radiogroup` « Afficher » (radios « Charge », « Réalisé / Reste » et « Coût ») ; liste « Regroupement » (« Par ressource »,
//     « Par projet ») ; bouton « Colonnes » (menu : `menuitemcheckbox` par colonne, `menuitem` « Monter <colonne> » et
//     « Descendre <colonne> », « Rétablir l'affichage par défaut ») ; lien « Exporter CSV » ;
//   - table « Plan de charge » dans la région « Plan de charge » ; boutons « Déplier <projet> » et
//     « Déplier <wbs> <activité> de <projet> » ; dernière ligne « Total » en « Par projet ».
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;
const ADRESSE = '/pilotage?onglet=charge&debut=2027-01';
const NBSP = ' ';

/** Taux supprimés avant la remise à zéro : la clé étrangère de `taux_journalier` bloque la suppression des comptes. */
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
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettre);

const table = (page: Page) => page.getByRole('table', { name: 'Plan de charge' });
const lignes = (page: Page) => table(page).locator('tbody tr');
const ligne = (page: Page, texte: string) => lignes(page).filter({ hasText: texte });
const cellules = (l: Locator) => l.locator('th, td');
const bascule = (page: Page) => page.getByRole('radiogroup', { name: 'Afficher', exact: true });
const regroupement = (page: Page) => page.getByLabel('Regroupement', { exact: true });
const boutonColonnes = (page: Page) => page.getByRole('button', { name: 'Colonnes', exact: true });
const caseColonne = (page: Page, nom: string) =>
  page.getByRole('menuitemcheckbox', { name: nom, exact: true });
const action = (page: Page, nom: string) => page.getByRole('menuitem', { name: nom, exact: true });
const lienExport = (page: Page) => page.getByRole('link', { name: 'Exporter CSV', exact: true });
const entetes = async (page: Page) =>
  (await table(page).getByRole('columnheader').allTextContents()).map((t) => t.trim());
const textes = async (l: Locator) => (await cellules(l).allTextContents()).map((t) => t.trim());
/** « 1 200,00 € » (formatMontant). */
const euros = (n: number): string => {
  const [e, d] = n.toFixed(2).split('.') as [string, string];
  return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)},${d}${NBSP}€`;
};

async function poserTaux(request: APIRequestContext, id: number, montant: number) {
  const r = await request.post(`/api/utilisateurs/${id}/taux`, {
    data: { debut: '2000-01-01', montant },
  });
  expect(r.status(), await r.text()).toBe(201);
}

async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@tb.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@tb.test`, 'ressource', true);
  const bob = await api.utilisateur(`Bob ${s}`, `bob-${s}@tb.test`, 'ressource', true);
  await poserTaux(request, alice.id, 600);
  await poserTaux(request, bob.id, 400);
  const p1 = await api.projet(`TB1-${s}`, `Projet un ${s}`, chef.id);
  const p2 = await api.projet(`TB2-${s}`, `Projet deux ${s}`, chef.id);
  const patch = await request.fetch(`/api/projets/${p1.id}`, {
    method: 'PATCH',
    data: { otp: 'OTP-TB1' },
  });
  expect(patch.ok(), await patch.text()).toBeTruthy();
  for (const [p, nom, ressource, jours] of [
    [p1, 'Analyse', alice, 2],
    [p1, 'Étude', bob, 1],
    [p2, 'Recette', bob, 2],
  ] as const) {
    await api.affectation(p.id, ressource.id);
    const a = await activiteAvec(request, p.id, `${nom} ${s}`);
    await api.assignation(a.id, ressource.id, jours);
  }
  await calculer(request, [p1.id, p2.id]);
  return { api, chef, alice, bob, p1, p2 };
}

test('E2E-902-r2 : bascule « Afficher » : Charge par défaut, flèches du clavier (Charge, Réalisé / Reste, Coût), Coût en euros avec title, adresse, ligne « Disponible » en Charge seulement', async ({
  page,
  request,
}) => {
  const s = '902';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await expect(page).toHaveURL(/affichage=charge&regroupement=ressource/);
  const charge = bascule(page).getByRole('radio', { name: 'Charge', exact: true });
  const cout = bascule(page).getByRole('radio', { name: 'Coût', exact: true });
  const realiseReste = bascule(page).getByRole('radio', { name: 'Réalisé / Reste', exact: true });
  await expect(charge).toBeChecked();
  const alice = ligne(page, `Alice ${s}`).first();
  await expect(cellules(alice).nth(1)).toHaveText('2');
  await expect(ligne(page, 'Disponible')).toHaveCount(2);
  await boutonColonnes(page).click();
  await expect(caseColonne(page, 'Taux du jour')).toHaveCount(0);
  await page.keyboard.press('Escape');
  // E2E-902-r1 (D-363) : Radix rend le focus au bouton « Colonnes » par setTimeout(0) ; l'attendre avant de focaliser la bascule.
  await expect(boutonColonnes(page)).toBeFocused();

  await charge.focus();
  await page.keyboard.press('ArrowRight');
  await expect(realiseReste).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(cout).toBeChecked();
  await expect(page).toHaveURL(/affichage=cout/);
  await expect(cellules(alice).nth(1)).toHaveText(euros(1200));
  await expect(cellules(alice).nth(1)).toHaveAttribute(
    'title',
    `Réalisé ${euros(0)}, reste ${euros(1200)}`,
  );
  await expect(ligne(page, 'Disponible')).toHaveCount(0);
  await boutonColonnes(page).click();
  await expect(caseColonne(page, 'Taux du jour')).toHaveCount(1);
  await caseColonne(page, 'Taux du jour').click();
  await page.keyboard.press('Escape');
  await expect(boutonColonnes(page)).toBeFocused();
  await expect(cellules(alice).nth(1)).toHaveText(`${euros(600)} (propre)`);

  await cout.focus();
  await page.keyboard.press('ArrowLeft');
  await expect(realiseReste).toBeChecked();
  await page.keyboard.press('ArrowLeft');
  await expect(charge).toBeChecked();
  await expect(page).toHaveURL(/affichage=charge/);
  await expect(ligne(page, 'Disponible')).toHaveCount(2);
});

test('E2E-903 : « Par projet » : projets triés, OTP en texte secondaire, déplier projet puis activité, « Tout déplier », ligne « Total »', async ({
  page,
  request,
}) => {
  const s = '903';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await regroupement(page).selectOption({ label: 'Par projet' });
  await expect(page).toHaveURL(/regroupement=projet/);
  expect(await entetes(page)).toEqual([
    'Projet',
    'Total de la période',
    ...Array.from({ length: 12 }, (_, i) => `2027/${String(i + 1).padStart(2, '0')}`),
  ]);
  // Tout replié : une ligne par projet (TB1 avant TB2), puis « Total ».
  await expect(lignes(page)).toHaveCount(3);
  const p1 = lignes(page).nth(0);
  await expect(p1).toContainText(`Projet un ${s}`);
  await expect(p1).toContainText('OTP-TB1');
  expect((await textes(p1))[1]).toBe('3');
  expect((await textes(p1))[2]).toBe('3');
  expect((await textes(lignes(page).nth(1)))[1]).toBe('2');
  const total = lignes(page).last();
  await expect(cellules(total).first()).toHaveText('Total');
  expect((await textes(total)).slice(1, 3)).toEqual(['5', '5']);

  await page.getByRole('button', { name: `Déplier Projet un ${s}`, exact: true }).click();
  await expect(ligne(page, `Analyse ${s}`)).toHaveCount(1);
  await expect(ligne(page, `Étude ${s}`)).toHaveCount(1);
  await expect(ligne(page, `Alice ${s}`)).toHaveCount(0);
  await page
    .getByRole('button', { name: `Déplier 1 Analyse ${s} de Projet un ${s}`, exact: true })
    .click();
  await expect(ligne(page, `Alice ${s}`)).toHaveCount(1);
  expect((await textes(ligne(page, `Alice ${s}`)))[1]).toBe('2');

  // Partiellement déplié : le bouton propose encore « Tout déplier » ; il ouvre tous les niveaux.
  await page.getByRole('button', { name: 'Tout déplier', exact: true }).click();
  // Deux projets, trois activités, trois ressources, plus « Total ».
  await expect(lignes(page)).toHaveCount(2 + 3 + 3 + 1);
  await expect(ligne(page, `Bob ${s}`)).toHaveCount(2);
  await page.getByRole('button', { name: 'Tout replier', exact: true }).click();
  await expect(lignes(page)).toHaveCount(3);
});

test('E2E-904-r1 : menu « Colonnes » : ajouter l’OTP, le monter puis le descendre, focus, rétablir l’affichage par défaut', async ({
  page,
  request,
}) => {
  const s = '904';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await regroupement(page).selectOption({ label: 'Par projet' });
  await expect(table(page)).toBeVisible();
  await boutonColonnes(page).click();
  await expect(caseColonne(page, 'Total de la période')).toBeChecked();
  await expect(caseColonne(page, "Code d'imputation")).not.toBeChecked();
  await expect(caseColonne(page, 'Début planifié (projet)')).toHaveCount(1);
  await expect(caseColonne(page, 'Début planifié (activité)')).toHaveCount(1);
  await expect(caseColonne(page, 'Taux du jour')).toHaveCount(0);
  await caseColonne(page, "Code d'imputation").click();
  await expect(caseColonne(page, "Code d'imputation")).toBeChecked();
  expect((await entetes(page)).slice(0, 3)).toEqual([
    'Projet',
    'Total de la période',
    "Code d'imputation",
  ]);
  await expect(cellules(ligne(page, `Projet un ${s}`).first()).nth(2)).toHaveText('OTP-TB1');
  await expect(cellules(ligne(page, `Projet deux ${s}`).first()).nth(2)).toHaveText('—');

  // Bornes : « Monter Total » et « Descendre OTP » désactivés.
  await expect(action(page, 'Monter Total de la période')).toHaveAttribute('aria-disabled', 'true');
  await expect(action(page, "Descendre Code d'imputation")).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await action(page, "Monter Code d'imputation").click();
  expect((await entetes(page)).slice(0, 3)).toEqual([
    'Projet',
    "Code d'imputation",
    'Total de la période',
  ]);
  // « Monter OTP » est devenu inactif : le focus passe à « Descendre OTP » de la même entrée.
  await expect(action(page, "Descendre Code d'imputation")).toBeFocused();
  await action(page, "Descendre Code d'imputation").click();
  expect((await entetes(page)).slice(0, 3)).toEqual([
    'Projet',
    'Total de la période',
    "Code d'imputation",
  ]);
  await expect(action(page, "Descendre Code d'imputation")).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await expect(action(page, "Monter Code d'imputation")).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(boutonColonnes(page)).toBeFocused();
  await boutonColonnes(page).click();
  await action(page, "Rétablir l'affichage par défaut").click();
  await page.keyboard.press('Escape');
  expect((await entetes(page)).slice(0, 3)).toEqual(['Projet', 'Total de la période', '2027/01']);
});

test('E2E-905-r1 : le choix de colonnes est gardé par compte et par regroupement, après déconnexion et reconnexion', async ({
  page,
  request,
}) => {
  const s = '905';
  const m = await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await regroupement(page).selectOption({ label: 'Par projet' });
  await boutonColonnes(page).click();
  await caseColonne(page, "Code d'imputation").click();
  await page.keyboard.press('Escape');
  await regroupement(page).selectOption({ label: 'Par ressource' });
  await boutonColonnes(page).click();
  await caseColonne(page, 'Équipe').click();
  await page.keyboard.press('Escape');
  expect((await entetes(page)).slice(0, 2)).toEqual(['Ressource', 'Équipe']);

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await loginAsAdmin(page);
  await page.goto(`${ADRESSE}&affichage=charge&regroupement=projet`);
  await expect(table(page)).toBeVisible();
  expect((await entetes(page)).slice(0, 3)).toEqual([
    'Projet',
    'Total de la période',
    "Code d'imputation",
  ]);
  await page.goto(`${ADRESSE}&affichage=charge&regroupement=ressource`);
  await expect(table(page)).toBeVisible();
  expect((await entetes(page)).slice(0, 2)).toEqual(['Ressource', 'Équipe']);

  // Un autre compte : défaut du regroupement.
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await connecterAvec(page, `chef-${s}@tb.test`);
  await page.goto(`${ADRESSE}&affichage=charge&regroupement=projet`);
  await expect(table(page)).toBeVisible();
  expect((await entetes(page)).slice(0, 3)).toEqual(['Projet', 'Total de la période', '2027/01']);
  expect(m.chef.id).toBeGreaterThan(0);
});

test('E2E-906-r1 : « Exporter CSV » porte la bascule, le regroupement et les colonnes affichées ; vendu en Coût seulement ; contenu du fichier', async ({
  page,
  request,
}) => {
  const s = '906';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await regroupement(page).selectOption({ label: 'Par projet' });
  await expect(table(page)).toBeVisible();
  await expect(lienExport(page)).toHaveAttribute(
    'href',
    '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet&colonnes=mesure.total',
  );
  const [telechargement] = await Promise.all([
    page.waitForEvent('download'),
    lienExport(page).click(),
  ]);
  expect(telechargement.suggestedFilename()).toBe('pilotage-2027-01.csv');
  const texte = await readFile((await telechargement.path())!, 'utf8');
  const l = texte.slice(1, -2).split('\r\n');
  expect(l[0]!.startsWith('Projet;Activité;Ressource;Total de la période;2027/01;')).toBe(true);
  expect(l[1]!.startsWith(`TB1-${s} · Projet un ${s};;;3;3;`)).toBe(true);
  expect(l.at(-1)!.startsWith(`TB2-${s} · Projet deux ${s};1 Recette ${s};Bob ${s};2;2;`)).toBe(
    true,
  );

  // Vendu : coché en Coût, porté par le lien ; en Charge, gardé dans le choix mais absent du lien.
  await bascule(page).getByRole('radio', { name: 'Coût', exact: true }).check();
  await boutonColonnes(page).click();
  await caseColonne(page, 'Vendu (j)').click();
  await page.keyboard.press('Escape');
  await expect(lienExport(page)).toHaveAttribute(
    'href',
    '/api/pilotage/export?debut=2027-01&affichage=cout&regroupement=projet&colonnes=mesure.total,mesure.vendu',
  );
  await bascule(page).getByRole('radio', { name: 'Charge', exact: true }).check();
  await expect(lienExport(page)).toHaveAttribute(
    'href',
    '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet&colonnes=mesure.total',
  );
  // Révision -r13 (D-271) : le tableau se recharge après la bascule ; on attend ses en-têtes au lieu de les lire à l'instant.
  await expect(table(page)).toBeVisible();
  await expect
    .poll(async () => (await entetes(page)).slice(0, 2))
    .toEqual(['Projet', 'Total de la période']);
});

test('E2E-907-r2 : anciennes adresses : onglet=couts devient charge + Coût, `vue` retiré, valeurs inconnues corrigées ; leader métier : bascule sans Coût', async ({
  page,
  request,
}) => {
  const s = '907';
  const m = await monde(request, s);
  const leader = await m.api.utilisateur(`Leader ${s}`, `leader-${s}@tb.test`, LEADER);
  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=couts&debut=2027-01');
  await expect(page).toHaveURL(
    /\/pilotage\?onglet=charge&debut=2027-01&affichage=cout&regroupement=ressource$/,
  );
  await expect(bascule(page).getByRole('radio', { name: 'Coût', exact: true })).toBeChecked();
  await page.goto('/pilotage?onglet=charge&debut=2027-01&vue=detail-activite');
  await expect(page).toHaveURL(
    /\/pilotage\?onglet=charge&debut=2027-01&affichage=charge&regroupement=ressource$/,
  );
  await page.goto('/pilotage?onglet=charge&debut=2027-01&affichage=x&regroupement=y');
  await expect(page).toHaveURL(/affichage=charge&regroupement=ressource$/);
  // Liste « Vue » des modèles de vue (D-353, D-355) : sans modèle, « — Aucune — » seule ; l'ancienne `vue` n'y revient pas.
  await expect(page.getByLabel('Vue', { exact: true }).locator('option')).toHaveText([
    '— Aucune —',
  ]);

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await connecterAvec(page, `leader-${s}@tb.test`);
  await page.goto('/pilotage?onglet=couts&debut=2027-01');
  await expect(page).toHaveURL(/affichage=charge&regroupement=ressource$/);
  await expect(table(page)).toBeVisible();
  await expect(bascule(page).locator('label')).toHaveText(['Charge', 'Réalisé / Reste']);
  await page.goto('/pilotage?onglet=charge&debut=2027-01&affichage=cout');
  await expect(page).toHaveURL(/affichage=charge/);
  await expect(page.getByRole('tab', { name: 'Coûts' })).toHaveCount(0);
  expect(leader.id).toBeGreaterThan(0);
});

test('E2E-908 : toutes les colonnes choisies : la page ne défile pas en horizontal à 1440 ni à 1024 px, la région du tableau défile et se focalise', async ({
  page,
  request,
}) => {
  const s = '908';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(`${ADRESSE}&affichage=cout&regroupement=projet`);
  await expect(table(page)).toBeVisible();
  await boutonColonnes(page).click();
  const cases = page.getByRole('menuitemcheckbox');
  const n = await cases.count();
  expect(n).toBeGreaterThanOrEqual(15);
  for (let i = 0; i < n; i += 1) {
    if ((await cases.nth(i).getAttribute('aria-checked')) !== 'true') await cases.nth(i).click();
  }
  await page.keyboard.press('Escape');
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    const page_ = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      fenetre: window.innerWidth,
    }));
    expect(page_.scroll, `page à ${largeur} px`).toBeLessThanOrEqual(page_.fenetre);
    const region = page.getByRole('region', { name: 'Plan de charge', exact: true });
    await expect(region).toHaveAttribute('tabindex', '0');
    const tailles = await region.evaluate((el) => ({ s: el.scrollWidth, c: el.clientWidth }));
    expect(tailles.s).toBeGreaterThan(tailles.c);
    await region.focus();
    await expect(region).toBeFocused();
  }
});

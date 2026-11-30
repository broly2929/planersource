// Lot plan-de-charge-detail (D-317, SPEC §7 « Vues de charge », points 5 à 7) : E2E-841 à E2E-845.
// Base « administrateur seul » avant et après chaque test. Données posées par l'API (sauf E2E-845, à l'écran),
// planifiées par le calcul de l'API depuis D0 = 04/01/2027 (E2E-845 : calcul à l'écran, horloge fixée au
// 06/01/2027), capacité 1, calendrier par défaut.
// Contrat de l'écran (phase verte) :
//   - onglet « Plan de charge » : liste « Vue » (label visible), options « Synthèse » et « Détail par activité » ;
//   - Détail : bouton « Déplier <projet> de <ressource> » / « Replier … » par ligne de projet, tout replié ;
//     ligne d'activité « <wbs> <nom> », charge arrondie à 1 décimale, `title` = code du projet ;
//   - choix gardé dans localStorage, clé `planersource.pilotage.vue.<id>` ; adresse sans `vue` ;
//   - « Exporter CSV » porte `&vue=detail-activite` dans la vue Détail.
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { bandeauNonCalcule, J06, notification, ouvrirDialogueCalcul } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const ADRESSE = '/pilotage?onglet=charge&debut=2027-01';
const LEADER = 'leader_metier' as unknown as Role;

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

const tableau = (page: Page) => page.getByRole('table', { name: 'Plan de charge' });
const listeVue = (page: Page) => page.getByLabel('Vue', { exact: true });
const ligne = (page: Page, texte: string) =>
  tableau(page).locator('tbody tr').filter({ hasText: texte });
const textes = async (l: Locator) =>
  (await l.locator('th, td').allTextContents()).map((t) => t.trim());

/** Alice, deux projets : DET1 (deux activités, 2 j et 1 j), DET2 (une activité, 3 j) ; calcul depuis D0. */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@pcd.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@pcd.test`, 'ressource', true);
  const p1 = await api.projet(`DET1-${s}`, `Projet détail un ${s}`, chef.id);
  const p2 = await api.projet(`DET2-${s}`, `Projet détail deux ${s}`, chef.id);
  for (const [p, activites] of [
    [
      p1,
      [
        ['Analyse', 2],
        ['Recette', 1],
      ],
    ],
    [p2, [['Développement', 3]]],
  ] as const) {
    await api.affectation(p.id, alice.id);
    for (const [nom, jours] of activites) {
      const a = await activiteAvec(request, p.id, `${nom} ${s}`);
      await api.assignation(a.id, alice.id, jours);
    }
  }
  await calculer(request, [p1.id, p2.id]);
  return { api, chef, alice, p1, p2 };
}

async function choisirDetail(page: Page): Promise<void> {
  await listeVue(page).selectOption({ label: 'Détail par activité' });
  await expect(listeVue(page)).toHaveValue('detail-activite');
}

test('E2E-841 : « Détail par activité » : déplier la ressource puis le projet, lignes « <wbs> <nom> », charge et title ; changement de vue : replis remis à zéro', async ({
  page,
  request,
}) => {
  const s = '841';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(tableau(page)).toBeVisible();
  await expect(listeVue(page)).toHaveValue('synthese');
  expect(await listeVue(page).locator('option').allTextContents()).toEqual([
    'Synthèse',
    'Détail par activité',
  ]);
  // Synthèse : aucun bouton de projet.
  await page.getByRole('button', { name: `Déplier Alice ${s}` }).click();
  await expect(ligne(page, `Projet détail un ${s}`)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Déplier Projet détail/ })).toHaveCount(0);

  await choisirDetail(page);
  // Relecture : tout replié.
  await expect(ligne(page, `Projet détail un ${s}`)).toHaveCount(0);
  await page.getByRole('button', { name: `Déplier Alice ${s}` }).click();
  await expect(ligne(page, `Projet détail un ${s}`)).toBeVisible();
  await expect(ligne(page, `1 Analyse ${s}`)).toHaveCount(0);
  const deplier = page.getByRole('button', {
    name: `Déplier Projet détail un ${s} de Alice ${s}`,
    exact: true,
  });
  await expect(deplier).toHaveAttribute('aria-expanded', 'false');
  await deplier.click();
  await expect(
    page.getByRole('button', { name: `Replier Projet détail un ${s} de Alice ${s}`, exact: true }),
  ).toHaveAttribute('aria-expanded', 'true');

  const analyse = ligne(page, `1 Analyse ${s}`);
  const recette = ligne(page, `2 Recette ${s}`);
  await expect(analyse).toHaveCount(1);
  await expect(recette).toHaveCount(1);
  await expect(ligne(page, `Développement ${s}`)).toHaveCount(0);
  expect((await textes(analyse)).slice(0, 2)).toEqual([`1 Analyse ${s}`, '2']);
  expect((await textes(recette)).slice(0, 2)).toEqual([`2 Recette ${s}`, '1']);
  expect((await textes(ligne(page, `Projet détail un ${s}`))).slice(1, 2)).toEqual(['3']);
  await expect(analyse.locator('th')).toHaveAttribute('title', `DET1-${s}`);
  // Ordre : projet, puis ses activités, puis le projet suivant.
  const ordre = (await tableau(page).locator('tbody tr th').allTextContents()).map((t) => t.trim());
  const i = ordre.findIndex((t) => t.includes(`Projet détail un ${s}`));
  expect(ordre.slice(i + 1, i + 4)).toEqual([
    `1 Analyse ${s}`,
    `2 Recette ${s}`,
    expect.stringContaining(`Projet détail deux ${s}`),
  ]);

  // Retour à la Synthèse puis au Détail : relecture, replis remis à zéro.
  await listeVue(page).selectOption({ label: 'Synthèse' });
  await expect(ligne(page, `1 Analyse ${s}`)).toHaveCount(0);
  await expect(ligne(page, `Projet détail un ${s}`)).toHaveCount(0);
  await choisirDetail(page);
  await expect(ligne(page, `Projet détail un ${s}`)).toHaveCount(0);
  await expect(ligne(page, `1 Analyse ${s}`)).toHaveCount(0);
});

test('E2E-842 : choix gardé après rechargement et reconnexion, propre à chaque compte ; valeur inconnue : Synthèse ; adresse sans vue', async ({
  page,
  request,
}) => {
  const s = '842';
  const { chef } = await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(tableau(page)).toBeVisible();
  await choisirDetail(page);
  expect(new URL(page.url()).searchParams.has('vue')).toBe(false);
  await page.reload();
  await expect(tableau(page)).toBeVisible();
  await expect(listeVue(page)).toHaveValue('detail-activite');
  await page.getByRole('button', { name: `Déplier Alice ${s}` }).click();
  await expect(
    page.getByRole('button', { name: `Déplier Projet détail un ${s} de Alice ${s}` }),
  ).toBeVisible();

  // Déconnexion, reconnexion : choix gardé.
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByLabel('Identifiant')).toBeVisible();
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(listeVue(page)).toHaveValue('detail-activite');

  // Autre compte, même navigateur : Synthèse.
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByLabel('Identifiant')).toBeVisible();
  await connecterAvec(page, `chef-${s}@pcd.test`);
  await page.goto(ADRESSE);
  await expect(tableau(page)).toBeVisible();
  await expect(listeVue(page)).toHaveValue('synthese');

  // Valeur inconnue dans le stockage : Synthèse, aucune erreur.
  const erreurs: string[] = [];
  page.on('pageerror', (e) => erreurs.push(e.message));
  await page.evaluate((id) => {
    localStorage.setItem(`planersource.pilotage.vue.${id}`, 'inconnue');
  }, chef.id);
  await page.reload();
  await expect(tableau(page)).toBeVisible();
  await expect(listeVue(page)).toHaveValue('synthese');
  expect(erreurs).toEqual([]);
});

async function telecharger(page: Page): Promise<{ nom: string; lignes: string[] }> {
  const [t] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Exporter CSV', exact: true }).click(),
  ]);
  const texte = await readFile((await t.path())!, 'utf8');
  return { nom: t.suggestedFilename(), lignes: texte.slice(1, -2).split('\r\n') };
}

test('E2E-843 : export : le fichier téléchargé suit la vue choisie', async ({ page, request }) => {
  const s = '843';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(tableau(page)).toBeVisible();

  const synthese = await telecharger(page);
  expect(synthese.nom).toBe('plan-de-charge-2027-01.csv');
  expect(synthese.lignes.map((l) => l.split(';')[2])).toEqual([
    'Ligne',
    'Charge',
    'Disponible',
    'Écart',
    `DET1-${s} · Projet détail un ${s}`,
    `DET2-${s} · Projet détail deux ${s}`,
  ]);

  await choisirDetail(page);
  await expect(page.getByRole('link', { name: 'Exporter CSV', exact: true })).toHaveAttribute(
    'href',
    /&vue=detail-activite$/,
  );
  const detail = await telecharger(page);
  expect(detail.nom).toBe('plan-de-charge-detail-2027-01.csv');
  expect(detail.lignes.map((l) => l.split(';').slice(2, 4).join(';'))).toEqual([
    'Ligne;01/2027',
    'Charge;6',
    expect.stringMatching(/^Disponible;/),
    expect.stringMatching(/^Écart;/),
    `DET1-${s} · Projet détail un ${s};3`,
    `DET1-${s} · 1 Analyse ${s};2`,
    `DET1-${s} · 2 Recette ${s};1`,
    `DET2-${s} · Projet détail deux ${s};3`,
    `DET2-${s} · 1 Développement ${s};3`,
  ]);
});

test('E2E-844 : leader métier : Détail visible, aucun montant à l’écran ni dans le fichier', async ({
  page,
  request,
}) => {
  const s = '844';
  const { api } = await monde(request, s);
  await api.utilisateur(`Leader ${s}`, `leader-${s}@pcd.test`, LEADER);
  await connecterAvec(page, `leader-${s}@pcd.test`);
  await page.goto(ADRESSE);
  await expect(tableau(page)).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Coûts' })).toHaveCount(0);
  await choisirDetail(page);
  await page.getByRole('button', { name: `Déplier Alice ${s}` }).click();
  await page.getByRole('button', { name: `Déplier Projet détail un ${s} de Alice ${s}` }).click();
  await expect(ligne(page, `1 Analyse ${s}`)).toBeVisible();
  await expect(page.locator('main')).not.toContainText('€');
  const detail = await telecharger(page);
  expect(detail.nom).toBe('plan-de-charge-detail-2027-01.csv');
  expect(detail.lignes.some((l) => l.includes(`DET1-${s} · 1 Analyse ${s}`))).toBe(true);
  expect(detail.lignes.join('\n')).not.toMatch(/€|Coût|Taux|Vendu|Marge/);
});

test('E2E-845 : parcours IHM : activité et assignation créées à l’écran, calcul à l’écran, effet lu dans le Détail', async ({
  page,
  request,
}) => {
  const s = '845';
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@pcd.test`, 'chef_de_projet');
  await api.utilisateur(`Alice ${s}`, `alice-${s}@pcd.test`, 'ressource', true);
  const p = await api.projet(`DET-${s}`, `Projet parcours ${s}`, chef.id);

  await loginAsAdmin(page);
  await page.goto(`/projets/${p.id}`);
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await page.getByRole('button', { name: 'Affecter une ressource' }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Ressource')
    .selectOption({ label: `Alice ${s}` });
  await page.getByRole('dialog').getByRole('button', { name: 'Affecter' }).click();
  await expect(page.getByRole('row', { name: new RegExp(`Alice ${s}`) })).toBeVisible();

  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouvelle activité' }).click();
  await page.getByRole('dialog').getByLabel('Nom').fill(`Étude ${s}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByRole('row', { name: new RegExp(`Étude ${s}`) })).toBeVisible();
  await page.getByRole('button', { name: `Assigner une ressource à Étude ${s}` }).click();
  const assignation = page.getByRole('dialog');
  await assignation.getByLabel('Ressource').selectOption({ label: `Alice ${s}` });
  await assignation.getByLabel('Charge assignée (j)').fill('4');
  await assignation.getByRole('button', { name: 'Assigner' }).click();
  await expect(page.getByRole('row', { name: new RegExp(`Étude ${s}.*Alice ${s}`) })).toBeVisible();

  await page.getByRole('tab', { name: 'Gantt' }).click();
  await expect(bandeauNonCalcule(page)).toBeVisible();
  const dialogue = await ouvrirDialogueCalcul(page);
  await dialogue.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(notification(page, 'Planning calculé.')).toBeVisible();

  await page.getByRole('link', { name: 'Pilotage', exact: true }).click();
  await page.goto(ADRESSE);
  await expect(tableau(page)).toBeVisible();
  await choisirDetail(page);
  await page.getByRole('button', { name: `Déplier Alice ${s}` }).click();
  await page.getByRole('button', { name: `Déplier Projet parcours ${s} de Alice ${s}` }).click();
  const etude = ligne(page, `1 Étude ${s}`);
  await expect(etude).toHaveCount(1);
  expect((await textes(etude)).slice(0, 2)).toEqual([`1 Étude ${s}`, '4']);
});

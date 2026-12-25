// Lot imputation-auto-4 (D-423 ; SPEC §4 « Imputation automatique au temps restant (imputation-auto-4, D-423) », points
// 47, 50 et 52 ; CLAUDE.md « Parcours IHM ») : E2E-1038, E2E-1039. Base « administrateur seul » avant et après chaque
// test. Le serveur et le navigateur partagent la machine : dates relatives au jour réel (fenêtre REGUL ouverte le lundi
// de la semaine courante, capacité 1, taux 100 %).
// Contrat des écrans (phase verte) :
//   - dialogues d'assignation, mode REGUL : sous la case « Imputation automatique » cochée, radios « Taux fixe » (aide
//     « Taux × capacité chaque jour. ») et « Temps restant » (aide « Capacité du jour moins ce qui est saisi ailleurs,
//     absences déduites. ») ; « Temps restant » décoche et masque « Charge depuis le taux » ; refus
//     `temps_restant_unique` : « Cette ressource a déjà une activité au temps restant. » ;
//   - Feuille de temps : badge « Automatique », cases `title` « Imputation automatique (temps restant) ».
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { libelleJour } from './lot4b-helpers.js';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { nav, remettreAdminSeul6b } from './lot6b-helpers.js';
import { avecColonneRessources } from './colonnes-completes.js';

const CASE_TAUX = 'Charge depuis le taux';
const CASE_AUTO = 'Imputation automatique';
const TAUX_FIXE = 'Taux fixe';
const TEMPS_RESTANT = 'Temps restant';
const AIDE_TAUX_FIXE = 'Taux × capacité chaque jour.';
const AIDE_RESTE = 'Capacité du jour moins ce qui est saisi ailleurs, absences déduites.';
const TITRE_RESTE = 'Imputation automatique (temps restant)';
const REFUS = 'Cette ressource a déjà une activité au temps restant.';
const AIDE_CHARGE_RESTE =
  'Recalculée à chaque calcul : capacité laissée libre, plafonnée par le taux.';
const MOTIF_RESTE = 'Reste calculé à chaque calcul : temps restant.';
const EMAIL_CHEF = 'chef@imputation-auto-4.test';
const EMAIL_ALICE = 'alice@imputation-auto-4.test';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const deux = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
const aujourdhui = new Date();
aujourdhui.setHours(12, 0, 0, 0);
const lundi = new Date(aujourdhui);
lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
const plus = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const ouvre = (d: Date) => d.getDay() >= 1 && d.getDay() <= 5;

async function projet(request: APIRequestContext, code: string, nom: string, chefId: number) {
  const p = await request.post('/api/projets', {
    data: { code, nom, chef_id: chefId, date_debut: iso(lundi) },
  });
  expect(p.status(), await p.text()).toBe(201);
  return (await p.json()) as { id: number };
}

async function activite(request: APIRequestContext, projetId: number, data: object) {
  const r = await request.post(`/api/projets/${projetId}/activites`, { data });
  expect(r.status(), await r.text()).toBe(201);
  return (await r.json()) as { id: number };
}

const regul = (nom: string) => ({
  nom,
  mode: 'REGUL',
  debut_valide: iso(lundi),
  fin_valide: iso(plus(lundi, 27)),
});

async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef TR', EMAIL_CHEF, 'chef_de_projet');
  const alice = await api.utilisateur('Alice TR', EMAIL_ALICE, 'ressource', true);
  const px = await projet(request, 'PX', 'Projet X', chef.id);
  const pc = await projet(request, 'PC', 'Programme', chef.id);
  await api.affectation(px.id, alice.id);
  await api.affectation(pc.id, alice.id);
  const x = await activite(request, px.id, { nom: 'Développement X', mode: 'ASAP' });
  const ax = await request.post(`/api/activites/${x.id}/assignations`, {
    data: { ressource_id: alice.id, charge_assignee: 5 },
  });
  expect(ax.status(), await ax.text()).toBe(201);
  const core = await activite(request, pc.id, regul('Core Team'));
  return { api, chef, alice, px, pc, core };
}

async function assignations(request: APIRequestContext, projetId: number) {
  const r = await request.get(`/api/projets/${projetId}/assignations`);
  return (await r.json()) as {
    id: number;
    activite_id: number;
    imputation_auto: boolean;
    imputation_auto_mode: string;
    charge_depuis_taux: boolean;
  }[];
}

async function seDeconnecter(page: Page) {
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);
}

test('E2E-1038 : parcours du porteur : « Temps restant » choisi à l’écran ; saisie de X dans la feuille ; Core Team recalculé sans autre geste ; Plan de charge à jour', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await connecterAvec(page, EMAIL_CHEF);
  await page.goto(`/projets/${m.pc.id}?onglet=planning`);
  await page
    .getByRole('button', { name: 'Assigner une ressource à Core Team', exact: true })
    .click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Ressource').selectOption({ label: 'Alice TR' });
  await d.getByRole('checkbox', { name: CASE_TAUX }).check();
  await d.getByRole('checkbox', { name: CASE_AUTO }).check();
  const fixe = d.getByRole('radio', { name: TAUX_FIXE, exact: true });
  const reste = d.getByRole('radio', { name: TEMPS_RESTANT, exact: true });
  await expect(fixe).toBeChecked();
  await expect(d.getByText(AIDE_TAUX_FIXE, { exact: true })).toBeVisible();
  await expect(d.getByText(AIDE_RESTE, { exact: true })).toBeVisible();
  await reste.check();
  await expect(d.getByRole('checkbox', { name: CASE_TAUX })).toHaveCount(0);
  await expect(d.getByRole('checkbox', { name: CASE_AUTO })).toBeChecked();
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toBeHidden();
  const a = (await assignations(request, m.pc.id))[0]!;
  expect(a).toMatchObject({
    imputation_auto: true,
    imputation_auto_mode: 'reste',
    charge_depuis_taux: false,
  });

  // la ressource : ligne marquée ; saisie de X le lundi ; Core Team recalculé sans autre geste
  await seDeconnecter(page);
  await connecterAvec(page, EMAIL_ALICE);
  await nav(page).getByRole('link', { name: 'Imputations', exact: true }).click();
  const ligne = page.locator(`tr[data-ligne-assignation="${a.id}"]`);
  await expect(ligne.getByText('Automatique', { exact: true })).toBeVisible();
  const caseCore = (j: Date) =>
    page.getByRole('textbox', { name: `1 Core Team, ${libelleJour(j)}`, exact: true });
  await expect(caseCore(lundi)).toHaveAttribute('title', TITRE_RESTE);
  await expect(caseCore(lundi)).toHaveAttribute('aria-disabled', 'true');
  await expect(caseCore(lundi)).toHaveValue('1');
  await page
    .getByRole('textbox', { name: `1 Développement X, ${libelleJour(lundi)}`, exact: true })
    .fill('0,4');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Feuille enregistrée.' })).toBeVisible();
  await expect(caseCore(lundi)).toHaveValue('0,6');

  // Plan de charge : 1 j par jour ouvré jusqu'à aujourd'hui (et non 1,4 j le lundi)
  await seDeconnecter(page);
  await loginAsAdmin(page);
  const mois = `${aujourdhui.getFullYear()}-${deux(aujourdhui.getMonth() + 1)}`;
  let attendu = 0;
  for (let d0 = new Date(lundi); d0 <= aujourdhui; d0 = plus(d0, 1)) {
    if (ouvre(d0) && iso(d0).startsWith(mois)) attendu += 1;
  }
  await page.goto(`/pilotage?onglet=charge&debut=${mois}&affichage=charge&regroupement=ressource`);
  const t = page.getByRole('table', { name: 'Plan de charge' });
  const entete = mois.replace('-', '/');
  await expect(t.getByRole('columnheader', { name: entete, exact: true })).toBeVisible();
  const entetes = (await t.getByRole('columnheader').allTextContents()).map((x) => x.trim());
  const i = entetes.indexOf(entete);
  expect(i, entete).toBeGreaterThan(0);
  const cellule = t
    .locator('tbody tr')
    .filter({ hasText: 'Alice TR' })
    .first()
    .locator('th, td')
    .nth(i);
  await expect(cellule).toHaveText(attendu === 0 ? '' : String(attendu));
});

test('E2E-1039-r1 : « Modifier l’assignation » du Gantt : passage en « Temps restant » enregistré ; seconde activité refusée avec son message', async ({
  page,
  request,
}) => {
  await avecColonneRessources(page);
  const m = await monde(request);
  const r = await request.post(`/api/activites/${m.core.id}/assignations`, {
    data: {
      ressource_id: m.alice.id,
      charge_assignee: 0,
      taux: 100,
      charge_depuis_taux: true,
      imputation_auto: true,
    },
  });
  expect(r.status(), await r.text()).toBe(201);
  const q = await activite(request, m.pc.id, regul('Qualité'));
  const rq = await request.post(`/api/activites/${q.id}/assignations`, {
    data: { ressource_id: m.alice.id, charge_assignee: 0, taux: 30, charge_depuis_taux: true },
  });
  expect(rq.status(), await rq.text()).toBe(201);

  await loginAsAdmin(page);
  await page.goto(`/projets/${m.pc.id}?onglet=gantt`);
  await page
    .getByRole('button', { name: "Modifier l'assignation de Alice TR à Core Team", exact: true })
    .click();
  let d = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  await expect(d.getByRole('radio', { name: TAUX_FIXE, exact: true })).toBeChecked();
  await d.getByRole('radio', { name: TEMPS_RESTANT, exact: true }).check();
  await expect(d.getByRole('checkbox', { name: CASE_TAUX })).toHaveCount(0);
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toBeHidden();
  const lues = await assignations(request, m.pc.id);
  expect(lues.find((x) => x.activite_id === m.core.id)).toMatchObject({
    imputation_auto_mode: 'reste',
    charge_depuis_taux: false,
  });

  await page
    .getByRole('button', { name: "Modifier l'assignation de Alice TR à Qualité", exact: true })
    .click();
  d = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  await d.getByRole('checkbox', { name: CASE_AUTO }).check();
  await d.getByRole('radio', { name: TEMPS_RESTANT, exact: true }).check();
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d.getByText(REFUS, { exact: true })).toBeVisible();
  await expect(d).toBeVisible();
  const apres = (await assignations(request, m.pc.id)).find((x) => x.activite_id === q.id)!;
  expect(apres).toMatchObject({ imputation_auto: false, imputation_auto_mode: 'taux' });
});

test('E2E-1040 : « Temps restant » choisi : charge assignée en lecture seule avec son aide ; onglet « Charge » : reste à faire désactivé, motif du temps restant', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await loginAsAdmin(page);
  await page.goto(`/projets/${m.pc.id}?onglet=planning`);
  await page
    .getByRole('button', { name: 'Assigner une ressource à Core Team', exact: true })
    .click();
  let d = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await d.getByLabel('Ressource').selectOption({ label: 'Alice TR' });
  const charge = d.getByLabel('Charge assignée (j)');
  await expect(charge).not.toHaveAttribute('readonly', /.*/);
  await d.getByRole('checkbox', { name: CASE_TAUX }).check();
  await d.getByRole('checkbox', { name: CASE_AUTO }).check();
  await d.getByRole('radio', { name: TEMPS_RESTANT, exact: true }).check();
  await expect(d.getByRole('group', { name: 'Mode d’imputation automatique' })).toBeVisible();
  await expect(charge).toHaveAttribute('readonly', '');
  await expect(d.getByText(AIDE_CHARGE_RESTE, { exact: true })).toBeVisible();
  await expect(
    d.getByText('Le réalisé est imputé chaque jour : taux × capacité, absences déduites.'),
  ).toHaveCount(0);
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toBeHidden();

  await page.getByRole('button', { name: 'Modifier Core Team', exact: true }).click();
  d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  await d.getByRole('button', { name: /^Modifier l'assignation de Alice TR/ }).click();
  const dm = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  const reste = dm.getByLabel('Reste à faire (j)');
  await expect(reste).toBeDisabled();
  await expect(reste).toHaveAttribute('title', MOTIF_RESTE);
  await expect(dm.getByLabel('Charge assignée (j)')).toHaveAttribute('readonly', '');
});

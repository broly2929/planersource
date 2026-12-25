// Lot imputation-auto (D-418 ; SPEC §4 « Imputation automatique (imputation-auto, D-418) », points 35 et 41 ;
// CLAUDE.md « Parcours IHM ») : E2E-1030 à E2E-1032. Base « administrateur seul » avant et après chaque test. Le
// serveur et le navigateur partagent la machine : les dates sont relatives au jour réel (fenêtre REGUL ouverte le lundi
// de la semaine courante, taux 100 %, capacité 1 : 1 j imputé chaque jour ouvré jusqu'à aujourd'hui).
// Contrat des écrans (phase verte) :
//   - dialogues d'assignation : case « Imputation automatique », visible avec « Charge depuis le taux », cochable seule
//     (D-424 : la cocher coche « Charge depuis le taux »), aide « Le réalisé est imputé chaque jour : taux × capacité, absences
//     déduites. » ; refus `imputation_auto_impossible` : « L'imputation automatique demande la charge depuis le taux,
//     en mode régulier. » ;
//   - Feuille de temps et dialogue « Voir » : badge « Automatique » sur la ligne ; cases `title` « Imputation
//     automatique », `aria-disabled="true"` dans la Feuille de temps.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { libelleJour } from './lot4b-helpers.js';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { nav, remettreAdminSeul6b } from './lot6b-helpers.js';
import { adresseValidation } from './lot4c-helpers.js';
import { avecColonneRessources } from './colonnes-completes.js';

const CASE_TAUX = 'Charge depuis le taux';
const CASE_AUTO = 'Imputation automatique';
const AIDE = 'Le réalisé est imputé chaque jour : taux × capacité, absences déduites.';
const EMAIL_CHEF = 'chef@imputation-auto.test';
const EMAIL_ALICE = 'alice@imputation-auto.test';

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

async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef IA', EMAIL_CHEF, 'chef_de_projet');
  const alice = await api.utilisateur('Alice IA', EMAIL_ALICE, 'ressource', true);
  const p = await request.post('/api/projets', {
    data: { code: 'PIA', nom: 'Programme', chef_id: chef.id, date_debut: iso(lundi) },
  });
  expect(p.status(), await p.text()).toBe(201);
  const projet = (await p.json()) as { id: number };
  await api.affectation(projet.id, alice.id);
  const r = await request.post(`/api/projets/${projet.id}/activites`, {
    data: {
      nom: 'Pilotage',
      mode: 'REGUL',
      debut_valide: iso(lundi),
      fin_valide: iso(plus(lundi, 27)),
    },
  });
  expect(r.status(), await r.text()).toBe(201);
  const regul = (await r.json()) as { id: number };
  return { api, chef, alice, projet, regul };
}

async function assignations(request: APIRequestContext, projetId: number) {
  const r = await request.get(`/api/projets/${projetId}/assignations`);
  return (await r.json()) as { id: number; activite_id: number; imputation_auto: boolean }[];
}

async function seDeconnecter(page: Page) {
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);
}

test('E2E-1030-r2 : parcours : le chef coche la case dans le dialogue du Planning ; ligne « Automatique » en lecture seule dans la feuille de la ressource ; réalisé au Plan de charge', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await connecterAvec(page, EMAIL_CHEF);
  await page.goto(`/projets/${m.projet.id}?onglet=planning`);
  await page
    .getByRole('button', { name: 'Assigner une ressource à Pilotage', exact: true })
    .click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Ressource').selectOption({ label: 'Alice IA' });
  const auto = d.getByRole('checkbox', { name: CASE_AUTO });
  await expect(auto).toBeVisible();
  await expect(auto).toBeEnabled();
  await auto.check();
  await expect(d.getByRole('checkbox', { name: CASE_TAUX })).toBeChecked();
  await expect(d.getByText(AIDE, { exact: true })).toBeVisible();
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toBeHidden();
  const [a] = await assignations(request, m.projet.id);
  expect(a!.imputation_auto).toBe(true);

  // la ressource : ligne marquée, cases en lecture seule
  await seDeconnecter(page);
  await connecterAvec(page, EMAIL_ALICE);
  await nav(page).getByRole('link', { name: 'Imputations', exact: true }).click();
  const ligne = page.locator(`tr[data-ligne-assignation="${a!.id}"]`);
  await expect(ligne.getByText('Automatique', { exact: true })).toBeVisible();
  for (let k = 0; k < 7; k += 1) {
    const jour = plus(lundi, k);
    const c = page.getByRole('textbox', { name: `1 Pilotage, ${libelleJour(jour)}`, exact: true });
    await expect(c).toHaveAttribute('aria-disabled', 'true');
    await expect(c).toHaveAttribute('title', CASE_AUTO);
    await expect(c).toHaveValue(ouvre(jour) && jour <= aujourdhui ? '1' : '');
  }

  // le réalisé au Plan de charge (aucun calcul : la charge du mois est le réalisé)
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
  // Révision E2E-1030-r1 (D-271) : en-têtes lus après l'affichage du tableau (lecture asynchrone)
  await expect(t.getByRole('columnheader', { name: entete, exact: true })).toBeVisible();
  const entetes = (await t.getByRole('columnheader').allTextContents()).map((x) => x.trim());
  const i = entetes.indexOf(entete);
  expect(i, entete).toBeGreaterThan(0);
  const cellule = t
    .locator('tbody tr')
    .filter({ hasText: 'Alice IA' })
    .first()
    .locator('th, td')
    .nth(i);
  await expect(cellule).toHaveText(attendu === 0 ? '' : String(attendu));
});

test('E2E-1031-r2 : dialogue « Modifier l’assignation » du Gantt : case cochée et enregistrée ; activité ETAL : case absente', async ({
  page,
  request,
}) => {
  await avecColonneRessources(page);
  const m = await monde(request);
  const r = await request.post(`/api/activites/${m.regul.id}/assignations`, {
    data: { ressource_id: m.alice.id, charge_assignee: 0, taux: 30, charge_depuis_taux: true },
  });
  expect(r.status(), await r.text()).toBe(201);
  const j1 = await request.post(`/api/projets/${m.projet.id}/jalons`, {
    data: { nom: 'Début', type: 'fixe', date_validee: iso(lundi) },
  });
  const j2 = await request.post(`/api/projets/${m.projet.id}/jalons`, {
    data: { nom: 'Fin', type: 'fixe', date_validee: iso(plus(lundi, 27)) },
  });
  const e = await request.post(`/api/projets/${m.projet.id}/activites`, {
    data: {
      nom: 'Qualité',
      mode: 'ETAL',
      borne_apres_id: ((await j1.json()) as { id: number }).id,
      borne_avant_id: ((await j2.json()) as { id: number }).id,
    },
  });
  expect(e.status(), await e.text()).toBe(201);
  const etal = (await e.json()) as { id: number };
  const re = await request.post(`/api/activites/${etal.id}/assignations`, {
    data: { ressource_id: m.alice.id, charge_assignee: 0, taux: 30, charge_depuis_taux: true },
  });
  expect(re.status(), await re.text()).toBe(201);

  await loginAsAdmin(page);
  await page.goto(`/projets/${m.projet.id}?onglet=gantt`);
  await page
    .getByRole('button', { name: "Modifier l'assignation de Alice IA à Pilotage", exact: true })
    .click();
  let d = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  const auto = d.getByRole('checkbox', { name: CASE_AUTO });
  await expect(auto).toBeEnabled();
  await expect(auto).not.toBeChecked();
  await auto.check();
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toBeHidden();
  const lues = await assignations(request, m.projet.id);
  expect(lues.find((x) => x.activite_id === m.regul.id)!.imputation_auto).toBe(true);

  await page
    .getByRole('button', { name: "Modifier l'assignation de Alice IA à Qualité", exact: true })
    .click();
  d = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  // Révision E2E-1031-r1 (D-419) : en ETAL la case est absente (avant : cochable, refus affiché)
  await expect(d.getByRole('checkbox', { name: CASE_TAUX })).toBeVisible();
  await expect(d.getByRole('checkbox', { name: CASE_AUTO })).toHaveCount(0);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toBeHidden();
  expect(
    (await assignations(request, m.projet.id)).find((x) => x.activite_id === etal.id)!
      .imputation_auto,
  ).toBe(false);
});

test('E2E-1032 : Validation, dialogue « Voir » : badge « Automatique », cases en lecture seule', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  const r = await request.post(`/api/activites/${m.regul.id}/assignations`, {
    data: {
      ressource_id: m.alice.id,
      charge_assignee: 0,
      taux: 100,
      charge_depuis_taux: true,
      imputation_auto: true,
    },
  });
  expect(r.status(), await r.text()).toBe(201);
  const id = ((await r.json()) as { id: number }).id;
  // une feuille existe pour la semaine : la ressource saisit sur une autre activité
  const autre = await m.api.activite(m.projet.id, 'Étude');
  const s = await m.api.assignation(autre.id, m.alice.id, 2);
  await connecterAvec(page, EMAIL_ALICE);
  const put = await page.request.put(`/api/feuilles?semaine=${iso(lundi)}`, {
    data: { lignes: [{ assignation_id: s.id, imputations: [{ jour: iso(lundi), charge: 0.5 }] }] },
  });
  expect(put.status(), await put.text()).toBe(200);
  await seDeconnecter(page);

  await loginAsAdmin(page);
  await page.goto(adresseValidation(iso(lundi)));
  await page.getByRole('button', { name: 'Voir la feuille de Alice IA', exact: true }).click();
  const d = page.getByRole('dialog');
  const ligne = d.locator(`tr[data-ligne-assignation="${id}"]`);
  await expect(ligne.getByText('Automatique', { exact: true })).toBeVisible();
  const c = d.getByRole('textbox', { name: `1 Pilotage, ${libelleJour(lundi)}`, exact: true });
  await expect(c).toHaveAttribute('title', CASE_AUTO);
  await expect(c).not.toBeEditable();
});

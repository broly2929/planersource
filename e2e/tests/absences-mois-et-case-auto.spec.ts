// Voie rapide absences-mois-et-case-auto (D-424) : E2E-1041, E2E-1042. Base « administrateur seul » avant et après
// chaque test. Données préparées par l'API, sauf les entités dont l'écran est l'objet du test.
// Contrat des écrans (phase verte) :
//   - onglet « Absences » : titre visible du mois (« Juin 2028 ») à côté des boutons de mois ; champ « Aller au mois »
//     (`input type="month"`, libellé visible) : un mois valide navigue en gardant équipe et ressource ;
//   - dialogue d'assignation REGUL : la case « Imputation automatique » est cochable seule ; la cocher choisit
//     « Taux fixe » et coche « Charge depuis le taux » ; le radio « Temps restant » masque « Charge depuis le taux ».
import { expect, test, type APIRequestContext } from '@playwright/test';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { nav, remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

test('E2E-1041-r1 : Absences : « Aller au mois » vers juin de l’année suivante, absence posée à l’écran, retrouvée sous le titre « Juin 2028 »', async ({
  page,
  request,
}) => {
  await page.clock.setFixedTime('2027-01-15T10:00:00');
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef Mois', 'chef@mois.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice Mois', 'alice@mois.test', 'ressource', true);
  const p = await api.projet('PMO', 'Projet mois', chef.id);
  await api.affectation(p.id, alice.id);
  await connecterAvec(page, 'chef@mois.test');
  await nav(page).getByRole('link', { name: 'Imputations', exact: true }).click();
  await page.getByRole('tab', { name: 'Absences', exact: true }).click();
  await expect(page.getByText('Janvier 2027', { exact: true })).toBeVisible();
  await page.getByLabel('Ressource', { exact: true }).selectOption({ label: 'Alice Mois' });

  await page.getByLabel('Aller au mois', { exact: true }).fill('2028-06');
  await expect(page.getByText('Juin 2028', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/mois=2028-06/);
  await expect(page).toHaveURL(new RegExp(`ressource=${alice.id}`));
  await expect(page.getByLabel('Aller au mois', { exact: true })).toHaveValue('2028/06');

  await page.getByRole('button', { name: 'Nouvelle absence', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Nouvelle absence', exact: true });
  await d.getByLabel('Du', { exact: true }).fill('2028-06-13');
  await d.getByLabel('Au', { exact: true }).fill('2028-06-13');
  await d.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(d).toBeHidden();
  const nom = 'Alice Mois, 2028/06/13, Absence, journée';
  const grille = page.getByRole('table', { name: 'Absences de juin 2028', exact: true });
  await expect(grille.getByRole('button', { name: nom })).toHaveText('•');
  await expect(page.getByText('Juin 2028', { exact: true })).toBeVisible();
});

async function activiteRegul(request: APIRequestContext) {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef Case', 'chef@case.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice Case', 'alice@case.test', 'ressource', true);
  const p = await api.projet('PCA', 'Projet case', chef.id);
  await api.affectation(p.id, alice.id);
  const lundi = new Date();
  lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
  const f = new Date(lundi);
  f.setDate(f.getDate() + 27);
  const iso = (d: Date) => d.toLocaleDateString('sv');
  const r = await request.post(`/api/projets/${p.id}/activites`, {
    data: { nom: 'Core Case', mode: 'REGUL', debut_valide: iso(lundi), fin_valide: iso(f) },
  });
  expect(r.status(), await r.text()).toBe(201);
  return { p, alice };
}

test('E2E-1042 : assignation en « Temps restant » créée à l’écran en deux gestes (case, radio)', async ({
  page,
  request,
}) => {
  const m = await activiteRegul(request);
  await connecterAvec(page, 'chef@case.test');
  await page.goto(`/projets/${m.p.id}?onglet=planning`);
  await page
    .getByRole('button', { name: 'Assigner une ressource à Core Case', exact: true })
    .click();
  const d = page.getByRole('dialog');
  await d.getByLabel('Ressource').selectOption({ label: 'Alice Case' });
  const auto = d.getByRole('checkbox', { name: 'Imputation automatique' });
  await expect(auto).toBeEnabled();
  await expect(d.getByRole('checkbox', { name: 'Charge depuis le taux' })).not.toBeChecked();
  await auto.check();
  await expect(d.getByRole('radio', { name: 'Taux fixe', exact: true })).toBeChecked();
  await expect(d.getByRole('checkbox', { name: 'Charge depuis le taux' })).toBeChecked();
  await d.getByRole('radio', { name: 'Temps restant', exact: true }).check();
  await expect(d.getByRole('checkbox', { name: 'Charge depuis le taux' })).toHaveCount(0);
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toBeHidden();
  const r = await request.get(`/api/projets/${m.p.id}/assignations`);
  expect(await r.json()).toEqual([
    expect.objectContaining({
      imputation_auto: true,
      imputation_auto_mode: 'reste',
      charge_depuis_taux: false,
    }),
  ]);
});

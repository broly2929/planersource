// Lot priorites (D-313 ; SPEC « Onglet Priorités (priorites, D-313) ») : E2E-822 à E2E-824. Base « administrateur seul »
// avant et après chaque test. Contrat des écrans (phase verte) :
//   - l'écran Projets a trois onglets `role="tab"` « Projets », « Modèles », « Priorités » (adresse
//     /projets?onglet=priorites ; valeur invalide : Projets) ;
//   - l'onglet Priorités affiche un tableau nommé « Priorités des activités » (une ligne par activité) : cellule Projet
//     (code et nom), cellule Activité (numéro WBS et nom, le nom est un lien vers /projets/<id>?onglet=gantt&activite=<id>, D-426 ; colonne Ressources entre Activité et Priorité), cellule
//     Priorité, cellule « Dernière modification » (« JJ/MM/AAAA par <auteur> : <ancienne> → <nouvelle> » ou « — ») ;
//   - liste vide : « Toutes les activités sont à la priorité par défaut (500). ».
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const VIDE = 'Toutes les activités sont à la priorité par défaut (500).';
const onglet = (page: Page, nom: string) => page.getByRole('tab', { name: nom, exact: true });
const tableau = (page: Page) => page.getByRole('table', { name: 'Priorités des activités' });
const dlgActivite = (page: Page) => page.getByRole('dialog', { name: 'Modifier l’activité' });
const aujourdhui = () => {
  const [j, m, a] = new Date().toLocaleDateString('fr-FR').split('/');
  return `${a}/${m}/${j}`;
};

async function ouvrirPriorites(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Projets', exact: true }).click();
  await onglet(page, 'Priorités').click();
  await expect(onglet(page, 'Priorités')).toHaveAttribute('aria-selected', 'true');
}

async function poserPriorite(page: Page, nom: string, valeur: string): Promise<void> {
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const d = dlgActivite(page);
  // D-323 : « Priorité » est dans l'onglet « Planification » (règle (a))
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  await d.getByLabel('Priorité', { exact: true }).fill(valeur);
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toHaveCount(0);
}

test('E2E-822-r2 : parcours : priorité d’une activité modifiée par son dialogue ; onglet Priorités : ligne et dernière modification ; remise à 500 : ligne disparue', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 822', 'chef-822@priorites.test', 'chef_de_projet');
  const projet = await api.projet('PR822', 'Projet 822', chef.id);
  await api.activite(projet.id, 'Tâche 822');

  await loginAsAdmin(page);
  await page.goto(`/projets/${projet.id}`);
  await poserPriorite(page, 'Tâche 822', '300');

  await ouvrirPriorites(page);
  const ligne = tableau(page).locator('tbody tr', { hasText: 'Tâche 822' });
  await expect(ligne).toHaveCount(1);
  await expect(ligne).toContainText('PR822');
  await expect(ligne).toContainText('Projet 822');
  await expect(ligne.getByRole('cell').nth(3)).toHaveText('300');
  await expect(ligne.getByRole('cell').nth(4)).toHaveText(
    `${aujourdhui()} par Admin E2E : 500 → 300`,
  );

  // Seconde modification : la dernière l'emporte.
  await page.goto(`/projets/${projet.id}`);
  await poserPriorite(page, 'Tâche 822', '700');
  await ouvrirPriorites(page);
  await expect(
    tableau(page).locator('tbody tr', { hasText: 'Tâche 822' }).getByRole('cell').nth(4),
  ).toHaveText(`${aujourdhui()} par Admin E2E : 300 → 700`);

  // Remise à 500 par le dialogue : la ligne disparaît, le message de liste vide s'affiche.
  await page.goto(`/projets/${projet.id}`);
  await poserPriorite(page, 'Tâche 822', '500');
  await ouvrirPriorites(page);
  await expect(page.getByText(VIDE)).toBeVisible();
  await expect(tableau(page)).toHaveCount(0);
});

test('E2E-823-r1 : onglets Projets, Modèles, Priorités ; adresse ?onglet=priorites, valeur invalide ; liste vide ; lien vers le Gantt', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 823', 'chef-823@priorites.test', 'chef_de_projet');
  const projet = await api.projet('PR823', 'Projet 823', chef.id);
  const activite = await api.activite(projet.id, 'Tâche 823');

  await loginAsAdmin(page);
  await page.goto('/projets');
  await expect(page.getByRole('tab')).toHaveText(['Projets', 'Modèles', 'Priorités']);
  await expect(onglet(page, 'Projets')).toHaveAttribute('aria-selected', 'true');

  // Liste vide : aucune activité hors 500.
  await onglet(page, 'Priorités').click();
  await expect.poll(() => new URL(page.url()).search).toBe('?onglet=priorites');
  await expect(page.getByText(VIDE)).toBeVisible();

  // Valeur invalide : onglet Projets.
  await page.goto('/projets?onglet=nimporte');
  await expect(onglet(page, 'Projets')).toHaveAttribute('aria-selected', 'true');

  // La priorité est posée hors écran (préparation) ; l'onglet relu à l'activation montre la ligne.
  const r = await request.patch(`/api/activites/${activite.id}`, { data: { priorite: 400 } });
  expect(r.ok()).toBeTruthy();
  await page.goto('/projets?onglet=priorites');
  await expect(onglet(page, 'Priorités')).toHaveAttribute('aria-selected', 'true');
  const ligne = tableau(page).locator('tbody tr', { hasText: 'Tâche 823' });
  await expect(ligne.getByRole('cell').nth(3)).toHaveText('400');
  await expect(ligne.getByRole('cell').nth(4)).toContainText('par Admin E2E : 500 → 400');

  // Le nom de l'activité est un lien vers le Gantt du projet.
  const lien = ligne.getByRole('link', { name: 'Tâche 823' });
  await expect(lien).toHaveAttribute(
    'href',
    `/projets/${projet.id}?onglet=gantt&activite=${activite.id}`,
  );
  await lien.click();
  // D-426 : le Gantt ouvre le dialogue de l'activité et retire le paramètre `activite` de l'adresse
  await expect(page).toHaveURL(`/projets/${projet.id}?onglet=gantt`);
  await expect(dlgActivite(page)).toBeVisible();
  await dlgActivite(page).getByRole('button', { name: 'Annuler' }).click();
  await expect(dlgActivite(page)).toHaveCount(0);
  await expect(onglet(page, 'Gantt')).toHaveAttribute('aria-selected', 'true');
});

test('E2E-824 : chef de projet : l’onglet ne montre que les lignes de ses projets', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chefA = await api.utilisateur('Chef A 824', 'chef-a-824@priorites.test', 'chef_de_projet');
  const chefB = await api.utilisateur('Chef B 824', 'chef-b-824@priorites.test', 'chef_de_projet');
  const pa = await api.projet('PA824', 'Projet A 824', chefA.id);
  const pb = await api.projet('PB824', 'Projet B 824', chefB.id);
  const ta = await api.activite(pa.id, 'Tâche A 824');
  const tb = await api.activite(pb.id, 'Tâche B 824');
  for (const t of [ta, tb]) {
    const r = await request.patch(`/api/activites/${t.id}`, { data: { priorite: 200 } });
    expect(r.ok()).toBeTruthy();
  }

  await connecterAvec(page, 'chef-a-824@priorites.test');
  await ouvrirPriorites(page);
  await expect(tableau(page).locator('tbody tr', { hasText: 'Tâche A 824' })).toHaveCount(1);
  await expect(tableau(page).locator('tbody tr', { hasText: 'Tâche B 824' })).toHaveCount(0);
});

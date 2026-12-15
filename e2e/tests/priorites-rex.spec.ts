// Lot priorites-rex (D-426 ; SPEC « Onglet Priorités » points 2 et 5, « Dialogue d'activité à onglets » point 11) :
// E2E-1043 à E2E-1046. Base « administrateur seul » avant et après chaque test. Contrat des écrans (phase verte) :
//   - tableau « Priorités des activités » : colonnes Projet, Activité, Ressources, Priorité, Dernière modification ;
//     cellule Activité : « <WBS> <nom> › … » (ancêtres en texte), seul le nom de la ligne est un lien ;
//     cellule Ressources : noms séparés par « , » ou « — » ;
//   - lien : /projets/<id>?onglet=gantt&activite=<id> : le Gantt ouvre « Modifier l'activité » sur « Planification »,
//     « Priorité » focalisée, et retire `activite` de l'adresse (remplacement).
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const onglet = (page: Page, nom: string) => page.getByRole('tab', { name: nom, exact: true });
const tableau = (page: Page) => page.getByRole('table', { name: 'Priorités des activités' });
const dlgActivite = (page: Page) => page.getByRole('dialog', { name: 'Modifier l’activité' });

async function creer(
  request: APIRequestContext,
  projetId: number,
  nom: string,
  champs: Record<string, unknown> = {},
): Promise<{ id: number }> {
  const r = await request.post(`/api/projets/${projetId}/activites`, { data: { nom, ...champs } });
  expect(r.ok(), await r.text()).toBeTruthy();
  return (await r.json()) as { id: number };
}

/** Projet avec « Lot A » (WBS 1), « Lot B » (2) > « Recette » (2.1) > « Tests » (2.1.1, priorité 300, Bob puis Alice). */
async function jeu(request: APIRequestContext, code: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${code}`, `chef-${code}@prirex.test`, 'chef_de_projet');
  const alice = await api.utilisateur(
    `Alice ${code}`,
    `alice-${code}@prirex.test`,
    'ressource',
    true,
  );
  const bob = await api.utilisateur(`Bob ${code}`, `bob-${code}@prirex.test`, 'ressource', true);
  const projet = await api.projet(code, `Projet ${code}`, chef.id);
  await api.affectation(projet.id, alice.id);
  await api.affectation(projet.id, bob.id);
  await creer(request, projet.id, 'Lot A');
  const lot = await creer(request, projet.id, 'Lot B');
  const recette = await creer(request, projet.id, 'Recette', { parent_id: lot.id });
  const tests = await creer(request, projet.id, 'Tests', { parent_id: recette.id, priorite: 300 });
  await api.assignation(tests.id, bob.id, 2);
  await api.assignation(tests.id, alice.id, 2);
  const seule = await creer(request, projet.id, 'Sans ressource', { priorite: 200 });
  return { projet, tests, seule, alice, bob };
}

test('E2E-1043 : onglet Priorités : colonne Ressources et chemin des parentes', async ({
  page,
  request,
}) => {
  const j = await jeu(request, 'R1043');
  await loginAsAdmin(page);
  await page.goto('/projets?onglet=priorites');
  await expect(tableau(page).getByRole('columnheader')).toHaveText([
    'Projet',
    'Activité',
    'Ressources',
    'Priorité',
    'Dernière modification',
  ]);
  const ligne = tableau(page).locator('tbody tr', { hasText: 'Tests' });
  await expect(ligne.getByRole('cell').nth(1)).toHaveText('2 Lot B › 2.1 Recette › 2.1.1 Tests');
  await expect(ligne.getByRole('cell').nth(2)).toHaveText('Alice R1043, Bob R1043');
  await expect(ligne.getByRole('cell').nth(3)).toHaveText('300');
  // Seul le nom de l'activité de la ligne est un lien.
  await expect(ligne.getByRole('link')).toHaveCount(1);
  await expect(ligne.getByRole('link', { name: 'Tests' })).toHaveAttribute(
    'href',
    `/projets/${j.projet.id}?onglet=gantt&activite=${j.tests.id}`,
  );
  const seule = tableau(page).locator('tbody tr', { hasText: 'Sans ressource' });
  await expect(seule.getByRole('cell').nth(1)).toHaveText('3 Sans ressource');
  await expect(seule.getByRole('cell').nth(2)).toHaveText('—');
});

test('E2E-1044 : le lien ouvre le dialogue sur Planification, Priorité focalisée ; 200 enregistré ; retour arrière : ligne à 200', async ({
  page,
  request,
}) => {
  const j = await jeu(request, 'R1044');
  await loginAsAdmin(page);
  await page.goto('/projets?onglet=priorites');
  await tableau(page).getByRole('link', { name: 'Tests' }).click();

  const d = dlgActivite(page);
  await expect(d).toBeVisible();
  await expect(d.getByRole('tab', { name: 'Planification', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  const champ = d.getByLabel('Priorité', { exact: true });
  await expect(champ).toBeFocused();
  await expect(champ).toHaveValue('300');
  // Le paramètre est retiré de l'adresse dès l'ouverture.
  await expect.poll(() => new URL(page.url()).search).toBe('?onglet=gantt');

  await champ.fill('200');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toHaveCount(0);

  await page.goBack();
  await expect(page).toHaveURL(/\/projets\?onglet=priorites$/);
  await expect(onglet(page, 'Priorités')).toHaveAttribute('aria-selected', 'true');
  const ligne = tableau(page).locator('tbody tr', { hasText: 'Tests' });
  await expect(ligne.getByRole('cell').nth(3)).toHaveText('200');
  expect(j.projet.id).toBeGreaterThan(0);
});

test('E2E-1045 : activite=999999 : Gantt normal, aucun dialogue, aucun message', async ({
  page,
  request,
}) => {
  const j = await jeu(request, 'R1045');
  await loginAsAdmin(page);
  await page.goto(`/projets/${j.projet.id}?onglet=gantt&activite=999999`);
  await expect(onglet(page, 'Gantt')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Lot B').first()).toBeVisible();
  await expect(dlgActivite(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
});

test('E2E-1046 : dialogue ouvert par le lien, fermé, page rechargée : aucun dialogue, adresse sans activite', async ({
  page,
  request,
}) => {
  const j = await jeu(request, 'R1046');
  await loginAsAdmin(page);
  await page.goto(`/projets/${j.projet.id}?onglet=gantt&activite=${j.tests.id}`);
  const d = dlgActivite(page);
  await expect(d).toBeVisible();
  await expect(d.getByLabel('Priorité', { exact: true })).toBeFocused();
  await d.getByRole('button', { name: 'Annuler' }).click();
  await expect(d).toHaveCount(0);

  await page.reload();
  await expect(onglet(page, 'Gantt')).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('Lot B').first()).toBeVisible();
  await expect(dlgActivite(page)).toHaveCount(0);
  expect(new URL(page.url()).search).toBe('?onglet=gantt');
});

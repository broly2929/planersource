// Lot imbrication-3 (D-518) : écrans de l'enveloppe. E2E-1196 à E2E-1199 (cas IME-6 à IME-9). Valeurs recopiées de SPEC
// §5.6 « Enveloppe, écrans (imbrication-3, D-518) ». Utilisateurs, projet et affectations préparés par l'API, le reste
// à l'écran. Horloge du navigateur figée au lundi 04/01/2027 (D0 du calcul).
import { expect, test, type Page } from '@playwright/test';
import { connecterAvec } from './lot1-helpers.js';
import { activiteAvec, monde3b } from './lot3b-helpers.js';
import { ouvrirDialogueCalcul } from './lot3c-helpers.js';
import { adresseFeuille, tableauFeuille } from './lot4b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.clock.setFixedTime('2027-01-04T10:00:00');
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });
const modification = (page: Page) => page.getByRole('dialog', { name: 'Modifier l’activité' });
const assigner = (page: Page) => page.getByRole('dialog', { name: 'Assigner une ressource' });
const tableau = (page: Page) => page.getByRole('region', { name: 'Tableau du Gantt', exact: true });
const calendrier = (page: Page) =>
  page.getByRole('region', { name: 'Calendrier du Gantt', exact: true });

async function ouvrirPlanning(page: Page, projetId: number) {
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
}

/** Affiche une colonne masquée par défaut. */
async function afficherColonne(page: Page, nom: string) {
  await bouton(page, 'Colonnes').click();
  await page.getByRole('menuitemcheckbox', { name: nom, exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
}

async function calculer(page: Page) {
  await page.getByRole('tab', { name: 'Gantt' }).click();
  const calcul = await ouvrirDialogueCalcul(page);
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(calcul).toBeHidden();
}

async function ouvrirCharge(page: Page, activite: string) {
  await bouton(page, `Modifier ${activite}`).click();
  const d = modification(page);
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  return d;
}

/** IME-6 jusqu'au calcul compris : X de 6 j (Alice, Bob), puis A sous X (Alice, 2 j), encarts vérifiés. */
async function creerEnveloppe(page: Page, suffixe: string) {
  await bouton(page, 'Nouvelle activité').click();
  const na = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await na.getByLabel('Nom').fill('X');
  await na.getByLabel('Mode de planification').selectOption({ label: "Charge d'équipe" });
  await na.getByLabel('Charge commune (j)').fill('6');
  await na.getByRole('button', { name: 'Créer' }).click();
  await expect(na).toBeHidden();
  for (const nom of ['Alice', 'Bob']) {
    await bouton(page, 'Assigner une ressource à X').click();
    await assigner(page)
      .getByLabel('Ressource')
      .selectOption({ label: `${nom} ${suffixe}` });
    await assigner(page).getByRole('button', { name: 'Assigner' }).click();
    await expect(assigner(page)).toBeHidden();
  }
  await bouton(page, 'Ajouter une sous-activité à X').click();
  const sous = page.getByRole('dialog', { name: 'Nouvelle sous-activité' });
  await expect(sous.getByRole('status')).toContainText('Reste à détailler : 6 j');
  await expect(sous.getByRole('status')).toContainText('0 j déjà détaillé sur 6 j.');
  await sous.getByLabel('Nom').fill('A');
  await sous.getByRole('button', { name: 'Créer' }).click();
  await expect(sous).toBeHidden();
  await bouton(page, 'Assigner une ressource à A').click();
  const encart = assigner(page).getByRole('status');
  await expect(encart).toContainText('Reste à détailler : 6 j');
  await assigner(page)
    .getByLabel('Ressource')
    .selectOption({ label: `Alice ${suffixe}` });
  await assigner(page).getByLabel('Charge assignée (j)').fill('2');
  await expect(encart).toContainText('Reste à détailler : 6 j → 4 j');
  await assigner(page).getByRole('button', { name: 'Assigner' }).click();
  await expect(assigner(page)).toBeHidden();
  await calculer(page);
}

test('E2E-1196 : IME-6 : enveloppe et détail créés à l’écran ; encarts, Gantt replié puis déplié, bandeau', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1196', ['Alice', 'Bob']);
  await connecterAvec(page, m.emailChef);
  await ouvrirPlanning(page, m.projet.id);
  await creerEnveloppe(page, 'E2E1196');

  // vue globale : une seule barre, comme une activité sans enfant
  const barres = calendrier(page).locator('svg [role="img"]');
  await expect(barres).toHaveCount(1);
  await expect(barres).toHaveAttribute('data-type', 'activite');
  await expect(tableau(page).getByText('Part non détaillée')).toHaveCount(0);

  await bouton(page, 'Déplier X').click();
  await expect(barres).toHaveCount(3);
  expect(await barres.evaluateAll((l) => l.map((b) => b.getAttribute('data-type')))).toEqual([
    'parent',
    'activite',
    'part',
  ]);
  await expect(barres.nth(2)).toHaveAccessibleName(/^X, part non détaillée/);
  const lignes = tableau(page).locator('tbody tr');
  await expect(lignes).toHaveCount(3);
  await afficherColonne(page, 'Charge');
  await expect(lignes.nth(2)).toContainText('Part non détaillée');
  await expect(lignes.nth(2).getByRole('cell').filter({ hasText: /^4$/ })).toHaveCount(1);

  await page.getByRole('tab', { name: 'Planning' }).click();
  const d = await ouvrirCharge(page, 'X');
  const bandeau = d.getByRole('region', { name: 'Enveloppe de 6 j' });
  await expect(bandeau).toContainText('2 j détaillés, 4 j à détailler');
  await expect(bandeau).toContainText('Détail : 2 j');
  await expect(bandeau).toContainText('Non détaillé : 4 j');
  await expect(d.getByRole('table', { name: 'Assignations de l’activité' })).toContainText(
    'Bob E2E1196',
  );
  await expect(d.getByRole('button', { name: 'Activité finie' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();
  // même encart depuis l'onglet « Charge » du détail
  const detail = await ouvrirCharge(page, 'A');
  await detail.getByRole('button', { name: /^Modifier l.assignation de Alice/ }).click();
  await expect(
    page.getByRole('dialog', { name: 'Modifier l’assignation' }).getByRole('status'),
  ).toContainText('Reste à détailler : 4 j');
});

test('E2E-1197 : IME-7 : dépassement annoncé, enregistré, puis signalé dans le Gantt', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1197', ['Alice', 'Bob']);
  for (const [nom, initiales] of [
    ['Alice', 'AL'],
    ['Bob', 'BO'],
  ] as const)
    await request.patch(`/api/utilisateurs/${m.gens[nom]!.id}`, { data: { initiales } });
  await connecterAvec(page, m.emailChef);
  await ouvrirPlanning(page, m.projet.id);
  await creerEnveloppe(page, 'E2E1197');
  await page.getByRole('tab', { name: 'Planning' }).click();
  await bouton(page, "Modifier l'assignation de Alice E2E1197 à A").click();
  const d = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  await expect(d.getByRole('status')).toContainText('Reste à détailler : 4 j');
  await d.getByLabel('Charge assignée (j)').fill('8');
  await expect(d.getByRole('status')).toContainText("Dépasse l'enveloppe de 2 j");
  await expect(d.getByRole('status')).toContainText(
    "L'enregistrement reste possible. Le drapeau sera affiché dans le Gantt.",
  );
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toBeHidden();
  await calculer(page);
  await expect(calendrier(page).locator('svg [role="img"]')).toHaveClass(/stroke-flag/);
  await afficherColonne(page, 'Drapeaux');
  await expect(tableau(page).locator('tbody tr').first()).toContainText(
    "Dépassement de l'enveloppe",
  );
  await bouton(page, 'Déplier X').click();
  await expect(tableau(page).locator('tbody tr')).toHaveCount(2);
  await expect(tableau(page).getByText('Part non détaillée')).toHaveCount(0);
  // dépliée, la barre parente n'a pas d'initiales : seules celles de A restent
  await expect(calendrier(page).locator('[data-initiales-element]')).toHaveText(['AL']);
});

test('E2E-1198 : IME-8 : feuille de temps, « Part non détaillée » sous l’enveloppe seulement', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1198', ['Alice', 'Bob']);
  await connecterAvec(page, m.emailChef);
  await ouvrirPlanning(page, m.projet.id);
  await creerEnveloppe(page, 'E2E1198');
  await page.context().clearCookies();
  await connecterAvec(page, m.gens.Alice!.email);
  await page.goto(adresseFeuille('2027-01-04'));
  const lignes = tableauFeuille(page).locator('tr[data-ligne-assignation]');
  await expect(lignes).toHaveCount(2);
  await expect(lignes.filter({ hasText: '1 X' })).toContainText('Part non détaillée');
  await expect(tableauFeuille(page).locator('tr[data-chemin]')).toHaveCount(1);
  await expect(lignes.filter({ hasText: '1.1 A' })).not.toContainText('Part non détaillée');
});

test('E2E-1199 : IME-9 : case « Enveloppe de charge » d’une activité parente, équipe assignée, retrait refusé', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1199', ['Alice']);
  await connecterAvec(page, m.emailChef);
  await ouvrirPlanning(page, m.projet.id);
  await bouton(page, 'Nouvelle activité').click();
  const na = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await na.getByLabel('Nom').fill('G');
  await na.getByRole('button', { name: 'Créer' }).click();
  await expect(na).toBeHidden();
  const g = (await (await request.get(`/api/projets/${m.projet.id}/activites`)).json())[0].id;
  await activiteAvec(request, m.projet.id, 'Détail', { parent_id: g });
  await page.reload();
  await page.getByRole('tab', { name: 'Planning' }).click();
  await expect(bouton(page, 'Assigner une ressource à G')).toHaveCount(0);

  const ouvrirPlanification = async () => {
    await bouton(page, 'Modifier G').click();
    await modification(page).getByRole('tab', { name: 'Planification', exact: true }).click();
    return modification(page);
  };
  let d = await ouvrirPlanification();
  const caseEnveloppe = d.getByRole('checkbox', { name: 'Enveloppe de charge', exact: true });
  await expect(caseEnveloppe).not.toBeChecked();
  await expect(d.getByLabel('Charge commune (j)')).toHaveCount(0);
  await caseEnveloppe.check();
  await d.getByLabel('Charge commune (j)').fill('6');
  await d.getByLabel('Début validé').fill('2027-01-06');
  await d.getByLabel('Fin validée').fill('2027-01-29');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toBeHidden();

  await bouton(page, 'Assigner une ressource à G').click();
  await assigner(page).getByLabel('Ressource').selectOption({ label: 'Alice E2E1199' });
  await assigner(page).getByLabel('Taux (%)').fill('50');
  await assigner(page).getByRole('button', { name: 'Assigner' }).click();
  await expect(assigner(page)).toBeHidden();

  d = await ouvrirPlanification();
  await expect(caseEnveloppe).toBeChecked();
  await expect(d.getByLabel('Charge commune (j)')).toHaveValue('6');
  await caseEnveloppe.uncheck();
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d.getByRole('alert')).toContainText("Retirez d'abord les assignations");
  const lue = await (await request.get(`/api/projets/${m.projet.id}/activites`)).json();
  expect(lue.find((a: { id: number }) => a.id === g)).toMatchObject({
    mode: 'EQUIPE',
    charge_commune: 6,
    debut_valide: '2027-01-06',
    fin_valide: '2027-01-29',
  });
  const assignations = await (await request.get(`/api/projets/${m.projet.id}/assignations`)).json();
  expect(assignations).toMatchObject([{ taux: 50 }]);
});

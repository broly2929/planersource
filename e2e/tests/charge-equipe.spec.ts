// Lot charge-equipe-3 (D-447) : écrans du mode « Charge d'équipe ». E2E-1061 à E2E-1063 (cas CEE-1 à CEE-3).
// Valeurs recopiées de SPEC §5.6 « EQUIPE, écrans (charge-equipe-3, D-447) ». Base « administrateur seul » avant et
// après chaque test ; utilisateurs, projet et affectations préparés par l'API, le reste à l'écran.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { monde3b } from './lot3b-helpers.js';
import { allerA, ouvrirDialogueCalcul } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const MOTIF = 'Charge et reste calculés depuis la charge commune à chaque calcul.';
const CHEVAUCHEMENT = 'Cette période chevauche une autre montée en compétence.';

async function ouvrirPlanning(page: Page, projetId: number) {
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
}

/**
 * CEE-1 à l'écran : X « Charge d'équipe », charge commune 6, ressources assignées sans champ de charge, depuis l'onglet
 * « Charge » de « Modifier X » (révision E2E-1061-r2) ou depuis le bouton du Planning.
 */
async function creerEtAssigner(page: Page, noms: string[], depuis: 'charge' | 'planning') {
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  const na = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await na.getByLabel('Nom').fill('X');
  const liste = na.getByLabel('Mode de planification', { exact: true });
  await liste.click();
  await liste.selectOption({ label: "Charge d'équipe" });
  await liste.blur();
  await na.getByLabel('Charge commune (j)').fill('6');
  await na.getByRole('button', { name: 'Créer' }).click();
  await expect(na).toBeHidden();
  const modif = page.getByRole('dialog', { name: 'Modifier l’activité' });
  if (depuis === 'charge') {
    await page.getByRole('button', { name: 'Modifier X', exact: true }).click();
    await modif.getByRole('tab', { name: 'Charge', exact: true }).click();
  }
  const portee = depuis === 'charge' ? modif : page;
  for (const nom of noms) {
    await portee.getByRole('button', { name: 'Assigner une ressource à X', exact: true }).click();
    const as = page.getByRole('dialog', { name: 'Assigner une ressource' });
    await as.getByLabel('Ressource').selectOption({ label: nom });
    await expect(as.getByLabel('Charge assignée (j)')).toHaveCount(0);
    await expect(as.getByText(MOTIF)).toBeVisible();
    await as.getByRole('button', { name: 'Assigner' }).click();
    await expect(as).toBeHidden();
  }
  if (depuis === 'charge') {
    await modif.getByRole('button', { name: 'Annuler' }).click();
    await expect(modif).toBeHidden();
  }
}

/** Cellules Du, Au, Valeur de la seule ligne du tableau d'efficacité. */
async function verifierLigne(r: Locator, cellules: [string, string, string]) {
  await expect(r.locator('tbody tr')).toHaveCount(1);
  const tds = r.locator('tbody tr').first().locator('td');
  for (const [i, t] of cellules.entries()) await expect(tds.nth(i)).toHaveText(t);
}

async function calculer(page: Page) {
  await page.getByRole('tab', { name: 'Gantt' }).click();
  const calcul = await ouvrirDialogueCalcul(page);
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(calcul).toBeHidden();
}

/** Charges assignées lues dans l'onglet « Charge » de « Modifier X ». */
async function verifierCharges(page: Page, attendu: Record<string, string>) {
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Modifier X', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  const table = d.getByRole('table', { name: 'Assignations de l’activité' });
  for (const [nom, charge] of Object.entries(attendu)) {
    const ligne = table.getByRole('row').filter({ hasText: nom });
    await expect(ligne.getByRole('cell').nth(2), nom).toHaveText(charge);
  }
  await d.getByRole('button', { name: 'Annuler' }).click();
}

const regionEfficacite = (d: Locator) => d.getByRole('region', { name: 'Montée en compétence' });

async function ajouterEfficacite(r: Locator, debut: string, valeur: string) {
  await r.getByLabel('Du', { exact: true }).fill(debut);
  await r.getByLabel('Valeur', { exact: true }).fill(valeur);
  await r.getByRole('button', { name: 'Ajouter la montée en compétence' }).click();
}

test('E2E-1061-r2 : CEE-1 : activité « Charge d’équipe » créée à l’écran, assignée depuis l’onglet « Charge » ; calcul : Alice 3 j, Bob 3 j', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1061', ['Alice', 'Bob']);
  await connecterAvec(page, m.emailChef);
  await ouvrirPlanning(page, m.projet.id);
  await creerEtAssigner(page, ['Alice E2E1061', 'Bob E2E1061'], 'charge');
  await calculer(page);
  await verifierCharges(page, { 'Alice E2E1061': '3 j', 'Bob E2E1061': '3 j' });
});

test('E2E-1062-r3 : CEE-2 : montée en compétence 0,5 de Bob dans « Modifier Bob » ; calcul : Alice 4 j, Bob 4 j', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1062', ['Alice', 'Bob']);
  await loginAsAdmin(page);
  await ouvrirPlanning(page, m.projet.id);
  await creerEtAssigner(page, ['Alice E2E1062', 'Bob E2E1062'], 'planning');
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Modifier Bob E2E1062', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier Bob E2E1062' });
  const r = regionEfficacite(d);
  await expect(r.getByText('Aucune montée en compétence.')).toBeVisible();
  await ajouterEfficacite(r, '2026-01-01', '0,5');
  await verifierLigne(r, ['2026/01/01', '—', '0,5']);
  await d.getByRole('button', { name: 'Annuler' }).click();
  await page.goto(`/projets/${m.projet.id}`);
  await calculer(page);
  await verifierCharges(page, { 'Alice E2E1062': '4 j', 'Bob E2E1062': '4 j' });
});

test('E2E-1063-r3 : CEE-3 : montée en compétence saisie par le chef depuis l’onglet Affectations ; chevauchement refusé ; pas de bouton sur sa propre ligne', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1063', ['Bob']);
  // révision -r2 : le chef de P est aussi une ressource affectée à P
  const admin = await preparer(request);
  await request.patch(`/api/utilisateurs/${m.chef.id}`, { data: { est_ressource: true } });
  await admin.affectation(m.projet.id, m.chef.id);
  await connecterAvec(page, m.emailChef);
  await page.goto(`/projets/${m.projet.id}`);
  await page.getByRole('tab', { name: 'Affectations', exact: true }).click();
  // tableau chargé (bouton de Bob visible) avant de constater l'absence sur la ligne du chef
  const deBob = page.getByRole('button', {
    name: 'Modifier la montée en compétence de Bob E2E1063',
    exact: true,
  });
  await expect(deBob).toBeVisible();
  await expect(
    page.getByRole('button', { name: "Modifier l'affectation de Chef E2E1063" }),
  ).toBeVisible();
  await expect(
    page.getByRole('button', {
      name: 'Modifier la montée en compétence de Chef E2E1063',
      exact: true,
    }),
  ).toHaveCount(0);
  await deBob.click();
  const d = page.getByRole('dialog', { name: 'Montée en compétence de Bob E2E1063' });
  const r = regionEfficacite(d);
  await ajouterEfficacite(r, '2026-01-01', '0,5');
  await verifierLigne(r, ['2026/01/01', '—', '0,5']);
  await ajouterEfficacite(r, '2026-02-01', '0,8');
  await expect(r.getByRole('alert')).toHaveText(CHEVAUCHEMENT);
  await verifierLigne(r, ['2026/01/01', '—', '0,5']);
});

test('E2E-1064 : modification d’une assignation d’équipe (onglet « Charge ») : charge et reste en lecture seule, taux seul enregistré', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1064', ['Alice']);
  await connecterAvec(page, m.emailChef);
  await ouvrirPlanning(page, m.projet.id);
  await creerEtAssigner(page, ['Alice E2E1064'], 'charge');
  await calculer(page);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Modifier X', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  await d
    .getByRole('button', { name: "Modifier l'assignation de Alice E2E1064 à X", exact: true })
    .click();
  const ma = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  const charge = ma.getByLabel('Charge assignée (j)', { exact: true });
  await expect(charge).toHaveAttribute('readonly', '');
  await expect(charge).toHaveValue('6');
  await expect(charge).toHaveAccessibleDescription(MOTIF);
  await expect(ma.getByLabel('Reste à faire (j)', { exact: true })).toBeDisabled();
  await ma.getByLabel('Taux (%)').fill('50');
  await ma.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(ma).toBeHidden();
  const ligne = d
    .getByRole('table', { name: 'Assignations de l’activité' })
    .getByRole('row')
    .filter({ hasText: 'Alice E2E1064' });
  await expect(ligne.getByRole('cell').nth(1)).toHaveText('50 %');
  await expect(ligne.getByRole('cell').nth(2)).toHaveText('6 j');
});

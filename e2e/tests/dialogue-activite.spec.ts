// Dialogue d'activité à onglets (D-323 ; SPEC §6 « Dialogue d'activité à onglets (dialogue-activite, D-323) ») :
// E2E-858 à E2E-864. Base « administrateur seul » avant et après chaque test. Données préparées par l'API, sauf
// les gestes dont l'écran est l'objet du test (assignation faite à l'écran, E2E-861). Valeurs attendues recopiées de
// la SPEC : onglets « Général », « Planification », « Charge » ; en-tête « Charge assignée », « Réel », « Reste à faire ».
// Contrat des écrans (phase verte) :
//   - dialogue « Modifier l’activité » : onglets (`role="tab"`) « Général » (ouvert), « Planification », « Charge » ;
//     les champs des onglets non affichés restent dans le formulaire mais invisibles ;
//   - en-tête toujours visible : `[data-planifie="debut"|"fin"]` (JJ/MM/AAAA, « — » sans calcul),
//     `[data-lecture="charge-assignee"|"charge-reelle"|"reste-a-faire"|"etat"]` (« X j », « Ouverte » ou « Close ») ;
//   - onglet « Charge » : tableau « Assignations de l’activité », boutons « Assigner une ressource à <nom> »,
//     « Modifier l'assignation de <ressource> à <nom> » et « Retirer <ressource> de <nom> » (noms du Planning) ;
//     activité parente : « Une activité parente ne porte pas d’assignation. ».
import { expect, test, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { activiteAvec, calculer, monde3b } from './lot3b-helpers.js';
import { chefLecteur, remettreAdminSeul6b } from './lot6b-helpers.js';
import { avecColonneRessources } from './colonnes-completes.js';

const LEADER = 'leader_metier' as unknown as Role;
const DATE = /^\d{4}\/\d{2}\/\d{2}$/;

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const dialogueModif = (page: Page) => page.getByRole('dialog', { name: 'Modifier l’activité' });
const onglet = (d: Locator, nom: string) => d.getByRole('tab', { name: nom, exact: true });

/** Ouvre « Modifier <nom> » depuis l'onglet Planning ; l'appelant le ferme. */
async function ouvrirModif(page: Page, nom: string) {
  await page.getByRole('tab', { name: 'Planning', exact: true }).click();
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const d = dialogueModif(page);
  await expect(d).toBeVisible();
  return d;
}

async function ouvrirPlanning(page: Page, projetId: number, email: string) {
  await connecterAvec(page, email);
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('tab', { name: 'Planning', exact: true }).click();
}

/** Priorité d'une activité relue en base (D-334). */
async function prioriteEnBase(activiteId: number): Promise<number> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    const { rows } = await client.query<{ priorite: number }>(
      'SELECT priorite FROM activite WHERE id = $1',
      [activiteId],
    );
    return rows[0]!.priorite;
  } finally {
    await client.end();
  }
}

const lecture = (d: Locator, cle: string) => d.locator(`[data-lecture="${cle}"]`);

test('E2E-858-r1 : trois onglets dans l’ordre, « Général » ouvert, flèches du clavier, champs de « Général » seuls', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E858', ['Alice']);
  await activiteAvec(request, m.projet.id, 'Tâche A');
  await ouvrirPlanning(page, m.projet.id, m.emailChef);
  const d = await ouvrirModif(page, 'Tâche A');

  await expect(d.getByRole('tab')).toHaveText(['Général', 'Planification', 'Charge']);
  await expect(onglet(d, 'Général')).toHaveAttribute('aria-selected', 'true');
  await expect(onglet(d, 'Planification')).toHaveAttribute('aria-selected', 'false');
  for (const libelle of ['Nom', 'Notes', 'Activité parente', "Code d'imputation"]) {
    await expect(d.getByLabel(libelle, { exact: true })).toBeVisible();
  }
  await expect(d.getByRole('checkbox', { name: 'Close', exact: true })).toBeVisible();
  for (const libelle of ['Priorité', 'Mode de planification', 'Charge vendue (j)']) {
    await expect(d.getByLabel(libelle, { exact: true })).toBeHidden();
  }
  await expect(d.getByRole('tabpanel')).toHaveCount(1);

  await onglet(d, 'Général').focus();
  await page.keyboard.press('ArrowRight');
  await expect(onglet(d, 'Planification')).toHaveAttribute('aria-selected', 'true');
  await expect(d.getByLabel('Priorité', { exact: true })).toBeVisible();
  await expect(d.getByLabel('Nom', { exact: true })).toBeHidden();
  await page.keyboard.press('ArrowRight');
  await expect(onglet(d, 'Charge')).toHaveAttribute('aria-selected', 'true');
  await expect(d.getByLabel('Charge vendue (j)', { exact: true })).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await expect(onglet(d, 'Planification')).toHaveAttribute('aria-selected', 'true');
});

test('E2E-859 : en-tête d’une feuille puis d’une parente (dates, charges, état) ; « Close » enregistrée visible dans l’en-tête', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E859', ['Alice', 'Bob']);
  const phase = await activiteAvec(request, m.projet.id, 'Phase');
  const f = await activiteAvec(request, m.projet.id, 'Tâche F', { parent_id: phase.id });
  const g = await activiteAvec(request, m.projet.id, 'Tâche G', { parent_id: phase.id });
  await m.api.assignation(f.id, m.gens.Alice!.id, 2.5);
  await m.api.assignation(f.id, m.gens.Bob!.id, 1);
  await m.api.assignation(g.id, m.gens.Alice!.id, 2);
  await calculer(request, [m.projet.id]);
  await ouvrirPlanning(page, m.projet.id, m.emailChef);

  let d = await ouvrirModif(page, 'Tâche F');
  await expect(d.locator('[data-planifie="debut"]')).toHaveText(DATE);
  await expect(d.locator('[data-planifie="fin"]')).toHaveText(DATE);
  await expect(lecture(d, 'charge-assignee')).toHaveText('3,5 j');
  await expect(lecture(d, 'charge-reelle')).toHaveText('0 j');
  await expect(lecture(d, 'reste-a-faire')).toHaveText('3,5 j');
  await expect(lecture(d, 'etat')).toHaveText('Ouverte');
  // l'en-tête reste visible dans chaque onglet
  await onglet(d, 'Charge').click();
  await expect(lecture(d, 'charge-assignee')).toBeVisible();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);

  d = await ouvrirModif(page, 'Phase');
  await expect(d.locator('[data-planifie="debut"]')).toHaveText(DATE);
  await expect(lecture(d, 'charge-assignee')).toHaveText('5,5 j');
  await expect(lecture(d, 'charge-reelle')).toHaveText('0 j');
  await expect(lecture(d, 'reste-a-faire')).toHaveText('5,5 j');
  await expect(lecture(d, 'etat')).toHaveText('Ouverte');
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);

  d = await ouvrirModif(page, 'Tâche G');
  await d.getByRole('checkbox', { name: 'Close', exact: true }).check();
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  d = await ouvrirModif(page, 'Tâche G');
  await expect(lecture(d, 'etat')).toHaveText('Close');
});

test('E2E-860 : un champ de chaque onglet puis un seul « Enregistrer » : un PATCH, les trois valeurs enregistrées, nom vu dans le Gantt', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E860', ['Alice']);
  await activiteAvec(request, m.projet.id, 'Tâche A');
  await ouvrirPlanning(page, m.projet.id, m.emailChef);
  const patchs: Record<string, unknown>[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && /\/api\/activites\/\d+$/.test(r.url())) {
      patchs.push(r.postDataJSON() as Record<string, unknown>);
    }
  });
  const d = await ouvrirModif(page, 'Tâche A');
  await d.getByLabel('Nom', { exact: true }).fill('Tâche A2');
  await onglet(d, 'Planification').click();
  await d.getByLabel('Priorité', { exact: true }).fill('600');
  await onglet(d, 'Charge').click();
  await d.getByLabel('Charge vendue (j)', { exact: true }).fill('4');
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);

  expect(patchs).toHaveLength(1);
  expect(patchs[0]).toMatchObject({ nom: 'Tâche A2', priorite: 600, charge_vendue: 4 });
  await page.getByRole('tab', { name: 'Gantt', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Tableau du Gantt', exact: true }).getByText('Tâche A2', {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Planning', exact: true }).click();
  const r = await ouvrirModif(page, 'Tâche A2');
  await onglet(r, 'Planification').click();
  await expect(r.getByLabel('Priorité', { exact: true })).toHaveValue('600');
  await onglet(r, 'Charge').click();
  await expect(r.getByLabel('Charge vendue (j)', { exact: true })).toHaveValue('4');
});

test('E2E-861-r1 : assigner une ressource depuis l’onglet « Charge » (à l’écran), la modifier ; vue dans l’en-tête, le Gantt et l’onglet Planning', async ({
  page,
  request,
}) => {
  await avecColonneRessources(page);
  const m = await monde3b(request, 'E2E861', ['Alice', 'Bob']);
  await activiteAvec(request, m.projet.id, 'Tâche A');
  await ouvrirPlanning(page, m.projet.id, m.emailChef);
  const d = await ouvrirModif(page, 'Tâche A');
  await onglet(d, 'Charge').click();
  const tableau = d.getByRole('table', { name: 'Assignations de l’activité', exact: true });
  await expect(tableau.getByRole('row')).toHaveCount(1); // en-tête seul

  await d.getByRole('button', { name: 'Assigner une ressource à Tâche A', exact: true }).click();
  const assigner = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await assigner.getByLabel('Ressource').selectOption({ label: 'Alice E2E861' });
  await assigner.getByLabel('Charge assignée (j)').fill('2.5');
  await assigner.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(assigner).toHaveCount(0);
  await expect(d).toBeVisible();
  await expect(tableau.getByRole('row', { name: /Alice E2E861/ })).toBeVisible();
  await expect(lecture(d, 'charge-assignee')).toHaveText('2,5 j');
  await expect(lecture(d, 'reste-a-faire')).toHaveText('2,5 j');

  await d
    .getByRole('button', {
      name: "Modifier l'assignation de Alice E2E861 à Tâche A",
      exact: true,
    })
    .click();
  const modif = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  await modif.getByLabel('Charge assignée (j)').fill('3');
  await modif.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(modif).toHaveCount(0);
  await expect(lecture(d, 'charge-assignee')).toHaveText('3 j');

  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);
  // onglet Planning : colonne Ressources
  await expect(
    page.getByRole('button', {
      name: "Modifier l'assignation de Alice E2E861 à Tâche A",
      exact: true,
    }),
  ).toBeVisible();
  // Gantt : colonne Ressources
  await page.getByRole('tab', { name: 'Gantt', exact: true }).click();
  await expect(
    page.getByRole('region', { name: 'Tableau du Gantt', exact: true }).getByRole('button', {
      name: "Modifier l'assignation de Alice E2E861 à Tâche A",
      exact: true,
    }),
  ).toBeVisible();

  // retrait depuis l'onglet Charge
  await page.getByRole('tab', { name: 'Planning', exact: true }).click();
  const r = await ouvrirModif(page, 'Tâche A');
  await onglet(r, 'Charge').click();
  await r.getByRole('button', { name: 'Retirer Alice E2E861 de Tâche A', exact: true }).click();
  await page
    .getByRole('dialog', { name: /^Supprimer/ })
    .getByRole('button', { name: 'Supprimer', exact: true })
    .click();
  await expect(lecture(r, 'charge-assignee')).toHaveText('0 j');
  await expect(r.getByRole('button', { name: /^Modifier l'assignation de Alice/ })).toHaveCount(0);
});

test('E2E-862-r1 : champ invalide dans un onglet non affiché : l’onglet s’ouvre, le champ a le focus, rien n’est envoyé', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E862', ['Alice']);
  const tacheA = await activiteAvec(request, m.projet.id, 'Tâche A');
  const prioriteAvant = await prioriteEnBase(tacheA.id);
  await ouvrirPlanning(page, m.projet.id, m.emailChef);
  let envois = 0;
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && /\/api\/activites\/\d+$/.test(r.url())) envois += 1;
  });
  const d = await ouvrirModif(page, 'Tâche A');
  await onglet(d, 'Planification').click();
  await d.getByLabel('Priorité', { exact: true }).fill('');
  await onglet(d, 'Général').click();
  await expect(d.getByLabel('Priorité', { exact: true })).toBeHidden();
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(onglet(d, 'Planification')).toHaveAttribute('aria-selected', 'true');
  await expect(d.getByLabel('Priorité', { exact: true })).toBeFocused();
  expect(envois).toBe(0);
  await expect(d).toBeVisible();
  expect(await prioriteEnBase(tacheA.id)).toBe(prioriteAvant);
});

test('E2E-890 : hauteur du dialogue « Modifier l’activité » identique dans les trois onglets, à 1440 et 1024 px (SPEC point 8)', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E890', ['Alice']);
  const tache = await activiteAvec(request, m.projet.id, 'Tâche A', { charge_vendue: 5 });
  await request.post(`/api/activites/${tache.id}/assignations`, {
    data: { ressource_id: m.gens.Alice!.id, charge_assignee: 3 },
  });
  await ouvrirPlanning(page, m.projet.id, m.emailChef);
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    const d = await ouvrirModif(page, 'Tâche A');
    const hauteurs: number[] = [];
    for (const nom of ['Général', 'Planification', 'Charge']) {
      await onglet(d, nom).click();
      await expect(onglet(d, nom)).toHaveAttribute('aria-selected', 'true');
      hauteurs.push((await d.boundingBox())!.height);
    }
    expect(hauteurs, `${largeur} px`).toEqual([hauteurs[0], hauteurs[0], hauteurs[0]]);
    await d.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(d).toHaveCount(0);
  }
});

test('E2E-863 : onglet « Charge » : leader sans « Charge vendue » ni « Marge », chef avec les deux ; parente : message, ni liste ni bouton', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E863', ['Alice']);
  const api = await preparer(request);
  await api.utilisateur('Léa Leader', 'leader@e2e863.test', LEADER);
  const phase = await activiteAvec(request, m.projet.id, 'Phase');
  await activiteAvec(request, m.projet.id, 'Tâche F', { parent_id: phase.id, charge_vendue: 5 });

  await ouvrirPlanning(page, m.projet.id, m.emailChef);
  let d = await ouvrirModif(page, 'Tâche F');
  await onglet(d, 'Charge').click();
  await expect(d.getByLabel('Charge vendue (j)', { exact: true })).toBeVisible();
  await expect(d.locator('[data-lecture="marge"]')).toBeVisible();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();

  d = await ouvrirModif(page, 'Phase');
  await onglet(d, 'Charge').click();
  await expect(
    d.getByText('Une activité parente ne porte pas d’assignation.', { exact: true }),
  ).toBeVisible();
  await expect(d.getByRole('table', { name: 'Assignations de l’activité' })).toHaveCount(0);
  await expect(d.getByRole('button', { name: /^Assigner une ressource/ })).toHaveCount(0);
  await expect(d.getByLabel('Charge vendue (j)', { exact: true })).toHaveCount(0);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();

  await page.context().clearCookies();
  await connecterAvec(page, 'leader@e2e863.test');
  await page.goto(`/projets/${m.projet.id}`);
  d = await ouvrirModif(page, 'Tâche F');
  await onglet(d, 'Charge').click();
  await expect(d.getByLabel('Charge vendue (j)', { exact: true })).toHaveCount(0);
  await expect(d.locator('[data-lecture="marge"]')).toHaveCount(0);
  await expect(d.getByRole('table', { name: 'Assignations de l’activité' })).toBeVisible();
});

test('E2E-864-r1 : chef en lecture seule : aucun dialogue ; à 1024 px, aucun défilement horizontal dans les trois onglets', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E864', ['Alice']);
  const a = await activiteAvec(request, m.projet.id, 'Tâche A');
  await m.api.assignation(a.id, m.gens.Alice!.id, 2);
  const lecteur = await chefLecteur(request, m.projet.id, 'da864');
  await ouvrirPlanning(page, m.projet.id, lecteur);
  await expect(page.getByRole('cell', { name: 'Tâche A', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Modifier /, exact: false })).toHaveCount(0);
  // le nom n'est un bouton que pour qui écrit (SPEC §6 Planning) : le dialogue n'a aucune porte d'entrée
  await expect(page.getByRole('button', { name: 'Tâche A', exact: true })).toHaveCount(0);
  await page.getByRole('cell', { name: 'Tâche A', exact: true }).dblclick();
  await expect(dialogueModif(page)).toHaveCount(0);

  await page.context().clearCookies();
  await page.setViewportSize({ width: 1024, height: 768 });
  await ouvrirPlanning(page, m.projet.id, m.emailChef);
  const d = await ouvrirModif(page, 'Tâche A');
  for (const nom of ['Général', 'Planification', 'Charge']) {
    await onglet(d, nom).click();
    const debordement = await d.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(debordement, `onglet ${nom}`).toBeLessThanOrEqual(0);
  }
});

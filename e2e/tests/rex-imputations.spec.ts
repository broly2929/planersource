// Lot rex-imputations (D-342 ; SPEC §7, section « Imputations : planifié, absences de la ressource, chemin des parents »,
// points 2 à 6) : E2E-915 à E2E-918 (PLS-3 à PLS-5, CHF-2, CHF-4). Base « administrateur seul » avant et après chaque
// test. Travail planifié posé en base (table `travail_planifie`, valeurs de SPEC point 3). Horloge du navigateur
// figée au mercredi 06/01/2027 (PLS-5).
// Contrat des écrans (phase verte, docs/ui.md) :
//   - Feuille de temps : en-tête « Planifié (semaine) » à la place de « Assigné » ; lignes de chemin
//     `tr[data-chemin="projet"|"parent"]` (une cellule, libellé seul, `data-retrait`) au-dessus de chaque activité ;
//   - onglet « Absences » du rôle ressource : tableau « Absences de <mois AAAA> » réduit à sa ligne, sans listes
//     « Équipe » ni « Ressource » ; mêmes dialogues que la grille des autres rôles.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { MOT_DE_PASSE, connecterAvec, preparer } from './lot1-helpers.js';
import { J06, allerA, NOM_ADMIN, notification, ouvrirDialogueCalcul } from './lot3c-helpers.js';
import {
  adresseFeuille,
  caseCharge,
  cellules,
  imputerApi,
  remettreAdminSeul4b,
  sessionDe,
  tableauFeuille,
} from './lot4b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul4b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul4b);

const EMAIL_ALICE = 'alice@rexi.test';
const EMAIL_CHEF = 'chef@rexi.test';
const S1 = '2027-01-04';
const S2 = '2027-01-11';

async function enBase<T>(f: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    return await f(client);
  } finally {
    await client.end();
  }
}

async function post(request: APIRequestContext, url: string, data: Record<string, unknown>) {
  const r = await request.post(url, { data });
  expect(r.ok(), `${url} : ${r.status()} ${await r.text()}`).toBeTruthy();
  return (await r.json()) as { id: number };
}

/**
 * Jeu de SPEC (CHF, PLS) : Alice (ressource), un chef ; projet « Alpha » (CH1) : « Phase » 1 avec « Étude » 1.1 et
 * « Maquette » 1.2, « Lot » 2 > « Sous-lot » 2.1 > « Test » 2.1.1 ; sous-projet « Beta » (CH2) : « Réalisation » 1.
 * Travail planifié d'« Étude » : 03/01 : 4 ; 04/01 : 1 ; 05/01 : 0,5 ; 10/01 : 0,75 ; 11/01 : 2 ; 12/01 : 1,25.
 */
async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 915', EMAIL_CHEF, 'chef_de_projet');
  const alice = await api.utilisateur('Alice 915', EMAIL_ALICE, 'ressource', true);
  const alpha = await api.projet('CH1', 'Alpha', chef.id);
  await api.affectation(alpha.id, alice.id);
  const phase = await post(request, `/api/projets/${alpha.id}/activites`, { nom: 'Phase' });
  const etude = await post(request, `/api/projets/${alpha.id}/activites`, {
    nom: 'Étude',
    parent_id: phase.id,
  });
  const maquette = await post(request, `/api/projets/${alpha.id}/activites`, {
    nom: 'Maquette',
    parent_id: phase.id,
  });
  const lot = await post(request, `/api/projets/${alpha.id}/activites`, { nom: 'Lot' });
  const sousLot = await post(request, `/api/projets/${alpha.id}/activites`, {
    nom: 'Sous-lot',
    parent_id: lot.id,
  });
  const test = await post(request, `/api/projets/${alpha.id}/activites`, {
    nom: 'Test',
    parent_id: sousLot.id,
  });
  const beta = await post(request, '/api/projets', {
    code: 'CH2',
    nom: 'Beta',
    chef_id: chef.id,
    date_debut: '2027-01-04',
    parent_id: alpha.id,
  });
  await api.affectation(beta.id, alice.id);
  const realisation = await api.activite(beta.id, 'Réalisation');
  const sEtude = await api.assignation(etude.id, alice.id, 5);
  const sMaquette = await api.assignation(maquette.id, alice.id, 1);
  const sTest = await api.assignation(test.id, alice.id, 1);
  const sReal = await api.assignation(realisation.id, alice.id, 1);
  await enBase(async (c) => {
    for (const [jour, charge] of [
      ['2027-01-03', 4],
      ['2027-01-04', 1],
      ['2027-01-05', 0.5],
      ['2027-01-10', 0.75],
      ['2027-01-11', 2],
      ['2027-01-12', 1.25],
    ] as [string, number][]) {
      await c.query(
        'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, $3)',
        [sEtude.id, jour, charge],
      );
    }
  });
  return { api, chef, alice, alpha, beta, sEtude, sMaquette, sTest, sReal };
}

const ORDRE = [
  'Alpha',
  '1 Phase',
  '1.1 Étude',
  '1.2 Maquette',
  '2 Lot',
  '2.1 Sous-lot',
  '2.1.1 Test',
  'Beta',
  '1 Réalisation',
];

/** Libellés des lignes du tableau, dans l'ordre : chemin (cellule unique) ou activité (2e cellule). */
async function ordre(tableau: ReturnType<Page['locator']>): Promise<string[]> {
  return tableau.locator('tbody tr').evaluateAll((trs) =>
    trs.map((tr) => {
      const c = [...tr.querySelectorAll(':scope > th, :scope > td')].map((x) =>
        (x.textContent ?? '').trim(),
      );
      return tr.hasAttribute('data-chemin') ? c[0]! : c[1]!;
    }),
  );
}

const entetes = (tableau: ReturnType<Page['locator']>) =>
  tableau
    .locator('thead th[scope="col"]')
    .evaluateAll((ths) =>
      ths.map((th) => (th.childNodes[0]?.textContent ?? th.textContent ?? '').trim()),
    );

test('E2E-915 : ressource, Feuille de temps : « Planifié (semaine) » (2,25 / 0 ; 3,25 la semaine suivante), navigateur au 06/01, lignes de chemin', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await connecterAvec(page, EMAIL_ALICE);
  await page.goto(adresseFeuille(S1));
  const t = tableauFeuille(page);
  await expect(t).toBeVisible();
  const e = await entetes(t);
  expect(e.slice(0, 4)).toEqual(['Projet', 'Activité', 'Planifié (semaine)', 'Réel cumulé']);
  expect(e).not.toContain('Assigné');
  await expect(cellules(page, m.sEtude.id).nth(2)).toHaveText('2,25');
  await expect(cellules(page, m.sMaquette.id).nth(2)).toHaveText('0');
  // CHF-2 : ordre, chaque parent une fois, rien au-dessus de « Beta ».
  expect(await ordre(t)).toEqual(ORDRE);
  const chemin = t.locator('tr[data-chemin]');
  await expect(chemin).toHaveCount(5);
  for (let i = 0; i < 5; i += 1) {
    await expect(chemin.nth(i).locator('th, td')).toHaveCount(1);
    await expect(chemin.nth(i).locator('input')).toHaveCount(0);
  }
  await expect(t.locator('tr[data-chemin="projet"]')).toHaveCount(2);
  // Saisie inchangée : nom accessible des cases.
  await expect(caseCharge(page, '1.1 Étude', 'mar. 5 janv.')).toBeEnabled();
  await page.goto(adresseFeuille(S2));
  await expect(cellules(page, m.sEtude.id).nth(2)).toHaveText('3,25');
});

test('E2E-916 : chef, Validation, « Voir la feuille de Alice 915 » : colonne « Planifié (semaine) » et lignes grises du chemin', async ({
  page,
  request,
  playwright,
}) => {
  const m = await monde(request);
  const alice = await sessionDe(playwright, EMAIL_ALICE);
  await imputerApi(alice, S1, [
    { assignation_id: m.sEtude.id, imputations: [{ jour: '2027-01-05', charge: 1 }] },
  ]);
  await connecterAvec(page, EMAIL_CHEF);
  await page.goto(`/imputations?onglet=validation&semaine=${S1}`);
  await page.getByRole('button', { name: 'Voir la feuille de Alice 915', exact: true }).click();
  const d = page.getByRole('dialog', { name: /Feuille de Alice 915/ });
  await expect(d).toBeVisible();
  const t = d.getByRole('table', { name: 'Imputations de la semaine', exact: true });
  const e = await entetes(t);
  expect(e.slice(0, 4)).toEqual(['Projet', 'Activité', 'Planifié (semaine)', 'Réel cumulé']);
  await expect(t.locator('tr[data-ligne-assignation]').first().locator('th, td').nth(2)).toHaveText(
    '2,25',
  );
  expect(await ordre(t)).toEqual(ORDRE);
});

const GRILLE = (page: Page) =>
  page.getByRole('table', { name: 'Absences de janvier 2027', exact: true });

test('E2E-917 : ressource, onglet Absences : grille réduite à sa ligne, création, modification, suppression à l’écran, effet dans la Feuille de temps', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef Abs', 'chef@absr.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice Abs', 'alice@absr.test', 'ressource', true);
  const bob = await api.utilisateur('Bob Abs', 'bob@absr.test', 'ressource', true);
  const p = await api.projet('PAB', 'Projet absences', chef.id);
  await api.affectation(p.id, alice.id);
  const a = await api.activite(p.id, 'Analyse');
  await api.assignation(a.id, alice.id, 2);
  await post(request, '/api/absences', {
    ressource_id: bob.id,
    debut: '2027-01-13',
    fin: '2027-01-13',
    portion: 'journee',
    motif: 'conge',
  });
  await page.clock.setFixedTime('2027-01-15T10:00:00');
  await connecterAvec(page, 'alice@absr.test');
  await page.goto(`/imputations?onglet=absences&ressource=${bob.id}&equipe=aucune`);
  const grille = GRILLE(page);
  await expect(grille).toBeVisible();
  await expect(grille.locator('tbody tr')).toHaveCount(1);
  await expect(grille.getByRole('rowheader')).toHaveText(['Alice Abs']);
  await expect(page.getByText('Bob Abs')).toHaveCount(0);
  await expect(page.getByLabel('Équipe', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Ressource', { exact: true })).toHaveCount(0);
  const cellule = (jour: string) => grille.locator(`td[data-jour="${jour}"]`);
  // Création par clic sur une case vide.
  await cellule('2027-01-12').getByRole('button').click();
  const d = page.getByRole('dialog', { name: 'Nouvelle absence', exact: true });
  await expect(d.getByLabel('Du', { exact: true })).toHaveValue('2027/01/12');
  await d.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(d).toBeHidden();
  const nom = 'Alice Abs, 2027/01/12, Congé, journée';
  const c = cellule('2027-01-12').getByRole('button', { name: nom });
  await expect(c).toHaveText('C');
  // Effet dans la Feuille de temps : case désactivée « Absence (Congé) ».
  await page.goto(adresseFeuille('2027-01-11'));
  const caseFeuille = caseCharge(page, '1 Analyse', 'mar. 12 janv.');
  await expect(caseFeuille).toHaveAttribute('aria-disabled', 'true');
  await expect(caseFeuille).toHaveAttribute('title', 'Absence (Congé)');
  // Modification : motif Formation.
  await page.goto('/imputations?onglet=absences');
  await cellule('2027-01-12').getByRole('button', { name: nom }).click();
  const m = page.getByRole('dialog', { name: "Modifier l'absence", exact: true });
  await m.getByLabel('Motif', { exact: true }).selectOption({ label: 'Formation' });
  await m.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(m).toBeHidden();
  await expect(
    cellule('2027-01-12').getByRole('button', {
      name: 'Alice Abs, 2027/01/12, Formation, journée',
    }),
  ).toHaveText('F');
  // Suppression avec confirmation.
  await cellule('2027-01-12')
    .getByRole('button', { name: 'Alice Abs, 2027/01/12, Formation, journée' })
    .click();
  await page
    .getByRole('dialog', { name: "Modifier l'absence", exact: true })
    .getByRole('button', { name: 'Supprimer', exact: true })
    .click();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).last().click();
  await expect(cellule('2027-01-12').getByRole('button', { name: /Formation/ })).toHaveCount(0);
  const restantes = await enBase((cl) =>
    cl.query<{ r: number }>('SELECT ressource_id AS r FROM absence ORDER BY id'),
  );
  expect(restantes.rows.map((r) => r.r)).toEqual([bob.id]);
});

test('E2E-918-r1 : parcours complet, base « administrateur seul », tout à l’écran : ressource, projet, activité, assignation, calcul ; Feuille de temps de la ressource (Planifié, chemin) et absence créée dans la grille', async ({
  page,
}) => {
  const RESSOURCE = 'Zoé 918';
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const nu = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await nu.getByLabel('Nom').fill(RESSOURCE);
  await nu.getByLabel('Email').fill('zoe-918@rexi.test');
  await nu.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE);
  await nu.getByLabel('Calendrier').selectOption({ label: 'Calendrier par défaut' });
  await nu.getByRole('button', { name: 'Créer' }).click();
  await expect(nu).toBeHidden();

  await allerA(page, 'Projets');
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const np = page.getByRole('dialog');
  await np.getByLabel('Code', { exact: true }).fill('P918');
  await np.getByLabel('Nom').fill('Projet 918');
  await np.getByLabel('Chef de projet').selectOption({ label: NOM_ADMIN });
  await np.getByLabel('Pas avant le').fill('2027-01-04');
  await np.getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('link', { name: 'Projet 918' }).click();
  await expect(page).toHaveURL(/\/projets\/\d+/);
  const adresseProjet = page.url().split('?')[0]!;
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await page.getByRole('button', { name: 'Affecter une ressource' }).click();
  const af = page.getByRole('dialog', { name: 'Affecter une ressource' });
  await af.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await af.getByRole('button', { name: 'Affecter' }).click();
  await expect(af).toBeHidden();
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  const na = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await na.getByLabel('Nom').fill('Étude 918');
  await na.getByRole('button', { name: 'Créer' }).click();
  await expect(na).toBeHidden();
  await page.getByRole('button', { name: 'Modifier Étude 918', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  await d.getByRole('button', { name: 'Assigner une ressource à Étude 918', exact: true }).click();
  const as = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await as.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await as.getByLabel('Charge assignée (j)').fill('4');
  await as.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(as).toBeHidden();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);
  await page.goto(`${adresseProjet}?onglet=gantt`);
  const calcul = await ouvrirDialogueCalcul(page);
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(notification(page, 'Planning calculé.')).toBeVisible();

  // Écran consommateur : la ressource ouvre sa Feuille de temps.
  await page.context().clearCookies();
  await connecterAvec(page, 'zoe-918@rexi.test');
  await page.goto(adresseFeuille(S1));
  const t = tableauFeuille(page);
  await expect(t).toBeVisible();
  expect((await entetes(t)).slice(0, 4)).toEqual([
    'Projet',
    'Activité',
    'Planifié (semaine)',
    'Réel cumulé',
  ]);
  expect(await ordre(t)).toEqual(['Projet 918', '1 Étude 918']);
  const api = await page.request.get(`/api/feuilles?semaine=${S1}`);
  const planifie = ((await api.json()) as { lignes: { planifie_semaine: number }[] }).lignes[0]!
    .planifie_semaine;
  expect(planifie).toBeGreaterThan(0);
  await expect(t.locator('tr[data-ligne-assignation]').locator('th, td').nth(2)).toHaveText(
    String(planifie).replace('.', ','),
  );

  // Absence créée par la ressource dans la grille, effet dans la Feuille de temps.
  await page.goto('/imputations?onglet=absences&mois=2027-01');
  const grille = GRILLE(page);
  await expect(grille.locator('tbody tr')).toHaveCount(1);
  await grille.locator('td[data-jour="2027-01-12"]').getByRole('button').click();
  const da = page.getByRole('dialog', { name: 'Nouvelle absence', exact: true });
  await da.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(da).toBeHidden();
  await page.goto(adresseFeuille(S2));
  await expect(caseCharge(page, '1 Étude 918', 'mar. 12 janv.')).toHaveAttribute(
    'title',
    'Absence (Congé)',
  );
});

// Lot lisibilité (D-285 ; SPEC §6 « Lisibilité, D-285 », §7 Plan de charge point 7, §12.5 point 8, §12.6 point 12) :
// E2E-738 à E2E-742. Base « administrateur seul » avant et après chaque test. Données préparées par l'API (les écrans
// de ce lot sont en lecture seule). Valeurs de charge lues dans GET /api/plan-de-charge, arrondies à 1 décimale.
// Contrat des écrans (phase verte) :
//   - Accueil : plus d'en-tête « Code » ; lien de projet = nom seul, `title` = code ; homonymes « nom (code) » ;
//     boutons « Déplier <nom> » inchangés ; choix enregistré avec `code` lu sans erreur ;
//   - planning d'une ressource : colonne Projet = nom seul, `title` = code ;
//   - Plan de charge : ligne de projet = nom seul (title code), valeurs à 1 décimale, title de cellule à 2 décimales ;
//   - Coûts : colonne Projet = nom seul (title code), « Déplier <code> » inchangé ;
//   - onglet Équipes : colonne « Taux du jour » après « Membres », « 400,00 € » ou « — ».
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { ouvrirEquipes } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const NBSP = '\u00a0';

async function remettre(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('DELETE FROM taux_equipe');
    await client.query('DELETE FROM taux_journalier');
  } finally {
    await client.end();
  }
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettre);

const zoneTableau = (page: Page) =>
  page.getByRole('region', { name: 'Tableau du Gantt global', exact: true });
const zoneRessource = (page: Page) =>
  page.getByRole('region', { name: 'Tableau du planning de la ressource', exact: true });
const entetes = async (page: Page, zone = zoneTableau(page)) =>
  (await zone.getByRole('columnheader').allTextContents()).map((t) => t.trim());

/** Deux projets de noms différents (+ homonymes si `homonymes`) chacun avec une activité d'Alice. */
async function monde(request: APIRequestContext, suffixe: string, homonymes = false, charge = 2) {
  const api = await preparer(request);
  const chef = await api.utilisateur(
    `Chef ${suffixe}`,
    `chef-${suffixe}@lisibilite.test`,
    'chef_de_projet',
  );
  const alice = await api.utilisateur(
    `Alice ${suffixe}`,
    `alice-${suffixe}@lisibilite.test`,
    'ressource',
    true,
  );
  const r = await request.post(`/api/utilisateurs/${alice.id}/taux`, {
    data: { debut: '2000-01-01', montant: 600 },
  });
  expect(r.status(), await r.text()).toBe(201);
  const projets = [
    await api.projet(`LA${suffixe}`, `Alpha ${suffixe}`, chef.id),
    await api.projet(`LB${suffixe}`, homonymes ? `Alpha ${suffixe}` : `Beta ${suffixe}`, chef.id),
  ];
  for (const p of projets) {
    await api.affectation(p.id, alice.id);
    const a = await activiteAvec(request, p.id, `Tâche ${p.id}`);
    await api.assignation(a.id, alice.id, charge);
  }
  await calculer(
    request,
    projets.map((p) => p.id),
  );
  return { api, chef, alice, projets, codes: [`LA${suffixe}`, `LB${suffixe}`] };
}

test('E2E-738 : Accueil : plus de colonne Code, ordre Nom, Début, Fin ; nom seul, code en infobulle ; homonymes ; choix enregistré avec Code', async ({
  page,
  request,
}) => {
  const m = await monde(request, '738');
  await loginAsAdmin(page);
  await page.goto('/');
  const t = zoneTableau(page);
  await expect(t.getByRole('link', { name: 'Alpha 738', exact: true })).toBeVisible();
  const ths = await entetes(page);
  expect(ths).not.toContain('Code');
  expect(ths.slice(0, 3)).toEqual(['Nom', 'Début', 'Fin']);
  await expect(t.getByRole('link', { name: 'Alpha 738', exact: true })).toHaveAttribute(
    'title',
    'LA738',
  );
  await expect(t.getByRole('link', { name: 'Beta 738', exact: true })).toHaveAttribute(
    'title',
    'LB738',
  );
  await expect(t.getByRole('link', { name: 'LA738 · Alpha 738' })).toHaveCount(0);
  await expect(t.getByRole('button', { name: 'Replier Alpha 738', exact: true })).toBeVisible();

  // Choix enregistré qui contient Code : lu sans erreur, Code ignoré, le reste conservé.
  await page.evaluate(() =>
    window.localStorage.setItem(
      'planersource.gantt.accueil',
      JSON.stringify({ colonnes: { code: true, charge: true }, largeurs: { code: 90 } }),
    ),
  );
  await page.reload();
  await expect(t.getByRole('link', { name: 'Alpha 738', exact: true })).toBeVisible();
  const apres = await entetes(page);
  expect(apres).not.toContain('Code');
  expect(apres).toContain('Charge');
  expect(m.codes).toHaveLength(2);
});

test('E2E-739 : Accueil : deux projets de même nom : « nom (code) » pour ces lignes seulement', async ({
  page,
  request,
}) => {
  await monde(request, '739', true);
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 739b', 'chef-739b@lisibilite.test', 'chef_de_projet');
  await api.projet('LC739', 'Gamma 739', chef.id);
  await loginAsAdmin(page);
  await page.goto('/');
  const t = zoneTableau(page);
  await expect(t.getByRole('link', { name: 'Alpha 739 (LA739)', exact: true })).toHaveAttribute(
    'title',
    'LA739',
  );
  await expect(t.getByRole('link', { name: 'Alpha 739 (LB739)', exact: true })).toHaveAttribute(
    'title',
    'LB739',
  );
  await expect(t.getByRole('link', { name: 'Gamma 739', exact: true })).toBeVisible();
  await expect(t.getByRole('button', { name: 'Replier Alpha 739', exact: true })).toHaveCount(2);
});

test('E2E-740 : planning d’une ressource : colonne Projet = nom seul, code en infobulle', async ({
  page,
  request,
}) => {
  const m = await monde(request, '740');
  await loginAsAdmin(page);
  await page.goto(`/?ressource=${m.alice.id}`);
  const z = zoneRessource(page);
  await expect(z.getByRole('link', { name: 'Alpha 740', exact: true })).toHaveAttribute(
    'title',
    'LA740',
  );
  await expect(z.getByRole('link', { name: 'Beta 740', exact: true })).toHaveAttribute(
    'title',
    'LB740',
  );
  await expect(z.getByRole('link', { name: 'LA740', exact: true })).toHaveCount(0);
  expect(await entetes(page, z)).toEqual(expect.arrayContaining(['Projet', 'Activité']));
});

interface PlanApi {
  mois: string[];
  ressources: {
    nom: string;
    mois: { charge: number }[];
    projets: { nom: string | null; mois: { charge: number }[] }[];
  }[];
}

test('E2E-741 : Plan de charge : lignes de projet en nom seul (code en infobulle), valeurs à 1 décimale, title à 2 décimales', async ({
  page,
  request,
}) => {
  const m = await monde(request, '741', false, 1.25);
  const lu = await request.get('/api/plan-de-charge?debut=2027-01');
  const plan = (await lu.json()) as PlanApi;
  const alice = plan.ressources.find((r) => r.nom === 'Alice 741')!;
  const total = alice.mois[0]!.charge;
  expect(total, 'charge à 2 décimales dans l’API').toBe(2.5);
  const ligneProjet = alice.projets.find((p) => p.nom === 'Alpha 741')!;
  expect(ligneProjet.mois[0]!.charge).toBe(1.25);

  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=charge&debut=2027-01');
  const tableau = page.getByRole('table', { name: 'Plan de charge' });
  await tableau.getByRole('button', { name: 'Déplier Alice 741' }).click();
  const ligne = tableau.getByRole('row', { name: /^Alpha 741/ });
  await expect(ligne).toBeVisible();
  await expect(ligne.getByRole('rowheader')).toHaveText('Alpha 741');
  await expect(ligne.getByRole('rowheader')).toHaveAttribute('title', 'LA741');
  await expect(ligne.getByRole('cell').first()).toHaveText('1,3');
  await expect(tableau.getByRole('row', { name: /^LA741 ·/ })).toHaveCount(0);
  const cellule = tableau.locator('tbody tr').first().getByRole('cell').first();
  await expect(cellule).toHaveText('2,5');
  await expect(cellule).toHaveAttribute('title', /^Charge 2,5 j, disponible /);
  expect(m.codes).toHaveLength(2);
});

test('E2E-742 : Coûts : colonne Projet = nom seul (code en infobulle), « Déplier <code> » inchangé', async ({
  page,
  request,
}) => {
  await monde(request, '742', true);
  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=couts&debut=2027-01');
  const region = page.getByRole('region', { name: 'Coûts', exact: true });
  await expect(region.getByRole('button', { name: 'Déplier LA742', exact: true })).toBeVisible();
  await expect(region.getByText('LA742 · Alpha 742')).toHaveCount(0);
  const a = region.getByText('Alpha 742 (LA742)', { exact: true });
  await expect(a).toBeVisible();
  await expect(a).toHaveAttribute('title', 'LA742');
  await expect(region.getByText('Alpha 742 (LB742)', { exact: true })).toBeVisible();
});

test('E2E-743 : onglet Équipes : colonne « Taux du jour » après « Membres » (400,00 €, « — » sans taux)', async ({
  page,
  request,
}) => {
  await preparer(request);
  const dev = await request.post('/api/equipes', { data: { nom: 'Dev 743' } });
  expect(dev.ok(), await dev.text()).toBeTruthy();
  const sans = await request.post('/api/equipes', { data: { nom: 'Sans taux 743' } });
  expect(sans.ok(), await sans.text()).toBeTruthy();
  const idDev = ((await dev.json()) as { id: number }).id;
  const taux = await request.post(`/api/equipes/${idDev}/taux`, {
    data: { debut: '2027-01-01', fin: '2027-03-31', montant: 400 },
  });
  expect(taux.status(), await taux.text()).toBe(201);

  await page.clock.setFixedTime('2027-01-06T10:00:00');
  await loginAsAdmin(page);
  await ouvrirEquipes(page);
  const tableau = page.getByRole('table', { name: 'Liste des équipes' });
  await expect(tableau.getByRole('row', { name: /^Dev 743/ })).toBeVisible();
  const ths = (await tableau.getByRole('columnheader').allTextContents()).map((t) => t.trim());
  expect(ths.slice(0, 3)).toEqual(['Nom', 'Membres', 'Taux du jour']);
  const col = ths.indexOf('Taux du jour');
  await expect(
    tableau
      .getByRole('row', { name: /^Dev 743/ })
      .getByRole('cell')
      .nth(col),
  ).toHaveText(`400,00${NBSP}€`);
  await expect(
    tableau
      .getByRole('row', { name: /^Sans taux 743/ })
      .getByRole('cell')
      .nth(col),
  ).toHaveText('—');
});

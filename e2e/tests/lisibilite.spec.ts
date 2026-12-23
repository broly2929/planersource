// Lot lisibilité (D-285 ; SPEC §6 « Lisibilité, D-285 », §7 Plan de charge point 7, §12.5 point 8, §12.6 point 12) :
// E2E-738 à E2E-742. Base « administrateur seul » avant et après chaque test. Données préparées par l'API (les écrans
// de ce lot sont en lecture seule). Valeurs de charge lues dans GET /api/charge (D-345), arrondies à 1 décimale.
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
import { deplierTout } from './retouches-rex6-helpers.js';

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

test('E2E-738-r2 : Accueil : plus de colonne Code, ordre Nom, Début, Fin ; nom seul, code en infobulle ; homonymes ; choix enregistré avec Code', async ({
  page,
  request,
}) => {
  const m = await monde(request, '738');
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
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
  // D-334 : posé sous la clé du compte (D-308), non plus sous l'ancienne clé commune (repli de lecture).
  await page.evaluate(async () => {
    const { id } = (await (await fetch('/api/auth/me')).json()) as { id: number };
    window.localStorage.setItem(
      `planersource.gantt.accueil.${id}`,
      JSON.stringify({ colonnes: { code: true, charge: true }, largeurs: { code: 90 } }),
    );
  });
  await page.reload();
  await expect(t.getByRole('link', { name: 'Alpha 738', exact: true })).toBeVisible();
  const apres = await entetes(page);
  expect(apres).not.toContain('Code');
  expect(apres).toContain('Charge');
  expect(m.codes).toHaveLength(2);
});

test('E2E-739-r1 : Accueil : deux projets de même nom : « nom (code) » pour ces lignes seulement', async ({
  page,
  request,
}) => {
  await monde(request, '739', true);
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 739b', 'chef-739b@lisibilite.test', 'chef_de_projet');
  await api.projet('LC739', 'Gamma 739', chef.id);
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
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

test('E2E-740-r1 : planning d’une ressource : projet nommé par son nom seul (ligne de chemin), sans colonne Projet', async ({
  page,
  request,
}) => {
  const m = await monde(request, '740');
  await loginAsAdmin(page);
  await page.goto(`/?ressource=${m.alice.id}`);
  const z = zoneRessource(page);
  // Révision D-430 (tag `tests-accueil-liens-r1`) : plus de colonne Projet ; le nom du projet est sur la ligne grise
  // de chemin (D-343), sans lien ; le code n'est plus affiché.
  const projets = z.locator('tr[data-chemin="projet"]');
  await expect(projets.filter({ hasText: 'Alpha 740' })).toHaveCount(1);
  await expect(projets.filter({ hasText: 'Beta 740' })).toHaveCount(1);
  await expect(z.getByText('LA740', { exact: true })).toHaveCount(0);
  const titres = await entetes(page, z);
  expect(titres).toContain('Activité');
  expect(titres).not.toContain('Projet');
});

interface FinesApi {
  mois: string[];
  ressources: { ressource_id: number; nom: string }[];
  projets: { projet_id: number; nom: string }[];
  lignes: {
    ressource_id: number;
    projet_id: number;
    mois: string;
    planifie: number;
    reel: number;
  }[];
}

test('E2E-741-r2 : Plan de charge : lignes de projet en nom seul (code en infobulle), valeurs à 1 décimale, title à 2 décimales', async ({
  page,
  request,
}) => {
  const m = await monde(request, '741', false, 1.25);
  // Révision D-345 (-r2) : l'ancienne route `GET /api/plan-de-charge` est retirée ; mêmes valeurs, lues
  // dans les données fines `GET /api/charge` (charge = planifié + réel, somme des lignes du mois).
  const lu = await request.get('/api/charge?debut=2027-01');
  const fines = (await lu.json()) as FinesApi;
  const alice = fines.ressources.find((r) => r.nom === 'Alice 741')!;
  const chargeDe = (projetId?: number) =>
    Math.round(
      fines.lignes
        .filter(
          (l) =>
            l.ressource_id === alice.ressource_id &&
            l.mois === fines.mois[0] &&
            (projetId === undefined || l.projet_id === projetId),
        )
        .reduce((s, l) => s + l.planifie + l.reel, 0) * 100,
    ) / 100;
  const total = chargeDe();
  expect(total, 'charge à 2 décimales dans l’API').toBe(2.5);
  const alpha = fines.projets.find((p) => p.nom === 'Alpha 741')!;
  expect(chargeDe(alpha.projet_id)).toBe(1.25);

  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=charge&debut=2027-01');
  const tableau = page.getByRole('table', { name: 'Plan de charge' });
  await tableau.getByRole('button', { name: 'Déplier Alice 741' }).click();
  // Révision D-339 (-r1) : la ligne de projet porte son bouton « Déplier <projet> de <ressource> » (§12.7 point 7).
  const ligne = tableau
    .locator('tbody tr')
    .filter({ has: page.getByRole('rowheader').filter({ hasText: 'Alpha 741' }) });
  await expect(ligne).toBeVisible();
  await expect(ligne.getByRole('rowheader')).toContainText('Alpha 741');
  await expect(ligne.getByRole('rowheader')).not.toContainText('LA741');
  await expect(ligne.getByRole('rowheader')).toHaveAttribute('title', 'LA741');
  await expect(ligne.getByRole('cell').first()).toHaveText('1,3');
  await expect(tableau.getByRole('row', { name: /^LA741 ·/ })).toHaveCount(0);
  const cellule = tableau.locator('tbody tr').first().getByRole('cell').first();
  await expect(cellule).toHaveText('2,5');
  await expect(cellule).toHaveAttribute('title', /^Charge 2,5 j, disponible /);
  expect(m.codes).toHaveLength(2);
});

test('E2E-742-r1 : Coût, Par projet : colonne Projet = nom seul (code en infobulle), « Déplier <projet> » (§12.7 point 7)', async ({
  page,
  request,
}) => {
  await monde(request, '742', true);
  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=charge&debut=2027-01&affichage=cout&regroupement=projet');
  const region = page.getByRole('region', { name: 'Plan de charge', exact: true });
  // Révision D-339 (-r1) : le bouton porte le libellé du projet (D-285), plus le code (§12.7 point 7).
  await expect(
    region.getByRole('button', { name: 'Déplier Alpha 742 (LA742)', exact: true }),
  ).toBeVisible();
  await expect(region.getByText('LA742 · Alpha 742')).toHaveCount(0);
  const a = region.locator('th[title="LA742"]');
  await expect(a).toContainText('Alpha 742 (LA742)');
  await expect(
    region.getByRole('button', { name: 'Déplier Alpha 742 (LB742)', exact: true }),
  ).toBeVisible();
  await expect(region.locator('th[title="LB742"]')).toContainText('Alpha 742 (LB742)');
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

test('E2E-892-r1 : numéro WBS : absent de l’Accueil (ni colonne, ni dans le nom d’une ligne), présent dans le Gantt du projet (SPEC §6 « Lisibilité » 1 ; D-334)', async ({
  page,
  request,
}) => {
  const m = await monde(request, '892');
  const projet = m.projets[0]!;
  const r = await request.get(`/api/projets/${projet.id}/gantt`);
  expect(r.ok(), await r.text()).toBeTruthy();
  const elements = ((await r.json()) as { elements: { nom: string; wbs: string }[] }).elements;
  expect(elements).toHaveLength(1);
  const { nom, wbs } = elements[0]!;
  expect(wbs).toMatch(/^\d+(\.\d+)*$/);

  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  const t = zoneTableau(page);
  await expect(t.getByRole('link', { name: 'Alpha 892', exact: true })).toBeVisible();
  expect(await entetes(page)).not.toContain('WBS');
  // Accueil déplié par « Tout déplier » (D-502) : la ligne de l'activité est affichée.
  await expect(page.getByRole('button', { name: 'Replier Alpha 892', exact: true })).toBeVisible();
  const ligne = t.locator('tbody tr').filter({ hasText: nom });
  await expect(ligne).toHaveCount(1);
  await expect(ligne.getByRole('cell').first()).toHaveText(nom);

  await page.goto(`/projets/${projet.id}?onglet=gantt`);
  const tp = page.getByRole('region', { name: 'Tableau du Gantt', exact: true });
  await expect(tp.getByRole('columnheader', { name: 'WBS', exact: true })).toBeVisible();
  const lignePlan = tp.locator('tbody tr').filter({ hasText: nom });
  await expect(lignePlan).toHaveCount(1);
  await expect(lignePlan.getByRole('cell').first()).toHaveText(wbs);
});

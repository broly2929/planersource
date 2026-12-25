// Révision E2E-922-r1 (D-399, D-271) : le leader métier voit la bascule « Afficher » (Charge, Réalisé / Reste), sans « Coût ».
// Lot rex-chemins (D-343 ; SPEC §7, section « Chemin des parents : Accueil et Pilotage (rex-chemins, D-343) »,
// points 1 et 2) : E2E-919 à E2E-923 (CRA-2, CRA-3, CRP-2 à CRP-7). Base « administrateur seul » avant et après chaque
// test. Jeu de la SPEC : Alpha (CH1) : Phase > Étude, Maquette ; Lot > Sous-lot > Test ; sous-projet Beta (CH2) :
// Réalisation ; débuts planifiés et travail planifié de janvier 2027 posés en base. Horloge figée au 06/01/2027.
// Contrat des écrans (phase verte, docs/ui.md) :
//   - Accueil, planning d'une ressource : lignes `tr[data-chemin="projet"|"parent"]` (une cellule, libellé seul,
//     `data-retrait`) ; une ligne vide du calendrier par ligne de chemin ;
//   - Pilotage : lignes `tr[data-chemin="parent"]` (libellé dans la colonne figée, cellules vides, `data-retrait` 1, 2…).
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { J06, allerA, NOM_ADMIN, notification, ouvrirDialogueCalcul } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;
const PILOTAGE = '/pilotage?onglet=charge&debut=2027-01';

async function remettre(): Promise<void> {
  await enBase((c) => c.query('DELETE FROM taux_journalier'));
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettre);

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

/** Jeu de SPEC (CRA, CRP) : voir l'en-tête du fichier. Alice ressource ; chefs A (Alpha) et B (Beta) ; un leader métier. */
async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const chefA = await api.utilisateur('Chef A', 'a@chm.test', 'chef_de_projet');
  const chefB = await api.utilisateur('Chef B', 'b@chm.test', 'chef_de_projet');
  await api.utilisateur('Leader', 'l@chm.test', LEADER);
  const alice = await api.utilisateur('Alice', 'alice@chm.test', 'ressource', true);
  await post(request, `/api/utilisateurs/${alice.id}/taux`, { debut: '2000-01-01', montant: 500 });
  const alpha = await api.projet('CH1', 'Alpha', chefA.id);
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
    chef_id: chefB.id,
    date_debut: '2027-01-04',
    parent_id: alpha.id,
  });
  await api.affectation(beta.id, alice.id);
  const realisation = await api.activite(beta.id, 'Réalisation');
  const sEtude = await api.assignation(etude.id, alice.id, 3);
  const sMaquette = await api.assignation(maquette.id, alice.id, 2);
  const sTest = await api.assignation(test.id, alice.id, 1);
  const sReal = await api.assignation(realisation.id, alice.id, 4);
  await enBase(async (c) => {
    for (const [id, jour] of [
      [etude.id, '2027-01-04'],
      [test.id, '2027-01-05'],
      [maquette.id, '2027-01-06'],
      [realisation.id, '2027-01-07'],
    ] as [number, string][]) {
      await c.query('UPDATE activite SET debut_planifie = $1, fin_planifiee = $1 WHERE id = $2', [
        jour,
        id,
      ]);
    }
    for (const [s, jour, charge] of [
      [sEtude.id, '2027-01-05', 3],
      [sMaquette.id, '2027-01-06', 2],
      [sTest.id, '2027-01-07', 1],
      [sReal.id, '2027-01-08', 4],
    ] as [number, string, number][]) {
      await c.query(
        'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, $3)',
        [s, jour, charge],
      );
    }
  });
  return { api, chefA, chefB, alice, alpha, beta };
}

/** Libellé d'une ligne : en-tête de ligne sans le texte réservé aux lecteurs d'écran. */
const libelleLigne = (tr: Element): string => {
  const th = tr.querySelector(':scope > th')!.cloneNode(true) as Element;
  th.querySelectorAll('.sr-only').forEach((e) => e.remove());
  return (th.textContent ?? '').trim();
};

async function ordrePilotage(page: Page): Promise<string[]> {
  const lignes = await page
    .getByRole('table', { name: 'Plan de charge' })
    .locator('tbody tr')
    .evaluateAll((trs, src) => {
      const f = new Function('tr', `return (${src})(tr)`) as (tr: Element) => string;
      return trs.map((tr) => f(tr));
    }, libelleLigne.toString());
  return lignes.filter((l) => l !== 'Disponible');
}

const tablePilotage = (page: Page) => page.getByRole('table', { name: 'Plan de charge' });
const cheminsPilotage = (page: Page) => tablePilotage(page).locator('tr[data-chemin]');
const toutDeplier = (page: Page) => page.getByRole('button', { name: 'Tout déplier', exact: true });
const toutReplier = (page: Page) => page.getByRole('button', { name: 'Tout replier', exact: true });
const regroupement = (page: Page, nom: 'Par ressource' | 'Par projet') =>
  page.getByLabel('Regroupement', { exact: true }).selectOption({ label: nom });
const bascule = (page: Page) => page.getByRole('radiogroup', { name: 'Afficher', exact: true });

async function toutesVides(ligne: Locator) {
  const textes = await ligne
    .locator('td')
    .evaluateAll((tds) => tds.map((td) => (td.textContent ?? '').trim()));
  expect(
    textes.every((t) => t === ''),
    textes.join('|'),
  ).toBe(true);
}

const PAR_RESSOURCE = [
  'Alice',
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
const PAR_PROJET = [
  'Alpha',
  '1 Phase',
  '1.1 Étude',
  'Alice',
  '1.2 Maquette',
  'Alice',
  '2 Lot',
  '2.1 Sous-lot',
  '2.1.1 Test',
  'Alice',
  'Beta',
  '1 Réalisation',
  'Alice',
  'Total',
];

test('E2E-919-r1 : Accueil, planning de « Alice » : lignes grises du chemin (CRA-2), sans valeur, indentées, calendrier aligné (CRA-3)', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await loginAsAdmin(page);
  await page.goto('/');
  await page.getByLabel('Planning de', { exact: true }).selectOption({ label: 'Alice' });
  await expect(page).toHaveURL(new RegExp(`ressource=${m.alice.id}`));
  const t = page.getByRole('table', { name: 'Tâches de la ressource' });
  await expect(t).toBeVisible();
  const lignes = t.locator('tbody tr');
  await expect(lignes).toHaveCount(ORDRE_ACCUEIL.length);
  const libelles = await lignes.evaluateAll((trs) =>
    trs.map((tr) => {
      const c = [...tr.querySelectorAll(':scope > th, :scope > td')].map((x) =>
        (x.textContent ?? '').trim(),
      );
      // Révision D-430 (tag `tests-accueil-liens-r1`) : l'activité est la première colonne.
      return c[0]!;
    }),
  );
  expect(libelles).toEqual(ORDRE_ACCUEIL);
  // CRA-3 : lignes grises : une cellule, aucun lien, aucun bouton ; retraits 0, 1, 1, 2, 0.
  const chemin = t.locator('tr[data-chemin]');
  await expect(chemin).toHaveCount(5);
  for (let i = 0; i < 5; i += 1) {
    await expect(chemin.nth(i).locator('th, td')).toHaveCount(1);
    await expect(chemin.nth(i).locator('a, button, input')).toHaveCount(0);
  }
  expect(
    await chemin.evaluateAll((trs) => trs.map((tr) => tr.getAttribute('data-retrait'))),
  ).toEqual(['0', '1', '1', '2', '0']);
  // Calendrier : une barre par activité, chacune en regard d'une ligne d'activité (jamais d'une ligne de chemin).
  const barres = page.locator('[data-element-id]');
  await expect(barres).toHaveCount(4);
  const boites = await lignes.evaluateAll((trs) =>
    trs.map((tr) => {
      const r = tr.getBoundingClientRect();
      return { haut: r.top, bas: r.bottom, chemin: tr.hasAttribute('data-chemin') };
    }),
  );
  const n = await barres.count();
  for (let i = 0; i < n; i += 1) {
    const b = (await barres.nth(i).boundingBox())!;
    const milieu = b.y + b.height / 2;
    const ligne = boites.find((l) => milieu >= l.haut && milieu <= l.bas);
    expect(ligne, `barre ${i}`).toBeDefined();
    expect(ligne!.chemin, `barre ${i} en regard d'une ligne de chemin`).toBe(false);
  }
});

const ORDRE_ACCUEIL = [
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

test('E2E-920 : Pilotage, Charge : « Par ressource » (CRP-2) puis « Par projet » (CRP-3), repli et « Tout déplier » (CRP-4)', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto(PILOTAGE);
  await expect(tablePilotage(page)).toBeVisible();
  // CRP-4 (repli) : tout replié, aucune ligne grise ; ressource dépliée seule : projets sans lignes grises.
  await expect(cheminsPilotage(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Déplier Alice', exact: true }).click();
  await expect(cheminsPilotage(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Déplier Alpha de Alice', exact: true }).click();
  expect(await ordrePilotage(page)).toEqual([
    'Alice',
    'Alpha',
    '1 Phase',
    '1.1 Étude',
    '1.2 Maquette',
    '2 Lot',
    '2.1 Sous-lot',
    '2.1.1 Test',
    'Beta',
  ]);
  await page.getByRole('button', { name: 'Replier Alpha de Alice', exact: true }).click();
  await expect(cheminsPilotage(page)).toHaveCount(0);
  // CRP-2 : tout déplié.
  await toutDeplier(page).click();
  expect(await ordrePilotage(page)).toEqual(PAR_RESSOURCE);
  await expect(cheminsPilotage(page)).toHaveCount(3);
  for (let i = 0; i < 3; i += 1) await toutesVides(cheminsPilotage(page).nth(i));
  expect(
    await cheminsPilotage(page).evaluateAll((trs) =>
      trs.map((tr) => tr.getAttribute('data-retrait')),
    ),
  ).toEqual(['1', '1', '2']);
  const ligneAlice = tablePilotage(page)
    .locator('tbody tr')
    .filter({ has: page.getByRole('button', { name: 'Replier Alice', exact: true }) });
  await expect(ligneAlice.locator('td').first()).toHaveText('10');
  // Aucune ligne grise de projet : « Alpha » une seule fois.
  expect((await ordrePilotage(page)).filter((l) => l === 'Alpha')).toHaveLength(1);
  await toutReplier(page).click();
  await expect(cheminsPilotage(page)).toHaveCount(0);

  // CRP-3 : « Par projet », colonnes choisies vides sur les lignes grises, total inchangé.
  await regroupement(page, 'Par projet');
  await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Code', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Réalisé à date', exact: true }).click();
  await page.keyboard.press('Escape');
  await toutDeplier(page).click();
  expect(await ordrePilotage(page)).toEqual(PAR_PROJET);
  await expect(cheminsPilotage(page)).toHaveCount(3);
  for (let i = 0; i < 3; i += 1) await toutesVides(cheminsPilotage(page).nth(i));
  const total = tablePilotage(page)
    .locator('tbody tr')
    .filter({ hasText: /^Total/ });
  await expect(total.locator('td')).toContainText(['10']);
  await toutReplier(page).click();
  await expect(cheminsPilotage(page)).toHaveCount(0);
  await page.getByRole('button', { name: 'Déplier Alpha', exact: true }).click();
  expect(await ordrePilotage(page)).toEqual([
    'Alpha',
    '1 Phase',
    '1.1 Étude',
    '1.2 Maquette',
    '2 Lot',
    '2.1 Sous-lot',
    '2.1.1 Test',
    'Beta',
    'Total',
  ]);
});

test('E2E-921-r1 : Pilotage, mode Coût (CRP-5) et arrêté enregistré à l’écran (CRP-6)', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto(`${PILOTAGE}&affichage=cout&regroupement=projet`);
  await expect(tablePilotage(page)).toBeVisible();
  await toutDeplier(page).click();
  expect(await ordrePilotage(page)).toEqual(PAR_PROJET);
  await expect(cheminsPilotage(page)).toHaveCount(3);
  for (let i = 0; i < 3; i += 1) await toutesVides(cheminsPilotage(page).nth(i));
  const total = tablePilotage(page)
    .locator('tbody tr')
    .filter({ hasText: /^Total/ });
  await expect(total.locator('td').first()).not.toHaveText('');
  await regroupement(page, 'Par ressource');
  await toutDeplier(page).click();
  expect(await ordrePilotage(page)).toEqual(PAR_RESSOURCE);
  await expect(cheminsPilotage(page)).toHaveCount(3);
  for (let i = 0; i < 3; i += 1) await toutesVides(cheminsPilotage(page).nth(i));
  // CRP-6 : l'arrêté, enregistré par l'écran, s'affiche sans chemin, mêmes lignes de valeur.
  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  await page.getByRole('button', { name: 'Enregistrer un bilan', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Enregistrer un bilan' });
  await d.getByLabel('Nom').fill('Arrêté 921');
  await d.getByLabel('Date du bilan').fill('2026-11-30');
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  const arrete = page.getByRole('table', { name: 'Bilan', exact: true });
  await expect(arrete).toBeVisible();
  await page.getByLabel('Regroupement', { exact: true }).selectOption({ label: 'Par projet' });
  await toutDeplier(page).click();
  await expect(arrete.locator('tr[data-chemin]')).toHaveCount(0);
  const libelles = await arrete.locator('tbody tr').evaluateAll((trs, src) => {
    const f = new Function('tr', `return (${src})(tr)`) as (tr: Element) => string;
    return trs.map((tr) => f(tr));
  }, libelleLigne.toString());
  expect(
    libelles.filter((l) => l !== 'Disponible').map((l) => l.replace('planning non recalculé', '')),
  ).toEqual(PAR_PROJET.filter((l) => !['1 Phase', '2 Lot', '2.1 Sous-lot'].includes(l)));
});

test('E2E-922-r1 : droits : chef de projet de Beta seul en Coût, leader métier en Charge (CRP-7)', async ({
  page,
  request,
}) => {
  await monde(request);
  await connecterAvec(page, 'b@chm.test');
  await page.goto(`${PILOTAGE}&affichage=cout&regroupement=projet`);
  await expect(tablePilotage(page)).toBeVisible();
  await toutDeplier(page).click();
  expect(await ordrePilotage(page)).toEqual(['Beta', '1 Réalisation', 'Alice', 'Total']);
  await expect(cheminsPilotage(page)).toHaveCount(0);
  await expect(page.getByText('Alpha', { exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await connecterAvec(page, 'l@chm.test');
  await page.goto(PILOTAGE);
  await expect(tablePilotage(page)).toBeVisible();
  await expect(bascule(page).locator('label')).toHaveText(['Charge', 'Réalisé / Reste']);
  await toutDeplier(page).click();
  expect(await ordrePilotage(page)).toEqual(PAR_RESSOURCE);
  await expect(cheminsPilotage(page)).toHaveCount(3);
  await expect(tablePilotage(page)).not.toContainText('€');
});

test('E2E-923-r1 : parcours complet, base « administrateur seul », tout à l’écran : ressource, projet, activité parente et sous-activité, assignation, calcul ; chemin dans l’Accueil puis dans Pilotage', async ({
  page,
}) => {
  const RESSOURCE = 'Zoé 923';
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const nu = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await nu.getByLabel('Nom').fill(RESSOURCE);
  await nu.getByLabel('Email').fill('zoe-923@chm.test');
  await nu.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe-e2e-lot1');
  await nu.getByLabel('Calendrier').selectOption({ label: 'Calendrier par défaut' });
  await nu.getByRole('button', { name: 'Créer' }).click();
  await expect(nu).toBeHidden();

  await allerA(page, 'Projets');
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const np = page.getByRole('dialog');
  await np.getByLabel('Code', { exact: true }).fill('P923');
  await np.getByLabel('Nom').fill('Projet 923');
  await np.getByLabel('Chef de projet').selectOption({ label: NOM_ADMIN });
  await np.getByLabel('Pas avant le').fill('2027-01-04');
  await np.getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('link', { name: 'Projet 923' }).click();
  await expect(page).toHaveURL(/\/projets\/\d+/);
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await page.getByRole('button', { name: 'Affecter une ressource' }).click();
  const af = page.getByRole('dialog', { name: 'Affecter une ressource' });
  await af.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await af.getByRole('button', { name: 'Affecter' }).click();
  await expect(af).toBeHidden();
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Nom').fill('Phase 923');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByRole('row', { name: /Phase 923/ })).toBeVisible();
  await page
    .getByRole('button', { name: 'Ajouter une sous-activité à Phase 923', exact: true })
    .click();
  await page.getByRole('dialog').getByLabel('Nom').fill('Étude 923');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByRole('row', { name: /Étude 923/ })).toBeVisible();
  await page.getByRole('button', { name: 'Assigner une ressource à Étude 923' }).click();
  const as = page.getByRole('dialog');
  await as.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await as.getByLabel('Charge assignée (j)').fill('4');
  await as.getByRole('button', { name: 'Assigner' }).click();
  await expect(
    page.getByRole('row', { name: new RegExp(`Étude 923.*${RESSOURCE}`) }),
  ).toBeVisible();
  await allerA(page, 'Accueil');
  const calcul = await ouvrirDialogueCalcul(page);
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(notification(page, 'Planning calculé.')).toBeVisible();

  // Écran consommateur 1 : l'Accueil, planning de la ressource.
  await page.getByLabel('Planning de', { exact: true }).selectOption({ label: RESSOURCE });
  const t = page.getByRole('table', { name: 'Tâches de la ressource' });
  await expect(t).toBeVisible();
  const chemin = t.locator('tr[data-chemin]');
  await expect(chemin).toHaveCount(2);
  await expect(chemin.nth(0)).toHaveText('Projet 923');
  await expect(chemin.nth(1)).toHaveText('1 Phase 923');
  await expect(t.locator('tbody tr').nth(2)).toContainText('1.1 Étude 923');

  // Écran consommateur 2 : Pilotage, « Par ressource » puis « Par projet », mois de janvier 2027.
  await page.goto(PILOTAGE);
  await expect(tablePilotage(page)).toBeVisible();
  await toutDeplier(page).click();
  expect(await ordrePilotage(page)).toEqual([
    RESSOURCE,
    'Projet 923',
    '1 Phase 923',
    '1.1 Étude 923',
  ]);
  await regroupement(page, 'Par projet');
  await toutDeplier(page).click();
  expect(await ordrePilotage(page)).toEqual([
    'Projet 923',
    '1 Phase 923',
    '1.1 Étude 923',
    RESSOURCE,
    'Total',
  ]);
  await expect(cheminsPilotage(page)).toHaveCount(1);
});

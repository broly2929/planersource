// Lot controleur-2 (D-434) : E2E-1048 à E2E-1051 (docs/tests.md, section « Lot controleur-2 »). Règle recopiée de
// SPEC §2 « Rôle contrôleur de gestion, écrans (controleur-2, D-434) », points 1 à 8.
// Lot controleur-4 (D-513, « lecture de tout ») : E2E-1048, 1050 à 1052 et 1072 révisés, E2E-1194, E2E-1195.
// Lot dette-tests (D-453) : E2E-1070 à E2E-1072, cas ajoutés au point 8 (tests demandés par @reviewer, D-434).
// Jeu : chef C, chef de P (CTP) et de Q (CTQ), racines ; Alice affectée et assignée sur une activité de chacun, taux
// 500 €, charge vendue 10 sur l'activité de P. Base « administrateur seul » avant et après chaque test.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, MOT_DE_PASSE, preparer, type Role } from './lot1-helpers.js';
import { allerA } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const CONTROLEUR = 'controleur_gestion' as unknown as Role;
const LOGIN_K = 'k@ctg2.test';

async function enBase<T>(f: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    return await f(client);
  } finally {
    await client.end();
  }
}

async function remettre(): Promise<void> {
  await enBase((c) => c.query('DELETE FROM taux_journalier'));
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettre);

interface Monde {
  p: number;
  q: number;
  ap: number;
}

async function monde(request: APIRequestContext): Promise<Monde> {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef C', 'c@ctg2.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice', 'alice@ctg2.test', 'ressource', true);
  const t = await request.post(`/api/utilisateurs/${alice.id}/taux`, {
    data: { debut: '2000-01-01', montant: 500 },
  });
  expect(t.ok(), await t.text()).toBeTruthy();
  const p = await api.projet('CTP', 'Projet P', chef.id);
  const q = await api.projet('CTQ', 'Projet Q', chef.id);
  for (const projet of [p, q]) await api.affectation(projet.id, alice.id);
  const ap = await api.activite(p.id, 'Étude P');
  const aq = await api.activite(q.id, 'Étude Q');
  await api.assignation(ap.id, alice.id, 4);
  await api.assignation(aq.id, alice.id, 3);
  const v = await request.patch(`/api/activites/${ap.id}`, { data: { charge_vendue: 10 } });
  expect(v.ok(), await v.text()).toBeTruthy();
  return { p: p.id, q: q.id, ap: ap.id };
}

/** Contrôleur K créé par l'API (administrateur). */
async function controleur(
  request: APIRequestContext,
  arretes: boolean,
  estRessource = false,
): Promise<void> {
  const api = await preparer(request);
  const k = await api.utilisateur('Contrôleur K', LOGIN_K, CONTROLEUR, estRessource);
  const r = await request.put(`/api/utilisateurs/${k.id}/reglage-controleur`, {
    data: { peut_enregistrer_arretes: arretes },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
}

const regionTotaux = (page: Page) => page.getByRole('region', { name: 'Totaux du projet' });
const lienExport = (page: Page) => page.getByRole('link', { name: 'Exporter les coûts' });
const navigation = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' });
const onglets = (page: Page) => page.getByRole('tablist', { name: 'Sections du projet' });

async function ouvrirGantt(page: Page, id: number): Promise<void> {
  await page.goto(`/projets/${id}?onglet=gantt`);
  await expect(page.getByRole('tab', { name: 'Gantt', selected: true })).toBeVisible();
  await expect(page.getByText('Chargement du Gantt…')).toHaveCount(0);
}

test('E2E-1048-r1 : l’administrateur crée un contrôleur à l’écran ; le contrôleur voit les totaux de tous les projets', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const nu = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await nu.getByLabel('Nom').fill('Contrôleur K');
  await nu.getByLabel('Email').fill(LOGIN_K);
  await nu.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE);
  await nu.getByLabel('Calendrier').selectOption({ label: 'Calendrier par défaut' });
  await nu.getByLabel('Rôle').selectOption({ label: 'Contrôleur de gestion' });
  await nu.getByRole('button', { name: 'Créer' }).click();
  await expect(nu).toBeHidden();
  const ligne = page.getByRole('row').filter({ hasText: 'Contrôleur K' });
  await expect(ligne).toContainText('Contrôleur de gestion');

  await page.getByRole('button', { name: 'Modifier Contrôleur K' }).click();
  const d = page.getByRole('dialog', { name: 'Modifier Contrôleur K' });
  const reglage = d.getByRole('group', { name: 'Contrôle de gestion' });
  await expect(
    reglage.getByText('Lit tous les projets, les coûts et les taux. Ne modifie rien.'),
  ).toBeVisible();
  await expect(reglage.getByRole('checkbox')).toHaveCount(1);
  await expect(
    reglage.getByRole('checkbox', { name: 'Peut enregistrer des bilans' }),
  ).not.toBeChecked();

  await page.context().clearCookies();
  await connecterAvec(page, LOGIN_K);
  for (const id of [m.p, m.q]) {
    await ouvrirGantt(page, id);
    await expect(regionTotaux(page)).toBeVisible();
    await expect(lienExport(page)).toBeVisible();
  }
});

test('E2E-1049 : contrôleur : menu Accueil et Pilotage seulement ; /projets, /imputations, /mes-taches, /utilisateurs ramenés à « / »', async ({
  page,
  request,
}) => {
  await monde(request);
  await controleur(request, false);
  await connecterAvec(page, LOGIN_K);
  await expect(navigation(page).getByRole('link', { name: 'Accueil', exact: true })).toBeVisible();
  await expect(navigation(page).getByRole('link')).toHaveText(['Accueil', 'Pilotage']);
  for (const adresse of ['/projets', '/imputations', '/mes-taches', '/utilisateurs']) {
    await page.goto(adresse);
    await expect(page).toHaveURL(/\/$/);
  }
});

test('E2E-1050-r1 : contrôleur : fiche de P et de Q en lecture : quatre onglets, Gantt par défaut, « Taux du jour », aucun bouton de modification', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  const jalon = await request.post(`/api/projets/${m.p}/jalons`, {
    data: { nom: 'Livraison', type: 'fixe', date_validee: '2027-01-08', date_client: '2027-01-06' },
  });
  expect(jalon.ok(), await jalon.text()).toBeTruthy();
  const { id: idJalon } = (await jalon.json()) as { id: number };
  const manuelle = await request.post(`/api/projets/${m.p}/activites`, {
    data: { nom: 'Manuelle P', mode: 'MAN' },
  });
  expect(manuelle.ok(), await manuelle.text()).toBeTruthy();
  await controleur(request, false);
  await connecterAvec(page, LOGIN_K);
  for (const id of [m.p, m.q]) {
    await page.goto(`/projets/${id}`);
    await expect(onglets(page).getByRole('tab')).toHaveText([
      'Planning',
      'Gantt',
      'Affectations',
      'Historique',
    ]);
    await expect(page.getByRole('tab', { name: 'Gantt', selected: true })).toBeVisible();
    await expect(page.getByText('Lecture seule', { exact: true })).toBeVisible();
    await expect(page.getByText('Chargement du Gantt…')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Calculer', exact: true })).toHaveCount(0);
    if (id === m.p) {
      await expect(page.locator(`svg [data-date-client="${idJalon}"]`)).toHaveCount(1);
    }
    await page.getByRole('tab', { name: 'Affectations' }).click();
    const table = page.getByRole('table', { name: 'Affectations du projet' });
    await expect(table.getByRole('row').filter({ hasText: 'Alice' })).toContainText('500');
    await expect(table.getByRole('columnheader', { name: 'Actions' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Affecter/ })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Planning' }).click();
    await expect(page.getByText(id === m.p ? 'Étude P' : 'Étude Q').first()).toBeVisible();
    if (id === m.p) await expect(page.getByText('Manuelle P').first()).toBeVisible();
    const ecriture =
      /^(Nouvelle|Nouveau|Modifier|Supprimer|Assigner|Affecter|Ajouter|Retirer|Monter|Descendre|Déplacer|Planning manuel)/;
    await expect(page.getByRole('button', { name: ecriture })).toHaveCount(0);
    await expect(page.getByRole('columnheader', { name: 'Actions' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'Historique' }).click();
    await expect(page.getByRole('tab', { name: 'Historique', selected: true })).toBeVisible();
  }
});

test('E2E-1051-r1 : contrôleur : Pilotage avec « Coût » et « Bilan à date » ; « Enregistrer un bilan » seulement si la case est cochée', async ({
  page,
  request,
}) => {
  await monde(request);
  await controleur(request, false);
  await connecterAvec(page, LOGIN_K);
  await page.goto('/pilotage');
  await expect(
    page
      .getByRole('radiogroup', { name: 'Afficher', exact: true })
      .getByText('Coût', { exact: true }),
  ).toBeVisible();
  await page.getByRole('tab', { name: 'Bilan à date' }).click();
  await expect(page.getByText('Aucun bilan.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Enregistrer un bilan' })).toHaveCount(0);

  await enBase((c) => c.query('UPDATE controleur_reglage SET peut_enregistrer_arretes = true'));
  await page.reload();
  await page.getByRole('button', { name: 'Enregistrer un bilan' }).click();
  await expect(
    page.getByRole('dialog', { name: 'Enregistrer un bilan' }).getByText('Tous les projets.'),
  ).toBeVisible();
});

test('E2E-1052-r1 : l’administrateur coche « Peut enregistrer des bilans » à l’écran ; le contrôleur voit « Enregistrer un bilan » dans le Pilotage', async ({
  page,
  request,
}) => {
  await monde(request);
  await controleur(request, false);
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Modifier Contrôleur K' }).click();
  const reglage = page
    .getByRole('dialog', { name: 'Modifier Contrôleur K' })
    .getByRole('group', { name: 'Contrôle de gestion' });
  await reglage.getByRole('checkbox', { name: 'Peut enregistrer des bilans' }).check();
  await reglage.getByRole('button', { name: 'Enregistrer le réglage' }).click();
  await expect(reglage.getByText('Réglage enregistré.')).toBeVisible();

  await page.context().clearCookies();
  await connecterAvec(page, LOGIN_K);
  await page.goto('/pilotage?onglet=arretes');
  await expect(page.getByRole('button', { name: 'Enregistrer un bilan' })).toBeVisible();
});

test('E2E-1070 : contrôleur ressource planifiable : menu Accueil et Pilotage seulement', async ({
  page,
  request,
}) => {
  await monde(request);
  await controleur(request, false, true);
  expect(
    (
      await enBase((c) =>
        c.query('SELECT est_ressource FROM utilisateur WHERE email = $1', [LOGIN_K]),
      )
    ).rows,
  ).toEqual([{ est_ressource: true }]);
  await connecterAvec(page, LOGIN_K);
  await expect(navigation(page).getByRole('link', { name: 'Accueil', exact: true })).toBeVisible();
  await expect(navigation(page).getByRole('link')).toHaveText(['Accueil', 'Pilotage']);
});

test('E2E-1071 : contrôleur : /modeles, /validation, /parametres, /calendriers/:id, planning manuel ramenés à « / »', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await controleur(request, false);
  const calendriers = (await (await request.get('/api/calendriers')).json()) as { id: number }[];
  expect(calendriers.length).toBeGreaterThan(0);
  await connecterAvec(page, LOGIN_K);
  for (const adresse of [
    '/modeles',
    '/validation',
    '/parametres',
    `/calendriers/${calendriers[0]!.id}`,
    `/projets/${m.p}/planning-manuel/${m.ap}`,
  ]) {
    await page.goto(adresse);
    await expect(page, adresse).toHaveURL(/\/$/);
  }
});

test('E2E-1072-r1 : contrôleur : menu « Colonnes » du Gantt de P et de Q avec Vendu, Marge et coûts', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await controleur(request, false);
  await connecterAvec(page, LOGIN_K);
  const MONTANTS = ['Vendu', 'Marge', 'Coût planifié', 'Coût à terminaison'];
  const proposees = async () => {
    await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    const textes = (await menu.getByRole('menuitemcheckbox').allTextContents()).map((t) =>
      t.trim(),
    );
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    return textes;
  };
  await ouvrirGantt(page, m.p);
  expect(await proposees()).toEqual(expect.arrayContaining(MONTANTS));
  await ouvrirGantt(page, m.q);
  expect(await proposees()).toEqual(expect.arrayContaining(MONTANTS));
});

test('E2E-1194 : contrôleur : « Exporter les imputations » depuis le Pilotage ; bouton absent pour un chef de projet', async ({
  page,
  request,
}) => {
  await monde(request);
  await controleur(request, false);
  await enBase((c) =>
    c.query(
      "INSERT INTO imputation (assignation_id, jour, charge) SELECT id, '2026-01-12', 0.5 FROM assignation",
    ),
  );
  await connecterAvec(page, LOGIN_K);
  await page.goto('/pilotage');
  await page.getByRole('button', { name: 'Exporter les imputations' }).click();
  const d = page.getByRole('dialog', { name: 'Exporter les imputations' });
  await d.getByLabel('Du', { exact: true }).fill('2026/01/12');
  await d.getByLabel('Au', { exact: true }).fill('2026/01/18');
  const attente = page.waitForEvent('download');
  await d.getByRole('button', { name: 'Exporter' }).click();
  const fichier = await (await attente).createReadStream();
  let csv = '';
  for await (const morceau of fichier) csv += String(morceau);
  expect(csv).toContain('Étude P');
  expect(csv).toContain('Étude Q');
  await expect(d).toBeHidden();
  await expect(page.getByRole('button', { name: 'Exporter les imputations' })).toBeFocused();

  await page.context().clearCookies();
  await connecterAvec(page, 'c@ctg2.test');
  await page.goto('/pilotage');
  await expect(page.getByRole('link', { name: 'Exporter CSV' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Exporter les imputations' })).toHaveCount(0);
});

test('E2E-1195 : contrôleur : colonnes « Vendu » et « Marge » de l’Accueil, remplies', async ({
  page,
  request,
}) => {
  await monde(request);
  await controleur(request, false);
  await connecterAvec(page, LOGIN_K);
  await page.goto('/');
  await page.getByRole('button', { name: 'Tout déplier' }).click();
  for (const t of ['Vendu', 'Marge']) {
    await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
    await page.getByRole('menuitemcheckbox', { name: t, exact: true }).click();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('columnheader', { name: t, exact: true })).toBeVisible();
  }
  const ligne = page.getByRole('row').filter({ hasText: 'Étude P' });
  await expect(ligne.getByRole('cell', { name: '10', exact: true })).toHaveCount(1);
  await expect(ligne.getByRole('cell', { name: '6', exact: true })).toHaveCount(1);
});

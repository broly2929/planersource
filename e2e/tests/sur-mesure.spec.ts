// Lot sur-mesure-1 (D-508 ; SPEC §12.8 point 10) : E2E-1184 à E2E-1189. Onglet « Sur mesure » de Pilotage.
// Base « administrateur seul » avant et après chaque test ; données posées par l'API, imputations passées par SQL (J est
// la date réelle du serveur) ; les vues sont créées par l'écran.
// Monde : équipe « Dev » (Alice), Bob sans équipe. SM1 : 1 Lot, avec 1.1 Noyau (Alice, imputé 2 en 01/2026 et 3 en
// 02/2026 ; reste 4) ; 2 Recette (Bob, imputé 1 en 02/2026 ; reste 2). SM2 : 1 Étude (Alice, imputé 5 en 02/2026).
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;
const ONGLET = '/pilotage?onglet=sur-mesure';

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
  await enBase((c) => c.query('DELETE FROM vue_sur_mesure'));
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettre);

const table = (page: Page) => page.getByRole('table', { name: 'Tableau sur mesure' });
const liste = (page: Page, nom: string) => page.getByLabel(nom, { exact: true });
const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });
/** Contenu du tableau : en-têtes puis lignes, texte vide pour un libellé non répété. */
async function contenu(page: Page): Promise<string[][]> {
  return table(page)
    .locator('tr')
    .evaluateAll((trs) =>
      trs.map((tr) =>
        [...tr.querySelectorAll('th, td:not([aria-hidden])')].map((c) =>
          c.querySelector('[data-repete]') ? '' : (c.textContent ?? '').trim(),
        ),
      ),
    );
}

async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef SM', 'chef@sm.test', 'chef_de_projet');
  const leader = await api.utilisateur('Leader SM', 'leader@sm.test', LEADER);
  const alice = await api.utilisateur('Alice SM', 'alice@sm.test', 'ressource', true);
  const bob = await api.utilisateur('Bob SM', 'bob@sm.test', 'ressource', true);
  const dev = await api.equipe('Dev');
  const patch = await request.fetch(`/api/utilisateurs/${alice.id}`, {
    method: 'PATCH',
    data: { equipe_id: dev.id },
  });
  expect(patch.ok(), await patch.text()).toBeTruthy();
  const p1 = await api.projet('SM1', 'Projet un', chef.id);
  const p2 = await api.projet('SM2', 'Projet deux', chef.id);
  await api.affectation(p1.id, alice.id);
  await api.affectation(p1.id, bob.id);
  await api.affectation(p2.id, alice.id);
  const lot = await activiteAvec(request, p1.id, 'Lot');
  const noyau = await activiteAvec(request, p1.id, 'Noyau', { parent_id: lot.id });
  const recette = await activiteAvec(request, p1.id, 'Recette');
  const etude = await activiteAvec(request, p2.id, 'Étude');
  const aNoyau = await api.assignation(noyau.id, alice.id, 4);
  const aRecette = await api.assignation(recette.id, bob.id, 2);
  const aEtude = await api.assignation(etude.id, alice.id, 0);
  await calculer(request, [p1.id, p2.id]);
  await enBase(async (c) => {
    for (const [s, jour, charge] of [
      [aNoyau.id, '2026-01-12', 2],
      [aNoyau.id, '2026-02-10', 3],
      [aRecette.id, '2026-02-11', 1],
      [aEtude.id, '2026-02-12', 5],
    ] as const) {
      await c.query('INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, $2, $3)', [
        s,
        jour,
        charge,
      ]);
    }
  });
  return { p1, p2, dev, leader };
}

const DEFAUT = [
  ['Projet', 'Équipe', 'Activité', 'Sous-activité', 'Charge imputée à date'],
  ['SM1 · Projet un', 'Dev', '1 Lot', '1.1 Noyau', '5'],
  ['', 'Sans équipe', '2 Recette', '—', '1'],
  ['SM2 · Projet deux', 'Dev', '1 Étude', '—', '5'],
  ['Total', '11'],
];

test('E2E-1184-r1 : onglet « Sur mesure », tableau par défaut, lignes, valeur, découpage, adresse, rechargement', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto('/pilotage');
  await expect(page.getByRole('tab')).toHaveText([
    'Plan de charge',
    'Bilan à date',
    'Analyse des écarts',
    'Occupation',
    'Sur mesure',
  ]);
  await page.getByRole('tab', { name: 'Sur mesure', exact: true }).click();
  await expect(table(page)).toBeVisible();
  await expect.poll(() => contenu(page)).toEqual(DEFAUT);

  await bouton(page, 'Retirer Activité').click();
  await bouton(page, 'Retirer Sous-activité').click();
  await bouton(page, 'Avancer Équipe').click();
  await liste(page, 'Découpage').selectOption({ label: 'Par mois' });
  await expect
    .poll(() => contenu(page))
    .toEqual([
      ['Équipe', 'Projet', '2026/01', '2026/02', 'Total'],
      ['Dev', 'SM1 · Projet un', '2', '3', '5'],
      ['', 'SM2 · Projet deux', '0', '5', '5'],
      ['Sans équipe', 'SM1 · Projet un', '0', '1', '1'],
      ['Total', '2', '9', '11'],
    ]);
  await expect(page).toHaveURL(/lignes=equipe,projet&valeur=impute&colonnes=mois/);
  await liste(page, 'Ajouter une ligne').selectOption({ label: "Code d'imputation" });
  await expect(table(page).getByRole('columnheader', { name: "Code d'imputation" })).toBeVisible();
  await bouton(page, "Retirer Code d'imputation").click();
  await liste(page, 'Valeur').selectOption({ label: 'Charge restante' });
  await liste(page, 'Découpage').selectOption({ label: 'Par exercice' });
  const attendu = [
    ['Équipe', 'Projet', 'Exercice 2027', 'Total'],
    ['Dev', 'SM1 · Projet un', '4', '4'],
    ['Sans équipe', 'SM1 · Projet un', '2', '2'],
    ['Total', '6', '6'],
  ];
  await expect.poll(() => contenu(page)).toEqual(attendu);
  await page.reload();
  await expect.poll(() => contenu(page)).toEqual(attendu);

  // Une seule dimension : elle ne se retire pas.
  await bouton(page, 'Retirer Projet').click();
  await expect(bouton(page, 'Retirer Équipe')).toBeDisabled();

  // Retour à un autre onglet, puis à « Sur mesure » : ses choix sont gardés.
  await page.getByRole('tab', { name: 'Plan de charge', exact: true }).click();
  await expect(page.getByRole('table', { name: 'Plan de charge' })).toBeVisible();
  await page.getByRole('tab', { name: 'Sur mesure', exact: true }).click();
  await expect(liste(page, 'Valeur')).toHaveValue('restant');
});

test('E2E-1185 : vues : exemple, enregistrer, modifier, mettre à jour, renommer, supprimer', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto(ONGLET);
  await liste(page, 'Vue').selectOption({ label: 'Temps imputé par équipe et par projet' });
  await expect
    .poll(() => contenu(page))
    .toEqual([
      ['Équipe', 'SM1 · Projet un', 'SM2 · Projet deux', 'Total'],
      ['Dev', '5', '5', '10'],
      ['Sans équipe', '1', '0', '1'],
      ['Total', '6', '5', '11'],
    ]);
  // Un exemple ne se modifie ni ne se supprime.
  await expect(page.getByRole('button', { name: /^Supprimer la vue/ })).toHaveCount(0);

  await bouton(page, 'Enregistrer la vue').click();
  const dialogue = page.getByRole('dialog', { name: 'Enregistrer la vue' });
  await dialogue.getByLabel('Nom').fill('Équipes');
  await dialogue.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dialogue).toBeHidden();
  await expect(liste(page, 'Vue').locator('option:checked')).toHaveText('Équipes');

  await liste(page, 'Découpage').selectOption({ label: 'Par mois' });
  await expect(page.getByText('(modifiée)')).toBeVisible();
  await bouton(page, 'Mettre à jour la vue Équipes').click();
  await expect(
    page.getByRole('status').filter({ hasText: 'Vue Équipes mise à jour.' }),
  ).toBeVisible();
  await expect(page.getByText('(modifiée)')).toHaveCount(0);

  await bouton(page, 'Renommer la vue Équipes').click();
  const renommer = page.getByRole('dialog', { name: 'Renommer la vue' });
  await renommer.getByLabel('Nom').fill('Équipes par mois');
  await renommer.getByRole('button', { name: 'Renommer', exact: true }).click();
  await expect(renommer).toBeHidden();

  await page.goto(ONGLET);
  await liste(page, 'Vue').selectOption({ label: 'Équipes par mois' });
  await expect(page).toHaveURL(/lignes=equipe&valeur=impute&colonnes=mois/);
  await expect
    .poll(async () => (await contenu(page))[0])
    .toEqual(['Équipe', '2026/01', '2026/02', 'Total']);

  await bouton(page, 'Supprimer la vue Équipes par mois').click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Supprimer', exact: true })
    .click();
  await expect(liste(page, 'Vue').locator('option', { hasText: 'Équipes par mois' })).toHaveCount(
    0,
  );
  expect(await enBase(async (c) => (await c.query('SELECT 1 FROM vue_sur_mesure')).rowCount)).toBe(
    0,
  );
});

test('E2E-1186 : filtres projet, équipe et période ; vide ; export CSV égal au tableau', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await loginAsAdmin(page);
  await page.goto(`${ONGLET}&lignes=projet,equipe&valeur=impute&colonnes=mois`);
  await liste(page, 'Projet').selectOption(String(m.p1.id));
  await expect.poll(async () => (await contenu(page)).at(-1)).toEqual(['Total', '2', '4', '6']);
  await liste(page, 'Équipe').selectOption({ label: 'Dev' });
  await expect.poll(async () => (await contenu(page)).at(-1)).toEqual(['Total', '2', '3', '5']);

  const [telechargement] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('link', { name: 'Exporter CSV', exact: true }).click(),
  ]);
  expect(telechargement.suggestedFilename()).toMatch(/^pilotage-sur-mesure-\d{4}-\d\d-\d\d\.csv$/);
  expect(await readFile(await telechargement.path(), 'utf8')).toBe(
    '﻿Projet;Équipe;2026/01;2026/02;Total\r\nSM1 · Projet un;Dev;2;3;5\r\nTotal;;2;3;5\r\n',
  );

  await liste(page, 'Période').selectOption({ label: 'Personnalisée' });
  await liste(page, 'De').fill('2026-02');
  await expect.poll(async () => (await contenu(page)).at(-1)).toEqual(['Total', '3', '3']);
  await expect(page).toHaveURL(/debut=2026-02/);
  await liste(page, 'À').fill('2026-01');
  await expect(page.getByText('Période invalide.')).toBeVisible();
  await expect(page).toHaveURL(/debut=2026-02(?!.*fin=)/);
  await liste(page, 'De').fill('2025-01');
  await expect(page).toHaveURL(/debut=2025-01&fin=2026-01/);
  await liste(page, 'À').fill('2025-02');
  await expect(page.getByText('Aucune charge pour ces choix.')).toBeVisible();
  await liste(page, 'Période').selectOption({ label: 'Toute la durée' });
  await expect(table(page)).toBeVisible();
  await expect(page).not.toHaveURL(/debut=|fin=/);
});

test('E2E-1187 : leader métier ; 1440 et 1024 px sans débordement de la page', async ({
  page,
  request,
}) => {
  await monde(request);
  await connecterAvec(page, 'leader@sm.test');
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 800 });
    await page.goto(ONGLET);
    await expect.poll(() => contenu(page)).toEqual(DEFAUT);
    const debord = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(debord, `${largeur} px`).toBeLessThanOrEqual(0);
    await expect(table(page).locator('tfoot')).toBeInViewport();
  }
});

test('E2E-1188 : mois hors bornes sans perte des choix ; « De » reste affiché pendant la saisie ; focus gardé après « Avancer » et « Retirer »', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto(`${ONGLET}&lignes=projet,equipe&valeur=impute&colonnes=mois&debut=2026-02`);
  await expect.poll(async () => (await contenu(page)).at(-1)).toEqual(['Total', '9', '9']);
  // Borne effacée : la période reste « Personnalisée », les champs restent.
  await liste(page, 'De').fill('');
  await expect.poll(async () => (await contenu(page)).at(-1)).toEqual(['Total', '2', '9', '11']);
  await expect(liste(page, 'Période')).toHaveValue('perso');
  await expect(liste(page, 'De')).toBeVisible();
  // Mois hors de 2000-01 à 2099-12 : signalé, rien ne change.
  await liste(page, 'De').fill('1999-12');
  await expect(page.getByText('Période invalide.')).toBeVisible();
  await expect(page).toHaveURL(/lignes=projet,equipe&valeur=impute&colonnes=mois$/);
  await expect(liste(page, 'Découpage')).toHaveValue('mois');
  await liste(page, 'De').fill('2026-02');
  await expect(page).toHaveURL(/debut=2026-02/);
  await expect(page.getByText('Période invalide.')).toHaveCount(0);

  // « Avancer » jusqu'au bord : le focus passe à « Reculer » ; « Retirer » : à « Ajouter une ligne ».
  await bouton(page, 'Avancer Équipe').focus();
  await page.keyboard.press('Enter');
  await expect(bouton(page, 'Avancer Équipe')).toBeDisabled();
  await expect(bouton(page, 'Reculer Équipe')).toBeFocused();
  await bouton(page, 'Retirer Projet').focus();
  await page.keyboard.press('Enter');
  await expect(bouton(page, 'Retirer Projet')).toHaveCount(0);
  await expect(liste(page, 'Ajouter une ligne')).toBeFocused();
});

test('E2E-1189 : grand tableau : 1 000 lignes sur 1 002, titres, première colonne et « Total » visibles au défilement ; trop de colonnes : message, export inactif', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await enBase(async (c) => {
    await c.query(
      `WITH e AS (INSERT INTO element (projet_id, type, rang, nom)
                  SELECT $1, 'activite', 100 + g, 'Très longue activité numéro ' || g FROM generate_series(1, 999) g
                  RETURNING id)
       INSERT INTO activite (id) SELECT id FROM e`,
      [m.p2.id],
    );
    await c.query(
      `INSERT INTO assignation (activite_id, projet_id, ressource_id, charge_assignee, reste_a_faire)
       SELECT e.id, e.projet_id, a.ressource_id, 1, 1
       FROM element e JOIN affectation_projet a USING (projet_id)
       WHERE e.projet_id = $1 AND e.nom LIKE 'Très longue%'`,
      [m.p2.id],
    );
    await c.query(
      `INSERT INTO imputation (assignation_id, jour, charge)
       SELECT s.id, '2025-01-06', 0.5 FROM assignation s JOIN element e ON e.id = s.activite_id
       WHERE e.projet_id = $1 AND e.nom LIKE 'Très longue%'`,
      [m.p2.id],
    );
  });
  await loginAsAdmin(page);
  // 3 activités du monde (5, 1 et 5 jours) et 999 à 0,5 jour : 1 002 lignes, 510,5 jours.
  await page.goto(`${ONGLET}&lignes=projet,equipe,activite&valeur=impute&colonnes=mois`);
  await expect(
    page.getByText(
      "Les 1 000 premières lignes sur 1 002 sont affichées ; l'export les contient toutes.",
    ),
  ).toBeVisible();
  const cadre = page.getByRole('region', { name: 'Tableau sur mesure' });
  const defile = await cadre.evaluate((e) => {
    e.scrollTo(400, 5000);
    return { x: e.scrollLeft, y: e.scrollTop };
  });
  expect(defile.x).toBeGreaterThan(0);
  expect(defile.y).toBeGreaterThan(0);
  await cadre.evaluate((e) => e.scrollIntoView({ block: 'end' }));
  const boite = (await cadre.boundingBox())!;
  const titre = (await table(page).locator('thead th').first().boundingBox())!;
  expect(Math.abs(titre.x - boite.x)).toBeLessThan(3);
  expect(Math.abs(titre.y - boite.y)).toBeLessThan(3);
  const total = table(page).locator('tfoot');
  await expect(total.getByText('Total', { exact: true })).toBeInViewport();
  await expect(total.getByText('510,5', { exact: true })).toHaveCount(1);
  const motTotal = (await total.getByText('Total', { exact: true }).boundingBox())!;
  expect(motTotal.x).toBeGreaterThanOrEqual(boite.x);
  const pied = (await total.boundingBox())!;
  expect(pied.y + pied.height).toBeLessThanOrEqual(boite.y + boite.height + 1);

  await liste(page, 'Découpage').selectOption({ label: 'Par activité' });
  await expect(
    page.getByText('Trop de colonnes (60 au plus) : réduisez la période ou choisissez un projet.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Exporter CSV', exact: true })).toHaveAttribute(
    'aria-disabled',
    'true',
  );
  await liste(page, 'Découpage').selectOption({ label: 'Par exercice' });
  await expect(table(page)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Exporter CSV', exact: true })).not.toHaveAttribute(
    'aria-disabled',
  );
});

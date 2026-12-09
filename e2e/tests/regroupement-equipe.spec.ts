// Lot regroupement-equipe (D-415 ; SPEC §12.7 point 42) : E2E-1018 à E2E-1023. Regroupement « Par équipe » de l'onglet
// « Plan de charge » de Pilotage. Jeu de point 42 l posé par l'API et en base (travail planifié de janvier et février
// 2027 ; l'imputation d'Alice est remplacée par du planifié : mêmes charges et mêmes coûts par mois). Les vues sont
// enregistrées par l'écran (E2E-1021). Horloge du navigateur figée au 06/01/2027. Base « administrateur seul » avant et
// après chaque test. Valeurs recopiées des cas RGC-1 à RGC-3 (point 42 l).
import { readFileSync } from 'node:fs';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { equipeApi, utilisateurApi } from './lot6a-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const PILOTAGE = '/pilotage?onglet=charge&debut=2027-01';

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
  await enBase(async (c) => {
    await c.query('DELETE FROM modele_vue');
    await c.query('DELETE FROM taux_journalier');
  });
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettre);

/** Jeu de SPEC §12.7 point 42 l. */
async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const chefC = await api.utilisateur('Chef C', 'c@rge.test', 'chef_de_projet');
  const admin = (await (await request.get('/api/auth/me')).json()) as { id: number };
  const alpha = await equipeApi(request, 'alpha');
  const zeta = await equipeApi(request, 'Zeta');
  await equipeApi(request, 'Vide');
  const alice = await utilisateurApi(request, 'Alice', 'alice@rge.test', alpha);
  const bob = await utilisateurApi(request, 'Bob', 'bob@rge.test', alpha);
  const chloe = await utilisateurApi(request, 'Chloé', 'chloe@rge.test', zeta);
  const dan = await utilisateurApi(request, 'Dan', 'dan@rge.test');
  for (const [id, montant] of [
    [alice, 500],
    [bob, 400],
    [chloe, 600],
    [dan, 300],
  ] as [number, number][]) {
    const r = await request.post(`/api/utilisateurs/${id}/taux`, {
      data: { debut: '2027-01-01', montant },
    });
    expect(r.ok(), await r.text()).toBeTruthy();
  }
  const p1 = await api.projet('P1', 'Projet un', chefC.id);
  const p2 = await api.projet('P2', 'Projet deux', admin.id);
  const p3 = await api.projet('P3', 'Projet trois', admin.id);
  const poser: [number, string, number][] = [];
  const affectes = new Set<string>();
  for (const [projet, nom, ressource, jours] of [
    [p1.id, 'Analyse', alice, [['2027-01-20', 5]]],
    [p1.id, 'Développement', bob, [['2027-01-21', 4]]],
    [p2.id, 'Support', alice, [['2027-01-22', 3]]],
    [p2.id, 'Recette', dan, [['2027-01-25', 2]]],
    [
      p3.id,
      'Étude',
      chloe,
      [
        ['2027-01-26', 10],
        ['2027-02-10', 2],
      ],
    ],
  ] as [number, string, number, [string, number][]][]) {
    if (!affectes.has(`${projet}:${ressource}`)) await api.affectation(projet, ressource);
    affectes.add(`${projet}:${ressource}`);
    const a = await api.activite(projet, nom);
    const s = await api.assignation(a.id, ressource, 1);
    for (const [jour, charge] of jours) poser.push([s.id, jour, charge]);
  }
  await enBase(async (c) => {
    for (const [s, jour, charge] of poser) {
      await c.query(
        'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, $3)',
        [s, jour, charge],
      );
    }
  });
  return { alpha, zeta };
}

const table = (page: Page) => page.getByRole('table', { name: 'Plan de charge' });
const regroupement = (page: Page) => page.getByLabel('Regroupement', { exact: true });
const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });

/** Lignes du tableau : libellé (sans le texte des lecteurs d'écran), textes et `title` des cellules. */
async function lignes(
  page: Page,
): Promise<{ libelle: string; cellules: string[]; titres: string[] }[]> {
  return table(page)
    .locator('tbody tr')
    .evaluateAll((trs) =>
      trs.map((tr) => {
        const th = tr.querySelector(':scope > th')!.cloneNode(true) as Element;
        th.querySelectorAll('.sr-only').forEach((e) => e.remove());
        const tds = [...tr.querySelectorAll(':scope > td')];
        return {
          libelle: (th.textContent ?? '').trim(),
          cellules: tds.map((td) => {
            const c = td.cloneNode(true) as Element;
            c.querySelectorAll('.sr-only').forEach((e) => e.remove());
            return (c.textContent ?? '').replace(/\s/g, ' ').trim();
          }),
          titres: tds.map((td) => td.getAttribute('title') ?? ''),
        };
      }),
    );
}
const libelles = async (page: Page) =>
  (await lignes(page)).map((l) => l.libelle).filter((l) => l !== 'Disponible');
const ligne = async (page: Page, libelle: string) =>
  (await lignes(page)).find((l) => l.libelle === libelle)!;

test('E2E-1018 : « Par équipe » choisi à l’écran : équipes, dépliage jusqu’aux projets, valeurs de RGC-1, colonne Disponible, rechargement', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto(PILOTAGE);
  await expect(table(page)).toBeVisible();
  await regroupement(page).selectOption({ label: 'Par équipe' });
  await expect(page).toHaveURL(/regroupement=equipe/);
  await expect(table(page).getByRole('columnheader').first()).toHaveText('Équipe');
  await expect.poll(() => libelles(page)).toEqual(['alpha', 'Zeta', 'Sans équipe']);
  const alpha = await ligne(page, 'alpha');
  expect(alpha.cellules.slice(0, 2)).toEqual(['12', '0']);
  expect(alpha.titres[0]).toBe('Charge 12 j, disponible 42 j, écart 30 j');
  expect((await ligne(page, 'Zeta')).cellules.slice(0, 2)).toEqual(['10', '2']);
  expect((await ligne(page, 'Sans équipe')).cellules.slice(0, 2)).toEqual(['2', '0']);

  await bouton(page, 'Déplier alpha').click();
  await expect.poll(() => libelles(page)).toEqual(['alpha', 'Alice', 'Bob', 'Zeta', 'Sans équipe']);
  await bouton(page, 'Déplier Alice').click();
  await expect
    .poll(() => libelles(page))
    .toEqual(['alpha', 'Alice', 'Projet un', 'Projet deux', 'Bob', 'Zeta', 'Sans équipe']);
  expect((await ligne(page, 'Alice')).cellules[0]).toBe('8');
  expect((await ligne(page, 'Projet un')).cellules[0]).toBe('5');
  expect((await ligne(page, 'Projet deux')).cellules[0]).toBe('3');

  await bouton(page, 'Colonnes').click();
  await page.getByRole('menuitemcheckbox', { name: 'Disponible (12 mois)', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect.poll(async () => (await ligne(page, 'alpha')).cellules[0]).toBe('522');

  await page.reload();
  await expect(table(page)).toBeVisible();
  await expect(regroupement(page)).toHaveValue('equipe');
  await expect.poll(() => libelles(page)).toEqual(['alpha', 'Zeta', 'Sans équipe']);
  // Colonnes gardées pour « Par équipe » seulement.
  await expect.poll(async () => (await ligne(page, 'alpha')).cellules[0]).toBe('522');
  await regroupement(page).selectOption({ label: 'Par ressource' });
  await expect(table(page).getByRole('columnheader', { name: 'Disponible (12 mois)' })).toHaveCount(
    0,
  );
});

test('E2E-1019-r1 : Coût : administrateur, sommes en euros (RGC-2) ; Chef C : alpha seule, 4 100,00 € (RGC-3)', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto(`${PILOTAGE}&affichage=charge&regroupement=equipe`);
  await expect(table(page)).toBeVisible();
  await page.getByRole('radio', { name: 'Coût', exact: true }).check();
  await expect.poll(async () => (await ligne(page, 'alpha'))?.cellules[0]).toBe('5 600,00 €');
  expect((await ligne(page, 'Zeta')).cellules.slice(0, 2)).toEqual(['6 000,00 €', '1 200,00 €']);
  expect((await ligne(page, 'Sans équipe')).cellules[0]).toBe('600,00 €');
  expect(await libelles(page)).toEqual(['alpha', 'Zeta', 'Sans équipe']);

  // Révision E2E-1019-r1 (D-271, D-415) : session de l'administrateur fermée avant la connexion de Chef C.
  await page.context().clearCookies();
  await connecterAvec(page, 'c@rge.test');
  await page.goto(`${PILOTAGE}&affichage=cout&regroupement=equipe`);
  await expect(table(page)).toBeVisible();
  await expect.poll(() => libelles(page)).toEqual(['alpha']);
  expect((await ligne(page, 'alpha')).cellules[0]).toBe('4 100,00 €');
  await bouton(page, 'Déplier alpha').click();
  await expect.poll(() => libelles(page)).toEqual(['alpha', 'Alice', 'Bob']);
  expect((await ligne(page, 'Alice')).cellules[0]).toBe('2 500,00 €');
  expect((await ligne(page, 'Bob')).cellules[0]).toBe('1 600,00 €');
});

test('E2E-1020 : filtre « Équipe » : Zeta → un seul groupe ; « Sans équipe » → un seul groupe', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto(`${PILOTAGE}&affichage=charge&regroupement=equipe`);
  await expect(table(page)).toBeVisible();
  const equipe = page.getByLabel('Équipe', { exact: true });
  await equipe.selectOption({ label: 'Zeta' });
  await expect.poll(() => libelles(page)).toEqual(['Zeta']);
  await equipe.selectOption({ label: 'Sans équipe' });
  await expect.poll(() => libelles(page)).toEqual(['Sans équipe']);
  await expect(regroupement(page)).toHaveValue('equipe');
});

test('E2E-1021 : vue « Par équipe » enregistrée par le dialogue, relue en base, puis rouverte', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto(PILOTAGE);
  await expect(table(page)).toBeVisible();
  await regroupement(page).selectOption({ label: 'Par équipe' });
  await expect(page).toHaveURL(/regroupement=equipe/);
  await bouton(page, 'Enregistrer la vue').click();
  const dialogue = page.getByRole('dialog', { name: 'Enregistrer la vue' });
  await dialogue.getByLabel('Nom').fill('Vue équipes');
  await dialogue.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dialogue).toBeHidden();
  const enBaseVue = await enBase(
    async (c) =>
      (await c.query('SELECT nom, regroupement FROM modele_vue ORDER BY id')).rows as {
        nom: string;
        regroupement: string;
      }[],
  );
  expect(enBaseVue).toEqual([{ nom: 'Vue équipes', regroupement: 'equipe' }]);

  await regroupement(page).selectOption({ label: 'Par ressource' });
  await expect(page).toHaveURL(/regroupement=ressource/);
  await page.getByLabel('Vue', { exact: true }).selectOption({ label: '— Aucune —' });
  await page.getByLabel('Vue', { exact: true }).selectOption({ label: 'Vue équipes' });
  await expect(page).toHaveURL(/regroupement=equipe/);
  await expect(regroupement(page)).toHaveValue('equipe');
  await expect.poll(() => libelles(page)).toEqual(['alpha', 'Zeta', 'Sans équipe']);
});

test('E2E-1022 : Bilan à date : « Par équipe » absent, adresse `regroupement=equipe` corrigée en `ressource`', async ({
  page,
  request,
}) => {
  await monde(request);
  const r = await request.post('/api/arretes', {
    data: { nom: 'Bilan 1022', date_arrete: '2026-11-30' },
  });
  expect(r.status(), await r.text()).toBe(201);
  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=arretes&debut=2027-01&affichage=charge&regroupement=equipe');
  await expect(page).toHaveURL(/regroupement=ressource/);
  await expect(regroupement(page)).toHaveValue('ressource');
  const options = (await regroupement(page).locator('option').allTextContents()).map((t) =>
    t.trim(),
  );
  expect(options).toEqual(['Par ressource', 'Par projet']);
  // Retour sur « Plan de charge » : les trois options.
  await page.goto(PILOTAGE);
  await expect(table(page)).toBeVisible();
  expect(
    (await regroupement(page).locator('option').allTextContents()).map((t) => t.trim()),
  ).toEqual(['Par ressource', 'Par projet', 'Par équipe']);
});

test('E2E-1023 : « Exporter CSV » en « Par équipe » : fichier égal à GET /api/pilotage/export', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto(`${PILOTAGE}&affichage=charge&regroupement=equipe`);
  await expect(table(page)).toBeVisible();
  const exporter = page
    .getByRole('link', { name: 'Exporter CSV', exact: true })
    .or(page.getByRole('button', { name: 'Exporter CSV', exact: true }));
  const [d] = await Promise.all([page.waitForEvent('download'), exporter.click()]);
  expect(d.suggestedFilename()).toBe('pilotage-2027-01.csv');
  const contenu = readFileSync((await d.path())!, 'utf8');
  const attendu = await (
    await request.get('/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=equipe')
  ).text();
  expect(contenu).toBe(attendu);
  const l = contenu.slice(1, -2).split('\r\n');
  expect(l[0]!.startsWith('Équipe;Ressource;Projet;Activité;01/2027')).toBe(true);
  expect(l).toContain('alpha;;;;12;0;0;0;0;0;0;0;0;0;0;0');
  expect(l).toContain('Zeta;Chloé;P3 · Projet trois;1 Étude;10;2;0;0;0;0;0;0;0;0;0;0');
});

// Captures du lot regroupement-equipe (D-415) : « Par équipe » replié, déplié, coût, mode sombre, à 1440 et 1024 px.
// Fichiers `e2e/captures/regroupement-equipe-*.png`. Jeu de données copié de regroupement-equipe.spec.ts.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { cheminCapture } from './captures.js';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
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
const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });
const CLE_MODE = 'planersource-mode';

async function capturer(page: Page, nom: string): Promise<void> {
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.screenshot({ path: cheminCapture(`regroupement-equipe-${nom}-${largeur}.png`) });
    // La page ne défile jamais en horizontal : seule la zone du tableau défile.
    const [defilement, fenetre] = await page.evaluate(() => [
      document.documentElement.scrollWidth,
      window.innerWidth,
    ]);
    expect(defilement).toBeLessThanOrEqual(fenetre);
  }
}

test('Captures regroupement-equipe : captures « Par équipe » : replié, déplié, coût, mode sombre, à 1440 et 1024 px', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto(`${PILOTAGE}&affichage=charge&regroupement=equipe`);
  await expect(table(page)).toBeVisible();
  await expect(bouton(page, 'Déplier alpha')).toBeVisible();
  await capturer(page, 'replie');

  await bouton(page, 'Déplier alpha').click();
  await bouton(page, 'Déplier Alice').click();
  await bouton(page, 'Tout déplier').click();
  await expect(table(page).getByRole('row', { name: /Analyse/ })).toBeVisible();
  await capturer(page, 'deplie');

  await page.getByRole('radio', { name: 'Coût', exact: true }).check();
  await expect(table(page).getByText('5 600,00 €').first()).toBeVisible();
  await bouton(page, 'Déplier alpha').click();
  await capturer(page, 'cout');

  await page.getByRole('radio', { name: 'Charge', exact: true }).check();
  await page.evaluate((c) => localStorage.setItem(c, 'sombre'), CLE_MODE);
  await page.reload();
  await expect(table(page)).toBeVisible();
  await bouton(page, 'Tout déplier').click();
  await expect(table(page).getByRole('row', { name: /Étude/ })).toBeVisible();
  await capturer(page, 'sombre');
});

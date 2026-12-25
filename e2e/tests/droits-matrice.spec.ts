// Révision E2E-998-r1 (D-399, D-271) : le leader métier voit la bascule « Afficher » (Charge, Réalisé / Reste), sans « Coût ».
// Lot droits-matrice (D-395) : lignes à 0,00 € trompeuses du Pilotage (BKL-D20). E2E-997, E2E-998 (docs/tests.md,
// section « Lot droits-matrice (D-395) »). Règle : SPEC §12.7 point 6 (modifié par D-395) : en mode Coût, une ressource
// ou un projet sans aucune paire visible pour l'utilisateur n'a pas de ligne ; mode Charge inchangé.
// Jeu : Alpha (DMA, chef A) : « Étude », Bob ; Beta (DMB, chef B) : « Réalisation », Alice ; taux 500 € et 400 € ;
// travail planifié de janvier 2027 posé en base. Horloge figée au 06/01/2027. Base « administrateur seul » avant et
// après chaque test.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;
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
  await enBase((c) => c.query('DELETE FROM taux_journalier'));
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettre);

async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const chefA = await api.utilisateur('Chef A', 'a@dmx.test', 'chef_de_projet');
  const chefB = await api.utilisateur('Chef B', 'b@dmx.test', 'chef_de_projet');
  await api.utilisateur('Leader', 'l@dmx.test', LEADER);
  const alice = await api.utilisateur('Alice', 'alice@dmx.test', 'ressource', true);
  const bob = await api.utilisateur('Bob', 'bob@dmx.test', 'ressource', true);
  for (const [id, montant] of [
    [alice.id, 500],
    [bob.id, 400],
  ] as [number, number][]) {
    const r = await request.post(`/api/utilisateurs/${id}/taux`, {
      data: { debut: '2000-01-01', montant },
    });
    expect(r.ok(), await r.text()).toBeTruthy();
  }
  const alpha = await api.projet('DMA', 'Alpha', chefA.id);
  const beta = await api.projet('DMB', 'Beta', chefB.id);
  await api.affectation(alpha.id, bob.id);
  await api.affectation(beta.id, alice.id);
  const etude = await api.activite(alpha.id, 'Étude');
  const realisation = await api.activite(beta.id, 'Réalisation');
  const sBob = await api.assignation(etude.id, bob.id, 2);
  const sAlice = await api.assignation(realisation.id, alice.id, 3);
  await enBase(async (c) => {
    for (const [s, jour, charge] of [
      [sBob.id, '2027-01-11', 2],
      [sAlice.id, '2027-01-12', 3],
    ] as [number, string, number][]) {
      await c.query(
        'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, $3)',
        [s, jour, charge],
      );
    }
  });
}

const tablePilotage = (page: Page) => page.getByRole('table', { name: 'Plan de charge' });
const toutDeplier = (page: Page) => page.getByRole('button', { name: 'Tout déplier', exact: true });
const bascule = (page: Page) => page.getByRole('radiogroup', { name: 'Afficher', exact: true });

/** Libellés des lignes du tableau (colonne figée, sans le texte réservé aux lecteurs d'écran), hors « Disponible ». */
async function ordrePilotage(page: Page): Promise<string[]> {
  const lignes = await tablePilotage(page)
    .locator('tbody tr')
    .evaluateAll((trs) =>
      trs.map((tr) => {
        const th = tr.querySelector(':scope > th')!.cloneNode(true) as Element;
        th.querySelectorAll('.sr-only').forEach((e) => e.remove());
        return (th.textContent ?? '').trim();
      }),
    );
  return lignes.filter((l) => l !== 'Disponible');
}

async function afficher(page: Page, suite: string): Promise<string[]> {
  await page.goto(`${PILOTAGE}&${suite}`);
  await expect(tablePilotage(page)).toBeVisible();
  await toutDeplier(page).click();
  return ordrePilotage(page);
}

test('E2E-997 : chef B, Pilotage : en Coût « Par ressource », aucune ligne Bob (paires sur Alpha seulement) ; en Charge, ligne Bob ; en Coût « Par projet », Alpha absent', async ({
  page,
  request,
}) => {
  await monde(request);
  await connecterAvec(page, 'b@dmx.test');
  expect(await afficher(page, 'affichage=cout&regroupement=ressource')).toEqual([
    'Alice',
    'Beta',
    '1 Réalisation',
  ]);
  await expect(tablePilotage(page)).toContainText('€');
  expect(await afficher(page, 'affichage=charge&regroupement=ressource')).toEqual([
    'Alice',
    'Beta',
    '1 Réalisation',
    'Bob',
    'Alpha',
    '1 Étude',
  ]);
  expect(await afficher(page, 'affichage=cout&regroupement=projet')).toEqual([
    'Beta',
    '1 Réalisation',
    'Alice',
    'Total',
  ]);
});

test('E2E-998-r1 : administrateur, Coût « Par ressource » : lignes Alice et Bob avec montants ; leader métier : bascule sans Coût, aucun « € »', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  expect(await afficher(page, 'affichage=cout&regroupement=ressource')).toEqual([
    'Alice',
    'Beta',
    '1 Réalisation',
    'Bob',
    'Alpha',
    '1 Étude',
  ]);
  await expect(tablePilotage(page)).toContainText('€');

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await connecterAvec(page, 'l@dmx.test');
  await page.goto(`${PILOTAGE}&affichage=cout`);
  await expect(tablePilotage(page)).toBeVisible();
  await expect(bascule(page).locator('label')).toHaveText(['Charge', 'Réalisé / Reste']);
  await toutDeplier(page).click();
  expect(await ordrePilotage(page)).toEqual([
    'Alice',
    'Beta',
    '1 Réalisation',
    'Bob',
    'Alpha',
    '1 Étude',
  ]);
  await expect(tablePilotage(page)).not.toContainText('€');
});

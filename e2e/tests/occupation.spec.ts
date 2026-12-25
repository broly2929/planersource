// Lot occupation (D-527) : E2E-1206 et E2E-1207. Onglet « Occupation » de Pilotage (SPEC §12.9) et « Projet de niveau 1 »
// de « Sur mesure » (§12.8 point 3). Horloge du navigateur : 06/01/2027 ; données posées par l'API.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

const table = (page: Page) => page.getByRole('table', { name: 'Occupation', exact: true });
const partie = (page: Page, nom: string) =>
  table(page).locator('tbody').filter({ hasText: nom }).getByRole('row');
const TAUX = 'Taux d’occupation';
const SANS = 'Personnes sans activité';
/** Libellé et case de janvier 2027 de chaque ligne d'une partie, sans sa ligne de titre. */
const lire = (page: Page, nom: string) =>
  partie(page, nom).evaluateAll((trs) =>
    trs.slice(1).map((tr) => [...tr.children].slice(0, 2).map((c) => c.textContent!.trim())),
  );

/** Dev (Alice : 9 j dans SOUS, sous-projet de MERE ; Bob libre), Carol sans équipe (2 j dans MERE). Janvier : 21 jours. */
async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef OC', 'chef@oc.test', 'chef_de_projet');
  await api.utilisateur('Leader OC', 'leader@oc.test', LEADER);
  const alice = await api.utilisateur('Alice OC', 'alice@oc.test', 'ressource', true);
  const bob = await api.utilisateur('Bob OC', 'bob@oc.test', 'ressource', true);
  const carol = await api.utilisateur('Carol OC', 'carol@oc.test', 'ressource', true);
  const dev = await api.equipe('Dev');
  for (const p of [alice, bob]) {
    const r = await request.patch(`/api/utilisateurs/${p.id}`, { data: { equipe_id: dev.id } });
    expect(r.ok(), await r.text()).toBeTruthy();
  }
  const mere = await api.projet('MERE', 'Projet mère', chef.id);
  const sous = await api.projet('SOUS', 'Sous-projet', chef.id);
  const lien = await request.patch(`/api/projets/${sous.id}`, { data: { parent_id: mere.id } });
  expect(lien.ok(), await lien.text()).toBeTruthy();
  for (const [p, qui, charge] of [
    [sous.id, alice.id, 9],
    [mere.id, carol.id, 2],
  ] as const) {
    await api.affectation(p, qui);
    const a = await activiteAvec(request, p, 'Tâche', {
      mode: 'START',
      debut_valide: '2027-01-11',
    });
    await api.assignation(a.id, qui, charge);
  }
  await calculer(request, [mere.id, sous.id]);
  return { dev };
}

test('E2E-1206 : onglet « Occupation » : taux par équipe et par personne, personnes sans activité, filtre, mois', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=charge&debut=2027-01');
  await page.getByRole('tab', { name: 'Occupation', exact: true }).click();
  await expect(page).toHaveURL(/onglet=occupation&debut=2027-01$/);
  await expect
    .poll(() => lire(page, TAUX))
    .toEqual([
      ['Dev', '21 %'], // 9 / 42
      ['Sans équipe', '10 %'], // 2 / 21
      ['Total', '17 %'], // 11 / 63
    ]);
  expect(await lire(page, SANS)).toEqual([
    ['Dev', '1'],
    ['Sans équipe', '0'],
    ['Total', '1'],
  ]);
  await expect(partie(page, SANS).nth(1).getByRole('cell').first()).toHaveAttribute(
    'title',
    'Bob OC',
  );
  await page.getByRole('button', { name: 'Déplier Dev', exact: true }).click();
  await expect
    .poll(() => lire(page, TAUX))
    .toEqual([
      ['Dev', '21 %'],
      ['Alice OC', '43 %'], // 9 / 21
      ['Bob OC', '0 %'],
      ['Sans équipe', '10 %'],
      ['Total', '17 %'],
    ]);
  await page.getByLabel('Équipe', { exact: true }).selectOption({ label: 'Sans équipe' });
  await expect(page).toHaveURL(/equipe=aucune/);
  await expect.poll(() => lire(page, TAUX)).toHaveLength(2);
  await page.getByRole('button', { name: 'Mois suivant', exact: true }).click();
  await expect(page).toHaveURL(/debut=2027-02&equipe=aucune/);
  await expect(table(page).getByRole('columnheader').nth(1)).toHaveText('2027/02');
  await expect
    .poll(() => lire(page, SANS))
    .toEqual([
      ['Sans équipe', '1'],
      ['Total', '1'],
    ]);

  await page.context().clearCookies();
  await connecterAvec(page, 'leader@oc.test');
  await page.goto('/pilotage?onglet=occupation&debut=2027-01');
  await expect(table(page)).toBeVisible();
  await page.getByRole('button', { name: 'Aide : Occupation', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Occupation', exact: true })).toBeVisible();
});

test('E2E-1207 : « Sur mesure » : « Projet de niveau 1 » cumule le sous-projet', async ({
  page,
  request,
}) => {
  await monde(request);
  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=sur-mesure&lignes=projet&valeur=restant&colonnes=aucun');
  const mesure = page.getByRole('table', { name: 'Tableau sur mesure' });
  await expect(mesure.locator('tbody tr')).toHaveCount(2);
  await page
    .getByLabel('Ajouter une ligne', { exact: true })
    .selectOption({ label: 'Projet de niveau 1' });
  await page.getByRole('button', { name: 'Retirer Projet', exact: true }).click();
  await expect(mesure.locator('tbody tr')).toHaveText(['MERE · Projet mère11']);
});

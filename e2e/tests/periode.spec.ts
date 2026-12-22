// Révision E2E-945-r4 (D-416, D-271) : Bilan à date : la liste « Période » est présente (« 12 mois », « Exercice »), « 12 mois » choisi.
// Révision E2E-947-r1 (D-399, D-271) : le leader métier voit la bascule « Afficher » (Charge, Réalisé / Reste), sans « Coût ».
// Révision -r3 (D-271) : E2E-945 attendait un tableau de bilan en 02/2027 (l'arrêté n'a pas de ressource ce mois).
// Révisions -r2 (D-271) : E2E-944 (lecture des colonnes avant la fin du rechargement), E2E-948 (arrêts de tabulation d'un champ month).
// Lot periode-2 (D-358 ; SPEC §12.7 points 14, 22 et 32 à 37) : E2E-940 à E2E-950. Liste « Période » du Pilotage.
// Base « administrateur seul » avant et après chaque test ; données posées par l'API (sauf E2E-940 : tout à l'écran) ;
// calcul depuis D0 = 04/01/2027 ; horloge figée au 06/01/2027. Monde : Alice (équipe « Dev », taux 600) : « Analyse » 2 j
// et Bob (sans équipe) : « Étude » 1 j sur TP1 (janvier 2027) ; TP2, « Pas avant le » 01/02/2028 : « Suite » 4 j pour
// Alice (hors des 12 premiers mois de 2027-01). Contrat des écrans (phase verte) :
//   - liste « Période » (label visible ; « 12 mois », « 24 mois », « 36 mois », « Personnalisée ») après « Mois de départ » ;
//   - « Personnalisée » : « Mois de départ » devient « De », champ « À » (month) ; message « Période invalide. » rattaché
//     aux champs, `aria-invalid` sur « À » ; Bilan à date : liste absente ; adresse : `fin=AAAA-MM`.
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { equipeApi, utilisateurApi } from './lot6a-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { J06, NOM_ADMIN, allerA, notification, ouvrirDialogueCalcul } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;
const ADRESSE = '/pilotage?onglet=charge&debut=2027-01';

async function remettre(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('DELETE FROM modele_vue');
    await client.query('DELETE FROM taux_journalier');
  } finally {
    await client.end();
  }
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettre);

const table = (page: Page) => page.getByRole('table', { name: 'Plan de charge' });
const entetes = async (page: Page) =>
  (await table(page).getByRole('columnheader').allTextContents()).map((t) => t.trim());
const moisEntetes = async (page: Page) =>
  (await entetes(page)).filter((t) => /^\d{4}\/\d{2}$/.test(t));
const periode = (page: Page) => page.getByLabel('Période', { exact: true });
const de = (page: Page) => page.getByLabel('De', { exact: true });
const a = (page: Page) => page.getByLabel('À', { exact: true });
const moisDepart = (page: Page) => page.getByLabel('Mois de départ', { exact: true });
const invalide = (page: Page) => page.getByText('Période invalide.', { exact: true });
const regroupement = (page: Page) => page.getByLabel('Regroupement', { exact: true });
const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });
const lienExport = (page: Page) => page.getByRole('link', { name: 'Exporter CSV', exact: true });
const param = (page: Page, nom: string) => new URL(page.url()).searchParams.get(nom);
const choisie = (page: Page) => periode(page).locator('option:checked');

/** Adresse changée sans rechargement : le marqueur de la page doit survivre. */
async function changerAdresse(page: Page, adresse: string): Promise<void> {
  await page.evaluate((u) => {
    history.pushState(null, '', u);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, adresse);
}

async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const equipe = await equipeApi(request, `Dev ${s}`);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@pe.test`, 'chef_de_projet');
  const alice = await utilisateurApi(request, `Alice ${s}`, `alice-${s}@pe.test`, equipe);
  const bob = await api.utilisateur(`Bob ${s}`, `bob-${s}@pe.test`, 'ressource', true);
  for (const [id, montant] of [
    [alice, 600],
    [bob.id, 400],
  ] as const) {
    const r = await request.post(`/api/utilisateurs/${id}/taux`, {
      data: { debut: '2000-01-01', montant },
    });
    expect(r.status(), await r.text()).toBe(201);
  }
  const p1 = await api.projet(`TP1-${s}`, `Projet un ${s}`, chef.id);
  const p2 = await api.projet(`TP2-${s}`, `Projet deux ${s}`, chef.id);
  const patch = await request.fetch(`/api/projets/${p2.id}`, {
    method: 'PATCH',
    data: { date_debut: '2028-02-01' },
  });
  expect(patch.ok(), await patch.text()).toBeTruthy();
  for (const [p, nom, ressource, jours] of [
    [p1, 'Analyse', alice, 2],
    [p1, 'Étude', bob.id, 1],
    [p2, 'Suite', alice, 4],
  ] as const) {
    await api.affectation(p.id, ressource);
    const act = await activiteAvec(request, p.id, `${nom} ${s}`);
    await api.assignation(act.id, ressource, jours);
  }
  await calculer(request, [p1.id, p2.id]);
  return { api, equipe, chef, alice, bob, p1, p2 };
}

test('E2E-940-r1 : parcours complet, base « administrateur seul », tout à l’écran, puis liste « Période » : 12 mois sans le projet, 24 mois (24 colonnes, adresse, total), retour à 12, 36 mois', async ({
  page,
}) => {
  const RESSOURCE = 'Zoé 940';
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const nu = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await nu.getByLabel('Nom').fill(RESSOURCE);
  await nu.getByLabel('Email').fill('zoe-940@pe.test');
  await nu.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe-e2e-lot1');
  await nu.getByLabel('Calendrier').selectOption({ label: 'Calendrier par défaut' });
  await nu.getByRole('button', { name: 'Créer' }).click();
  await expect(nu).toBeHidden();

  await allerA(page, 'Projets');
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const np = page.getByRole('dialog');
  await np.getByLabel('Code', { exact: true }).fill('P940');
  await np.getByLabel('Nom').fill('Projet 940');
  await np.getByLabel('Chef de projet').selectOption({ label: NOM_ADMIN });
  await np.getByLabel('Pas avant le').fill('2028-02-01');
  await np.getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('link', { name: 'Projet 940' }).click();
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await page.getByRole('button', { name: 'Affecter une ressource' }).click();
  const af = page.getByRole('dialog', { name: 'Affecter une ressource' });
  await af.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await af.getByRole('button', { name: 'Affecter' }).click();
  await expect(af).toBeHidden();
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Nom').fill('Étude 940');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByRole('row', { name: /Étude 940/ })).toBeVisible();
  await page.getByRole('button', { name: 'Assigner une ressource à Étude 940' }).click();
  const as = page.getByRole('dialog');
  await as.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await as.getByLabel('Charge assignée (j)').fill('4');
  await as.getByRole('button', { name: 'Assigner' }).click();
  await expect(
    page.getByRole('row', { name: new RegExp(`Étude 940.*${RESSOURCE}`) }),
  ).toBeVisible();
  await allerA(page, 'Accueil');
  const calcul = await ouvrirDialogueCalcul(page);
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(notification(page, 'Planning calculé.')).toBeVisible();

  await page.goto(`${ADRESSE}&regroupement=projet`);
  await expect(choisie(page)).toHaveText('12 mois');
  await expect(page.getByText('Aucune charge sur la période.')).toBeVisible();
  expect(param(page, 'fin')).toBeNull();

  await periode(page).selectOption({ label: '24 mois' });
  await expect(page).toHaveURL(/fin=2028-12/);
  const mois = await (async () => {
    await expect(table(page)).toBeVisible();
    return moisEntetes(page);
  })();
  expect(mois).toHaveLength(24);
  expect(mois[0]).toBe('2027/01');
  expect(mois[23]).toBe('2028/12');
  expect(await entetes(page)).toContain('Total de la période');
  const ligne = table(page).locator('tbody tr').filter({ hasText: 'Projet 940' }).first();
  await expect(ligne.locator('td').first()).toHaveText('4');

  await periode(page).selectOption({ label: '12 mois' });
  await expect(page.getByText('Aucune charge sur la période.')).toBeVisible();
  expect(param(page, 'fin')).toBeNull();

  await periode(page).selectOption({ label: '36 mois' });
  await expect(page).toHaveURL(/fin=2029-12/);
  await expect(table(page)).toBeVisible();
  expect(await moisEntetes(page)).toHaveLength(36);
});

test('E2E-941 : « Personnalisée » : De et À, saisie valide, saisies invalides (message, aria-invalid, tableau et adresse inchangés), saisie valide ensuite', async ({
  page,
  request,
}) => {
  await monde(request, '941');
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await expect(moisDepart(page)).toBeVisible();
  await periode(page).selectOption({ label: 'Personnalisée' });
  await expect(moisDepart(page)).toHaveCount(0);
  await expect(de(page)).toHaveValue('2027/01');
  await expect(a(page)).toHaveValue('2027/12');
  expect(await moisEntetes(page)).toHaveLength(12);

  await a(page).fill('2028-03');
  await expect(page).toHaveURL(/fin=2028-03/);
  await expect.poll(async () => (await moisEntetes(page)).length).toBe(15);
  await expect(invalide(page)).toHaveCount(0);
  await expect(a(page)).not.toHaveAttribute('aria-invalid', 'true');

  const avant = page.url();
  for (const saisie of ['', '2026-12', '2030-02', '2100-01']) {
    await a(page).fill(saisie);
    await expect(invalide(page), saisie).toBeVisible();
    await expect(a(page), saisie).toHaveAttribute('aria-invalid', 'true');
    expect(page.url(), saisie).toBe(avant);
    expect(await moisEntetes(page), saisie).toHaveLength(15);
  }
  await a(page).fill('2027-06');
  await expect(invalide(page)).toHaveCount(0);
  await expect(page).toHaveURL(/fin=2027-06/);
  await expect.poll(async () => (await moisEntetes(page)).length).toBe(6);
  await expect(a(page)).not.toHaveAttribute('aria-invalid', 'true');
});

test('E2E-942 : Mois suivant et Mois précédent gardent N ; changer le mois de départ garde N ; bornes appliquées aux deux mois', async ({
  page,
  request,
}) => {
  await monde(request, '942');
  await loginAsAdmin(page);
  await page.goto(`${ADRESSE}&fin=2028-12`);
  await expect(table(page)).toBeVisible();
  await expect(choisie(page)).toHaveText('24 mois');
  await bouton(page, 'Mois suivant').click();
  await expect(page).toHaveURL(/debut=2027-02&fin=2029-01/);
  await expect.poll(async () => (await moisEntetes(page)).length).toBe(24);
  await bouton(page, 'Mois précédent').click();
  await bouton(page, 'Mois précédent').click();
  await expect(page).toHaveURL(/debut=2026-12&fin=2028-11/);
  await moisDepart(page).fill('2027-06');
  await expect(page).toHaveURL(/debut=2027-06&fin=2029-05/);
  await expect(choisie(page)).toHaveText('24 mois');

  await page.goto('/pilotage?onglet=charge&debut=2098-01&fin=2099-12');
  await expect(table(page)).toBeVisible();
  await expect(bouton(page, 'Mois suivant')).toBeDisabled();
  await expect(bouton(page, 'Mois précédent')).toBeEnabled();
  await page.goto('/pilotage?onglet=charge&debut=2000-01&fin=2001-12');
  await expect(table(page)).toBeVisible();
  await expect(bouton(page, 'Mois précédent')).toBeDisabled();
  await expect(bouton(page, 'Mois suivant')).toBeEnabled();
});

test('E2E-943 : Exporter CSV porte fin : pilotage-2027-01-2028-12.csv à 24 mois, pilotage-2027-01.csv à 12 mois', async ({
  page,
  request,
}) => {
  await monde(request, '943');
  await loginAsAdmin(page);
  await page.goto(`${ADRESSE}&fin=2028-12`);
  await expect(table(page)).toBeVisible();
  await expect(lienExport(page)).toHaveAttribute('href', /fin=2028-12/);
  const [t24] = await Promise.all([page.waitForEvent('download'), lienExport(page).click()]);
  expect(t24.suggestedFilename()).toBe('pilotage-2027-01-2028-12.csv');
  const texte = await readFile((await t24.path())!, 'utf8');
  const entete = texte.slice(1).split('\r\n')[0]!.split(';');
  expect(entete.filter((c) => /^\d{4}\/\d{2}$/.test(c))).toHaveLength(24);

  await periode(page).selectOption({ label: '12 mois' });
  await expect(lienExport(page)).not.toHaveAttribute('href', /fin=/);
  const [t12] = await Promise.all([page.waitForEvent('download'), lienExport(page).click()]);
  expect(t12.suggestedFilename()).toBe('pilotage-2027-01.csv');
});

test('E2E-944-r2 : adresse : fin invalide, inversé, de 37 mois ou égal à debut + 11 → 12 mois, corrigée sans rechargement ; 24, 36 mois et Personnalisée reconnus', async ({
  page,
  request,
}) => {
  await monde(request, '944');
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await page.evaluate(() => {
    (window as unknown as { __marque: number }).__marque = 1;
  });
  const marque = () =>
    page.evaluate(() => (window as unknown as { __marque?: number }).__marque ?? 0);

  for (const fin of ['2030-01', '2026-12', '2027-13', '2027-1', '', '2027-12']) {
    await changerAdresse(page, `${ADRESSE}&fin=2029-12`);
    await expect(choisie(page)).toHaveText('36 mois');
    await changerAdresse(page, `${ADRESSE}&fin=${fin}`);
    await expect(choisie(page), fin).toHaveText('12 mois');
    await expect.poll(() => param(page, 'fin'), fin).toBeNull();
    expect(await marque(), fin).toBe(1);
    await expect.poll(async () => (await moisEntetes(page)).length, fin).toBe(12);
  }
  await changerAdresse(page, `${ADRESSE}&fin=2028-12`);
  await expect(choisie(page)).toHaveText('24 mois');
  await changerAdresse(page, `${ADRESSE}&fin=2029-12`);
  await expect(choisie(page)).toHaveText('36 mois');
  await changerAdresse(page, `${ADRESSE}&fin=2028-06`);
  await expect(choisie(page)).toHaveText('Personnalisée');
  await expect(a(page)).toHaveValue('2028/06');
  await expect.poll(async () => (await moisEntetes(page)).length).toBe(18);
  expect(param(page, 'fin')).toBe('2028-06');
  expect(await marque()).toBe(1);
});

test('E2E-945-r4 : Bilan à date : liste « 12 mois », 12 mois, fin conservé et décalé, export sans fin ; retour sur Plan de charge : N gardé ; Analyse des écarts : fin conservé', async ({
  page,
  request,
}) => {
  await monde(request, '945');
  const r = await request.post('/api/arretes', {
    data: { nom: 'Bilan 945', date_arrete: '2026-11-30' },
  });
  expect(r.status(), await r.text()).toBe(201);
  await loginAsAdmin(page);
  await page.goto(`${ADRESSE}&fin=2028-12`);
  await expect(table(page)).toBeVisible();
  expect(await moisEntetes(page)).toHaveLength(24);

  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  const tableBilan = page.getByRole('table', { name: 'Bilan' });
  await expect(tableBilan).toBeVisible();
  await expect(choisie(page)).toHaveText('12 mois');
  await expect(page).toHaveURL(/fin=2028-12/);
  const moisBilan = (await tableBilan.getByRole('columnheader').allTextContents())
    .map((t) => t.trim())
    .filter((t) => /^\d{4}\/\d{2}$/.test(t));
  expect(moisBilan).toHaveLength(12);
  expect(moisBilan[0]).toBe('2027/01');
  await expect(lienExport(page)).not.toHaveAttribute('href', /fin=/);

  await bouton(page, 'Mois suivant').click();
  await expect(page).toHaveURL(/debut=2027-02&fin=2029-01/);
  // L'arrêté n'a pas de ressource en 02/2027 : « Aucune ressource. » (règle actuelle), le tableau n'est pas attendu.
  await expect(page.getByRole('tabpanel', { name: 'Bilan à date' })).toBeVisible();
  await expect(choisie(page)).toHaveText('12 mois');

  await page.getByRole('tab', { name: 'Analyse des écarts', exact: true }).click();
  await expect(page).toHaveURL(/debut=2027-02&fin=2029-01/);
  await page.getByRole('tab', { name: 'Plan de charge', exact: true }).click();
  await expect(table(page)).toBeVisible();
  await expect(choisie(page)).toHaveText('24 mois');
  expect(await moisEntetes(page)).toHaveLength(24);
  expect((await moisEntetes(page))[0]).toBe('2027/02');
});

test('E2E-946 : modèle de vue appliqué : période inchangée ; un changement de période n’affiche pas « (modifiée) » ; un autre changement l’affiche', async ({
  page,
  request,
}) => {
  await monde(request, '946');
  const r = await request.post('/api/modeles-vue', {
    data: { nom: 'Vue projet', affichage: 'charge', regroupement: 'projet', colonnes: [] },
  });
  expect(r.status(), await r.text()).toBe(201);
  await loginAsAdmin(page);
  await page.goto(`${ADRESSE}&fin=2028-12`);
  await expect(table(page)).toBeVisible();
  await page.getByLabel('Vue', { exact: true }).selectOption({ label: 'Vue projet' });
  await expect(page).toHaveURL(/regroupement=projet/);
  await expect(page).toHaveURL(/fin=2028-12/);
  await expect(choisie(page)).toHaveText('24 mois');
  await expect(table(page)).toBeVisible();
  expect(await moisEntetes(page)).toHaveLength(24);
  await expect(page.getByText('(modifiée)', { exact: true })).toHaveCount(0);
  await periode(page).selectOption({ label: '36 mois' });
  await expect(page).toHaveURL(/fin=2029-12/);
  await expect(page.getByText('(modifiée)', { exact: true })).toHaveCount(0);
  await regroupement(page).selectOption({ label: 'Par ressource' });
  await expect(page.getByText('(modifiée)', { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/fin=2029-12/);
});

test('E2E-947-r1 : leader métier : liste « Période » présente, 24 mois, mode Charge', async ({
  page,
  request,
}) => {
  const m = await monde(request, '947');
  await m.api.utilisateur('Leader 947', 'leader-947@pe.test', LEADER);
  await connecterAvec(page, 'leader-947@pe.test');
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Afficher' }).locator('label')).toHaveText([
    'Charge',
    'Réalisé / Reste',
  ]);
  await periode(page).selectOption({ label: '24 mois' });
  await expect(page).toHaveURL(/fin=2028-12/);
  await expect.poll(async () => (await moisEntetes(page)).length).toBe(24);
  await expect(table(page)).not.toContainText('€');
});

test('E2E-948-r2 : clavier : Mois de départ → Période → Mois précédent ; flèche sur la liste ; Personnalisée : De puis À', async ({
  page,
  request,
}) => {
  await monde(request, '948');
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  // Un champ « month » compte plusieurs arrêts de tabulation (mois, année, sélecteur) : on tabule jusqu'à la cible.
  const tabulerJusqu = async (cible: Locator) => {
    for (let i = 0; i < 8 && !(await cible.evaluate((e) => e === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(cible).toBeFocused();
  };
  await moisDepart(page).focus();
  await tabulerJusqu(periode(page));
  await expect(periode(page)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(choisie(page)).toHaveText('24 mois');
  await expect(page).toHaveURL(/fin=2028-12/);
  await expect.poll(async () => (await moisEntetes(page)).length).toBe(24);
  await page.keyboard.press('Tab');
  await expect(bouton(page, 'Mois précédent')).toBeFocused();

  await periode(page).selectOption({ label: 'Personnalisée' });
  await de(page).focus();
  await tabulerJusqu(a(page));
});

for (const largeur of [1440, 1024]) {
  test(`E2E-949 : à ${largeur} px, 36 mois et colonnes choisies : la page ne défile pas en horizontal, la zone défile, libellés figés`, async ({
    page,
    request,
  }) => {
    await monde(request, `949-${largeur}`);
    await loginAsAdmin(page);
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.goto(`${ADRESSE}&fin=2029-12`);
    await expect(table(page)).toBeVisible();
    await bouton(page, 'Colonnes').click();
    for (const nom of [
      'Équipe',
      'Disponible (36 mois)',
      'Écart (36 mois)',
      'Total de la période',
    ]) {
      await page.getByRole('menuitemcheckbox', { name: nom, exact: true }).click();
    }
    await page.keyboard.press('Escape');
    expect(await moisEntetes(page)).toHaveLength(36);
    const mesures = await page.evaluate(() => {
      const r = document.querySelector('[role="region"][aria-label="Plan de charge"]')!;
      return {
        page: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        zone: r.scrollWidth - r.clientWidth,
      };
    });
    expect(mesures.page).toBeLessThanOrEqual(0);
    expect(mesures.zone).toBeGreaterThan(0);
    const region = page.getByRole('region', { name: 'Plan de charge' });
    const premiere = table(page).locator('tbody tr').first().locator('th').first();
    const x0 = (await premiere.boundingBox())!.x;
    await region.evaluate((r) => (r.scrollLeft = 400));
    expect(Math.abs((await premiere.boundingBox())!.x - x0)).toBeLessThan(2);
    for (const nom of ['Période', 'Mois suivant', 'Exporter CSV']) {
      await expect(
        periode(page)
          .or(page.getByRole('button', { name: nom }))
          .or(lienExport(page))
          .first(),
      ).toBeVisible();
    }
  });
}

test('E2E-950 : libellés « Disponible (N mois) » et « Écart (N mois) » : menu et en-têtes à 24, 12 et 3 mois ; Bilan à date : 12 mois', async ({
  page,
  request,
}) => {
  await monde(request, '950');
  const r = await request.post('/api/arretes', {
    data: { nom: 'Bilan 950', date_arrete: '2026-11-30' },
  });
  expect(r.status(), await r.text()).toBe(201);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  const cocher = async (noms: string[]) => {
    await bouton(page, 'Colonnes').click();
    for (const nom of noms) {
      await page.getByRole('menuitemcheckbox', { name: nom, exact: true }).click();
    }
    await page.keyboard.press('Escape');
  };
  await cocher(['Disponible (12 mois)', 'Écart (12 mois)']);
  expect(await entetes(page)).toEqual(
    expect.arrayContaining(['Disponible (12 mois)', 'Écart (12 mois)']),
  );
  const valeur12 = Number(
    (await table(page).locator('tbody tr').first().locator('td').nth(0).textContent())!
      .replace(/\s/g, '')
      .replace(',', '.'),
  );

  await periode(page).selectOption({ label: '24 mois' });
  await expect
    .poll(async () => await entetes(page))
    .toEqual(expect.arrayContaining(['Disponible (24 mois)', 'Écart (24 mois)']));
  await bouton(page, 'Colonnes').click();
  await expect(
    page.getByRole('menuitemcheckbox', { name: 'Disponible (24 mois)', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('menuitemcheckbox', { name: 'Écart (24 mois)', exact: true }),
  ).toBeVisible();
  await expect(
    bouton(page, 'Monter Disponible (24 mois)').or(
      page.getByRole('menuitem', { name: 'Monter Disponible (24 mois)', exact: true }),
    ),
  ).toBeVisible();
  await page.keyboard.press('Escape');
  const valeur24 = Number(
    (await table(page).locator('tbody tr').first().locator('td').nth(0).textContent())!
      .replace(/\s/g, '')
      .replace(',', '.'),
  );
  expect(valeur24).toBeGreaterThan(valeur12);

  await periode(page).selectOption({ label: 'Personnalisée' });
  await a(page).fill('2027-03');
  await expect
    .poll(async () => await entetes(page))
    .toEqual(expect.arrayContaining(['Disponible (3 mois)', 'Écart (3 mois)']));

  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  const tableBilan = page.getByRole('table', { name: 'Bilan' });
  await expect(tableBilan).toBeVisible();
  const enBilan = (await tableBilan.getByRole('columnheader').allTextContents()).map((t) =>
    t.trim(),
  );
  expect(enBilan).toEqual(expect.arrayContaining(['Disponible (12 mois)', 'Écart (12 mois)']));
});

// Voie rapide D-405 : « Mois de départ » tapé au clavier (Firefox : champ de texte, chaque frappe est une valeur incomplète).
test('E2E-1007 : « Mois de départ » tapé au clavier : mois complet appliqué (tableau, adresse) ; valeur incomplète puis sortie de la case : mois appliqué conservé', async ({
  page,
  request,
}) => {
  await monde(request, '1007');
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  const champ = moisDepart(page);
  await expect(champ).toHaveValue('2027/01');
  await expect.poll(async () => (await moisEntetes(page))[0]).toBe('2027/01');

  // Frappe au clavier : année 2027 puis mois 03, la barre s'ajoute (D-473). La case est d'abord vidée.
  await champ.fill('');
  await champ.focus();
  await page.keyboard.type('202703');
  await expect(champ).toHaveValue('2027/03');
  await expect.poll(() => param(page, 'debut')).toBe('2027-03');
  await expect.poll(async () => (await moisEntetes(page))[0]).toBe('2027/03');
  expect((await moisEntetes(page)).length).toBe(12);

  // Dernier chiffre effacé (valeur incomplète), puis sortie de la case : retour au mois appliqué, rien envoyé, aucun message.
  await champ.focus();
  await page.keyboard.press('Backspace');
  await champ.blur();
  await expect(champ).toHaveValue('2027/03');
  expect(param(page, 'debut')).toBe('2027-03');
  await expect(page.getByRole('alert')).toHaveCount(0);
});

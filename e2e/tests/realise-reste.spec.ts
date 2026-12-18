// Lot realise-reste (D-399 ; SPEC §12.7 point 41) : E2E-999 à E2E-1001. Mode « Réalisé / Reste » du tableau de Pilotage.
// Base « administrateur seul » avant et après chaque test ; données posées par l'API (projet, activité, assignation) et
// par SQL (imputations et travail planifié, datés par rapport à la date du jour réelle du serveur : le navigateur et le
// serveur partagent la machine). Monde : Alice (ressource) assignée à « Analyse » sur un projet de chef Chef :
//   - mois M−2 : 1 j imputé le 10 ; mois M : 1 j imputé le 1er, 2 j planifiés le 28 ; mois M+2 : 3 j planifiés le 15.
// Contrat des écrans (phase verte) :
//   - bascule `radiogroup` « Afficher » : « Charge », « Réalisé / Reste », « Coût » (ce dernier selon les droits) ;
//   - en « Réalisé / Reste » : en-têtes « MM/AAAA » sur deux colonnes (`colspan` 2) puis « Réalisé » et « Reste » ;
//     cases à 1 décimale, `title` « Réalisé X j » / « Reste Y j », case vide pour une valeur nulle ; aucune ligne
//     « Disponible » ; adresse `affichage=realise-reste` ; lien « Exporter CSV » qui porte ce mode.
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { activiteAvec } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;

async function remettre(): Promise<void> {
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettre);

/** Mois AAAA-MM décalé de `n` mois par rapport au mois courant de la machine. */
function mois(n: number): string {
  const d = new Date();
  const t = d.getFullYear() * 12 + d.getMonth() + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}
const mmaaaa = (m: string): string => `${m.slice(5, 7)}/${m.slice(0, 4)}`;

async function sql(requetes: [string, unknown[]][]): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    for (const [texte, valeurs] of requetes) await client.query(texte, valeurs);
  } finally {
    await client.end();
  }
}

const imputation = (assignation: number, jour: string, charge: number): [string, unknown[]][] => [
  [
    `INSERT INTO feuille_temps (ressource_id, lundi, statut)
     SELECT s.ressource_id, date_trunc('week', $2::date)::date, 'brouillon'
       FROM assignation s WHERE s.id = $1 ON CONFLICT DO NOTHING`,
    [assignation, jour],
  ],
  [
    'INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, $2, $3)',
    [assignation, jour, charge],
  ],
];
const planifie = (assignation: number, jour: string, charge: number): [string, unknown[]] => [
  'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, $3)',
  [assignation, jour, charge],
];

async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@rr.test`, 'chef_de_projet');
  const leader = await api.utilisateur(`Leader ${s}`, `leader-${s}@rr.test`, LEADER);
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@rr.test`, 'ressource', true);
  const p = await api.projet(`RR-${s}`, `Projet ${s}`, chef.id);
  await api.affectation(p.id, alice.id);
  const a = await activiteAvec(request, p.id, `Analyse ${s}`);
  const assignation = await api.assignation(a.id, alice.id, 6);
  await sql([
    ...imputation(assignation.id, `${mois(-2)}-10`, 1),
    ...imputation(assignation.id, `${mois(0)}-01`, 1),
    planifie(assignation.id, `${mois(0)}-28`, 2),
    planifie(assignation.id, `${mois(2)}-15`, 3),
  ]);
  return { api, chef, leader, alice, p, assignation: assignation.id };
}

const table = (page: Page, nom = 'Plan de charge') =>
  page.getByRole('table', { name: nom, exact: true });
const lignes = (page: Page, nom?: string) => table(page, nom).locator('tbody tr');
const ligne = (page: Page, texte: string, nom?: string) =>
  lignes(page, nom).filter({ hasText: texte });
const cellules = (l: Locator) => l.locator('th, td');
const bascule = (page: Page) => page.getByRole('radiogroup', { name: 'Afficher', exact: true });
const lienExport = (page: Page) => page.getByRole('link', { name: 'Exporter CSV', exact: true });
const textes = async (l: Locator) => (await l.allTextContents()).map((t) => t.trim());

/** Cases « Réalisé » et « Reste » du mois d'indice `i` de la période (colonne des libellés, puis deux cases par mois). */
async function caseMois(l: Locator, i: number) {
  const c = cellules(l);
  return {
    realise: (await c.nth(1 + 2 * i).textContent())!.trim(),
    reste: (await c.nth(2 + 2 * i).textContent())!.trim(),
    titreRealise: await c.nth(1 + 2 * i).getAttribute('title'),
    titreReste: await c.nth(2 + 2 * i).getAttribute('title'),
  };
}

test('E2E-999 : Pilotage, bascule « Réalisé / Reste » : deux sous-colonnes d’un mois passé, du mois en cours et d’un mois futur ; export', async ({
  page,
  request,
}) => {
  const s = '999';
  await monde(request, s);
  const debut = mois(-2);
  const fin = mois(3);
  await loginAsAdmin(page);
  await page.goto(`/pilotage?onglet=charge&debut=${debut}&fin=${fin}`);
  await expect(table(page)).toBeVisible();
  await expect(bascule(page).locator('label')).toHaveText(['Charge', 'Réalisé / Reste', 'Coût']);
  await expect(bascule(page).getByRole('radio', { name: 'Charge', exact: true })).toBeChecked();

  await bascule(page).getByRole('radio', { name: 'Réalisé / Reste', exact: true }).check();
  await expect(page).toHaveURL(/affichage=realise-reste/);
  // En-têtes : « MM/AAAA » couvre deux colonnes, puis « Réalisé » et « Reste » sous chacun.
  const mensuels = table(page).locator('thead th[colspan="2"]');
  await expect(mensuels).toHaveCount(6);
  expect(await textes(mensuels)).toEqual([-2, -1, 0, 1, 2, 3].map((n) => mmaaaa(mois(n))));
  await expect(table(page).getByRole('columnheader', { name: 'Réalisé', exact: true })).toHaveCount(
    6,
  );
  await expect(table(page).getByRole('columnheader', { name: 'Reste', exact: true })).toHaveCount(
    6,
  );
  // Pas de ligne « Disponible » dans ce mode.
  await expect(ligne(page, 'Disponible')).toHaveCount(0);

  const alice = ligne(page, `Alice ${s}`).first();
  // Mois passé (M−2) : 1 j réalisé, reste vide.
  expect(await caseMois(alice, 0)).toEqual({
    realise: '1',
    reste: '',
    titreRealise: 'Réalisé 1 j',
    titreReste: null,
  });
  // Mois en cours (M) : 1 j réalisé, 2 j de reste.
  expect(await caseMois(alice, 2)).toEqual({
    realise: '1',
    reste: '2',
    titreRealise: 'Réalisé 1 j',
    titreReste: 'Reste 2 j',
  });
  // Mois futur (M+2) : réalisé vide, 3 j de reste.
  expect(await caseMois(alice, 4)).toEqual({
    realise: '',
    reste: '3',
    titreRealise: null,
    titreReste: 'Reste 3 j',
  });
  // Mois sans charge (M−1) : deux cases vides.
  expect(await caseMois(alice, 1)).toMatchObject({ realise: '', reste: '' });

  // Export : le lien porte le mode ; le fichier a deux colonnes par mois, aucune ligne « Disponible » ni « Écart ».
  await expect(lienExport(page)).toHaveAttribute(
    'href',
    `/api/pilotage/export?debut=${debut}&fin=${fin}&affichage=realise-reste&regroupement=ressource`,
  );
  const [telechargement] = await Promise.all([
    page.waitForEvent('download'),
    lienExport(page).click(),
  ]);
  expect(telechargement.suggestedFilename()).toBe(`pilotage-${debut}-${fin}.csv`);
  const texte = await readFile((await telechargement.path())!, 'utf8');
  const l = texte.slice(1, -2).split('\r\n');
  expect(l[0]).toBe(
    `Ressource;Projet;Activité;${[-2, -1, 0, 1, 2, 3]
      .flatMap((n) => [`${mmaaaa(mois(n))} Réalisé`, `${mmaaaa(mois(n))} Reste`])
      .join(';')}`,
  );
  expect(l[1]).toBe(`Alice ${s};;;1;0;0;0;1;2;0;0;0;3;0;0`);
  expect(l.some((x) => x.includes(';Disponible;') || x.includes(';Écart;'))).toBe(false);

  // Retour au mode Charge : la case d'un mois est la somme des deux sous-colonnes (M : 3 j).
  await bascule(page).getByRole('radio', { name: 'Charge', exact: true }).check();
  await expect(table(page).locator('thead th[colspan="2"]')).toHaveCount(0);
  const chargeAlice = ligne(page, `Alice ${s}`).first();
  await expect(cellules(chargeAlice).nth(3)).toHaveText('3');
});

test('E2E-1000-r1 : leader métier : bascule « Charge » et « Réalisé / Reste » sans « Coût » ; aucun montant ; `affichage=cout` ramené à `charge`', async ({
  page,
  request,
}) => {
  const s = '1000';
  await monde(request, s);
  await connecterAvec(page, `leader-${s}@rr.test`);
  const debut = mois(-2);
  await page.goto(`/pilotage?onglet=charge&debut=${debut}&fin=${mois(3)}&affichage=cout`);
  await expect(table(page)).toBeVisible();
  await expect(page).toHaveURL(/affichage=charge/);
  await expect(bascule(page).locator('label')).toHaveText(['Charge', 'Réalisé / Reste']);
  await bascule(page).getByRole('radio', { name: 'Réalisé / Reste', exact: true }).check();
  await expect(page).toHaveURL(/affichage=realise-reste/);
  const alice = ligne(page, `Alice ${s}`).first();
  // E2E-1000-r1 (D-439) : la cellule est relue jusqu'au rendu du mode « Réalisé / Reste ».
  await expect.poll(() => caseMois(alice, 2)).toMatchObject({ realise: '1', reste: '2' });
  expect(await table(page).textContent()).not.toContain('€');
  await expect(lienExport(page)).toHaveAttribute('href', /affichage=realise-reste/);
});

test('E2E-1001 : Bilan à date en « Réalisé / Reste » : valeurs figées, une imputation ajoutée après le bilan ne change aucune case, le direct la montre', async ({
  page,
  request,
}) => {
  const s = '1001';
  const m = await monde(request, s);
  // Bilan au 20 du mois M−1 : l'imputation du 1er du mois M est postérieure, donc du reste.
  const a = await request.post('/api/arretes', {
    data: { nom: `Bilan ${s}`, date_arrete: `${mois(-1)}-20` },
  });
  expect(a.status(), await a.text()).toBe(201);
  const { id } = (await a.json()) as { id: number };

  await loginAsAdmin(page);
  await page.goto(`/pilotage?onglet=arretes&debut=${mois(-2)}&arrete=${id}`);
  await expect(table(page, 'Bilan')).toBeVisible();
  await bascule(page).getByRole('radio', { name: 'Réalisé / Reste', exact: true }).check();
  await expect(page).toHaveURL(/affichage=realise-reste/);
  const alice = ligne(page, `Alice ${s}`, 'Bilan').first();
  expect(await caseMois(alice, 0)).toMatchObject({ realise: '1', reste: '' });
  expect(await caseMois(alice, 1)).toMatchObject({ realise: '', reste: '' });
  expect(await caseMois(alice, 2)).toMatchObject({ realise: '', reste: '3' });
  expect(await caseMois(alice, 4)).toMatchObject({ realise: '', reste: '3' });
  await expect(lienExport(page)).toHaveAttribute(
    'href',
    new RegExp(`affichage=realise-reste.*arrete=${id}`),
  );

  // Nouvelle imputation après l'enregistrement du bilan (mois M−1, le 5) : le bilan ne bouge pas.
  await sql(imputation(m.assignation, `${mois(-1)}-05`, 0.5));
  await page.reload();
  await expect(table(page, 'Bilan')).toBeVisible();
  const apres = ligne(page, `Alice ${s}`, 'Bilan').first();
  expect(await caseMois(apres, 1)).toMatchObject({ realise: '', reste: '' });
  expect(await caseMois(apres, 2)).toMatchObject({ realise: '', reste: '3' });

  // Le tableau en direct, lui, la montre.
  await page.goto(
    `/pilotage?onglet=charge&debut=${mois(-2)}&affichage=realise-reste&regroupement=ressource`,
  );
  await expect(table(page)).toBeVisible();
  const direct = ligne(page, `Alice ${s}`).first();
  expect(await caseMois(direct, 1)).toMatchObject({ realise: '0,5', reste: '' });
});

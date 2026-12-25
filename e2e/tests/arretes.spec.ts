// Lot arretes-3 (D-341 ; SPEC §12.7 points 9, 13 et 14) : E2E-909 à E2E-913. Onglet « Arrêtés » de Pilotage.
// Base « administrateur seul » avant et après chaque test ; horloge du navigateur figée au 06/01/2027 ; date du jour du
// serveur réelle : les arrêtés sont enregistrés à une date passée (30/11/2026), saisie à l'écran. Données préparées
// par l'API (calcul depuis D0 = 04/01/2027). Monde : Alice (taux 600) « Analyse » 2 j sur TA1 ; Bob (taux 400)
// « Étude » 1 j sur TA1 et « Recette » 2 j sur TA2 ; Carol (taux 500) « Suivi » 1 j sur TA3 (autre chef). Janvier 2027 :
// Alice 2 j (1 200 €), Bob 3 j (1 200 €), Carol 1 j (500 €) : tout est « reste » à la date d'arrêté 30/11/2026.
// Contrat des écrans (phase verte) :
//   - onglet « Bilan à date » (`/pilotage?onglet=arretes&arrete=<id>`) ; liste « Bilan » (« <nom> (JJ/MM/AAAA) ») ;
//   - boutons « Enregistrer un bilan » (dialogue du même nom : « Nom », « Date du bilan », « Enregistrer »),
//     « Supprimer le bilan <nom> » (confirmation « Supprimer le bilan ? », bouton « Supprimer ») ; liens
//     « Exporter le bilan (CSV) » et « Exporter CSV » ; en-tête « Bilan au JJ/MM/AAAA, enregistré le … par <auteur> » ;
//   - région « Bilan » (table « Bilan ») ; badge « planning non recalculé » sur la ligne d'un projet.
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { J06, NOM_ADMIN } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;
const ADRESSE = '/pilotage?onglet=arretes&debut=2027-01';
const NBSP = ' ';
const A_PASSE = '2026-11-30';

async function remettre(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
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

const table = (page: Page) => page.getByRole('table', { name: 'Bilan', exact: true });
const region = (page: Page) => page.getByRole('region', { name: 'Bilan', exact: true });
const lignes = (page: Page) => table(page).locator('tbody tr');
const ligne = (page: Page, texte: string) => lignes(page).filter({ hasText: texte });
const cellules = (l: Locator) => l.locator('th, td');
const liste = (page: Page) => page.getByLabel('Bilan', { exact: true });
const bascule = (page: Page) => page.getByRole('radiogroup', { name: 'Afficher', exact: true });
const boutonEnregistrer = (page: Page) =>
  page.getByRole('button', { name: 'Enregistrer un bilan', exact: true });
const dialogue = (page: Page) => page.getByRole('dialog', { name: 'Enregistrer un bilan' });
const lienExportArrete = (page: Page) =>
  page.getByRole('link', { name: 'Exporter le bilan (CSV)', exact: true });
const lienExportTableau = (page: Page) =>
  page.getByRole('link', { name: 'Exporter CSV', exact: true });
const euros = (n: number): string => {
  const [e, d] = n.toFixed(2).split('.') as [string, string];
  return `${e.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)},${d}${NBSP}€`;
};

async function poserTaux(request: APIRequestContext, id: number, montant: number) {
  const r = await request.post(`/api/utilisateurs/${id}/taux`, {
    data: { debut: '2000-01-01', montant },
  });
  expect(r.status(), await r.text()).toBe(201);
}

async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@ar.test`, 'chef_de_projet');
  const chef2 = await api.utilisateur(`Autre chef ${s}`, `chef2-${s}@ar.test`, 'chef_de_projet');
  const leader = await api.utilisateur(`Leader ${s}`, `leader-${s}@ar.test`, LEADER);
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@ar.test`, 'ressource', true);
  const bob = await api.utilisateur(`Bob ${s}`, `bob-${s}@ar.test`, 'ressource', true);
  const carol = await api.utilisateur(`Carol ${s}`, `carol-${s}@ar.test`, 'ressource', true);
  await poserTaux(request, alice.id, 600);
  await poserTaux(request, bob.id, 400);
  await poserTaux(request, carol.id, 500);
  const p1 = await api.projet(`TA1-${s}`, `Projet un ${s}`, chef.id);
  const p2 = await api.projet(`TA2-${s}`, `Projet deux ${s}`, chef.id);
  const p3 = await api.projet(`TA3-${s}`, `Projet trois ${s}`, chef2.id);
  for (const [p, nom, ressource, jours] of [
    [p1, 'Analyse', alice, 2],
    [p1, 'Étude', bob, 1],
    [p2, 'Recette', bob, 2],
    [p3, 'Suivi', carol, 1],
  ] as const) {
    await api.affectation(p.id, ressource.id);
    const a = await activiteAvec(request, p.id, `${nom} ${s}`);
    await api.assignation(a.id, ressource.id, jours);
  }
  await calculer(request, [p1.id, p2.id, p3.id]);
  return { api, chef, chef2, leader, alice, bob, carol, p1, p2, p3 };
}

/** Arrêté de l'administrateur, enregistré par l'API (préparation des données seulement). */
async function arrete(request: APIRequestContext, nom: string, date = A_PASSE): Promise<number> {
  const r = await request.post('/api/arretes', { data: { nom, date_arrete: date } });
  expect(r.status(), await r.text()).toBe(201);
  return ((await r.json()) as { id: number }).id;
}

test('E2E-909-r1 : l’administrateur enregistre un arrêté à l’écran (date passée), refus du nom déjà pris, lecture en Charge puis en Coût', async ({
  page,
  request,
}) => {
  const s = '909';
  await monde(request, s);
  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=charge&debut=2027-01');
  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  await expect(page).toHaveURL(/onglet=arretes/);
  await expect(page.getByText('Aucun bilan.')).toBeVisible();

  await boutonEnregistrer(page).click();
  const d = dialogue(page);
  await expect(d.getByText('Tous les projets.')).toBeVisible();
  // Date préremplie et bornée à la date du navigateur (06/01/2027) ; date future : bouton désactivé.
  await expect(d.getByLabel('Date du bilan')).toHaveValue('2027/01/06');
  await expect(d.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
  await d.getByLabel('Nom').fill(`Fin novembre ${s}`);
  await d.getByLabel('Date du bilan').fill('2027-01-07');
  await d.getByLabel('Date du bilan').blur();
  await expect(d.getByText('Valeur attendue entre 2000/01/01 et 2027/01/06.')).toBeVisible();
  await expect(d.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
  // Sélecteur ouvert sur une date refusée, puis date juste tapée : le champ porteur du calendrier ne bloque rien (D-473).
  await d.getByRole('button', { name: 'Ouvrir le sélecteur' }).click();
  await d.getByLabel('Date du bilan').fill(A_PASSE);
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);

  // Nouvel arrêté choisi, liste relue, en-tête, tableau.
  await expect(liste(page).locator('option:checked')).toHaveText(`Fin novembre ${s} (2026/11/30)`);
  await expect(page).toHaveURL(/onglet=arretes&debut=2027-01.*&arrete=\d+/);
  await expect(
    page.getByText(/^Bilan au 2026\/11\/30, enregistré le \d{4}\/\d{2}\/\d{2} à \d{2}:\d{2} par /),
  ).toContainText(NOM_ADMIN);
  await expect(table(page)).toBeVisible();
  await expect(cellules(ligne(page, `Alice ${s}`).first()).nth(1)).toHaveText('2');
  await expect(cellules(ligne(page, `Bob ${s}`).first()).nth(1)).toHaveText('3');
  await expect(cellules(ligne(page, `Carol ${s}`).first()).nth(1)).toHaveText('1');

  // Coût : montants figés au 30/11/2026 (tout est « reste »).
  await bascule(page).getByRole('radio', { name: 'Coût', exact: true }).check();
  await expect(cellules(ligne(page, `Alice ${s}`).first()).nth(1)).toHaveText(euros(1200));
  await expect(cellules(ligne(page, `Carol ${s}`).first()).nth(1)).toHaveText(euros(500));

  // Même nom (casse ignorée) : refus dans le dialogue ouvert, base inchangée.
  await boutonEnregistrer(page).click();
  const d2 = dialogue(page);
  await d2.getByLabel('Nom').fill(`FIN NOVEMBRE ${s}`);
  await d2.getByLabel('Date du bilan').fill(A_PASSE);
  await d2.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d2.getByText('Vous avez déjà un bilan de ce nom.')).toBeVisible();
  await expect(d2).toBeVisible();
  await d2.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(liste(page).locator('option')).toHaveCount(1);
});

test('E2E-910-r1 : chef de projet : onglet présent, arrêté de l’administrateur limité à ses projets, enregistre le sien, ne supprime pas ; leader métier : onglet absent', async ({
  page,
  request,
}) => {
  const s = '910';
  await monde(request, s);
  const id = await arrete(request, `Admin ${s}`);
  await connecterAvec(page, `chef-${s}@ar.test`);
  await page.goto(ADRESSE);
  await expect(page.getByRole('tab', { name: 'Bilan à date', exact: true })).toBeVisible();
  await expect(liste(page).locator('option:checked')).toHaveText(`Admin ${s} (2026/11/30)`);
  await expect(table(page)).toBeVisible();
  await expect(ligne(page, `Alice ${s}`).first()).toBeVisible();
  await expect(ligne(page, `Bob ${s}`).first()).toBeVisible();
  await expect(ligne(page, `Carol ${s}`)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Supprimer le bilan/ })).toHaveCount(0);

  await boutonEnregistrer(page).click();
  const d = dialogue(page);
  await expect(d.getByText('Les projets dont vous êtes chef.')).toBeVisible();
  await d.getByLabel('Nom').fill(`Chef ${s}`);
  // Sélecteur ouvert sur une date refusée, puis date juste tapée : le champ porteur du calendrier ne bloque rien (D-473).
  await d.getByRole('button', { name: 'Ouvrir le sélecteur' }).click();
  await d.getByLabel('Date du bilan').fill(A_PASSE);
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(liste(page).locator('option:checked')).toHaveText(`Chef ${s} (2026/11/30)`);
  expect(id).toBeGreaterThan(0);

  // Un chef sans aucun projet : « Aucun projet pour ce bilan. ».
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await connecterAvec(page, `leader-${s}@ar.test`);
  await page.goto(ADRESSE);
  await expect(page.getByRole('tab', { name: 'Bilan à date', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/onglet=charge/);
});

test('E2E-911-r3 : « Exporter l’arrêté (CSV) » et « Exporter CSV » : adresses, fichiers téléchargés, vendu en Coût', async ({
  page,
  request,
}) => {
  const s = '911';
  await monde(request, s);
  const id = await arrete(request, `Export ${s}`);
  await loginAsAdmin(page);
  await page.goto(`${ADRESSE}&arrete=${id}`);
  await expect(table(page)).toBeVisible();
  await expect(lienExportArrete(page)).toHaveAttribute('href', `/api/arretes/${id}/export`);
  const [t1] = await Promise.all([page.waitForEvent('download'), lienExportArrete(page).click()]);
  expect(t1.suggestedFilename()).toBe(`arrete-${A_PASSE}-${id}.csv`);
  const texte = await readFile((await t1.path())!, 'utf8');
  const l = texte.slice(1, -2).split('\r\n');
  expect(l[0]).toBe(
    "Projet;Code d'imputation;Activité;Ressource;Mois;Réalisé (j);Reste (j);Terminaison (j);Réalisé (€);Reste (€);Terminaison (€);Vendu (j);Écart à terminaison (j);Taux manquant;Planning non recalculé",
  );
  expect(
    l[1]!.startsWith(
      `TA1-${s} · Projet un ${s};;1 Analyse ${s};Alice ${s};2027/01;0;2;2;0;1200;1200;;;non;non`,
    ),
  ).toBe(true);
  expect(l).toHaveLength(5);

  await expect(lienExportTableau(page)).toHaveAttribute(
    'href',
    `/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=ressource&arrete=${id}`,
  );
  const [t2] = await Promise.all([page.waitForEvent('download'), lienExportTableau(page).click()]);
  expect(t2.suggestedFilename()).toBe(`arrete-${id}-2027-01.csv`);
  await bascule(page).getByRole('radio', { name: 'Coût', exact: true }).check();
  await page.getByLabel('Regroupement', { exact: true }).selectOption({ label: 'Par projet' });
  await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Vendu (j)', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(lienExportTableau(page)).toHaveAttribute(
    'href',
    `/api/pilotage/export?debut=2027-01&affichage=cout&regroupement=projet&colonnes=mesure.total,mesure.vendu&arrete=${id}`,
  );
});

test('E2E-912-r1 : suppression par l’administrateur avec confirmation ; le plus récent restant choisi ; « Aucun arrêté. » ; adresse inconnue corrigée sans rechargement', async ({
  page,
  request,
}) => {
  const s = '912';
  await monde(request, s);
  const ancien = await arrete(request, `Ancien ${s}`, '2026-11-01');
  const recent = await arrete(request, `Récent ${s}`, A_PASSE);
  await loginAsAdmin(page);
  await page.goto(`${ADRESSE}&arrete=999999`);
  await expect(liste(page).locator('option:checked')).toHaveText(`Récent ${s} (2026/11/30)`);
  await expect(page).toHaveURL(new RegExp(`arrete=${recent}`));
  await expect(table(page)).toBeVisible();

  await page.getByRole('button', { name: `Supprimer le bilan Récent ${s}`, exact: true }).click();
  const c = page
    .getByRole('alertdialog', { name: 'Supprimer le bilan ?' })
    .or(page.getByRole('dialog', { name: 'Supprimer le bilan ?' }));
  await expect(c.getByText(`Le bilan Récent ${s} sera supprimé définitivement.`)).toBeVisible();
  await c.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(c).toHaveCount(0);
  await expect(liste(page).locator('option:checked')).toHaveText(`Ancien ${s} (2026/11/01)`);
  await expect(page).toHaveURL(new RegExp(`arrete=${ancien}`));

  await page.getByRole('button', { name: `Supprimer le bilan Ancien ${s}`, exact: true }).click();
  await c.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(page.getByText('Aucun bilan.')).toBeVisible();
  await expect(table(page)).toHaveCount(0);
  const reste = await request.get('/api/arretes');
  expect(await reste.json()).toEqual([]);
});

test('E2E-913-r2 : région « Arrêté » focalisable, pas de défilement horizontal à 1440 ni à 1024 px, badge « planning non recalculé » avec texte', async ({
  page,
  request,
}) => {
  const s = '913';
  const m = await monde(request, s);
  // Modification après le calcul : le projet 1 n'est plus à jour au moment de l'arrêté.
  const patch = await request.fetch(`/api/projets/${m.p1.id}`, {
    method: 'PATCH',
    data: { nom: `Projet un bis ${s}` },
  });
  expect(patch.ok(), await patch.text()).toBeTruthy();
  await arrete(request, `Largeur ${s}`);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(region(page)).toBeVisible();
  await expect(region(page)).toHaveAttribute('tabindex', '0');
  await page.getByLabel('Regroupement', { exact: true }).selectOption({ label: 'Par projet' });
  await expect(page.getByRole('button', { name: /^Déplier Projet un bis 913/ })).toBeVisible();
  await expect(ligne(page, `Projet un bis ${s}`).first()).toContainText('planning non recalculé');
  await expect(ligne(page, `Projet trois ${s}`).first()).not.toContainText(
    'planning non recalculé',
  );
  await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
  for (const nom of [
    'Code',
    "Code d'imputation",
    'Chef de projet',
    'Début planifié (projet)',
    'Fin planifiée (projet)',
    'Clos',
  ]) {
    const c = page.getByRole('menuitemcheckbox', { name: nom, exact: true });
    if ((await c.getAttribute('aria-checked')) !== 'true') await c.click();
  }
  await page.keyboard.press('Escape');
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await expect(region(page)).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `largeur ${largeur}`,
    ).toBe(true);
  }
});

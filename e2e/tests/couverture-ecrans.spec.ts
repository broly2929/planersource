// Lot couverture-ecrans (D-308) : E2E-790 à E2E-792, E2E-794 à E2E-796 (E2E-793 : couverture-ecrans-captures.spec.ts).
// SPEC §6 « Dépendances entre projets (dep-projets, D-303) » points 5 et 7 ; §6 Accueil ; §6 « Saisie des activités » ;
// §2 point 8 (DE-10) ; §6 « Colonnes et défilement » point 6. Base « administrateur seul » avant et après chaque test.
// E2E-790 à E2E-792 : comportement existant (D-305 (5) (v)), verts d'emblée, preuve par mutation consignée dans D-308.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, MOT_DE_PASSE, preparer } from './lot1-helpers.js';
import { activiteAvec, calculer, lier } from './lot3b-helpers.js';
import { allerA, J06, NOM_ADMIN, remettreAdminSeul } from './lot3c-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul);

async function lire<T>(request: APIRequestContext, chemin: string): Promise<T> {
  const r = await request.get(chemin);
  expect(r.ok(), `GET ${chemin} : ${r.status()}`).toBeTruthy();
  return (await r.json()) as T;
}
const region = (d: Locator, nom: string) => d.getByRole('region', { name: nom, exact: true });
const ouvrirModif = async (page: Page, projetId: number, nom: string) => {
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await expect(d).toBeVisible();
  // D-323 : sections « Prédécesseurs » et « Successeurs » dans l'onglet « Planification » (règle (a))
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  return d;
};
/** Options de la liste « Projet » de « Prédécesseurs », lues quand l'option attendue est présente. */
async function optionsProjet(d: Locator, attendue: string): Promise<string[]> {
  const liste = region(d, 'Prédécesseurs').getByLabel('Projet', { exact: true });
  await expect(liste.locator('option', { hasText: attendue })).toHaveCount(1);
  return liste.locator('option').allTextContents();
}
/** Clôt un projet en SQL, sans contrôle de l'API (donnée incohérente, D-083 (10)). */
async function cloreEnSql(projetId: number): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('UPDATE projet SET clos = true WHERE id = $1', [projetId]);
  } finally {
    await client.end();
  }
}
async function adminId(request: APIRequestContext): Promise<number> {
  return (await lire<{ id: number }>(request, '/api/auth/me')).id;
}

test('E2E-790-r1 : projet courant modèle : la liste « Projet » de « Prédécesseurs » ne propose que le projet courant', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const admin = await adminId(request);
  await api.projet('PCE-A', 'Projet autre', admin);
  const modele = await api.modele('MOD-790', 'Modèle 790');
  await activiteAvec(request, modele.id, 'Tâche modèle');
  await activiteAvec(request, modele.id, 'Tâche modèle bis');
  await loginAsAdmin(page);
  const d = await ouvrirModif(page, modele.id, 'Tâche modèle');
  expect(await optionsProjet(d, 'MOD-790')).toEqual(['MOD-790 — Modèle 790']);
});

test('E2E-791-r1 : sous-projet non clos sous un parent clos : absent de la liste « Projet » (le parent clos et un sous-projet clos aussi)', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const admin = await adminId(request);
  const courant = await api.projet('PCE-B', 'Projet courant', admin);
  await api.projet('PCE-A', 'Projet ouvert', admin);
  const clos = await api.projet('PCE-C', 'Parent clos', admin);
  const creer = async (code: string, nom: string) => {
    const r = await request.post('/api/projets', {
      data: { code, nom, chef_id: admin, parent_id: clos.id, date_debut: '2027-01-04' },
    });
    expect(r.ok(), await r.text()).toBeTruthy();
    return ((await r.json()) as { id: number }).id;
  };
  const sousOuvert = await creer('PCE-CO', 'Sous non clos');
  const sousClos = await creer('PCE-CC', 'Sous clos');
  // Un sous-projet non clos sous un parent clos n'est pas atteignable par l'API (enfants_ouverts, parent_clos) : le
  // parent est clos en SQL, comme la donnée incohérente de D-083 (10) ; le sous-projet clos l'est par l'API.
  const r = await request.patch(`/api/projets/${sousClos}`, { data: { clos: true } });
  expect(r.ok(), await r.text()).toBeTruthy();
  await cloreEnSql(clos.id);
  const lu = await lire<{ clos: boolean; parent_id: number }>(
    request,
    `/api/projets/${sousOuvert}`,
  );
  expect([lu.clos, lu.parent_id]).toEqual([false, clos.id]);
  await activiteAvec(request, courant.id, 'Tâche courante');
  await loginAsAdmin(page);
  const d = await ouvrirModif(page, courant.id, 'Tâche courante');
  expect(await optionsProjet(d, 'PCE-A')).toEqual([
    'PCE-A — Projet ouvert',
    'PCE-B — Projet courant',
  ]);
});

/** P « Amont » → Q « Aval » (FD), Q en REGUL au 04/01 (dépendance non respectée) si `reguliere`. */
async function deuxProjets(request: APIRequestContext, reguliere: boolean) {
  const api = await preparer(request);
  const admin = await adminId(request);
  const alice = await api.utilisateur('Alice 792', 'alice-792@example.test', 'ressource', true);
  const p = await api.projet('PCE-P', 'Projet amont', admin);
  const q = await api.projet('PCE-Q', 'Projet aval', admin);
  await api.affectation(p.id, alice.id);
  await api.affectation(q.id, alice.id);
  const a = await activiteAvec(request, p.id, 'Étude amont');
  await api.assignation(a.id, alice.id, 5);
  const b = await activiteAvec(
    request,
    q.id,
    'Réalisation aval',
    reguliere ? { mode: 'REGUL', debut_valide: '2027-01-04', fin_valide: '2027-01-08' } : {},
  );
  await api.assignation(b.id, alice.id, 2);
  const lien = await lier(request, q.id, a.id, b.id, 'FD');
  await calculer(request, [p.id, q.id]);
  return { lien };
}

test('E2E-792-r2 : Accueil : le trait de la flèche entre deux projets porte les drapeaux de la dépendance (flag si non respectée, ordinaire sinon)', async ({
  page,
  request,
}) => {
  const ordinaire = await deuxProjets(request, false);
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  let fleche = page.locator(`svg [data-lien-id="${ordinaire.lien.id}"]`);
  await expect(fleche).toHaveCount(1);
  await expect(fleche).toHaveAttribute('data-drapeaux', '');
  const trait = fleche.locator('polyline:not([data-lien-cible])');
  await expect(trait).toHaveCount(1);
  await expect(trait).not.toHaveClass(/flag/);
  await remettreAdminSeul();
  const regul = await deuxProjets(request, true);
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  fleche = page.locator(`svg [data-lien-id="${regul.lien.id}"]`);
  await expect(fleche).toHaveCount(1);
  await expect(fleche).toHaveAttribute('data-drapeaux', 'dependance_non_respectee');
  await expect(fleche.locator('polyline:not([data-lien-cible])')).toHaveClass(/stroke-flag/);
  await expect(page.locator('[data-repere-lien]')).toHaveCount(0);
});

test('E2E-794-r1 : parcours : dialogue « Modifier l’activité » ouvert depuis l’Accueil, nom modifié et enregistré ; effet dans l’Accueil et dans le Gantt du projet', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const admin = await adminId(request);
  const alice = await api.utilisateur('Alice 794', 'alice-794@example.test', 'ressource', true);
  const p = await api.projet('PCE-D', 'Projet 794', admin);
  await api.affectation(p.id, alice.id);
  const a = await activiteAvec(request, p.id, 'Étude 794');
  await api.assignation(a.id, alice.id, 3);
  await calculer(request, [p.id]);
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  await page.getByRole('button', { name: 'Étude 794', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await expect(d).toBeVisible();
  await d.getByLabel('Nom').fill('Étude 794 révisée');
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toHaveCount(0);
  // Accueil : nom changé, sans rechargement manuel
  await expect(page.getByRole('button', { name: 'Étude 794 révisée', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Étude 794', exact: true })).toHaveCount(0);
  // Gantt du projet : même nom ; base : même nom
  await page.goto(`/projets/${p.id}?onglet=gantt&zoom=jour`);
  await page.locator('svg[data-zoom]').waitFor();
  await expect(page.getByText('Étude 794 révisée').first()).toBeVisible();
  await expect(page.getByText('Étude 794', { exact: true })).toHaveCount(0);
  const lues = await lire<{ id: number; nom: string }[]>(request, `/api/projets/${p.id}/activites`);
  expect(lues.find((x) => x.id === a.id)?.nom).toBe('Étude 794 révisée');
});

test('E2E-795 : chef de projet désigné à l’écran : la liste « Chef de projet » exclut l’inactif et la simple ressource ; le chef apparaît dans l’écran Projets (DE-10)', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const admin = await adminId(request);
  await api.utilisateur('Chef Actif', 'chef-actif@ce795.test', 'chef_de_projet');
  await api.utilisateur('Léa Leader', 'lea@ce795.test', 'leader_metier' as never);
  await api.utilisateur('Rémi Ressource', 'remi@ce795.test', 'ressource', true);
  const inactif = await api.utilisateur(
    'Chef Inactif',
    'chef-inactif@ce795.test',
    'chef_de_projet',
  );
  const off = await request.patch(`/api/utilisateurs/${inactif.id}`, { data: { actif: false } });
  expect(off.ok(), await off.text()).toBeTruthy();
  const p = await api.projet('PCE-E', 'Projet 795', admin);
  await loginAsAdmin(page);
  await allerA(page, 'Projets');
  // Nouveau projet : mêmes candidats (plus « Moi (par défaut) »)
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const creation = page.getByRole('dialog');
  const candidats = await creation.getByLabel('Chef de projet').locator('option').allTextContents();
  expect(candidats.filter((n) => n !== 'Moi (par défaut)').sort()).toEqual(
    [NOM_ADMIN, 'Chef Actif', 'Léa Leader'].sort(),
  );
  await creation.getByRole('button', { name: 'Annuler' }).click();
  // Modifier le projet : désignation à l'écran
  await page.goto(`/projets/${p.id}`);
  await page.getByRole('button', { name: 'Modifier le projet' }).click();
  const modif = page.getByRole('dialog', { name: 'Modifier le projet' });
  const liste = modif.getByLabel('Chef de projet');
  await expect(liste.locator('option', { hasText: 'Chef Actif' })).toHaveCount(1);
  expect((await liste.locator('option').allTextContents()).sort()).toEqual(
    [NOM_ADMIN, 'Chef Actif', 'Léa Leader'].sort(),
  );
  await liste.selectOption({ label: 'Chef Actif' });
  await modif.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(modif).toHaveCount(0);
  // Écran consommateur : la liste des projets affiche le chef
  await allerA(page, 'Projets');
  await expect(page.getByRole('row').filter({ hasText: 'Projet 795' })).toContainText('Chef Actif');
});

test('E2E-796 : deux comptes sur le même navigateur : choix de colonnes du Gantt distincts, l’autre compte garde les défauts', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const admin = await adminId(request);
  await api.utilisateur('Chef Un', 'un@ce796.test', 'chef_de_projet');
  await api.utilisateur('Chef Deux', 'deux@ce796.test', 'chef_de_projet');
  const p = await api.projet('PCE-F', 'Projet 796', admin);
  await activiteAvec(request, p.id, 'Tâche 796');
  const entete = (nom: string) =>
    page
      .getByRole('region', { name: 'Tableau du Gantt global', exact: true })
      .getByRole('columnheader', { name: nom, exact: true });
  await connecterAvec(page, 'un@ce796.test');
  await page.goto('/');
  await expect(entete('Nom')).toBeVisible();
  await expect(entete('Charge')).toHaveCount(0);
  await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Charge', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(entete('Charge')).toBeVisible();
  // Second compte : défauts, sans la colonne choisie par le premier
  await page.context().clearCookies();
  await connecterAvec(page, 'deux@ce796.test');
  await page.goto('/');
  await expect(entete('Nom')).toBeVisible();
  await expect(entete('Charge')).toHaveCount(0);
  // Premier compte : son choix est retrouvé
  await page.context().clearCookies();
  await connecterAvec(page, 'un@ce796.test');
  await page.goto('/');
  await expect(entete('Charge')).toBeVisible();
});

test('E2E-891 : déconnexion puis connexion d’un autre compte dans la même page, sans rechargement : colonnes du Gantt du second compte (défauts), puis celles du premier retrouvées (D-334)', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const admin = await adminId(request);
  await api.utilisateur('Chef Un', 'un@ce891.test', 'chef_de_projet');
  await api.utilisateur('Chef Deux', 'deux@ce891.test', 'chef_de_projet');
  const p = await api.projet('PCE-G', 'Projet 891', admin);
  await activiteAvec(request, p.id, 'Tâche 891');
  const entete = (nom: string) =>
    page
      .getByRole('region', { name: 'Tableau du Gantt global', exact: true })
      .getByRole('columnheader', { name: nom, exact: true });
  const reconnecter = async (email: string) => {
    await page.getByRole('button', { name: 'Se déconnecter' }).click();
    await expect(page).toHaveURL('/connexion');
    await page.getByLabel('Identifiant').fill(email);
    await page.getByLabel('Mot de passe').fill(MOT_DE_PASSE);
    await page.getByRole('button', { name: 'Se connecter' }).click();
    await expect(page).toHaveURL('/');
  };
  await connecterAvec(page, 'un@ce891.test');
  await page.goto('/');
  await expect(entete('Nom')).toBeVisible();
  await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Charge', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(entete('Charge')).toBeVisible();
  // Page jamais rechargée à partir d'ici
  await reconnecter('deux@ce891.test');
  await expect(entete('Nom')).toBeVisible();
  await expect(entete('Charge')).toHaveCount(0);
  await reconnecter('un@ce891.test');
  await expect(entete('Charge')).toBeVisible();
});

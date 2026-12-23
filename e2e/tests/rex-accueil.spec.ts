// Lot rex-accueil (D-316 ; SPEC « Lignes sans ressource (rex-accueil, D-316) », §5.10 point 8) : E2E-830 à E2E-840.
// Base « administrateur seul » avant et après chaque test, horloge du navigateur figée au 06/01/2027. Données préparées
// par l'API ; l'assignation de E2E-833 est créée à l'écran. Contrat des écrans (phase verte) :
//   - Accueil : par projet, la poignée « Déplacer <nom> » seule (ni « Monter <nom> », ni « Descendre <nom> », ni
//     « Modifier le projet <nom> ») ;
//   - une ligne sans ressource porte `data-sans-ressource="true"` sur la ligne du tableau (`tr`) et un fond de ligne dans
//     le calendrier : `rect[data-fond-ligne="projet-<id>"]` (ligne de projet) ou `rect[data-fond-ligne="element-<id>"]` ;
//   - ses cellules ont un fond non transparent ; une ligne qui a une ressource n'a ni l'attribut ni le fond.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec, sousProjet } from './lot3b-helpers.js';
import { remettreAdminSeul6a as remettreAdminSeul } from './lot6a-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul);

const GRIS = 'data-sans-ressource';
const TRANSPARENT = 'rgba(0, 0, 0, 0)';
const tableauAccueil = (page: Page) =>
  page.getByRole('region', { name: 'Tableau du Gantt global', exact: true });
const calendrierAccueil = (page: Page) =>
  page.getByRole('region', { name: 'Calendrier du Gantt global', exact: true });
const tableauProjets = (page: Page) => page.getByRole('table', { name: 'Liste des projets' });
const ligneProjet = (zone: Locator, nom: string) =>
  zone.getByRole('row').filter({ has: zone.page().getByRole('link', { name: nom, exact: true }) });
const ligneTexte = (zone: Locator, nom: string) => zone.getByRole('row').filter({ hasText: nom });
const fondCellule = (ligne: Locator) =>
  ligne
    .first()
    .locator('td')
    .first()
    .evaluate((el) => getComputedStyle(el).backgroundColor);

/** Ligne grise : attribut, cellules à fond non transparent. */
async function attendreGrise(ligne: Locator): Promise<void> {
  await expect(ligne).toHaveCount(1);
  await expect(ligne).toHaveAttribute(GRIS, 'true');
  expect(await fondCellule(ligne)).not.toBe(TRANSPARENT);
}
/** Ligne non grise : ni attribut ni fond. */
async function attendreNormale(ligne: Locator): Promise<void> {
  await expect(ligne).toHaveCount(1);
  await expect(ligne).not.toHaveAttribute(GRIS, /.*/);
  expect(await fondCellule(ligne)).toBe(TRANSPARENT);
}

/** Un projet avec une activité servie (Alice), une activité libre et un jalon. */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@rexa.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@rexa.test`, 'ressource', true);
  const projet = await api.projet(`RA${s}`, `Projet ${s}`, chef.id);
  await api.affectation(projet.id, alice.id);
  const servie = await api.activite(projet.id, `Servie ${s}`);
  const libre = await api.activite(projet.id, `Libre ${s}`);
  const jalon = await api.jalon(projet.id, `Jalon ${s}`);
  await api.assignation(servie.id, alice.id, 2);
  return { api, chef, alice, projet, servie, libre, jalon, nom: `Projet ${s}`, s };
}

async function rangs(request: APIRequestContext): Promise<Record<string, number>> {
  const r = await request.get('/api/projets');
  expect(r.ok()).toBeTruthy();
  const liste = (await r.json()) as { nom: string; rang: number }[];
  return Object.fromEntries(liste.map((p) => [p.nom, p.rang]));
}

async function deuxProjets(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@rexa.test`, 'chef_de_projet');
  await api.projet(`RAA${s}`, `Alpha ${s}`, chef.id);
  await api.projet(`RAB${s}`, `Beta ${s}`, chef.id);
  return { alpha: `Alpha ${s}`, beta: `Beta ${s}` };
}

test('E2E-830 : Accueil : ni « Monter », ni « Descendre », ni « Modifier le projet » ; poignée « Déplacer » présente', async ({
  page,
  request,
}) => {
  const m = await deuxProjets(request, '830');
  await loginAsAdmin(page);
  await page.goto('/');
  const t = tableauAccueil(page);
  await expect(t.getByRole('link', { name: m.alpha, exact: true })).toBeVisible();
  await expect(t.getByRole('link', { name: m.beta, exact: true })).toBeVisible();
  await expect(t.getByRole('button', { name: `Déplacer ${m.alpha}`, exact: true })).toHaveCount(1);
  await expect(t.getByRole('button', { name: `Déplacer ${m.beta}`, exact: true })).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Monter / })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Descendre / })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Modifier le projet/ })).toHaveCount(0);
});

test('E2E-831 : Accueil : réordonnancement à la souris par la poignée, « Ordre enregistré. », ordre lu dans l’écran Projets', async ({
  page,
  request,
}) => {
  const m = await deuxProjets(request, '831');
  await loginAsAdmin(page);
  await page.goto('/');
  const t = tableauAccueil(page);
  await expect(t.getByRole('link', { name: m.beta, exact: true })).toBeVisible();
  await t
    .getByRole('button', { name: `Déplacer ${m.beta}`, exact: true })
    .dragTo(ligneProjet(t, m.alpha).locator('[data-ordre-cible]'));
  await expect(page.getByRole('status').filter({ hasText: 'Ordre enregistré.' })).toBeVisible();
  expect(await rangs(request)).toMatchObject({ [m.beta]: 1, [m.alpha]: 2 });
  await page.goto('/projets');
  const p = tableauProjets(page);
  await expect(p.getByRole('link', { name: m.alpha, exact: true })).toBeVisible();
  const noms = (await p.getByRole('link').allTextContents()).map((x) => x.trim());
  expect(noms.filter((x) => [m.alpha, m.beta].includes(x))).toEqual([m.beta, m.alpha]);
});

test('E2E-832 : écran Projets : poignée, Monter, Descendre et Modifier présents et fonctionnels', async ({
  page,
  request,
}) => {
  const m = await deuxProjets(request, '832');
  await loginAsAdmin(page);
  await page.goto('/projets');
  const p = tableauProjets(page);
  await expect(p.getByRole('link', { name: m.alpha, exact: true })).toBeVisible();
  await expect(p.getByRole('button', { name: `Déplacer ${m.alpha}`, exact: true })).toHaveCount(1);
  await expect(p.getByRole('button', { name: `Monter ${m.alpha}`, exact: true })).toBeDisabled();
  await p.getByRole('button', { name: `Descendre ${m.alpha}`, exact: true }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Ordre enregistré.' })).toBeVisible();
  expect(await rangs(request)).toMatchObject({ [m.beta]: 1, [m.alpha]: 2 });
  await p.getByRole('button', { name: `Monter ${m.alpha}`, exact: true }).click();
  await expect.poll(async () => (await rangs(request))[m.alpha]).toBe(1);
  await p.getByRole('button', { name: `Modifier ${m.alpha}`, exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier le projet' });
  await d.getByLabel('Nom', { exact: true }).fill(`${m.alpha} bis`);
  await d.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(d).toHaveCount(0);
  await expect(p.getByRole('link', { name: `${m.alpha} bis`, exact: true })).toBeVisible();
});

test('E2E-833-r1 : parcours : ligne grise puis non grise après une assignation créée par le dialogue (Accueil, Gantt du projet)', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 833', 'chef-833@rexa.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice 833', 'alice-833@rexa.test', 'ressource', true);
  const projet = await api.projet('RA833', 'Projet 833', chef.id);
  await api.affectation(projet.id, alice.id);
  const act = await api.activite(projet.id, 'Étude 833');

  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  const t = tableauAccueil(page);
  await attendreGrise(ligneProjet(t, 'Projet 833'));
  await attendreGrise(ligneTexte(t, 'Étude 833'));
  await expect(
    calendrierAccueil(page).locator(`rect[data-fond-ligne="projet-${projet.id}"]`),
  ).toHaveAttribute(GRIS, 'true');
  await expect(
    calendrierAccueil(page).locator(`rect[data-fond-ligne="element-${act.id}"]`),
  ).toHaveAttribute(GRIS, 'true');
  await page.goto(`/projets/${projet.id}?onglet=gantt`);
  await attendreGrise(
    page
      .getByRole('table', { name: 'Éléments du projet' })
      .getByRole('row')
      .filter({ hasText: 'Étude 833' }),
  );

  // Assignation créée par le dialogue de l'écran du projet.
  await page.goto(`/projets/${projet.id}`);
  await page.getByRole('button', { name: 'Assigner une ressource à Étude 833' }).click();
  const d = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await d.getByLabel('Ressource').selectOption({ label: 'Alice 833' });
  await d.getByLabel('Charge assignée (j)').fill('3');
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toHaveCount(0);

  await page.goto('/');
  await deplierTout(page);
  await attendreGrise(ligneProjet(t, 'Projet 833')); // D-320 : un projet est toujours grisé
  await attendreNormale(ligneTexte(t, 'Étude 833'));
  await expect(
    calendrierAccueil(page).locator(`rect[data-fond-ligne="projet-${projet.id}"]`),
  ).toHaveAttribute(GRIS, 'true');
  await expect(
    calendrierAccueil(page).locator(`rect[data-fond-ligne="element-${act.id}"]`),
  ).toHaveCount(0);
  await page.goto(`/projets/${projet.id}?onglet=gantt`);
  await attendreNormale(
    page
      .getByRole('table', { name: 'Éléments du projet' })
      .getByRole('row')
      .filter({ hasText: 'Étude 833' }),
  );
});

test('E2E-834-r1 : un jalon n’est jamais gris (Accueil et Gantt du projet), même dans un projet sans ressource', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 834', 'chef-834@rexa.test', 'chef_de_projet');
  const projet = await api.projet('RA834', 'Projet 834', chef.id);
  const jalon = await api.jalon(projet.id, 'Jalon 834');
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  const t = tableauAccueil(page);
  await attendreGrise(ligneProjet(t, 'Projet 834'));
  await attendreNormale(ligneTexte(t, 'Jalon 834'));
  await expect(
    calendrierAccueil(page).locator(`rect[data-fond-ligne="element-${jalon.id}"]`),
  ).toHaveCount(0);
  await page.goto(`/projets/${projet.id}?onglet=gantt`);
  await attendreNormale(
    page
      .getByRole('table', { name: 'Éléments du projet' })
      .getByRole('row')
      .filter({ hasText: 'Jalon 834' }),
  );
});

test('E2E-835 : Gantt d’un projet : cellules du tableau et fond de ligne du calendrier grisés ; ligne servie inchangée', async ({
  page,
  request,
}) => {
  const m = await monde(request, '835');
  await loginAsAdmin(page);
  await page.goto(`/projets/${m.projet.id}?onglet=gantt`);
  const t = page.getByRole('table', { name: 'Éléments du projet' });
  await attendreGrise(ligneTexte(t, `Libre ${m.s}`));
  await attendreNormale(ligneTexte(t, `Servie ${m.s}`));
  const cal = page.getByRole('region', { name: 'Calendrier du Gantt', exact: true });
  await expect(cal.locator(`rect[data-fond-ligne="element-${m.libre.id}"]`)).toHaveAttribute(
    GRIS,
    'true',
  );
  await expect(cal.locator(`rect[data-fond-ligne="element-${m.servie.id}"]`)).toHaveCount(0);
});

test('E2E-836 : écran Projets : arborescence dépliée : projet et activités sans ressource grisés', async ({
  page,
  request,
}) => {
  const m = await monde(request, '836');
  await loginAsAdmin(page);
  await page.goto('/projets');
  const t = tableauProjets(page);
  await expect(t.getByRole('link', { name: m.nom, exact: true })).toBeVisible();
  await attendreGrise(ligneProjet(t, m.nom)); // D-320 : un projet est toujours grisé
  await t.getByRole('button', { name: `Déplier ${m.nom}`, exact: true }).click();
  await attendreGrise(ligneTexte(t, `Libre ${m.s}`));
  await attendreNormale(ligneTexte(t, `Servie ${m.s}`));
  await attendreNormale(ligneTexte(t, `Jalon ${m.s}`));
});

test('E2E-837 : onglet Modèles : modèle sans ressource grisé', async ({ page, request }) => {
  const api = await preparer(request);
  await api.modele('MD837', 'Modèle 837');
  await loginAsAdmin(page);
  await page.goto('/projets?onglet=modeles');
  const t = page.getByRole('table', { name: 'Liste des modèles' });
  await attendreGrise(ligneTexte(t, 'Modèle 837'));
});

test('E2E-838 : onglet Priorités : activité sans assignation grisée, activité assignée non', async ({
  page,
  request,
}) => {
  const m = await monde(request, '838');
  for (const a of [m.servie, m.libre]) {
    const r = await request.patch(`/api/activites/${a.id}`, { data: { priorite: 300 } });
    expect(r.ok()).toBeTruthy();
  }
  await loginAsAdmin(page);
  await page.goto('/projets?onglet=priorites');
  const t = page.getByRole('table', { name: 'Priorités des activités' });
  await attendreGrise(ligneTexte(t, `Libre ${m.s}`));
  await attendreNormale(ligneTexte(t, `Servie ${m.s}`));
});

test('E2E-839 : onglet Planning d’un projet : activité sans assignation grisée, activité assignée et jalon non', async ({
  page,
  request,
}) => {
  const m = await monde(request, '839');
  await loginAsAdmin(page);
  await page.goto(`/projets/${m.projet.id}`);
  const t = page.getByRole('table', { name: 'Planning du projet' });
  await attendreGrise(ligneTexte(t, `Libre ${m.s}`));
  await attendreNormale(ligneTexte(t, `Servie ${m.s}`));
  await attendreNormale(ligneTexte(t, `Jalon ${m.s}`));
});

test('E2E-840-r1 : Accueil : projet dont seul un sous-projet est assigné non gris ; sous-projet sans assignation gris', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 840', 'chef-840@rexa.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice 840', 'alice-840@rexa.test', 'ressource', true);
  const racine = await api.projet('RA840', 'Racine 840', chef.id);
  const servi = await sousProjet(request, racine.id, 'RA840A', 'Servi 840', chef.id);
  const libre = await sousProjet(request, racine.id, 'RA840B', 'Libre 840', chef.id);
  await api.affectation(servi.id, alice.id);
  const a = await api.activite(servi.id, 'Tâche servie 840');
  await api.assignation(a.id, alice.id, 2);
  await api.activite(libre.id, 'Tâche libre 840');
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  const t = tableauAccueil(page);
  await expect(t.getByRole('link', { name: 'Racine 840', exact: true })).toBeVisible();
  await attendreGrise(ligneProjet(t, 'Racine 840')); // D-320 : un projet est toujours grisé
  await attendreGrise(ligneProjet(t, 'Servi 840'));
  await attendreGrise(ligneProjet(t, 'Libre 840'));
});

// Lot gris-direct (D-320 ; SPEC « Lignes sans ressource » point 1) : E2E-852 à E2E-854.
/** Équivalent du jeu de démonstration : projet, Phase 1 (parent) et trois activités assignées, un jalon. */
async function demo(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@rexa.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@rexa.test`, 'ressource', true);
  const projet = await api.projet(`RA${s}`, `Projet démo ${s}`, chef.id);
  await api.affectation(projet.id, alice.id);
  const phase = await api.activite(projet.id, `Phase 1 ${s}`);
  const feuilles = [];
  for (const nom of ['Cadrage', 'Conception', 'Maquette']) {
    const a = await activiteAvec(request, projet.id, `${nom} ${s}`, { parent_id: phase.id });
    await api.assignation(a.id, alice.id, 2);
    feuilles.push(`${nom} ${s}`);
  }
  await api.jalon(projet.id, `Jalon ${s}`);
  return { projet, nom: `Projet démo ${s}`, phase: `Phase 1 ${s}`, feuilles, jalon: `Jalon ${s}` };
}

test('E2E-852-r1 : Accueil, jeu de démonstration : projet et activité parente grisés ; feuilles assignées et jalon non', async ({
  page,
  request,
}) => {
  const m = await demo(request, '852');
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  const t = tableauAccueil(page);
  await expect(t.getByRole('link', { name: m.nom, exact: true })).toBeVisible();
  await attendreGrise(ligneProjet(t, m.nom));
  await attendreGrise(ligneTexte(t, m.phase));
  for (const f of m.feuilles) await attendreNormale(ligneTexte(t, f));
  await attendreNormale(ligneTexte(t, m.jalon));
});

test('E2E-853-r1 : activité créée à l’écran sans assignation grisée, puis non grisée après une assignation faite à l’écran', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 853', 'chef-853@rexa.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice 853', 'alice-853@rexa.test', 'ressource', true);
  const projet = await api.projet('RA853', 'Projet 853', chef.id);
  await api.affectation(projet.id, alice.id);
  await loginAsAdmin(page);
  await page.goto(`/projets/${projet.id}`);
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  const c = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await c.getByLabel('Nom').fill('Étude 853');
  await c.getByRole('button', { name: 'Créer' }).click();
  await expect(c).toHaveCount(0);
  const planning = page.getByRole('table', { name: 'Planning du projet' });
  await attendreGrise(ligneTexte(planning, 'Étude 853'));

  await page.getByRole('button', { name: 'Assigner une ressource à Étude 853' }).click();
  const d = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await d.getByLabel('Ressource').selectOption({ label: 'Alice 853' });
  await d.getByLabel('Charge assignée (j)').fill('3');
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toHaveCount(0);
  await attendreNormale(ligneTexte(planning, 'Étude 853'));

  await page.goto('/');
  await deplierTout(page);
  const t = tableauAccueil(page);
  await attendreNormale(ligneTexte(t, 'Étude 853'));
  await attendreGrise(ligneProjet(t, 'Projet 853'));
});

test('E2E-854-r1 : Gantt du projet et écran Projets : projet et parent grisés, feuilles assignées et jalon non', async ({
  page,
  request,
}) => {
  const m = await demo(request, '854');
  await loginAsAdmin(page);
  await page.goto(`/projets/${m.projet.id}?onglet=gantt`);
  await deplierTout(page); // D-504 : replié à l’ouverture
  const g = page.getByRole('table', { name: 'Éléments du projet' });
  await attendreGrise(ligneTexte(g, m.phase));
  for (const f of m.feuilles) await attendreNormale(ligneTexte(g, f));
  await attendreNormale(ligneTexte(g, m.jalon));

  await page.goto('/projets');
  const t = tableauProjets(page);
  await expect(t.getByRole('link', { name: m.nom, exact: true })).toBeVisible();
  await attendreGrise(ligneProjet(t, m.nom));
  await t.getByRole('button', { name: `Déplier ${m.nom}`, exact: true }).click();
  await attendreGrise(ligneTexte(t, m.phase));
  for (const f of m.feuilles) await attendreNormale(ligneTexte(t, f));
  await attendreNormale(ligneTexte(t, m.jalon));
});

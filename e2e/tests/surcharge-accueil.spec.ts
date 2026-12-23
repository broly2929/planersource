// Lot surcharge-accueil (D-312) : E2E-814 et E2E-815 (point 0, dialogue « Modifier l'activité »), E2E-816 à E2E-821
// (jours rouges sur le Gantt de l'Accueil). Base « administrateur seul » remise à zéro avant et après chaque test,
// horloge figée au 06/01/2027, données créées par l'API ; les gestes (changement de parent, « Calculer ») passent par
// l'écran. E2E de parcours complet non étendu : aucune entité n'est créée par un écran nouveau.
// Valeurs recopiées de SPEC : MAN-5 (saisie d'Alice, 1 j le samedi 09/01 : posée, 1 j en surcharge, drapeau
// `surcharge`, dates du 09 au 09/01), MAN-9 (la saisie du 05/01 matin d'une autre activité n'est pas en surcharge) ;
// §6 « Jours rouges » (modifié par D-312) : `svg [data-surcharge-jour]` et `data-surcharge-element`, GET /travail
// seulement si un élément porte `surcharge`, échec sans jour rouge ni alerte.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec } from './lot1-helpers.js';
import { activiteAvec, calculer, monde3b, sousProjet } from './lot3b-helpers.js';
import { dialogueCalcul, notification, remettreAdminSeul } from './lot3c-helpers.js';
import { lireSaisies, poserSaisies } from './lot2e-helpers.js';
import { insererSaisies } from './rex3a-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';

const J06 = '2027-01-06T10:00:00';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul);

const accueil = (zoom = 'jour') => `/?zoom=${zoom}`;
const calendrier = (page: Page) =>
  page.getByRole('region', { name: 'Calendrier du Gantt global', exact: true });
const rouges = (page: Page) => calendrier(page).locator('svg [data-surcharge-jour]');
const barre = (page: Page, id: number) => calendrier(page).locator(`svg [data-element-id="${id}"]`);
const alertes = (page: Page) => page.getByRole('alert');

/** GET /api/projets/:id/travail émis par la page, pour tout projet : identifiants de projet relevés. */
function suivreTravail(page: Page): number[] {
  const ids: number[] = [];
  page.on('request', (r) => {
    const m = /\/api\/projets\/(\d+)\/travail$/.exec(new URL(r.url()).pathname);
    if (m && r.method() === 'GET') ids.push(Number(m[1]));
  });
  return ids;
}

/**
 * Connecte l'administrateur et attend la fin du chargement de la page d'arrivée (l'Accueil) : les GET comptés ensuite
 * sont ceux du chargement suivant, par `page.goto`, seul.
 */
async function ouvrirAccueilAdmin(page: Page) {
  await loginAsAdmin(page);
  await page.waitForLoadState('networkidle');
}

const LIBELLE_M = 'Manuelle M, du 2027/01/09 au 2027/01/09, surcharge';
const LIBELLE_N = 'Manuelle N, du 2027/01/05 au 2027/01/05';

/**
 * Activité M (MAN, saisie d'Alice une journée le samedi 09/01/2027 : MAN-5, en surcharge) et N (MAN, saisie
 * d'Alice le 05/01 matin seule : sans surcharge) dans le projet `projetId`, Alice affectée au projet.
 */
async function ajouterManuelles(
  request: APIRequestContext,
  api: Awaited<ReturnType<typeof monde3b>>['api'],
  projetId: number,
  aliceId: number,
) {
  const manM = await activiteAvec(request, projetId, 'Manuelle M', { mode: 'MAN' });
  const asM = await api.assignation(manM.id, aliceId, 1);
  const manN = await activiteAvec(request, projetId, 'Manuelle N', { mode: 'MAN' });
  const asN = await api.assignation(manN.id, aliceId, 1);
  // Saisie ancienne du samedi, insérée en base (l'API refuse une saisie nouvelle sur un jour non ouvré, D-123 (8)).
  await insererSaisies([
    { assignation_id: asM.id, jour: '2027-01-09', demi_journee: 'matin' },
    { assignation_id: asM.id, jour: '2027-01-09', demi_journee: 'apres_midi' },
  ]);
  await poserSaisies(request, manN.id, '2027-01', [
    { assignation_id: asN.id, jour: '2027-01-05', demi_journee: 'matin' },
  ]);
  return { manM, manN };
}

/** Projet avec M en surcharge et N, calculé (sauf `calcule` faux). */
async function mondeSurcharge(request: APIRequestContext, suffixe: string, calcule = true) {
  const m = await monde3b(request, suffixe, ['Alice']);
  const { manM, manN } = await ajouterManuelles(request, m.api, m.projet.id, m.gens.Alice!.id);
  if (calcule) await calculer(request, [m.projet.id]);
  return { ...m, manM, manN };
}

// --- Point 0 : dialogue « Modifier l'activité » ---

const dlgActivite = (page: Page) => page.getByRole('dialog', { name: 'Modifier l’activité' });
const champ = (d: Locator, nom: string) => d.getByLabel(nom, { exact: true });
const valeursOptions = (l: Locator) =>
  l.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));

/** Choisit dans une liste comme un utilisateur : clic d'abord (garde de D-188), puis la sélection. */
async function choisir(l: Locator, option: { label: string } | { value: string }) {
  await l.click();
  await l.selectOption(option);
  await l.blur();
}

/** 1 A ; 1.1 A1 ; 1.1.1 X ; 2 B ; 2.1 B1 (X sous A1). */
async function mondeDialogue(request: APIRequestContext, suffixe: string) {
  const m = await monde3b(request, suffixe, []);
  const p = m.projet.id;
  const a = await activiteAvec(request, p, 'A');
  const a1 = await activiteAvec(request, p, 'A1', { parent_id: a.id });
  const x = await activiteAvec(request, p, 'X', { parent_id: a1.id });
  const b = await activiteAvec(request, p, 'B');
  const b1 = await activiteAvec(request, p, 'B1', { parent_id: b.id });
  return { ...m, p, a, a1, x, b, b1 };
}

async function ouvrirModif(page: Page, projetId: number, email: string, nom: string) {
  await connecterAvec(page, email);
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const d = dlgActivite(page);
  await expect(d).toBeVisible();
  await expect(champ(d, 'Activité parente')).toBeVisible();
  return d;
}

async function lireDependances(request: APIRequestContext, projetId: number) {
  const r = await request.get(`/api/projets/${projetId}/dependances`);
  expect(r.status()).toBe(200);
  return (await r.json()) as { id: number; predecesseur_id: number; successeur_id: number }[];
}

async function lireParent(request: APIRequestContext, projetId: number, id: number) {
  const r = await request.get(`/api/projets/${projetId}/activites`);
  const toutes = (await r.json()) as { id: number; parent_id: number | null }[];
  return toutes.find((a) => a.id === id)!.parent_id;
}

test('E2E-814-r1 : « Modifier l’activité », « Prédécesseur à ajouter » choisi puis exclu par un changement de parent : sélection vidée, « Ajouter un prédécesseur » inopérant, aucune dépendance créée', async ({
  page,
  request,
}) => {
  const m = await mondeDialogue(request, 'E2E814');
  const d = await ouvrirModif(page, m.p, m.emailChef, 'X');
  const section = d.getByRole('region', { name: 'Prédécesseurs', exact: true });
  const liste = section.getByLabel('Prédécesseur à ajouter', { exact: true });
  // D-323 : sections de dépendances dans l'onglet « Planification », parent dans « Général » (règle (a))
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  // B1 est proposé tant que le parent n'est pas B1 : il est choisi.
  await choisir(liste, { value: String(m.b1.id) });
  await expect(liste).toHaveValue(String(m.b1.id));
  // Parent changé vers B1 : B1 (et B) deviennent exclus, la sélection est vidée.
  await d.getByRole('tab', { name: 'Général', exact: true }).click();
  await choisir(champ(d, 'Activité parente'), { value: String(m.b1.id) });
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  await expect.poll(() => valeursOptions(liste)).not.toContain(String(m.b1.id));
  await expect(liste).toHaveValue('');
  await section.getByRole('button', { name: 'Ajouter un prédécesseur', exact: true }).click();
  await expect(section.getByText('Choisissez un élément.')).toBeVisible();
  expect(await lireDependances(request, m.p)).toEqual([]);
  expect(await lireParent(request, m.p, m.x.id)).toBe(m.a1.id);
});

test('E2E-815-r1 : « Modifier l’activité », déplacement réussi puis PATCH en échec (500 sur l’URL exacte de l’activité) : arbre du dialogue relu, « Prédécesseur à ajouter » exclut B1 et B (ancêtres réels) et propose A et A1', async ({
  page,
  request,
}) => {
  const m = await mondeDialogue(request, 'E2E815');
  const url = new RegExp(`/api/activites/${m.x.id}$`);
  let refus = 0;
  await page.route(url, (route) => {
    if (route.request().method() !== 'PATCH') return route.fallback();
    refus += 1;
    return route.fulfill({ status: 500, json: { erreur: 'panne simulée' } });
  });
  const d = await ouvrirModif(page, m.p, m.emailChef, 'X');
  const liste = d
    .getByRole('region', { name: 'Prédécesseurs', exact: true })
    .getByLabel('Prédécesseur à ajouter', { exact: true });
  // D-323 : sections de dépendances dans l'onglet « Planification », parent dans « Général » (règle (a))
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  // Avant : ancêtres actuels A et A1 exclus, B et B1 proposés.
  let valeurs = await valeursOptions(liste);
  for (const exclu of [m.a, m.a1]) expect(valeurs).not.toContain(String(exclu.id));
  for (const propose of [m.b, m.b1]) expect(valeurs).toContain(String(propose.id));
  await d.getByRole('tab', { name: 'Général', exact: true }).click();
  await choisir(champ(d, 'Activité parente'), { value: String(m.b1.id) });
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d.getByRole('alert')).toContainText(
    'Le déplacement est fait, mais les champs ne sont pas enregistrés.',
  );
  expect(refus).toBe(1);
  expect(await lireParent(request, m.p, m.x.id)).toBe(m.b1.id);
  // Arbre relu : les ancêtres réels (B1, B) sont exclus, les anciens (A1, A) proposés.
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  await expect.poll(async () => (await valeursOptions(liste)).includes(String(m.a1.id))).toBe(true);
  valeurs = await valeursOptions(liste);
  for (const exclu of [m.b1, m.b, m.x]) expect(valeurs).not.toContain(String(exclu.id));
  for (const propose of [m.a, m.a1]) expect(valeurs).toContain(String(propose.id));
  expect(await lireDependances(request, m.p)).toEqual([]);
});

// --- Jours rouges sur l'Accueil (D-312) ---

test('E2E-816-r1 : Accueil, jour rouge de M le samedi 09/01 (MAN-5) aux trois zooms : un seul rect, bonne géométrie, aria-hidden, sans événement, après la barre ; rien pour N (MAN-9) ; aria-label inchangé', async ({
  page,
  request,
}) => {
  const m = await mondeSurcharge(request, 'E2E816');
  await loginAsAdmin(page);
  for (const [zoom, px] of [
    ['jour', 24],
    ['semaine', 8],
    ['mois', 4],
  ] as const) {
    await page.goto(accueil(zoom));
    await deplierTout(page);
    await expect(barre(page, m.manM.id)).toHaveAttribute('aria-label', LIBELLE_M);
    await expect(barre(page, m.manN.id)).toHaveAttribute('aria-label', LIBELLE_N);
    const rect = rouges(page);
    await expect(rect).toHaveCount(1);
    await expect(rect).toHaveAttribute('data-surcharge-jour', '2027-01-09');
    await expect(rect).toHaveAttribute('data-surcharge-element', String(m.manM.id));
    await expect(rect).toHaveAttribute('width', String(px));
    await expect(rect).toHaveAttribute('x', (await barre(page, m.manM.id).getAttribute('x'))!);
    await expect(rect).toHaveAttribute('aria-hidden', 'true');
    await expect(rect).toHaveCSS('pointer-events', 'none');
    await expect(calendrier(page).locator(`[data-surcharge-element="${m.manN.id}"]`)).toHaveCount(
      0,
    );
    await expect(barre(page, m.manM.id)).toHaveAttribute('y', (await rect.getAttribute('y'))!);
    await expect(barre(page, m.manM.id)).toHaveAttribute(
      'height',
      (await rect.getAttribute('height'))!,
    );
    const apres = await page.evaluate(
      ([b, r]) =>
        !!(
          document.querySelector(b!)!.compareDocumentPosition(document.querySelector(r!)!) &
          Node.DOCUMENT_POSITION_FOLLOWING
        ),
      [`svg [data-element-id="${m.manM.id}"]`, 'svg [data-surcharge-jour]'],
    );
    expect(apres, 'le rect suit la barre dans le document').toBe(true);
  }
});

test('E2E-817-r1 : Accueil, aucun élément en surcharge : aucun GET /travail, aucun jour rouge', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E817', ['Alice']);
  const t = await m.api.activite(m.projet.id, 'Tâche T');
  await m.api.assignation(t.id, m.gens.Alice!.id, 2);
  await calculer(request, [m.projet.id]);
  await ouvrirAccueilAdmin(page);
  const gets = suivreTravail(page);
  await page.goto(accueil());
  await deplierTout(page);
  await expect(barre(page, t.id)).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(gets).toEqual([]);
  await expect(rouges(page)).toHaveCount(0);
});

test('E2E-818-r1 : Accueil, deux projets dont un seul en surcharge : un seul GET /travail, pour ce projet ; jour rouge du seul projet en surcharge', async ({
  page,
  request,
}) => {
  const m = await mondeSurcharge(request, 'E2E818');
  const q = await m.api.projet('Q-E2E818', 'Projet sans surcharge', m.chef.id);
  await m.api.affectation(q.id, m.gens.Alice!.id);
  const aQ = await m.api.activite(q.id, 'Tâche Q');
  await m.api.assignation(aQ.id, m.gens.Alice!.id, 2);
  await calculer(request, [q.id]);
  await ouvrirAccueilAdmin(page);
  const gets = suivreTravail(page);
  await page.goto(accueil());
  await deplierTout(page);
  await expect(barre(page, aQ.id)).toBeVisible();
  await expect(rouges(page)).toHaveCount(1);
  await page.waitForLoadState('networkidle');
  expect(gets).toEqual([m.projet.id]);
  await expect(rouges(page)).toHaveAttribute('data-surcharge-element', String(m.manM.id));
});

test('E2E-819-r1 : Accueil, GET /travail en échec (500 pour P1, 404 pour P2) : Gantt affiché, aucun jour rouge pour ces projets, aucune alerte ; le jour rouge de P3 s’affiche', async ({
  page,
  request,
}) => {
  const p1 = await mondeSurcharge(request, 'E2E819a');
  const p2 = await mondeSurcharge(request, 'E2E819b');
  const p3 = await mondeSurcharge(request, 'E2E819c');
  const urlTravail = (id: number) => new RegExp(`/api/projets/${id}/travail$`);
  let refus = 0;
  await page.route(urlTravail(p1.projet.id), (route) => {
    refus += 1;
    return route.fulfill({ status: 500, json: { erreur: 'panne simulée' } });
  });
  await page.route(urlTravail(p2.projet.id), (route) => {
    refus += 1;
    return route.fulfill({ status: 404, json: { erreur: 'Projet introuvable' } });
  });
  await loginAsAdmin(page);
  await page.goto(accueil());
  await deplierTout(page);
  for (const m of [p1, p2, p3]) {
    await expect(barre(page, m.manM.id)).toHaveAttribute('aria-label', LIBELLE_M);
    await expect(barre(page, m.manN.id)).toHaveAttribute('aria-label', LIBELLE_N);
  }
  await expect(rouges(page)).toHaveCount(1);
  await expect(rouges(page)).toHaveAttribute('data-surcharge-element', String(p3.manM.id));
  await page.waitForLoadState('networkidle');
  expect(refus).toBeGreaterThanOrEqual(2);
  await expect(rouges(page)).toHaveCount(1);
  await expect(alertes(page)).toHaveCount(0);
});

test('E2E-820-r1 : Accueil, sous-projet en surcharge : son jour rouge apparaît, un seul GET /travail (le sous-projet), aucun pour la racine', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E820', ['Alice']);
  const tR = await m.api.activite(m.projet.id, 'Tâche racine');
  await m.api.assignation(tR.id, m.gens.Alice!.id, 2);
  const s = await sousProjet(request, m.projet.id, 'S-E2E820', 'Sous-projet E2E820', m.chef.id);
  await m.api.affectation(s.id, m.gens.Alice!.id);
  const { manM, manN } = await ajouterManuelles(request, m.api, s.id, m.gens.Alice!.id);
  await calculer(request, [m.projet.id]);
  await ouvrirAccueilAdmin(page);
  const gets = suivreTravail(page);
  await page.goto(accueil());
  await deplierTout(page);
  await expect(barre(page, manM.id)).toHaveAttribute('aria-label', LIBELLE_M);
  await expect(barre(page, manN.id)).toHaveAttribute('aria-label', LIBELLE_N);
  await expect(rouges(page)).toHaveCount(1);
  await expect(rouges(page)).toHaveAttribute('data-surcharge-jour', '2027-01-09');
  await expect(rouges(page)).toHaveAttribute('data-surcharge-element', String(manM.id));
  await page.waitForLoadState('networkidle');
  expect(gets).toEqual([s.id]);
});

test('E2E-821-r1 : Accueil, rouge par un geste : avant « Calculer », ni jour rouge ni GET /travail ; après le calcul par le dialogue de l’Accueil, le jour rouge du 09/01 apparaît, un seul GET', async ({
  page,
  request,
}) => {
  const m = await mondeSurcharge(request, 'E2E821', false);
  await ouvrirAccueilAdmin(page);
  const gets = suivreTravail(page);
  await page.goto(accueil());
  await deplierTout(page);
  await expect(page.getByRole('status').filter({ hasText: 'Planning non calculé' })).toBeVisible();
  await page.waitForLoadState('networkidle');
  await expect(rouges(page)).toHaveCount(0);
  expect(gets).toEqual([]);

  await page.getByRole('button', { name: 'Calculer', exact: true }).click();
  const dialogue = dialogueCalcul(page);
  await expect(dialogue).toBeVisible();
  await expect(dialogue.getByText('Chargement des projets…')).toBeHidden();
  await dialogue.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(notification(page, 'Planning calculé.')).toBeVisible();
  await expect(barre(page, m.manM.id)).toHaveAttribute('aria-label', LIBELLE_M);
  await expect(rouges(page)).toHaveCount(1);
  await expect(rouges(page)).toHaveAttribute('data-surcharge-jour', '2027-01-09');
  await expect(rouges(page)).toHaveAttribute('data-surcharge-element', String(m.manM.id));
  await page.waitForLoadState('networkidle');
  expect(gets).toEqual([m.projet.id]);
  // Les saisies de M restent celles de l'API : le geste n'a rien écrit d'autre que le calcul.
  expect((await lireSaisies(request, m.manM.id, '2027-01')).length).toBe(2);
});

// Lot 3d-4 (D-100, D-101) : recalcul automatique du Gantt du projet. E2E-158 à E2E-170.
// Révision D-318 (règle (c)) : recalcul automatique retiré ; E2E-158 à E2E-168 vérifient son absence (ni case,
// ni calcul après un geste ou un dialogue) ; E2E-170 refait le geste par « Calculer ».
// Base « administrateur seul » remise à zéro avant et après chaque test, horloge du navigateur figée au
// 06/01/2027, D0 des calculs de préparation 2027-01-04 (d0 du recalcul : 2027-01-06, date du navigateur),
// zoom jour (24 px par jour), données créées par l'API sauf E2E-170 (tout à l'écran). Chaque test
// part d'un contexte de navigateur neuf : localStorage vide.
// Contrat (à relire) : case à cocher « Recalcul automatique » (role checkbox) juste après « Calculer » ;
// pendant un calcul, `role="status"` « Recalcul en cours… » remplace le bandeau « Planning à recalculer »
// et le bouton « Calculer » de la barre d'outils est désactivé ; alerte `role="alert"` avec bouton
// « Fermer » (celle des gestes) ; clé localStorage `planersource.recalculAuto` ('1' ou '0').
// Les PATCH et les POST /api/calcul sont comptés dans les routes interceptées (`suivreCalculs`).
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { APIRequestContext } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { chefLecteur } from './lot6b-helpers.js';
import { activiteAvec, calculer, sousProjet } from './lot3b-helpers.js';
import {
  allerA,
  boutonsCalculer,
  creerProjetParEcran,
  creerRessourceParEcran,
  dialogueCalcul,
  ouvrirCalendriers,
  remettreAdminSeul,
} from './lot3c-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';

const J06 = '2027-01-06T10:00:00';
const CLE = 'planersource.recalculAuto';
const TITRE_ACTIVITE = 'Modifier l’activité';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul);

const gantt = (projetId: number, zoom = 'jour') => `/projets/${projetId}?onglet=gantt&zoom=${zoom}`;
const barre = (page: Page, id: number) => page.locator(`svg [data-element-id="${id}"]`);
const contours = (page: Page) => page.locator('svg [data-contour-element]');
const bandeau = (page: Page) =>
  page.getByRole('status').filter({ hasText: 'Planning à recalculer' });
const enCours = (page: Page) => page.getByRole('status').filter({ hasText: 'Recalcul en cours…' });
const alertes = (page: Page) => page.getByRole('alert');
const caseAuto = (page: Page) =>
  page.getByRole('checkbox', { name: 'Recalcul automatique', exact: true });
const zone = (page: Page) => page.getByRole('region', { name: 'Calendrier du Gantt', exact: true });
const planningCalcule = (page: Page) =>
  page.locator('[role="status"], [role="alert"]').filter({ hasText: 'Planning calculé.' });

const laisserPasser = (page: Page) =>
  page.evaluate(
    () => new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r()))),
  );

/** Les PATCH d'activité émis par la page. */
function suivrePatchs(page: Page): string[] {
  const patchs: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && /\/api\/activites\/\d+$/.test(r.url())) patchs.push(r.url());
  });
  return patchs;
}

interface Reponse {
  status: number;
  json: unknown;
}

/**
 * Intercepte POST /api/calcul : corps reçus, nombre maximal de POST en vol en même temps. `retenir` :
 * les POST attendent `liberer()`. `reponses` : réponses simulées, une par POST (sinon le vrai serveur).
 */
async function suivreCalculs(
  page: Page,
  options: { retenir?: boolean; reponses?: Reponse[] } = {},
) {
  const etat = { corps: [] as unknown[], enVol: 0, maxVol: 0 };
  let liberer: () => void = () => undefined;
  const porte = options.retenir ? new Promise<void>((r) => (liberer = r)) : Promise.resolve();
  const reponses = [...(options.reponses ?? [])];
  await page.route('**/api/calcul', async (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    etat.corps.push(route.request().postDataJSON());
    etat.enVol++;
    etat.maxVol = Math.max(etat.maxVol, etat.enVol);
    await porte;
    const simulee = reponses.shift();
    if (simulee) {
      etat.enVol--;
      return route.fulfill(simulee);
    }
    const vraie = await route.fetch();
    etat.enVol--;
    return route.fulfill({ response: vraie });
  });
  return { etat, liberer: () => liberer() };
}

/** Appui au centre de `cible`, déplacement de (dx, 0) pixels, relâchement. */
async function glisser(page: Page, cible: Locator, dx: number): Promise<void> {
  await cible.scrollIntoViewIfNeeded();
  const b = (await cible.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: Math.max(1, Math.ceil(Math.abs(dx) / 6)) });
  await page.mouse.up();
  await laisserPasser(page);
}

const START_11 = { mode: 'START', debut_valide: '2027-01-11' };

/**
 * Monde de base : un chef, Alice (et Bob si demandé) affectées au projet ; A, START `debut_valide`
 * 2027-01-11, 5 j sur Alice, calculée avec d0 2027-01-04 : du 11 au 15/01. Avec Bob : B, START
 * 2027-01-11, 3 j sur Bob (11 au 13/01).
 */
async function mondeA(request: APIRequestContext, suffixe: string, avecB = false) {
  const api = await preparer(request);
  const emailChef = `chef-${suffixe.toLowerCase()}@example.test`;
  const chef = await api.utilisateur('Chef', emailChef, 'chef_de_projet');
  const projet = await api.projet(`P-${suffixe}`, `Projet ${suffixe}`, chef.id);
  const emailAlice = `alice-${suffixe.toLowerCase()}@example.test`;
  const alice = await api.utilisateur('Alice', emailAlice, 'ressource', true);
  await api.affectation(projet.id, alice.id);
  const a = await activiteAvec(request, projet.id, 'Tâche A', START_11);
  const assignation = await api.assignation(a.id, alice.id, 5);
  let b: { id: number } | undefined;
  if (avecB) {
    const bob = await api.utilisateur(
      'Bob',
      `bob-${suffixe.toLowerCase()}@example.test`,
      'ressource',
      true,
    );
    await api.affectation(projet.id, bob.id);
    b = await activiteAvec(request, projet.id, 'Tâche B', START_11);
    await api.assignation(b.id, bob.id, 3);
  }
  await calculer(request, [projet.id]);
  return { api, chef, emailChef, emailAlice, alice, projet, a, assignation, b };
}
type Monde = Awaited<ReturnType<typeof mondeA>>;

/** Connexion du chef, page Gantt du projet, préambule : nom accessible de départ de A (et de B). */
async function ouvrirGantt(page: Page, m: Monde, projetId = m.projet.id) {
  await connecterAvec(page, m.emailChef);
  await page.goto(gantt(projetId));
  await expect(barre(page, m.a.id)).toHaveAttribute(
    'aria-label',
    'Tâche A, du 2027/01/11 au 2027/01/15',
  );
  if (m.b) {
    await expect(barre(page, m.b.id)).toHaveAttribute(
      'aria-label',
      'Tâche B, du 2027/01/11 au 2027/01/13',
    );
  }
}

/** Ouvre « Modifier <nom> » depuis l'onglet Planning ; l'appelant l'enregistre ou le ferme. */
async function dialoguePlanning(page: Page, nom: string) {
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const dialogue = page.getByRole('dialog', { name: TITRE_ACTIVITE });
  await expect(dialogue).toBeVisible();
  return dialogue;
}

test('E2E-158-r2 : case « Recalcul automatique » absente pour le chef, pour un chef en lecture seule, sur un modèle et sur l’Accueil (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E158');
  const modele = await m.api.modele('M-158', 'Modèle 158');
  await ouvrirGantt(page, m);
  await expect(boutonsCalculer(page).first()).toBeVisible();
  await expect(caseAuto(page)).toHaveCount(0);

  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Tableau du Gantt global' })).toBeVisible();
  await expect(caseAuto(page)).toHaveCount(0);

  await page.context().clearCookies();
  await loginAsAdmin(page);
  await page.goto(gantt(modele.id));
  await expect(page.getByRole('region', { name: 'Gantt', exact: true })).toBeVisible();
  await expect(caseAuto(page)).toHaveCount(0);

  await page.context().clearCookies();
  // Révision 6b (D-031, D-148 (9)) : témoin lecture seule = chef de projet affecté au projet d'un autre chef.
  await connecterAvec(page, await chefLecteur(request, m.projet.id, 'E158'));
  await page.goto(gantt(m.projet.id));
  await expect(barre(page, m.a.id)).toBeVisible();
  await expect(caseAuto(page)).toHaveCount(0);
});

test('E2E-159-r1 : préférence `planersource.recalculAuto` ignorée et supprimée, case absente sur tous les projets du chef (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E159');
  const p2 = await m.api.projet('P-159B', 'Projet 159B', m.chef.id);
  await m.api.affectation(p2.id, m.alice.id);
  const a2 = await m.api.activite(p2.id, 'Activité 159B');
  await m.api.assignation(a2.id, m.alice.id, 2);
  await calculer(request, [m.projet.id, p2.id]);
  await ouvrirGantt(page, m);
  const lire = () => page.evaluate((cle) => localStorage.getItem(cle), CLE);
  await page.evaluate((cle) => localStorage.setItem(cle, '1'), CLE);
  await page.reload();
  await expect(barre(page, m.a.id)).toBeVisible();
  await expect(caseAuto(page)).toHaveCount(0);
  expect(await lire()).toBeNull();

  await page.goto(gantt(p2.id));
  await expect(barre(page, a2.id)).toBeVisible();
  await expect(caseAuto(page)).toHaveCount(0);
});

test('E2E-160-r1 : geste → 1 PATCH, aucun POST de calcul ; bandeau et contour ; ni case ni « Recalcul en cours… » (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E160');
  const patchs = suivrePatchs(page);
  const calculs = await suivreCalculs(page);
  await ouvrirGantt(page, m);
  await expect(caseAuto(page)).toHaveCount(0);
  await glisser(page, barre(page, m.a.id), 72);
  await expect.poll(() => patchs.length).toBe(1);
  await expect(bandeau(page)).toBeVisible();
  await expect(contours(page)).toHaveCount(1);
  await expect(enCours(page)).toHaveCount(0);
  await laisserPasser(page);
  expect(calculs.etat.corps.length).toBe(0);
  await expect(boutonsCalculer(page).first()).toBeEnabled();
});

test('E2E-161-r2 : Gantt d’un sous-projet : ni case, ni calcul après un geste (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E161');
  const s = await sousProjet(request, m.projet.id, 'S-161', 'Sous-projet 161', m.chef.id);
  const bob = await m.api.utilisateur('Bob', 'bob-e2e161@example.test', 'ressource', true);
  await m.api.affectation(s.id, bob.id);
  const aS = await activiteAvec(request, s.id, 'Tâche A', START_11);
  await m.api.assignation(aS.id, bob.id, 5);
  await calculer(request, [m.projet.id, s.id]);
  const calculs = await suivreCalculs(page);
  await connecterAvec(page, m.emailChef);
  await page.goto(gantt(s.id));
  await expect(barre(page, aS.id)).toHaveAttribute(
    'aria-label',
    'Tâche A, du 2027/01/11 au 2027/01/15',
  );
  await expect(caseAuto(page)).toHaveCount(0);

  await glisser(page, barre(page, aS.id), 72);
  await expect(bandeau(page)).toBeVisible();
  await laisserPasser(page);
  expect(calculs.etat.corps.length).toBe(0);
});

test('E2E-162-r2 : enregistrement du dialogue ouvert au clavier → aucun POST, bandeau affiché ; case absente (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E162');
  const calculs = await suivreCalculs(page);
  await ouvrirGantt(page, m);
  await expect(caseAuto(page)).toHaveCount(0);

  await zone(page).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  const dialogue = page.getByRole('dialog', { name: TITRE_ACTIVITE });
  await expect(dialogue).toBeVisible();
  await dialogue.getByRole('tab', { name: 'Planification', exact: true }).click();
  await dialogue.getByLabel('Début validé').fill('2027-01-18');
  await dialogue.getByRole('button', { name: 'Enregistrer' }).click();

  await expect(dialogue).toHaveCount(0);
  await expect(bandeau(page)).toBeVisible();
  await expect(enCours(page)).toHaveCount(0);
  await laisserPasser(page);
  expect(calculs.etat.corps.length).toBe(0);
});

test('E2E-163-r1 : geste → aucun POST, bandeau et contour ; pas de case à cocher (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E163');
  const patchs = suivrePatchs(page);
  const calculs = await suivreCalculs(page);
  await ouvrirGantt(page, m);
  await expect(caseAuto(page)).toHaveCount(0);
  await glisser(page, barre(page, m.a.id), 72);
  await expect.poll(() => patchs.length).toBe(1);
  await expect(bandeau(page)).toBeVisible();
  await expect(contours(page)).toHaveCount(1);
  await expect(enCours(page)).toHaveCount(0);
  await laisserPasser(page);
  expect(calculs.etat.corps.length).toBe(0);
});

test('E2E-164-r1 : trois gestes → trois PATCH, aucun POST de calcul ; case absente (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E164', true);
  const patchs = suivrePatchs(page);
  const calculs = await suivreCalculs(page);
  await ouvrirGantt(page, m);
  await expect(caseAuto(page)).toHaveCount(0);

  await glisser(page, barre(page, m.a.id), 72);
  await expect.poll(() => patchs.length).toBe(1);
  await glisser(page, barre(page, m.b!.id), 72);
  await expect.poll(() => patchs.length).toBe(2);
  await glisser(page, barre(page, m.a.id), 96);
  await expect.poll(() => patchs.length).toBe(3);
  await expect(bandeau(page)).toBeVisible();
  await laisserPasser(page);
  expect(calculs.etat.corps.length).toBe(0);
});

test('E2E-165-r1 : geste → aucun calcul, donc aucune alerte de calcul ; bandeau et contour ; la modification est gardée ; case absente (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E165', true);
  const patchs = suivrePatchs(page);
  const calculs = await suivreCalculs(page);
  await ouvrirGantt(page, m);
  await expect(caseAuto(page)).toHaveCount(0);

  await glisser(page, barre(page, m.a.id), 72);
  await expect.poll(() => patchs.length).toBe(1);
  await expect(alertes(page)).toHaveCount(0);
  await expect(bandeau(page)).toBeVisible();
  await expect(contours(page)).toHaveCount(1);
  await expect(enCours(page)).toHaveCount(0);
  expect(calculs.etat.corps.length).toBe(0);
  const dialogue = await dialoguePlanning(page, 'Tâche A');
  await expect(dialogue.getByLabel('Début validé')).toHaveValue('2027/01/14');
});

test('E2E-166-r1 : geste → aucun calcul, ni avertissement ni « Planning calculé. » ; case absente (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E166');
  const calculs = await suivreCalculs(page);
  await ouvrirGantt(page, m);
  await expect(caseAuto(page)).toHaveCount(0);

  await glisser(page, barre(page, m.a.id), 72);
  await expect(bandeau(page)).toBeVisible();
  await expect(planningCalcule(page)).toHaveCount(0);
  await expect(enCours(page)).toHaveCount(0);
  await laisserPasser(page);
  expect(calculs.etat.corps.length).toBe(0);
});

test('E2E-167-r2 : modification par le dialogue de l’onglet Planning puis geste : aucun calcul ; case absente (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E167');
  const calculs = await suivreCalculs(page);
  await ouvrirGantt(page, m);
  await expect(caseAuto(page)).toHaveCount(0);

  const dialogue = await dialoguePlanning(page, 'Tâche A');
  await dialogue.getByRole('tab', { name: 'Planification', exact: true }).click();
  await dialogue.getByLabel('Début validé').fill('2027-01-18');
  await dialogue.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialogue).toHaveCount(0);
  await page.getByRole('tab', { name: 'Gantt' }).click();
  await expect(barre(page, m.a.id)).toBeVisible();

  await glisser(page, barre(page, m.a.id), 72);
  await expect(bandeau(page)).toBeVisible();
  await laisserPasser(page);
  expect(calculs.etat.corps.length).toBe(0);
});

test('E2E-168-r2 : PATCH refusé (422 sans code) : alerte de 3d-3a, aucun calcul ; PATCH accepté : aucun calcul non plus (D-318)', async ({
  page,
  request,
}) => {
  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : recalcul automatique retiré ; assertion d'absence.
  const m = await mondeA(request, 'E2E168');
  const calculs = await suivreCalculs(page);
  let refuser = true;
  // Révision D-345 (-r2) : interception limitée au PATCH de l'activité déplacée.
  await page.route(`**/api/activites/${m.a.id}`, async (route) => {
    if (route.request().method() !== 'PATCH' || !refuser) return route.fallback();
    return route.fulfill({ status: 422, json: { erreur: 'Règle de planning non respectée' } });
  });
  await ouvrirGantt(page, m);
  await expect(caseAuto(page)).toHaveCount(0);

  await glisser(page, barre(page, m.a.id), 72);
  await expect(alertes(page)).toHaveCount(1);
  await expect(alertes(page)).toContainText('Cette opération enfreint une règle du planning.');
  await laisserPasser(page);
  expect(calculs.etat.corps.length).toBe(0);

  refuser = false;
  await glisser(page, barre(page, m.a.id), 72);
  await expect(bandeau(page)).toBeVisible();
  await laisserPasser(page);
  expect(calculs.etat.corps.length).toBe(0);
});

test('E2E-169-r1 : GET des activités en échec à l’ouverture du dialogue : alerte, aucun dialogue (D-100)', async ({
  page,
  request,
}) => {
  const m = await mondeA(request, 'E2E169');
  // D-283 : interception limitée au projet du test.
  const motif = `**/api/projets/${m.projet.id}/activites`;
  await page.route(motif, async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    return route.fulfill({ status: 500, json: { erreur: 'Erreur interne' } });
  });
  await ouvrirGantt(page, m);

  await zone(page).focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(alertes(page)).toHaveCount(1);
  await expect(alertes(page)).toContainText('Impossible de charger l’élément à modifier.');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  // Témoin positif : même scénario, GET accepté → le dialogue s'ouvre.
  await page.unroute(motif);
  await alertes(page).getByRole('button', { name: 'Fermer' }).click();
  await zone(page).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog', { name: TITRE_ACTIVITE })).toBeVisible();
  await expect(alertes(page)).toHaveCount(0);
});

test('E2E-170-r6 : parcours complet à l’écran, puis geste et « Calculer » : la barre glissée prend sa nouvelle date (D-318)', async ({
  page,
}) => {
  await loginAsAdmin(page);

  await ouvrirCalendriers(page);
  await page.getByRole('button', { name: 'Nouveau calendrier' }).click();
  await page.getByRole('dialog').getByLabel('Nom').fill('Cal 3D-170');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByRole('row', { name: /Cal 3D-170/ })).toBeVisible();

  await creerRessourceParEcran(
    page,
    'Ressource 3D-170',
    'ressource-3d-170@lot3d.test',
    'Cal 3D-170',
  );
  await creerProjetParEcran(page, '3D-170', 'Projet 3D-170');

  await allerA(page, 'Projets');
  await page.getByRole('link', { name: 'Projet 3D-170' }).click();
  await expect(page.getByRole('heading', { name: 'Projet 3D-170', level: 1 })).toBeVisible();
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await page.getByRole('button', { name: 'Affecter une ressource' }).click();
  await page
    .getByRole('dialog')
    .getByLabel('Ressource')
    .selectOption({ label: 'Ressource 3D-170' });
  await page.getByRole('dialog').getByRole('button', { name: 'Affecter' }).click();
  await expect(page.getByRole('row', { name: /Ressource 3D-170/ })).toBeVisible();

  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouvelle activité' }).click();
  await page.getByRole('dialog').getByLabel('Nom').fill('Phase 3D-170');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByRole('row', { name: /Phase 3D-170/ })).toBeVisible();
  await page
    .getByRole('button', { name: 'Ajouter une sous-activité à Phase 3D-170', exact: true })
    .click();
  await page.getByRole('dialog').getByLabel('Nom').fill('Tâche 3D-170');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByRole('row', { name: /Tâche 3D-170/ })).toBeVisible();
  await page.getByRole('button', { name: 'Assigner une ressource à Tâche 3D-170' }).click();
  const assignation = page.getByRole('dialog');
  await assignation.getByLabel('Ressource').selectOption({ label: 'Ressource 3D-170' });
  await assignation.getByLabel('Charge assignée (j)').fill('2');
  await assignation.getByRole('button', { name: 'Assigner' }).click();
  await expect(page.getByRole('row', { name: /Tâche 3D-170.*Ressource 3D-170/ })).toBeVisible();

  // Aucune activité START dans la chaîne : « Tâche » passe en START au lundi 11/01/2027, par le dialogue.
  await page.getByRole('button', { name: 'Modifier Tâche 3D-170', exact: true }).click();
  const modifier = page.getByRole('dialog', { name: TITRE_ACTIVITE });
  await modifier.getByRole('tab', { name: 'Planification', exact: true }).click();
  await modifier.getByLabel('Mode').selectOption('START');
  await modifier.getByLabel('Début validé').fill('2027-01-11');
  await modifier.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(modifier).toHaveCount(0);

  await allerA(page, 'Accueil');
  await boutonsCalculer(page).click();
  const calcul = dialogueCalcul(page);
  await expect(calcul).toBeVisible();
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(calcul).toHaveCount(0);

  await page.getByRole('link', { name: 'Projet 3D-170' }).click();
  await expect(page.getByRole('heading', { name: 'Projet 3D-170', level: 1 })).toBeVisible();
  await page.getByRole('tab', { name: 'Gantt' }).click();
  await deplierTout(page); // D-504 : replié à l’ouverture
  await page.getByRole('group', { name: 'Zoom' }).getByRole('button', { name: 'Jour' }).click();
  const tache = page.getByRole('img', { name: /^Tâche 3D-170, du / });
  await expect(tache).toHaveCount(1);
  const id = Number(await tache.getAttribute('data-element-id'));
  // Préambule : date planifiée de départ = 11/01/2027 ; sinon s'arrêter et le signaler.
  await expect(barre(page, id)).toHaveAttribute('aria-label', /^Tâche 3D-170, du 2027\/01\/11/);

  // Révision D-318 (règle (c), SPEC « Calcul global » point 8) : plus de case ; le geste est suivi de
  // « Calculer » (bandeau « Planning à recalculer »), date de début du calcul = date du navigateur.
  await expect(caseAuto(page)).toHaveCount(0);
  await glisser(page, barre(page, id), 72);
  await expect(bandeau(page)).toBeVisible();
  await bandeau(page).getByRole('button', { name: 'Calculer', exact: true }).click();
  const recalcul = dialogueCalcul(page);
  await recalcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(recalcul).toHaveCount(0);
  // Début planifié = 11/01 + 3 jours = 14/01/2027 (jeudi).
  await expect(barre(page, id)).toHaveAttribute('aria-label', /^Tâche 3D-170, du 2027\/01\/14/);
  await expect(contours(page)).toHaveCount(0);
  await expect(bandeau(page)).toHaveCount(0);
});

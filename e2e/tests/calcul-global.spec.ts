// Lot calcul-global (D-318, SPEC §6 « Calcul global (calcul-global, D-318) », points 5 à 8) : E2E-846 à E2E-851.
// Base « administrateur seul » avant et après chaque test, horloge du navigateur figée au 06/01/2027, zoom jour.
// Données posées par l'API ; préparation calculée par l'API depuis D0 = 04/01/2027.
// Contrat de l'écran (phase verte) :
//   - « Calculer » visible pour l'administrateur, le leader métier et le chef de projet, même en lecture seule ;
//   - dialogue « Calculer le planning » sans cases : phrase « Tous les projets ouverts sont recalculés (N projets). »,
//     champ « Date de début du calcul », envoi `POST /api/calcul` { d0 } ;
//   - mention en `role="status"` près des boutons de zoom : « Dernier calcul : JJ/MM/AAAA à HH:MM, par <nom> »
//     ou « Aucun calcul » ;
//   - plus de case « Recalcul automatique » ; préférence `planersource.recalculAuto` supprimée.
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { activiteAvec, calculer, sousProjet } from './lot3b-helpers.js';
import {
  boutonsCalculer,
  dialogueCalcul,
  NOM_ADMIN,
  notification,
  remettreAdminSeul,
} from './lot3c-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';

const J06 = '2027-01-06T10:00:00';
const LEADER = 'leader_metier' as unknown as Role;
const CLE = 'planersource.recalculAuto';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul);

const gantt = (projetId: number) => `/projets/${projetId}?onglet=gantt&zoom=jour`;
const barre = (page: Page, id: number) => page.locator(`svg [data-element-id="${id}"]`).first();
const mention = (page: Page) =>
  page.getByRole('status').filter({ hasText: /^(Dernier calcul : |Aucun calcul$)/ });
const mentionDe = (nom: string) =>
  new RegExp(`^Dernier calcul : \\d{4}/\\d{2}/\\d{2} à \\d{2}:\\d{2}, par ${nom}$`);
const caseAuto = (page: Page) =>
  page.getByRole('checkbox', { name: 'Recalcul automatique', exact: true });
const planningCalcule = (page: Page) => notification(page, 'Planning calculé.');

/** Calcule depuis le bouton « Calculer » de la page, avec la date de début `d0` (AAAA-MM-JJ). */
async function calculerParEcran(page: Page, d0 = '2027-01-04'): Promise<Locator> {
  await boutonsCalculer(page).first().click();
  const dialogue = dialogueCalcul(page);
  await expect(dialogue).toBeVisible();
  await expect(dialogue.getByText(/^Tous les projets ouverts sont recalculés/)).toBeVisible();
  await dialogue.getByLabel('Date de début du calcul').fill(d0);
  await dialogue.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(dialogue).toBeHidden();
  await expect(planningCalcule(page)).toBeVisible();
  return dialogue;
}

/**
 * CG-1 : P1 (rang 1, chef C1) et P2 (rang 2, chef C2), Alice sur les deux ; a2 (P2) Alice 2 j calculée
 * seule (P1 sans activité) : les 04 et 05/01 ; puis a1 (P1) Alice 2 j, non calculée.
 */
async function mondeCg1(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const c1 = await api.utilisateur(`Chef un ${s}`, `c1-${s}@cg.test`, 'chef_de_projet');
  const c2 = await api.utilisateur(`Chef deux ${s}`, `c2-${s}@cg.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@cg.test`, 'ressource', true);
  const p1 = await api.projet(`P1-${s}`, `Projet un ${s}`, c1.id);
  const p2 = await api.projet(`P2-${s}`, `Projet deux ${s}`, c2.id);
  await api.affectation(p1.id, alice.id);
  await api.affectation(p2.id, alice.id);
  const a2 = await activiteAvec(request, p2.id, `a2 ${s}`);
  await api.assignation(a2.id, alice.id, 2);
  await calculer(request, [p2.id]);
  const a1 = await activiteAvec(request, p1.id, `a1 ${s}`);
  await api.assignation(a1.id, alice.id, 2);
  return { api, c1, c2, alice, p1, p2, a1, a2 };
}

test('E2E-846-r1 : CG-1, le chef de P2 calcule depuis le Gantt de P2 ; dates de P1 changées, lues dans le Gantt de P1 et sur l’Accueil', async ({
  page,
  request,
}) => {
  const s = '846';
  const m = await mondeCg1(request, s);
  await connecterAvec(page, `c2-${s}@cg.test`);
  await page.goto(gantt(m.p2.id));
  await expect(barre(page, m.a2.id)).toHaveAttribute(
    'aria-label',
    `a2 ${s}, du 2027/01/04 au 2027/01/05`,
  );
  await calculerParEcran(page);
  await expect(barre(page, m.a2.id)).toHaveAttribute(
    'aria-label',
    `a2 ${s}, du 2027/01/06 au 2027/01/07`,
  );
  await page.goto(gantt(m.p1.id));
  await expect(barre(page, m.a1.id)).toHaveAttribute(
    'aria-label',
    `a1 ${s}, du 2027/01/04 au 2027/01/05`,
  );
  await page.goto('/?zoom=jour');
  await deplierTout(page);
  await expect(barre(page, m.a1.id)).toHaveAttribute(
    'aria-label',
    `a1 ${s}, du 2027/01/04 au 2027/01/05`,
  );
  await expect(barre(page, m.a2.id)).toHaveAttribute(
    'aria-label',
    `a2 ${s}, du 2027/01/06 au 2027/01/07`,
  );
});

test('E2E-847 : dialogue sans cases ni « Tout cocher », phrase avec N (sous-projet compris, clos et modèle exclus), envoi sans `projets`', async ({
  page,
  request,
}) => {
  const s = '847';
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@cg.test`, 'chef_de_projet');
  const p1 = await api.projet(`P1-${s}`, `Projet un ${s}`, chef.id);
  await sousProjet(request, p1.id, `S1-${s}`, `Sous-projet ${s}`, chef.id);
  await api.projet(`P2-${s}`, `Projet deux ${s}`, chef.id);
  const p3 = await api.projet(`P3-${s}`, `Projet clos ${s}`, chef.id);
  expect((await request.patch(`/api/projets/${p3.id}`, { data: { clos: true } })).ok()).toBe(true);
  await api.modele(`M-${s}`, `Modèle ${s}`);

  const corps: unknown[] = [];
  await page.route('**/api/calcul', async (route) => {
    if (route.request().method() === 'POST') corps.push(route.request().postDataJSON());
    await route.fallback();
  });
  await connecterAvec(page, `chef-${s}@cg.test`);
  await page.goto(gantt(p1.id));
  await boutonsCalculer(page).first().click();
  const dialogue = dialogueCalcul(page);
  await expect(dialogue).toBeVisible();
  await expect(
    dialogue.getByText('Tous les projets ouverts sont recalculés (3 projets).', { exact: true }),
  ).toBeVisible();
  await expect(dialogue.getByRole('checkbox')).toHaveCount(0);
  await expect(dialogue.getByRole('button', { name: 'Tout cocher' })).toHaveCount(0);
  await expect(dialogue.getByRole('button', { name: 'Tout décocher' })).toHaveCount(0);
  await expect(dialogue.getByLabel('Date de début du calcul')).toHaveValue('2027/01/06');
  await dialogue.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(dialogue).toBeHidden();
  await expect(planningCalcule(page)).toBeVisible();
  expect(corps).toEqual([{ d0: '2027-01-06' }]);
});

test('E2E-848 : mention « Dernier calcul » : « Aucun calcul », puis date, heure et nom, sur le Gantt d’un projet et sur l’Accueil', async ({
  page,
  request,
}) => {
  const s = '848';
  const m = await mondeCg1(request, s);
  await remettreDernierCalcul();
  await connecterAvec(page, `c2-${s}@cg.test`);
  await page.goto(gantt(m.p2.id));
  await expect(mention(page)).toHaveText('Aucun calcul');
  await calculerParEcran(page);
  await expect(mention(page)).toHaveText(mentionDe(`Chef deux ${s}`));
  await page.goto('/?zoom=jour');
  await expect(mention(page)).toHaveText(mentionDe(`Chef deux ${s}`));

  // L'administrateur calcule depuis l'Accueil : la mention est relue, sur l'Accueil puis sur le Gantt.
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);
  await loginAsAdmin(page);
  await page.goto('/?zoom=jour');
  await expect(mention(page)).toHaveText(mentionDe(`Chef deux ${s}`));
  await calculerParEcran(page);
  await expect(mention(page)).toHaveText(mentionDe(NOM_ADMIN));
  await page.goto(gantt(m.p1.id));
  await expect(mention(page)).toHaveText(mentionDe(NOM_ADMIN));
});

test('E2E-849 : case « Recalcul automatique » absente, préférence supprimée ; un geste donne « Planning à recalculer » sans calcul', async ({
  page,
  request,
}) => {
  const s = '849';
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@cg.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@cg.test`, 'ressource', true);
  const p = await api.projet(`P-${s}`, `Projet ${s}`, chef.id);
  await api.affectation(p.id, alice.id);
  const a = await activiteAvec(request, p.id, `Tâche ${s}`, {
    mode: 'START',
    debut_valide: '2027-01-11',
  });
  await api.assignation(a.id, alice.id, 5);
  await calculer(request, [p.id]);

  await connecterAvec(page, `chef-${s}@cg.test`);
  await page.evaluate((cle) => localStorage.setItem(cle, '1'), CLE);
  const calculs: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/calcul') calculs.push(r.url());
  });
  await page.goto(gantt(p.id));
  const b = barre(page, a.id);
  await expect(b).toHaveAttribute('aria-label', `Tâche ${s}, du 2027/01/11 au 2027/01/15`);
  await expect(boutonsCalculer(page).first()).toBeVisible();
  await expect(caseAuto(page)).toHaveCount(0);
  expect(await page.evaluate((cle) => localStorage.getItem(cle), CLE)).toBeNull();

  // Geste : la barre START glissée d'un jour (24 px au zoom jour).
  await b.scrollIntoViewIfNeeded();
  const boite = (await b.boundingBox())!;
  const patch = page.waitForResponse(
    (r) => r.request().method() === 'PATCH' && r.url().endsWith(`/api/activites/${a.id}`),
  );
  await page.mouse.move(boite.x + boite.width / 2, boite.y + boite.height / 2);
  await page.mouse.down();
  await page.mouse.move(boite.x + boite.width / 2 + 24, boite.y + boite.height / 2, { steps: 6 });
  await page.mouse.up();
  expect((await patch).ok()).toBe(true);
  await expect(page.getByRole('status').filter({ hasText: 'Planning à recalculer' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Recalcul en cours…' })).toHaveCount(0);
  expect(calculs).toEqual([]);
});

test('E2E-850-r1 : le leader métier et l’administrateur calculent depuis l’Accueil ; la ressource n’a aucun bouton « Calculer »', async ({
  page,
  request,
}) => {
  const s = '850';
  const m = await mondeCg1(request, s);
  await m.api.utilisateur(`Leader ${s}`, `leader-${s}@cg.test`, LEADER);

  await connecterAvec(page, `leader-${s}@cg.test`);
  await page.goto('/?zoom=jour');
  await deplierTout(page);
  await calculerParEcran(page);
  await expect(mention(page)).toHaveText(mentionDe(`Leader ${s}`));
  await expect(barre(page, m.a1.id)).toHaveAttribute(
    'aria-label',
    `a1 ${s}, du 2027/01/04 au 2027/01/05`,
  );
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);

  await loginAsAdmin(page);
  await page.goto('/?zoom=jour');
  await deplierTout(page);
  await calculerParEcran(page);
  await expect(mention(page)).toHaveText(mentionDe(NOM_ADMIN));
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);

  await connecterAvec(page, `alice-${s}@cg.test`);
  await expect(page).toHaveURL(/\/mes-taches$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await expect(boutonsCalculer(page)).toHaveCount(0);
  await expect(mention(page)).toHaveCount(0);
});

test('E2E-851 : chef sur un projet dont il n’est pas chef : « Calculer » visible, « Copier » absent, calcul accepté', async ({
  page,
  request,
}) => {
  const s = '851';
  const m = await mondeCg1(request, s);
  await connecterAvec(page, `c2-${s}@cg.test`);
  await page.goto(gantt(m.p1.id));
  await expect(page.getByText('Lecture seule', { exact: true }).first()).toBeVisible();
  await expect(boutonsCalculer(page).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Copier', exact: true })).toHaveCount(0);
  await calculerParEcran(page);
  await expect(barre(page, m.a1.id)).toHaveAttribute(
    'aria-label',
    `a1 ${s}, du 2027/01/04 au 2027/01/05`,
  );
});

/** Vide la table du dernier calcul (la préparation par l'API en a écrit un). */
async function remettreDernierCalcul(): Promise<void> {
  const pg = (await import('pg')).default;
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('DELETE FROM dernier_calcul');
  } finally {
    await client.end();
  }
}

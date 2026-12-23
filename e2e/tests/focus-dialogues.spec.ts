// Lot focus-dialogues (D-309) : E2E-797 à E2E-802. Base « administrateur seul » avant et après chaque test, horloge du
// navigateur figée au 06/01/2027. Données préparées par l'API, tout est lu à l'écran.
// Valeurs : SPEC §6 point 8 (D-309) et docs/ui.md « Confirmations : titre, croix et description (D-309) ».
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { remettreAdminSeul6a as remettreAdminSeul } from './lot6a-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul);

const tableauProjets = (page: Page) => page.getByRole('table', { name: 'Liste des projets' });
const tableauAccueil = (page: Page) =>
  page.getByRole('region', { name: 'Tableau du Gantt global', exact: true });
const ligneProjets = (page: Page, nom: string) =>
  tableauProjets(page)
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: nom, exact: true }) });
const message = (page: Page) => page.getByRole('status').filter({ hasText: 'Ordre enregistré.' });

/** Deux projets racines (Alpha rang 1, Beta rang 2). */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@fd.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@fd.test`, 'ressource', true);
  const projets = [
    await api.projet(`FA${s}`, `Alpha ${s}`, chef.id),
    await api.projet(`FB${s}`, `Beta ${s}`, chef.id),
  ];
  for (const p of projets) {
    await api.affectation(p.id, alice.id);
    const a = await api.activite(p.id, `Tâche ${p.id}`);
    await api.assignation(a.id, alice.id, 2);
  }
  return { alpha: `Alpha ${s}`, beta: `Beta ${s}` };
}

async function rangs(request: APIRequestContext): Promise<Record<string, number>> {
  const r = await request.get('/api/projets');
  expect(r.ok()).toBeTruthy();
  const liste = (await r.json()) as { nom: string; rang: number }[];
  return Object.fromEntries(liste.map((p) => [p.nom, p.rang]));
}

/** Nom accessible de l'élément qui a le focus ('' si aucun). */
const focusActuel = (page: Page) =>
  page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '');

/** Noms accessibles des éléments atteints par `n` Tab (ou Shift+Tab) à partir de `depart`. */
async function atteints(
  page: Page,
  depart: ReturnType<Page['locator']>,
  touche: 'Tab' | 'Shift+Tab',
  n = 14,
): Promise<string[]> {
  await depart.focus();
  const noms: string[] = [];
  for (let i = 0; i < n; i++) {
    await page.keyboard.press(touche);
    noms.push(await focusActuel(page));
  }
  return noms;
}

/** Tabulation autour des boutons de la fratrie : la poignée n'est jamais atteinte, « Monter » du second l'est. */
async function verifierTabulation(
  page: Page,
  zone: ReturnType<Page['locator']>,
  m: { alpha: string; beta: string },
) {
  const bouton = (nom: string) => zone.getByRole('button', { name: nom, exact: true });
  const avant = await atteints(page, bouton(`Monter ${m.beta}`), 'Shift+Tab');
  const apres = await atteints(page, bouton(`Descendre ${m.alpha}`), 'Tab');
  expect([...avant, ...apres].filter((n) => n.startsWith('Déplacer'))).toEqual([]);
  expect(apres).toContain(`Monter ${m.beta}`);
}

test('E2E-797-r5 : Accueil, administrateur : Tab ne s’arrête jamais sur la poignée « Déplacer » ; ni « Monter » ni « Descendre » sur l’Accueil (D-316)', async ({
  page,
  request,
}) => {
  const m = await monde(request, '797');
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  const t = tableauAccueil(page);
  await expect(t.getByRole('link', { name: m.beta, exact: true })).toBeVisible();
  const poignee = t.getByRole('button', { name: `Déplacer ${m.beta}`, exact: true });
  await expect(poignee).toHaveCount(1);
  await expect(poignee).toHaveAttribute('draggable', 'true');
  // Révision D-316 : « Monter » et « Descendre » ne sont plus rendus sur l'Accueil (clavier : écran Projets, E2E-798-r2).
  await expect(t.getByRole('button', { name: /^(Monter|Descendre) / })).toHaveCount(0);
  const atteintsParTab = [
    ...(await atteints(
      page,
      t.getByRole('button', { name: `Replier ${m.beta}`, exact: true }),
      'Shift+Tab',
    )),
    ...(await atteints(
      page,
      t.getByRole('button', { name: `Replier ${m.alpha}`, exact: true }),
      'Tab',
    )),
  ];
  expect(atteintsParTab.filter((n) => n.startsWith('Déplacer'))).toEqual([]);
});

test('E2E-798-r2 : écran Projets, administrateur : Tab ne s’arrête jamais sur la poignée « Déplacer »', async ({
  page,
  request,
}) => {
  const m = await monde(request, '798');
  await loginAsAdmin(page);
  await page.goto('/projets');
  const t = tableauProjets(page);
  await expect(t.getByRole('link', { name: m.beta, exact: true })).toBeVisible();
  const poignee = t.getByRole('button', { name: `Déplacer ${m.beta}`, exact: true });
  await expect(poignee).toHaveCount(1);
  await expect(poignee).toHaveAttribute('draggable', 'true');
  await verifierTabulation(page, t, m);
});

test('E2E-799-r1 : écran Projets : « Monter » réussi : « Ordre enregistré. » en role="status", ordre changé en base (geste refait par l’écran Projets, D-316)', async ({
  page,
  request,
}) => {
  const m = await monde(request, '799');
  await loginAsAdmin(page);
  await page.goto('/projets');
  const t = tableauProjets(page);
  await expect(t.getByRole('link', { name: m.beta, exact: true })).toBeVisible();
  await expect(message(page)).toHaveCount(0);
  await t.getByRole('button', { name: `Monter ${m.beta}`, exact: true }).click();
  await expect(message(page)).toBeVisible();
  expect(await rangs(request)).toMatchObject({ [m.beta]: 1, [m.alpha]: 2 });
  // Le message disparaît au geste suivant (ici un refus du serveur n'en laisse aucun, voir E2E-801) : un nouveau geste
  // réussi le réaffiche, une seule occurrence.
  await t.getByRole('button', { name: `Descendre ${m.beta}`, exact: true }).click();
  await expect(message(page)).toHaveCount(1);
  expect(await rangs(request)).toMatchObject({ [m.alpha]: 1, [m.beta]: 2 });
});

test('E2E-800 : écran Projets : glisser un projet réussi : « Ordre enregistré. » en role="status", ordre changé en base', async ({
  page,
  request,
}) => {
  const m = await monde(request, '800');
  await loginAsAdmin(page);
  await page.goto('/projets');
  const t = tableauProjets(page);
  await expect(t.getByRole('link', { name: m.alpha, exact: true })).toBeVisible();
  await expect(message(page)).toHaveCount(0);
  await t
    .getByRole('button', { name: `Déplacer ${m.beta}`, exact: true })
    .dragTo(ligneProjets(page, m.alpha).locator('[data-ordre-cible]'));
  await expect(message(page)).toBeVisible();
  expect(await rangs(request)).toMatchObject({ [m.beta]: 1, [m.alpha]: 2 });
  await t.getByRole('button', { name: `Descendre ${m.beta}`, exact: true }).click();
  await expect(message(page)).toHaveCount(1);
  expect(await rangs(request)).toMatchObject({ [m.alpha]: 1, [m.beta]: 2 });
});

test('E2E-803 : écran Projets : le message « Ordre enregistré. » disparaît au geste suivant (refusé : l’alerte seule)', async ({
  page,
  request,
}) => {
  const m = await monde(request, '803');
  await loginAsAdmin(page);
  await page.goto('/projets');
  const t = tableauProjets(page);
  await expect(t.getByRole('link', { name: m.alpha, exact: true })).toBeVisible();
  await t.getByRole('button', { name: `Descendre ${m.alpha}`, exact: true }).click();
  await expect(message(page)).toBeVisible();
  await page.route('**/api/projets/ordre', (route) =>
    route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({ erreur: 'Ordre invalide', code: 'fratrie_invalide' }),
    }),
  );
  await t.getByRole('button', { name: `Monter ${m.alpha}`, exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: /ordre des projets n’a pas été enregistré/ }),
  ).toBeVisible();
  await expect(message(page)).toHaveCount(0);
  expect(await rangs(request)).toMatchObject({ [m.beta]: 1, [m.alpha]: 2 });
});

for (const [ecran, adresse] of [
  ['Accueil', '/'],
  ['écran Projets', '/projets'],
] as const) {
  test(`E2E-801-r1 : ${ecran} : refus du PUT (422) : alerte seule, aucun « Ordre enregistré. », rangs inchangés`, async ({
    page,
    request,
  }) => {
    const m = await monde(request, ecran === 'Accueil' ? '801a' : '801p');
    await loginAsAdmin(page);
    await page.goto(adresse);
    const zone = ecran === 'Accueil' ? tableauAccueil(page) : tableauProjets(page);
    await expect(zone.getByRole('link', { name: m.alpha, exact: true })).toBeVisible();
    await page.route('**/api/projets/ordre', (route) =>
      route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({ erreur: 'Ordre invalide', code: 'fratrie_invalide' }),
      }),
    );
    // Révision D-316 : sur l'Accueil, plus de « Descendre » ; le geste est la poignée glissée sur le frère.
    if (ecran === 'Accueil') {
      await zone.getByRole('button', { name: `Déplacer ${m.alpha}`, exact: true }).dragTo(
        zone
          .getByRole('row')
          .filter({ has: page.getByRole('link', { name: m.beta, exact: true }) })
          .locator('[data-ordre-cible]'),
      );
    } else {
      await zone.getByRole('button', { name: `Descendre ${m.alpha}`, exact: true }).click();
    }
    await expect(
      page.getByRole('alert').filter({ hasText: /ordre des projets n’a pas été enregistré/ }),
    ).toBeVisible();
    await expect(message(page)).toHaveCount(0);
    expect(await rangs(request)).toMatchObject({ [m.alpha]: 1, [m.beta]: 2 });
  });
}

// Seuils de docs/ui.md « Confirmations : titre, croix et description (D-309) », recopiés.
const DESCRIPTION_60 = 'Cette action est définitive et ne pourra pas être annulée ici.'.slice(
  0,
  60,
);
const DESCRIPTION_120 =
  `${'Cette action est définitive et ne pourra pas être annulée. '.repeat(3)}`.slice(0, 120);

for (const [largeur, lieu] of [
  [1440, 'Nord Est'],
  [1024, 'Sud Ouest'],
] as const) {
  test(`E2E-802-r1 : confirmation de suppression d’une équipe à ${largeur} px : espace titre-croix, description, largeur (docs/ui.md D-309)`, async ({
    page,
    request,
  }) => {
    await preparer(request);
    const r = await request.post('/api/equipes', { data: { nom: `Maintenance Atelier ${lieu}` } });
    expect(r.ok(), await r.text()).toBeTruthy();
    await page.setViewportSize({ width: largeur, height: 900 });
    await loginAsAdmin(page);
    await page.goto('/utilisateurs?onglet=equipes');
    await page
      .getByRole('button', { name: `Supprimer Maintenance Atelier ${lieu}`, exact: true })
      .click();
    const d = page.getByRole('dialog', { name: `Supprimer Maintenance Atelier ${lieu} ?` });
    await expect(d).toBeVisible();
    const titre = d.getByRole('heading', { name: `Supprimer Maintenance Atelier ${lieu} ?` });
    const croix = d.getByRole('button', { name: 'Fermer', exact: true });
    const description = d.locator('p');

    // Titre de 40 caractères : bord droit du texte réel, puis espace jusqu'à la croix
    const droitTexte = await titre.evaluate((h) => {
      const rg = document.createRange();
      rg.selectNodeContents(h);
      return rg.getBoundingClientRect().right;
    });
    const boiteCroix = (await croix.boundingBox())!;
    expect(boiteCroix.x - droitTexte).toBeGreaterThanOrEqual(24);
    expect((await titre.boundingBox())!.height).toBeLessThanOrEqual(24);
    expect(boiteCroix.width).toBeCloseTo(24, 0);

    // Description : au moins 400 px ; 60 caractères sur 1 ligne, 120 sur 2 au plus
    expect((await description.boundingBox())!.width).toBeGreaterThanOrEqual(400);
    await description.evaluate((el, t) => (el.textContent = t), DESCRIPTION_60);
    expect((await description.boundingBox())!.height).toBeLessThanOrEqual(16);
    await description.evaluate((el, t) => (el.textContent = t), DESCRIPTION_120);
    expect((await description.boundingBox())!.height).toBeLessThanOrEqual(32);

    // Dialogue : 512 px, sans débordement horizontal
    expect((await d.boundingBox())!.width).toBeCloseTo(512, 0);
    expect(await d.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}

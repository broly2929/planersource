// Lot ordre-projets-2 (D-289 ; SPEC §5.10 points 7 à 10) : E2E-744 à E2E-748. Base « administrateur seul » avant et
// après chaque test, horloge du navigateur figée au 06/01/2027. Données préparées par l'API ; l'ordre se règle à l'écran.
// Contrat des écrans (phase verte) :
//   - Accueil et Projets : projets triés par `rang` dans chaque fratrie ;
//   - administrateur seul : sur la ligne de projet, une poignée « Déplacer <nom> » (glisser-déposer natif, cible = la
//     cellule `[data-ordre-cible]` d'un frère) et des boutons « Monter <nom> » / « Descendre <nom> » (désactivés aux
//     bornes des frères visibles) ;
//   - refus du PUT : message en `role="alert"` contenant « ordre des projets n’a pas été enregistré », ordre rétabli ;
//   - dialogues de création et de modification d'un projet : aucun champ « Priorité ».
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { sousProjet } from './lot3b-helpers.js';
import { dialogueCalcul, J06, notification, remettreAdminSeul } from './lot3c-helpers.js';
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

/** Noms des projets de `noms` dans l'ordre d'affichage des liens de la zone. */
async function ordreAffiche(zone: ReturnType<Page['locator']>, noms: string[]): Promise<string[]> {
  const textes = (await zone.getByRole('link').allTextContents()).map((t) => t.trim());
  return textes.filter((t) => noms.includes(t));
}

/** Deux projets racines (Alpha rang 1, Beta rang 2) dont les activités chargent la même ressource (2 j chacune). */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@ordre2.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@ordre2.test`, 'ressource', true);
  const projets = [
    await api.projet(`OA${s}`, `Alpha ${s}`, chef.id),
    await api.projet(`OB${s}`, `Beta ${s}`, chef.id),
  ];
  for (const p of projets) {
    await api.affectation(p.id, alice.id);
    const a = await api.activite(p.id, `Tâche ${p.id}`);
    await api.assignation(a.id, alice.id, 2);
  }
  return { api, chef, alice, projets, alpha: `Alpha ${s}`, beta: `Beta ${s}` };
}

async function rangs(request: APIRequestContext): Promise<Record<string, number>> {
  const r = await request.get('/api/projets');
  expect(r.ok()).toBeTruthy();
  const liste = (await r.json()) as { nom: string; rang: number }[];
  return Object.fromEntries(liste.map((p) => [p.nom, p.rang]));
}

async function lancerCalcul(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: 'Calculer', exact: true }).click();
  const dialogue = dialogueCalcul(page);
  await expect(dialogue.getByText('Chargement des projets…')).toBeHidden();
  await dialogue.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(notification(page, 'Planning calculé.')).toBeVisible();
}

const debutDe = (page: Page, nom: string) =>
  tableauProjets(page)
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: nom, exact: true }) });

test('E2E-744-r1 : parcours de l’administrateur : Monter, Descendre, glisser-déposer dans Projets, ordre lu dans l’Accueil, calcul (ORD-1, ORD-2)', async ({
  page,
  request,
}) => {
  const m = await monde(request, '744');
  const noms = [m.alpha, m.beta];
  await loginAsAdmin(page);
  await page.goto('/projets');
  const t = tableauProjets(page);
  await expect(t.getByRole('link', { name: m.alpha, exact: true })).toBeVisible();
  expect(await ordreAffiche(t, noms)).toEqual([m.alpha, m.beta]);
  await expect(t.getByRole('button', { name: `Monter ${m.alpha}`, exact: true })).toBeDisabled();
  await expect(t.getByRole('button', { name: `Descendre ${m.beta}`, exact: true })).toBeDisabled();

  // Clavier : Descendre Alpha → Beta puis Alpha.
  await t.getByRole('button', { name: `Descendre ${m.alpha}`, exact: true }).click();
  await expect.poll(() => ordreAffiche(t, noms)).toEqual([m.beta, m.alpha]);
  await expect(t.getByRole('button', { name: `Monter ${m.beta}`, exact: true })).toBeDisabled();
  expect(await rangs(request)).toMatchObject({ [m.beta]: 1, [m.alpha]: 2 });

  // Même ordre dans l'Accueil, puis calcul : Beta passe en premier (ORD-2).
  await page.goto('/');
  await expect(tableauAccueil(page).getByRole('link', { name: m.beta, exact: true })).toBeVisible();
  expect(await ordreAffiche(tableauAccueil(page), noms)).toEqual([m.beta, m.alpha]);
  await lancerCalcul(page);
  await page.goto('/projets');
  await expect(debutDe(page, m.beta)).toContainText('2027/01/06');
  await expect(debutDe(page, m.alpha)).toContainText('2027/01/08');

  // Glisser-déposer : Alpha glissé sur Beta (vient d'en dessous : avant) → Alpha puis Beta (ORD-1).
  await t
    .getByRole('button', { name: `Déplacer ${m.alpha}`, exact: true })
    .dragTo(debutDe(page, m.beta).locator('[data-ordre-cible]'));
  await expect.poll(() => ordreAffiche(t, noms)).toEqual([m.alpha, m.beta]);
  expect(await rangs(request)).toMatchObject({ [m.alpha]: 1, [m.beta]: 2 });
  await page.goto('/');
  await expect(
    tableauAccueil(page).getByRole('link', { name: m.alpha, exact: true }),
  ).toBeVisible();
  expect(await ordreAffiche(tableauAccueil(page), noms)).toEqual([m.alpha, m.beta]);
  await lancerCalcul(page);
  await page.goto('/projets');
  await expect(debutDe(page, m.alpha)).toContainText('2027/01/06');
  await expect(debutDe(page, m.beta)).toContainText('2027/01/08');

  // Révision D-316 : plus de « Monter » sur l'Accueil ; le geste est refait par l'écran Projets, l'ordre est lu dans l'Accueil.
  await page.goto('/projets');
  await expect(t.getByRole('link', { name: m.beta, exact: true })).toBeVisible();
  await t.getByRole('button', { name: `Monter ${m.beta}`, exact: true }).click();
  await expect.poll(() => ordreAffiche(t, noms)).toEqual([m.beta, m.alpha]);
  await page.goto('/');
  await expect(tableauAccueil(page).getByRole('link', { name: m.beta, exact: true })).toBeVisible();
  expect(await ordreAffiche(tableauAccueil(page), noms)).toEqual([m.beta, m.alpha]);
  expect(await rangs(request)).toMatchObject({ [m.beta]: 1, [m.alpha]: 2 });
});

test('E2E-745 : chef de projet : ni poignée ni bouton, même ordre affiché que l’administrateur', async ({
  browser,
  request,
}) => {
  const m = await monde(request, '745');
  const noms = [m.alpha, m.beta];
  const r = await request.put('/api/projets/ordre', {
    data: { parent_id: null, ids: [m.projets[1]!.id, m.projets[0]!.id] },
  });
  expect(r.status(), await r.text()).toBe(200);
  const contexte = await browser.newContext();
  const chef = await contexte.newPage();
  await chef.clock.setFixedTime(J06);
  await connecterAvec(chef, 'chef-745@ordre2.test');
  await chef.goto('/projets');
  await expect(
    tableauProjets(chef).getByRole('link', { name: m.alpha, exact: true }),
  ).toBeVisible();
  expect(await ordreAffiche(tableauProjets(chef), noms)).toEqual([m.beta, m.alpha]);
  for (const nom of [/^Monter /, /^Descendre /, /^Déplacer /]) {
    await expect(chef.getByRole('button', { name: nom })).toHaveCount(0);
  }
  await expect(chef.locator('[data-ordre-cible]')).toHaveCount(0);
  await chef.goto('/');
  await expect(
    tableauAccueil(chef).getByRole('link', { name: m.alpha, exact: true }),
  ).toBeVisible();
  expect(await ordreAffiche(tableauAccueil(chef), noms)).toEqual([m.beta, m.alpha]);
  for (const nom of [/^Monter /, /^Descendre /, /^Déplacer /]) {
    await expect(chef.getByRole('button', { name: nom })).toHaveCount(0);
  }
  await contexte.close();
});

test('E2E-746-r1 : dialogues de projet sans « Priorité » ; création et modification par l’écran, priorité inchangée en base', async ({
  page,
  request,
}) => {
  const m = await monde(request, '746');
  const maj = await request.patch(`/api/projets/${m.projets[0]!.id}`, { data: { priorite: 300 } });
  expect(maj.status(), await maj.text()).toBe(200);
  await loginAsAdmin(page);
  await page.goto('/projets');
  const t = tableauProjets(page);

  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const creation = page.getByRole('dialog');
  await expect(creation.getByLabel('Code', { exact: true })).toBeVisible();
  await expect(creation.getByLabel(/Priorité/)).toHaveCount(0);
  await creation.getByLabel('Code', { exact: true }).fill('OC746');
  await creation.getByLabel('Nom').fill('Gamma 746');
  await creation.getByRole('button', { name: 'Créer' }).click();
  await expect(t.getByRole('link', { name: 'Gamma 746', exact: true })).toBeVisible();

  await t.getByRole('button', { name: `Modifier ${m.alpha}`, exact: true }).click();
  const modif = page.getByRole('dialog');
  await expect(modif.getByLabel('Code', { exact: true })).toBeVisible();
  await expect(modif.getByLabel(/Priorité/)).toHaveCount(0);
  await modif.getByLabel('Nom').fill('Alpha 746 bis');
  await modif.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(t.getByRole('link', { name: 'Alpha 746 bis', exact: true })).toBeVisible();

  const lu = await request.get('/api/projets');
  const liste = (await lu.json()) as { nom: string; priorite: number }[];
  expect(liste.find((p) => p.nom === 'Alpha 746 bis')!.priorite).toBe(300);
  expect(liste.find((p) => p.nom === 'Gamma 746')!.priorite).toBe(500);
});

test('E2E-747 : refus du PUT (422) : message en alerte, ordre précédent rétabli, rangs inchangés en base', async ({
  page,
  request,
}) => {
  const m = await monde(request, '747');
  const noms = [m.alpha, m.beta];
  await loginAsAdmin(page);
  await page.goto('/projets');
  const t = tableauProjets(page);
  await expect(t.getByRole('link', { name: m.alpha, exact: true })).toBeVisible();
  await page.route('**/api/projets/ordre', (route) =>
    route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({ erreur: 'Ordre invalide', code: 'fratrie_invalide' }),
    }),
  );
  await t.getByRole('button', { name: `Descendre ${m.alpha}`, exact: true }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: /ordre des projets n’a pas été enregistré/ }),
  ).toBeVisible();
  expect(await ordreAffiche(t, noms)).toEqual([m.alpha, m.beta]);
  expect(await rangs(request)).toMatchObject({ [m.alpha]: 1, [m.beta]: 2 });
});

test('E2E-748-r2 : sous-projets : le glisser passe devant le frère visible (clos masqué à l’Accueil), Gantt du projet en ordre de rang', async ({
  page,
  request,
}) => {
  const m = await monde(request, '748');
  const parent = m.projets[0]!.id;
  const s1 = await sousProjet(request, parent, 'S1748', 'Sous 1 748', m.chef.id);
  const s3 = await sousProjet(request, parent, 'S3748', 'Sous 3 748', m.chef.id);
  const s2 = await sousProjet(request, parent, 'S2748', 'Sous 2 748', m.chef.id);
  const clos = await request.patch(`/api/projets/${s3.id}`, { data: { clos: true } });
  expect(clos.status(), await clos.text()).toBe(200);
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  const t = tableauAccueil(page);
  const noms = ['Sous 1 748', 'Sous 2 748', 'Sous 3 748'];
  await expect(t.getByRole('link', { name: 'Sous 2 748', exact: true })).toBeVisible();
  expect(await ordreAffiche(t, noms)).toEqual(['Sous 1 748', 'Sous 2 748']);
  // Révision D-316 : ni « Monter » ni « Descendre » sur l'Accueil ; la poignée glissée sur le frère visible passe devant lui.
  await expect(t.getByRole('button', { name: /^(Monter|Descendre) / })).toHaveCount(0);
  await t.getByRole('button', { name: 'Déplacer Sous 2 748', exact: true }).dragTo(
    t
      .getByRole('row')
      .filter({ has: page.getByRole('link', { name: 'Sous 1 748', exact: true }) })
      .locator('[data-ordre-cible]'),
  );
  await expect.poll(() => ordreAffiche(t, noms)).toEqual(['Sous 2 748', 'Sous 1 748']);
  const r = await rangs(request);
  expect(r['Sous 2 748']).toBeLessThan(r['Sous 1 748']!);
  expect(r['Sous 3 748']).toBeGreaterThan(r['Sous 2 748']!);
  expect([s1.id, s2.id, s3.id]).toHaveLength(3);

  await page.goto(`/projets/${parent}?onglet=gantt`);
  const gantt = page.getByRole('region', { name: /Tableau du Gantt/ });
  await expect(gantt.getByText('Sous 2 748').first()).toBeVisible();
  const textes = await gantt.getByRole('row').allTextContents();
  const pos = (n: string) => textes.findIndex((x) => x.includes(n));
  expect(pos('Sous 2 748')).toBeGreaterThan(-1);
  expect(pos('Sous 2 748')).toBeLessThan(pos('Sous 1 748'));
});

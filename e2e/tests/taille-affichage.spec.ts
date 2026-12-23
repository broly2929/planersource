// Lot taille-affichage (D-306) : E2E-779 à E2E-783. Valeurs recopiées de D-306 et de docs/ui.md,
// « Taille d'affichage (D-306) » : texte 11, 12 et 16 px ; ligne 26 px, en-tête 52 px ; barre 13 px (y 6 à 19),
// barre fine 5 px (y 10 à 15), demi-jalon 6 (centre y 12,5) ; repère 6 × 6 (y 0 à 6), zone de clic 12 × 6.
// Base « administrateur seul » avant et après chaque test, horloge du navigateur figée au 06/01/2027.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec } from './lot1-helpers.js';
import { colonnesCompletes } from './colonnes-completes.js';
import { activite, poserSaisies } from './lot2e-helpers.js';
import { activiteAvec, calculer, jalonAvec, lier, monde3b, sousProjet } from './lot3b-helpers.js';
import { cheminCapture } from './captures.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';

const J06 = '2027-01-06T10:00:00';
const LIGNE = 26;
const NOM_LONG = 'Activité au nom très long pour vérifier la troncature du nom'; // 60 caractères
const NOM_N4 = 'Sous-sous-sous-activités de niveau quatre au nom de soixante'; // 60 caractères, WBS niveau 4
const TOLERANCE = 0.5;

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

const boite = async (l: Locator) => {
  const b = await l.boundingBox();
  if (!b) throw new Error('élément sans boîte');
  return b;
};

/** Un projet : « Tâche A » (Alice, 2 j), un parent « Lot » avec « Tâche enfant », un jalon. Calculé. */
async function monde(request: APIRequestContext, suffixe: string) {
  const m = await monde3b(request, suffixe, ['Alice', 'Bob']);
  const p = m.projet.id;
  const a = await activiteAvec(request, p, 'Tâche A');
  await m.api.assignation(a.id, m.gens.Alice!.id, 2);
  const lot = await activiteAvec(request, p, 'Lot');
  const enfant = await activiteAvec(request, p, 'Tâche enfant', { parent_id: lot.id });
  await m.api.assignation(enfant.id, m.gens.Bob!.id, 2);
  const b = await activiteAvec(request, p, 'Tâche B', {
    mode: 'START',
    debut_valide: '2027-01-11',
  });
  await m.api.assignation(b.id, m.gens.Bob!.id, 3);
  const jalon = await jalonAvec(request, p, 'Jalon J', { date_validee: '2027-01-15' });
  await calculer(request, [p]);
  return { ...m, a, lot, enfant, b, jalon };
}

type Vue = 'projet' | 'accueil' | 'ressource';
const REGION: Record<Vue, string> = {
  projet: 'Tableau du Gantt',
  accueil: 'Tableau du Gantt global',
  ressource: 'Tableau du planning de la ressource',
};

async function ouvrir(
  page: Page,
  m: Awaited<ReturnType<typeof monde>>,
  v: Vue,
  largeur = 1440,
  connecter = true,
) {
  await page.setViewportSize({ width: largeur, height: 900 });
  if (connecter) await connecterAvec(page, m.emailChef);
  await page.goto(
    v === 'projet'
      ? `/projets/${m.projet.id}?onglet=gantt&zoom=jour`
      : v === 'accueil'
        ? '/?zoom=jour'
        : `/?ressource=${m.gens.Alice!.id}&zoom=jour`,
  );
  await page.locator('svg[data-zoom]').waitFor();
  if (v === 'accueil') {
    await deplierTout(page); // D-502
  }
  const tableau = page.getByRole('region', { name: REGION[v], exact: true });
  await expect(tableau.locator('tbody tr').first()).toBeVisible();
  if (v !== 'ressource') await expect(tableau.getByText('Tâche B', { exact: true })).toBeVisible();
  return tableau;
}

test('E2E-779 : tailles de texte calculées dans la page : corps 12 px, titre 16 px, petit texte 11 px', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E779');
  await ouvrir(page, m, 'projet');
  const tailles = await page.evaluate(() => {
    const px = (e: Element | null) => (e ? getComputedStyle(e).fontSize : null);
    return {
      corps: px(document.body),
      titre: px(document.querySelector('h1')),
      petit: px(document.querySelector('.text-petit')),
    };
  });
  expect(tailles).toEqual({ corps: '12px', titre: '16px', petit: '11px' });
});

for (const v of ['projet', 'accueil', 'ressource'] as const) {
  // Révision D-343 (tag `tests-taille-affichage-r11`) : lignes d'activité seulement, sans les lignes grises du chemin.
  test(`E2E-780-r3 (${v}) : lignes du tableau de 26 px, en-tête de 52 px, barre alignée sur la ligne`, async ({
    page,
    request,
  }) => {
    const m = await monde(request, `E780${v.slice(0, 3)}`);
    const tableau = await ouvrir(page, m, v);
    const lignes = tableau.locator('tbody tr:not([data-chemin])');
    const n = await lignes.count();
    expect(n).toBeGreaterThan(0);
    for (let i = 0; i < n; i++) {
      expect((await boite(lignes.nth(i))).height, `ligne ${i}`).toBe(LIGNE);
    }
    expect((await boite(tableau.locator('thead'))).height).toBe(2 * LIGNE);
    // Planning d'Alice : une seule tâche, « Tâche A » ; sinon « Tâche B ».
    const [ligne, barre] =
      v === 'ressource'
        ? [lignes.first(), page.locator(`svg [data-element-id="${m.a.id}"]`)]
        : [
            tableau.getByRole('row').filter({ has: page.getByText('Tâche B', { exact: true }) }),
            page.locator(`svg [data-element-id="${m.b.id}"]`),
          ];
    const l = await boite(ligne);
    const b = await boite(barre);
    // Hauteur de l'attribut : la boîte mesurée compte le trait de 1 px de la barre.
    expect(Number(await barre.getAttribute('height'))).toBe(13);
    expect(Math.abs(l.y + l.height / 2 - (b.y + b.height / 2))).toBeLessThanOrEqual(1);
  });
}

test('E2E-781 : géométrie du SVG : barre 13 px à y 6, barre fine 5 px à y 10, jalon de demi-diagonale 6', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E781');
  await ouvrir(page, m, 'projet');
  const modulo = (v: number) => ((v % LIGNE) + LIGNE) % LIGNE;
  const barre = page.locator(`svg rect[data-element-id="${m.b.id}"]`);
  expect(modulo(Number(await barre.getAttribute('y')))).toBe(6);
  expect(Number(await barre.getAttribute('height'))).toBe(13);
  const parent = page.locator(`svg rect[data-element-id="${m.lot.id}"][data-type="parent"]`);
  expect(modulo(Number(await parent.getAttribute('y')))).toBe(10);
  expect(Number(await parent.getAttribute('height'))).toBe(5);
  const jalon = page.locator(`svg polygon[data-element-id="${m.jalon.id}"]`);
  const points = (await jalon.getAttribute('points'))!
    .split(' ')
    .map((p) => p.split(',').map(Number) as [number, number]);
  expect(points.map(([, y]) => modulo(y))).toEqual([6.5, 12.5, 18.5, 12.5]);
  expect(points[1]![0] - points[0]![0]).toBe(6);
});

test('E2E-782 : repère entre projets : triangle de 6 × 6 px au-dessus de la barre, zone de clic de 12 × 6 px', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E782');
  const api = m.api;
  const chefQ = await api.utilisateur('Chef Q E782', 'chef-q-e782@example.test', 'chef_de_projet');
  const q = await api.projet('TAF-Q', 'Projet aval E782', chefQ.id);
  await api.affectation(q.id, m.gens.Alice!.id);
  const c = await activiteAvec(request, q.id, 'Réalisation aval');
  await api.assignation(c.id, m.gens.Alice!.id, 2);
  const lien = await lier(request, q.id, m.a.id, c.id, 'FD');
  await calculer(request, [m.projet.id, q.id]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await connecterAvec(page, m.emailChef);
  await page.goto(`/projets/${q.id}?onglet=gantt&zoom=jour`);
  await page.locator('svg[data-zoom]').waitFor();
  const repere = page.locator(`[data-repere-lien="${lien.id}"]`);
  await expect(repere).toHaveCount(1);
  const dims = await repere.evaluate((g) => {
    const p = g.querySelector('polygon')!.getBBox();
    const r = g.querySelector('rect')!.getBBox();
    return { p: [p.width, p.height, p.y], r: [r.width, r.height, r.y] };
  });
  expect(dims.p.slice(0, 2)).toEqual([6, 6]);
  expect(dims.p[2]! + 6).toBeLessThanOrEqual(6); // bande y 0 à 6 : ne recouvre pas la barre (y 6)
  expect(dims.r.slice(0, 2)).toEqual([12, 6]);
});

for (const largeur of [1440, 1024]) {
  test(`E2E-783-r1 (${largeur} px) : critères (a) à (d) de SPEC §6 3b point 15`, async ({
    page,
    request,
  }) => {
    const m = await monde3b(request, `E783${largeur}`, ['Alice', 'Bob', 'Carole', 'Eve']);
    const p = m.projet.id;
    const g = m.gens;
    const retard = await activiteAvec(request, p, 'Retard FDUR', {
      mode: 'FDUR',
      duree_validee: 2,
    });
    await m.api.assignation(retard.id, g.Alice!.id, 3);
    const surcharge = await activiteAvec(request, p, 'Surcharge DDUR', {
      mode: 'DDUR',
      duree_validee: 2,
    });
    await m.api.assignation(surcharge.id, g.Bob!.id, 3);
    const occupe = await activite(request, p, 'Occupe Eve', 'MAN');
    const assign = await m.api.assignation(occupe.id, g.Eve!.id, 1);
    await poserSaisies(request, occupe.id, '2027-01', [
      { assignation_id: assign.id, jour: '2027-01-06', demi_journee: 'matin' },
      { assignation_id: assign.id, jour: '2027-01-06', demi_journee: 'apres_midi' },
    ]);
    const debut = await activiteAvec(request, p, 'Début STARR', {
      mode: 'STARR',
      debut_valide: '2027-01-06',
    });
    await m.api.assignation(debut.id, g.Eve!.id, 2);
    const simple = await activiteAvec(request, p, 'Simple');
    await m.api.assignation(simple.id, g.Carole!.id, 1);
    const long = await activiteAvec(request, p, NOM_LONG);
    await m.api.assignation(long.id, g.Carole!.id, 1);
    const n1 = await activiteAvec(request, p, 'Niveau 1');
    const n2 = await activiteAvec(request, p, 'Niveau 2', { parent_id: n1.id });
    const n3 = await activiteAvec(request, p, 'Niveau 3', { parent_id: n2.id });
    const n4 = await activiteAvec(request, p, NOM_N4, { parent_id: n3.id });
    await m.api.assignation(n4.id, g.Carole!.id, 1);
    await calculer(request, [p]);

    await colonnesCompletes(page);
    await connecterAvec(page, m.emailChef);
    await page.setViewportSize({ width: largeur, height: 800 });
    await page.goto(`/projets/${p}?onglet=gantt&zoom=semaine`);
    await page.locator('svg[data-zoom]').waitFor();
    await deplierTout(page); // D-504 : replié à l’ouverture
    const tableau = page.getByRole('table', { name: 'Éléments du projet' });
    const z = await boite(tableau.locator('xpath=ancestor::div[@tabindex][1]'));
    const dedans = (b: { x: number; width: number }, quoi: string) => {
      expect(b.x, `${quoi}, bord gauche`).toBeGreaterThanOrEqual(z.x - TOLERANCE);
      expect(b.x + b.width, `${quoi}, bord droit`).toBeLessThanOrEqual(z.x + z.width + TOLERANCE);
    };
    // (a) badges de Drapeaux entièrement visibles
    for (const libelle of ['Retard', 'Surcharge', 'Début non respecté']) {
      const badge = tableau.getByText(libelle, { exact: true });
      await expect(badge).toHaveCount(1);
      dedans(await boite(badge), `badge ${libelle}`);
    }
    // (b) WBS et Nom visibles, non recouverts par Drapeaux
    const lignes = tableau.locator('tbody tr');
    const n = await lignes.count();
    expect(n).toBe(10);
    const drapeaux = await boite(tableau.getByRole('columnheader', { name: 'Drapeaux' }));
    for (let i = 0; i < n; i++) {
      for (const col of [0, 1]) {
        const c = await boite(lignes.nth(i).locator('td').nth(col));
        dedans(c, `colonne ${col}, ligne ${i}`);
        expect(c.x + c.width, `colonne ${col}, ligne ${i}, recouverte`).toBeLessThanOrEqual(
          drapeaux.x + TOLERANCE,
        );
      }
    }
    await expect(tableau.getByText(NOM_LONG)).toBeVisible();
    await expect(tableau.getByText(NOM_N4)).toBeVisible();
    // (c) pas de défilement horizontal de la page
    const mesure = await page.evaluate(() => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(mesure.scroll).toBeLessThanOrEqual(mesure.client);
    // (d) une ligne à badge a la hauteur d'une ligne sans badge, 26 px
    const ligne = (nom: string) =>
      tableau.getByRole('row').filter({ has: page.getByRole('cell', { name: nom, exact: true }) });
    const reference = (await boite(ligne('Simple'))).height;
    expect(reference).toBe(LIGNE);
    for (const nom of ['Retard FDUR', 'Surcharge DDUR', 'Début STARR']) {
      expect((await boite(ligne(nom))).height, nom).toBe(reference);
    }
  });
}

test('E2E-784-r1 : captures des trois vues Gantt à 1440 et 1024 px (sans assertion fonctionnelle)', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E784');
  let premiere = true;
  for (const largeur of [1440, 1024]) {
    for (const v of ['projet', 'accueil', 'ressource'] as const) {
      await ouvrir(page, m, v, largeur, premiere);
      premiere = false;
      await page.screenshot({ path: cheminCapture(`taille-affichage-${v}-${largeur}.png`) });
    }
  }
});

test('E2E-785-r2 : lignes de 26 px avec boutons : crayon du sous-projet (Gantt), poignée de l’administrateur (Accueil)', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E785');
  await sousProjet(request, m.projet.id, 'E785-SP', 'Sous-projet E785', m.chef.id);
  await m.api.projet('E785-2', 'Second projet E785', m.chef.id);
  await calculer(request, [m.projet.id]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await connecterAvec(page, m.emailChef);
  await page.goto(`/projets/${m.projet.id}?onglet=gantt&zoom=jour`);
  await page.locator('svg[data-zoom]').waitFor();
  const gantt = page.getByRole('region', { name: 'Tableau du Gantt', exact: true });
  await expect(
    gantt.getByRole('button', { name: 'Modifier le projet Sous-projet E785' }),
  ).toBeVisible();
  const lignes = gantt.locator('tbody tr');
  for (let i = 0; i < (await lignes.count()); i++) {
    expect((await boite(lignes.nth(i))).height, `Gantt, ligne ${i}`).toBe(LIGNE);
  }
  await page.context().clearCookies();
  await loginAsAdmin(page);
  await page.goto('/?zoom=jour');
  await page.locator('svg[data-zoom]').waitFor();
  const accueil = page.getByRole('region', { name: 'Tableau du Gantt global', exact: true });
  await expect(accueil.getByRole('button', { name: /^Déplacer / }).first()).toBeVisible();
  // D-334 : les lignes ne sont mesurées qu'une fois le contenu des projets chargé (les lignes « Chargement du
  // contenu… » sont remplacées à l'arrivée du GET : « élément sans boîte », prouvé en retenant ce GET).
  await expect(accueil.getByText('Chargement du contenu…')).toHaveCount(0);
  // Révision D-316 : plus de flèches « Monter » ni « Descendre » sur l'Accueil, la poignée reste.
  await expect(accueil.getByRole('button', { name: /^(Monter|Descendre) / })).toHaveCount(0);
  const rangs = accueil.locator('tbody tr');
  for (let i = 0; i < (await rangs.count()); i++) {
    expect((await boite(rangs.nth(i))).height, `Accueil, ligne ${i}`).toBe(LIGNE);
  }
});

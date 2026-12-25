// Lot accueil-client (D-370, SPEC §6 « Accueil : Gantt global » point 12, D-369) : E2E-954 à E2E-959.
// Base « administrateur seul » avant et après chaque test. Valeurs recopiées de la SPEC et de E2E-363-r1 :
// jalon fixe au 08/01/2027 ; client 06/01 : écart +2 j, engagement dépassé ; client 11/01 : écart −3 j.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { colonnesCompletes } from './colonnes-completes.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { calculer, jalonAvec, monde3b } from './lot3b-helpers.js';
import { chefLecteur, remettreAdminSeul6b } from './lot6b-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';

const FLAG = 'rgb(172, 16, 54)'; // #AC1036 (D-388, avant #BE123C)
const LEADER = 'leader_metier' as unknown as Role;

test.beforeEach(remettreAdminSeul6b);
test.afterEach(remettreAdminSeul6b);

const barre = (page: Page, id: number) => page.locator(`svg [data-element-id="${id}"]`);
const losange = (page: Page, id: number) => page.locator(`svg [data-date-client="${id}"]`);
const ecart = (page: Page, id: number) => page.locator(`svg [data-ecart-client="${id}"]`);
const ligne = (page: Page, nom: string): Locator => page.getByRole('row').filter({ hasText: nom });
const badgeClient = (page: Page, nom: string) =>
  ligne(page, nom).getByText('Client', { exact: true });

async function ouvrirAccueil(page: Page, largeur = 1440, zoom = 'semaine') {
  await page.setViewportSize({ width: largeur, height: 800 });
  await page.goto(`/?zoom=${zoom}`);
  await page.locator('svg[data-zoom]').waitFor();
  await deplierTout(page);
}

async function jalons(request: Parameters<typeof monde3b>[0], suffixe: string) {
  const m = await monde3b(request, suffixe, []);
  const tenu = await jalonAvec(request, m.projet.id, `Tenu ${suffixe}`, {
    type: 'fixe',
    date_validee: '2027-01-08',
    date_client: '2027-01-11',
  });
  const depasse = await jalonAvec(request, m.projet.id, `Dépassé ${suffixe}`, {
    type: 'fixe',
    date_validee: '2027-01-08',
    date_client: '2027-01-06',
  });
  await calculer(request, [m.projet.id]);
  return { m, tenu, depasse };
}

test('E2E-954-r1 : Accueil, jalon à date client postérieure (engagement tenu) : losange neutre à droite du jalon, écart « −3 j », sans badge « Client »', async ({
  page,
  request,
}) => {
  await colonnesCompletes(page);
  const { tenu } = await jalons(request, 'E2E954');
  await loginAsAdmin(page);
  await ouvrirAccueil(page);
  const l = losange(page, tenu.id);
  await expect(l).toHaveCount(1);
  await expect(l).toHaveAttribute('aria-hidden', 'true');
  await expect(l).toHaveCSS('pointer-events', 'none');
  expect(await l.evaluate((e) => getComputedStyle(e).stroke)).not.toBe(FLAG);
  const bl = (await l.boundingBox())!;
  const bj = (await barre(page, tenu.id).boundingBox())!;
  expect(bl.x + bl.width / 2).toBeGreaterThan(bj.x + bj.width / 2);
  expect(Math.abs(bl.y - bj.y)).toBeLessThan(1);
  await expect(ecart(page, tenu.id)).toHaveText('−3 j');
  await expect(ecart(page, tenu.id)).toHaveAttribute('aria-hidden', 'true');
  await expect(badgeClient(page, 'Tenu E2E954')).toHaveCount(0);
});

test('E2E-955-r2 : Accueil, jalon à date client antérieure (engagement dépassé) : losange flag à gauche du jalon, écart « +2 j », badge « Client »', async ({
  page,
  request,
}) => {
  await colonnesCompletes(page);
  const { depasse } = await jalons(request, 'E2E955');
  await loginAsAdmin(page);
  await ouvrirAccueil(page);
  const l = losange(page, depasse.id);
  await expect(l).toHaveCount(1);
  expect(await l.evaluate((e) => getComputedStyle(e).stroke)).toBe(FLAG);
  const bl = (await l.boundingBox())!;
  const bj = (await barre(page, depasse.id).boundingBox())!;
  expect(bl.x + bl.width / 2).toBeLessThan(bj.x + bj.width / 2);
  await expect(ecart(page, depasse.id)).toHaveText('+2 j');
  const badge = badgeClient(page, 'Dépassé E2E955');
  await expect(badge).toHaveCount(1);
  await expect(badge).toHaveAttribute('title', 'Engagement client dépassé');
});

test('E2E-956-r2 : Accueil, la plage inclut la date client lointaine (2027/03/08) : losange dans le SVG, SVG plus large qu’avec la même donnée sans date client', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E956', []);
  const j = await jalonAvec(request, m.projet.id, 'Lointain 956', {
    type: 'fixe',
    date_validee: '2027-01-08',
  });
  await calculer(request, [m.projet.id]);
  await loginAsAdmin(page);
  await ouvrirAccueil(page, 1440, 'jour');
  const svg = page.locator('svg[data-zoom]');
  const largeur = async () => Number(await svg.getAttribute('width'));
  await expect(barre(page, j.id)).toHaveCount(1); // contenu déplié chargé
  const avant = await largeur();
  await expect(losange(page, j.id)).toHaveCount(0);
  const res = await page.request.patch(`/api/jalons/${j.id}`, {
    data: { date_client: '2027-03-08' },
  });
  expect(res.ok(), `PATCH jalon : ${res.status()}`).toBeTruthy();
  await ouvrirAccueil(page, 1440, 'jour');
  // Le contenu du SVG est plus large que la zone visible : la plage s'est étendue à la date client.
  await expect(losange(page, j.id)).toHaveCount(1);
  const apres = await largeur();
  expect(apres).toBeGreaterThan(avant);
  const xMax = await losange(page, j.id).evaluate((e) =>
    Math.max(...(e.getAttribute('points') ?? '').split(' ').map((p) => Number(p.split(',')[0]))),
  );
  expect(xMax).toBeLessThanOrEqual(apres);
  await expect(ecart(page, j.id)).toHaveText('−59 j');
});

test('E2E-957-r1 : Accueil, nom accessible des jalons avec date client et écart ; la ligne du projet n’a ni marqueur ni badge', async ({
  page,
  request,
}) => {
  const { m, tenu, depasse } = await jalons(request, 'E2E957');
  await loginAsAdmin(page);
  await ouvrirAccueil(page, 1440, 'jour');
  await expect(barre(page, tenu.id)).toHaveAttribute(
    'aria-label',
    'Tenu E2E957, le 2027/01/08, date client 2027/01/11, écart −3 j',
  );
  await expect(barre(page, depasse.id)).toHaveAttribute(
    'aria-label',
    'Dépassé E2E957, le 2027/01/08, date client 2027/01/06, écart +2 j, engagement client dépassé',
  );
  await expect(page.locator('svg [data-date-client]')).toHaveCount(2);
  await expect(page.locator('svg [data-ecart-client]')).toHaveCount(2);
  await expect(badgeClient(page, 'Projet E2E957')).toHaveCount(0);
  await expect(page.locator(`svg [data-projet-id="${m.projet.id}"]`)).toHaveAttribute(
    'aria-label',
    /^Projet E2E957, du \d{4}\/\d\d\/\d\d au \d{4}\/\d\d\/\d\d$/,
  );
});

test('E2E-958-r2 : Accueil, leader métier avec peut_ecrire : date client visible ; chef de projet sans peut_ecrire (lecture élargie) : rien, réponse sans les clés, base inchangée', async ({
  page,
  request,
}) => {
  await colonnesCompletes(page);
  const { m, depasse } = await jalons(request, 'E2E958');
  await m.api.utilisateur('Leader 958', 'leader-958@accueil-client.test', LEADER);
  const emailLecteur = await chefLecteur(request, m.projet.id, 'E958');
  const lireGantt = async () =>
    JSON.stringify(await (await page.request.get(`/api/projets/${m.projet.id}/gantt`)).json());
  await loginAsAdmin(page);
  const avant = await lireGantt();
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);

  await connecterAvec(page, 'leader-958@accueil-client.test');
  await ouvrirAccueil(page, 1440, 'jour');
  await expect(losange(page, depasse.id)).toHaveCount(1);
  await expect(ecart(page, depasse.id)).toHaveText('+2 j');
  await expect(badgeClient(page, 'Dépassé E2E958')).toHaveCount(1);
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);

  const corps: string[] = [];
  await page.route(new RegExp(`/api/projets/${m.projet.id}/gantt$`), async (route) => {
    if (route.request().method() !== 'GET') return route.fallback();
    const rep = await route.fetch();
    corps.push(await rep.text());
    await route.fulfill({ response: rep });
  });
  await connecterAvec(page, emailLecteur);
  await ouvrirAccueil(page, 1440, 'jour');
  await expect(page.getByRole('row').filter({ hasText: 'Dépassé E2E958' })).toBeVisible();
  await expect(page.locator('svg [data-date-client]')).toHaveCount(0);
  await expect(page.locator('svg [data-ecart-client]')).toHaveCount(0);
  await expect(badgeClient(page, 'Dépassé E2E958')).toHaveCount(0);
  await expect(barre(page, depasse.id)).toHaveAttribute(
    'aria-label',
    'Dépassé E2E958, le 2027/01/08',
  );
  expect(corps.length).toBeGreaterThan(0);
  for (const c of corps) {
    expect(c).not.toContain('date_client');
    expect(c).not.toContain('ecart_client');
    expect(c).not.toContain('engagement_depasse');
  }
  await page.unroute(new RegExp(`/api/projets/${m.projet.id}/gantt$`));
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL(/\/connexion/);
  // Rien n'a été écrit par la lecture : l'état relu par l'administrateur est celui d'avant.
  await loginAsAdmin(page);
  expect(await lireGantt()).toBe(avant);
});

test('E2E-959-r1 : parcours à l’écran (administrateur) : jalon créé et date client saisie dans le dialogue, puis l’Accueil montre le losange, l’écart et le badge', async ({
  page,
  request,
}) => {
  await colonnesCompletes(page);
  const m = await monde3b(request, 'E2E959', []);
  await loginAsAdmin(page);
  await page.goto(`/projets/${m.projet.id}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouveau jalon' }).click();
  await page.getByRole('dialog').getByLabel('Nom').fill('Jalon 959');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('button', { name: 'Jalon 959', exact: true }).click();
  const dialogue = page.getByRole('dialog', { name: 'Modifier le jalon' });
  await dialogue.getByLabel('Type').selectOption({ label: 'Fixe' });
  await dialogue.getByLabel('Date validée').fill('2027-01-08');
  await dialogue.getByLabel('Date client').fill('2027-01-06');
  await dialogue.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialogue).toHaveCount(0);

  await preparer(request);
  await calculer(request, [m.projet.id]);
  await page.getByRole('link', { name: 'Accueil', exact: true }).click();
  await page.locator('svg[data-zoom]').waitFor();
  await deplierTout(page);
  const res = await page.request.get(`/api/projets/${m.projet.id}/gantt`);
  const id = ((await res.json()) as { elements: { id: number; type: string }[] }).elements.find(
    (e) => e.type === 'jalon',
  )!.id;
  await expect(losange(page, id)).toHaveCount(1);
  await expect(ecart(page, id)).toHaveText('+2 j');
  await expect(badgeClient(page, 'Jalon 959')).toHaveAttribute(
    'title',
    'Engagement client dépassé',
  );
});

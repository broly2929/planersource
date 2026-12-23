// Lot selection-teinte (D-409 ; SPEC §8 « Paramètres (param, D-374) » points 6 et 7 ; BKL-D18 ; exigence D-389) :
// E2E-1011 à E2E-1013. Le thème est choisi à l'écran (rubrique « Couleurs ») ; l'effet est lu dans l'écran consommateur
// (planning et Gantt du projet) : styles calculés de la ligne déplacée, de la ligne survolée et d'un élément de menu
// surligné, rapportés au fond du cadre sur lequel ils sont posés. Seuils et valeurs recopiés de D-409 (2).
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin, ouvrirPreferences } from './helpers.js';
import { connecterAvec } from './lot1-helpers.js';
import { allerA, J06 } from './lot3c-helpers.js';
import { activiteAvec, calculer, monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const SEUIL_SELECTION = 1.22;
const SEUIL_SURVOL = 1.04;
const ENREGISTRE = 'Paramètres enregistrés.';

async function remettreParametres(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
  const p = await request.patch('/api/parametres', { data: { couleurs: null } });
  expect(p.ok(), `remise à zéro des couleurs : ${p.status()}`).toBeTruthy();
}

test.beforeEach(async ({ page, request }) => {
  await remettreParametres(request);
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(async ({ request }) => {
  await remettreParametres(request);
  await remettreAdminSeul6b();
});

async function monde(request: APIRequestContext, suffixe: string) {
  const m = await monde3b(request, suffixe, ['Alice', 'Bob']);
  const p = m.projet.id;
  const a = await activiteAvec(request, p, 'Tâche A');
  await m.api.assignation(a.id, m.gens.Alice!.id, 2);
  const lot = await activiteAvec(request, p, 'Lot');
  const enfant = await activiteAvec(request, p, 'Tâche enfant', { parent_id: lot.id });
  await m.api.assignation(enfant.id, m.gens.Bob!.id, 2);
  await calculer(request, [p]);
  return m;
}

/** Valeur calculée d'une propriété CSS de couleur, en rgb (canvas : normalise `color-mix`, etc.). */
async function css(cible: Locator, propriete: string): Promise<string> {
  return cible.evaluate((el, p) => {
    const brut = getComputedStyle(el).getPropertyValue(p);
    const c = document.createElement('canvas').getContext('2d')!;
    c.fillStyle = '#000';
    c.fillStyle = brut;
    c.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = c.getImageData(0, 0, 1, 1).data;
    return a === 255 ? `rgb(${r}, ${g}, ${b})` : `rgba(${r}, ${g}, ${b}, ${a})`;
  }, propriete);
}

/** Rapport de contraste WCAG 2.x entre deux couleurs `rgb(r, g, b)` (formule recopiée de la définition WCAG 2.x). */
function rapport(a: string, b: string): number {
  const lum = (rgb: string): number => {
    const [r, g, bl] = rgb.match(/\d+/g)!.map((v) => {
      const c = Number(v) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

async function choisirTheme(
  page: Page,
  nom: 'Bleu nuit' | 'Vert',
  emailChef: string,
): Promise<void> {
  await page.context().clearCookies();
  await loginAsAdmin(page);
  await allerA(page, 'Paramètres');
  await expect(page).toHaveURL(/\/parametres$/);
  const r = page.getByRole('form', { name: 'Couleurs' });
  await r.getByRole('button', { name: nom, exact: true }).click();
  await r.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(r.getByRole('status')).toHaveText(ENREGISTRE);
  await page.context().clearCookies();
  await connecterAvec(page, emailChef);
}

/**
 * Planning du projet : ligne « Lot » déplacée (Monter, ou Descendre au second appel : « Lot » est alors en tête), son
 * fond, celui du cadre, l'ombre de sa première cellule.
 */
async function ligneDeplacee(
  page: Page,
  projetId: number,
  sens: 'Monter' | 'Descendre' = 'Monter',
) {
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('button', { name: `${sens} Lot`, exact: true }).click();
  const ligne = page.locator('tr[data-deplacee]');
  await expect(ligne).toHaveCount(1);
  return {
    fond: await css(ligne, 'background-color'),
    cadre: await css(ligne.locator('xpath=ancestor::table/parent::div'), 'background-color'),
    ombre: await ligne
      .locator('td')
      .first()
      .evaluate((el) => getComputedStyle(el).boxShadow),
  };
}

/** Planning du projet : ligne « Tâche A » survolée, son fond et celui du cadre. */
async function ligneSurvolee(page: Page, projetId: number) {
  await page.goto(`/projets/${projetId}`);
  const ligne = page.locator('tbody tr').filter({ hasText: 'Tâche A' }).first();
  await ligne.locator('td').last().hover();
  return {
    fond: await css(ligne, 'background-color'),
    cadre: await css(ligne.locator('xpath=ancestor::table/parent::div'), 'background-color'),
  };
}

/** Gantt du projet : élément du menu « Colonnes » surligné, son fond et celui du menu. */
async function menuSurligne(page: Page, projetId: number) {
  await page.goto(`/projets/${projetId}?onglet=gantt&zoom=jour`);
  await page.locator('svg[data-zoom]').waitFor();
  await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
  const item = page.getByRole('menuitemcheckbox').first();
  await item.hover();
  await expect(item).toHaveAttribute('data-highlighted', '');
  return {
    fond: await css(item, 'background-color'),
    cadre: await css(page.getByRole('menu'), 'background-color'),
  };
}

test('E2E-1011 : « Bleu nuit » choisi à l’écran : ligne déplacée ≥ 1,22 sur son cadre avec liseré de 1 px ; ligne survolée ≥ 1,04 ; menu surligné ≥ 1,22', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E1011');
  await choisirTheme(page, 'Bleu nuit', m.emailChef);

  const d = await ligneDeplacee(page, m.projet.id);
  expect(rapport(d.fond, d.cadre), `${d.fond} sur ${d.cadre}`).toBeGreaterThanOrEqual(
    SEUIL_SELECTION,
  );
  expect(d.ombre).toContain('0px 1px 0px 0px inset');
  expect(d.ombre).not.toContain('2px');

  const s = await ligneSurvolee(page, m.projet.id);
  expect(rapport(s.fond, s.cadre), `${s.fond} sur ${s.cadre}`).toBeGreaterThanOrEqual(SEUIL_SURVOL);

  const menu = await menuSurligne(page, m.projet.id);
  expect(rapport(menu.fond, menu.cadre), `${menu.fond} sur ${menu.cadre}`).toBeGreaterThanOrEqual(
    SEUIL_SELECTION,
  );
});

test('E2E-1012 : « Vert » choisi à l’écran : ligne déplacée #E9F6EE avec bordure d’accent de 2 px ; ligne survolée ≥ 1,04', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E1012');
  await choisirTheme(page, 'Vert', m.emailChef);

  const d = await ligneDeplacee(page, m.projet.id);
  expect(d.fond).toBe('rgb(233, 246, 238)'); // #E9F6EE, D-409 (2)
  expect(d.ombre).toContain('rgb(21, 128, 61) 0px 2px 0px 0px inset');
  expect(d.ombre).toContain('rgb(21, 128, 61) 0px -2px 0px 0px inset');

  const s = await ligneSurvolee(page, m.projet.id);
  expect(rapport(s.fond, s.cadre), `${s.fond} sur ${s.cadre}`).toBeGreaterThanOrEqual(SEUIL_SURVOL);
});

test('E2E-1013-r1 : sans teinte puis en mode sombre : ligne déplacée, liseré et ligne survolée inchangés', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E1013');
  await connecterAvec(page, m.emailChef);

  const d = await ligneDeplacee(page, m.projet.id);
  expect(d.fond).toBe('rgb(219, 234, 254)'); // #DBEAFE
  expect(d.ombre).toContain('0px 1px 0px 0px inset');
  expect(d.ombre).not.toContain('2px');
  expect((await ligneSurvolee(page, m.projet.id)).fond).toBe('rgb(249, 250, 251)'); // #F9FAFB

  await ouvrirPreferences(page);
  await page
    .getByRole('group', { name: 'Mode d’affichage' })
    .getByRole('button', { name: 'Sombre', exact: true })
    .click();
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'sombre');
  const ds = await ligneDeplacee(page, m.projet.id, 'Descendre');
  expect(ds.fond).toBe('rgb(30, 58, 95)'); // #1E3A5F
  expect(ds.ombre).toContain('0px 1px 0px 0px inset');
  expect((await ligneSurvolee(page, m.projet.id)).fond).toBe('rgb(28, 32, 40)'); // #1C2028
});

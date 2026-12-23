// Lot param-3 (D-382 ; SPEC §8 « Paramètres (param, D-374) » point 7 ; CLAUDE.md « Parcours IHM ») : E2E-978 à E2E-983.
// Le mode se choisit par la commande « Mode d'affichage » (menu « Préférences » de la barre latérale, D-500) ; le choix est gardé dans le
// navigateur (localStorage). Valeurs de la palette recopiées de D-377 (3), lues en rgb dans le navigateur.
// Playwright est en mode clair (`colorScheme: 'light'`) : le mode sombre s'obtient par la commande ou par emulateMedia.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin, ouvrirPreferences } from './helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { allerA, creerProjetParEcran, creerRessourceParEcran, J06 } from './lot3c-helpers.js';
import { activiteAvec, calculer, monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const PNG_BIS = Buffer.concat([PNG_1X1, Buffer.from('bis')]);
const CLE = 'planersource-mode';
// D-377 (3) : #0F1115 (fond), #171A21 (surface), #F3F4F6 (texte) ; mode clair : #F9FAFB, #FFFFFF, #111827.
const FOND_SOMBRE = 'rgb(15, 17, 21)';
const SURFACE_SOMBRE = 'rgb(23, 26, 33)';
const TEXTE_SOMBRE = 'rgb(243, 244, 246)';
const FOND_CLAIR = 'rgb(249, 250, 251)';
const SURFACE_CLAIRE = 'rgb(255, 255, 255)';
const TEXTE_CLAIR = 'rgb(17, 24, 39)';
const VERT = {
  barre_laterale: '#14532D',
  barre_active: '#166534',
  bandeau_titre: '#14532D',
  accent: '#15803D',
  barres_gantt: '#166534',
  lignes_groupe: '#F0FDF4',
};

async function remettreParametres(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
  await request.delete('/api/parametres/logo');
  const p = await request.patch('/api/parametres', { data: { couleurs: null } });
  expect(p.ok(), `remise à zéro des paramètres : ${p.status()}`).toBeTruthy();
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

const lateral = (page: Page) => page.getByRole('complementary');
const commande = (page: Page): Locator => page.getByRole('group', { name: 'Mode d’affichage' });
// D-393 (révision) : le « Clair » de ces tests (palette claire avec les couleurs de l'administrateur) est désormais le
// bouton « Couleurs de l'organisation » ; « Sombre » est inchangé.
const NOM_BOUTON = { Clair: 'Couleurs de l’organisation', Sombre: 'Sombre' } as const;
const choix = (page: Page, nom: 'Clair' | 'Sombre'): Locator =>
  commande(page).getByRole('button', { name: NOM_BOUTON[nom], exact: true });
const mode = (page: Page): Promise<string | null> =>
  page.evaluate(() => document.documentElement.getAttribute('data-mode'));
const logoLateral = (page: Page) =>
  lateral(page).getByRole('link', { name: 'PlanerSource', exact: true }).getByRole('img');

/** Valeur calculée d'une propriété CSS, en rgb. */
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
const fondPage = (page: Page) => css(page.locator('body'), 'background-color');

test('E2E-978-r3 : choix du mode par la commande de la barre latérale ; persistance après rechargement', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await ouvrirPreferences(page);
  // Défaut : « Couleurs de l'organisation » (palette claire) ; la commande a trois boutons à icône (D-393).
  await expect(commande(page).getByRole('button')).toHaveCount(3);
  await expect(choix(page, 'Clair')).toHaveAttribute('aria-pressed', 'true');
  expect(await mode(page)).toBe('clair');
  expect(await fondPage(page)).toBe(FOND_CLAIR);

  await choix(page, 'Sombre').click();
  await expect(choix(page, 'Sombre')).toHaveAttribute('aria-pressed', 'true');
  await expect(choix(page, 'Clair')).toHaveAttribute('aria-pressed', 'false');
  expect(await mode(page)).toBe('sombre');
  expect(await fondPage(page)).toBe(FOND_SOMBRE);
  expect(await css(lateral(page), 'background-color')).toBe(SURFACE_SOMBRE);
  expect(await css(page.getByRole('heading', { level: 1 }), 'color')).toBe(TEXTE_SOMBRE);
  expect(await page.evaluate((c) => localStorage.getItem(c), CLE)).toBe('sombre');

  // Persistance : rechargement, puis autre écran.
  await page.reload();
  await ouvrirPreferences(page);
  await expect(choix(page, 'Sombre')).toHaveAttribute('aria-pressed', 'true');
  expect(await mode(page)).toBe('sombre');
  await allerA(page, 'Projets');
  expect(await fondPage(page)).toBe(FOND_SOMBRE);

  await ouvrirPreferences(page);
  await choix(page, 'Clair').click();
  expect(await mode(page)).toBe('clair');
  expect(await fondPage(page)).toBe(FOND_CLAIR);
  expect(await css(lateral(page), 'background-color')).toBe(SURFACE_CLAIRE);
  expect(await css(page.getByRole('heading', { level: 1 }), 'color')).toBe(TEXTE_CLAIR);
  await page.reload();
  await ouvrirPreferences(page);
  await expect(choix(page, 'Clair')).toHaveAttribute('aria-pressed', 'true');

  // Ancienne valeur « systeme » ou valeur invalide dans le stockage : « Clair ».
  for (const v of ['systeme', 'violet']) {
    await page.evaluate(([c, x]) => localStorage.setItem(c!, x!), [CLE, v]);
    await page.reload();
    await ouvrirPreferences(page);
    await expect(choix(page, 'Clair')).toHaveAttribute('aria-pressed', 'true');
    expect(await mode(page)).toBe('clair');
  }
});

test('E2E-979-r3 : navigateur émulé en sombre sans choix enregistré : clair, réglage du poste non suivi ; aucun flash au chargement', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await loginAsAdmin(page);
  await ouvrirPreferences(page);
  await expect(choix(page, 'Clair')).toHaveAttribute('aria-pressed', 'true');
  expect(await mode(page)).toBe('clair');
  expect(await fondPage(page)).toBe(FOND_CLAIR);

  // Le réglage du poste change en direct : rien ne bouge.
  await page.emulateMedia({ colorScheme: 'light' });
  await page.emulateMedia({ colorScheme: 'dark' });
  expect(await mode(page)).toBe('clair');

  // Choix « Sombre » : gardé quel que soit le réglage du poste.
  await choix(page, 'Sombre').click();
  await page.emulateMedia({ colorScheme: 'light' });
  expect(await mode(page)).toBe('sombre');

  // Aucun flash : au premier rendu de l'application, l'attribut est déjà posé (choix « Sombre » gardé).
  await page.evaluate((c) => localStorage.setItem(c, 'sombre'), CLE);
  await page.addInitScript(() => {
    const w = window as unknown as { __modeAuPremierRendu?: string | null };
    new MutationObserver((_, o) => {
      const racine = document.getElementById('root');
      if (racine && racine.childElementCount > 0) {
        w.__modeAuPremierRendu = document.documentElement.getAttribute('data-mode');
        o.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
  await page.emulateMedia({ colorScheme: 'light' });
  await page.reload();
  await ouvrirPreferences(page);
  await expect(choix(page, 'Sombre')).toHaveAttribute('aria-pressed', 'true');
  expect(
    await page.evaluate(
      () => (window as unknown as { __modeAuPremierRendu?: string | null }).__modeAuPremierRendu,
    ),
  ).toBe('sombre');
});

test('E2E-980-r2 : logo : variante sombre en mode sombre (barre latérale, connexion), la claire sans variante sombre', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await ouvrirPreferences(page);
  // Logo PlanerSource par défaut.
  await expect(logoLateral(page)).toHaveAttribute('src', /logo-clair/);
  await choix(page, 'Sombre').click();
  await expect(logoLateral(page)).toHaveAttribute('src', /logo-sombre/);
  await choix(page, 'Clair').click();
  await expect(logoLateral(page)).toHaveAttribute('src', /logo-clair/);

  // Logo personnalisé, variante claire seule : elle sert partout.
  await request.put('/api/parametres/logo/clair', {
    headers: { 'content-type': 'application/octet-stream' },
    data: PNG_1X1,
  });
  await page.reload();
  await ouvrirPreferences(page);
  await choix(page, 'Sombre').click();
  await expect(logoLateral(page)).toHaveAttribute('src', /\/api\/parametres\/logo\/clair\?v=/);

  // Avec une variante sombre : sombre en sombre, claire en clair.
  await request.put('/api/parametres/logo/sombre', {
    headers: { 'content-type': 'application/octet-stream' },
    data: PNG_BIS,
  });
  await page.reload();
  await expect(logoLateral(page)).toHaveAttribute('src', /\/api\/parametres\/logo\/sombre\?v=/);
  await ouvrirPreferences(page);
  await choix(page, 'Clair').click();
  await expect(logoLateral(page)).toHaveAttribute('src', /\/api\/parametres\/logo\/clair\?v=/);

  // Écran de connexion : variante sombre en mode sombre, claire en clair.
  await page.context().clearCookies();
  await page.goto('/connexion');
  const logoConnexion = page.getByRole('img', { name: 'PlanerSource' });
  await expect(logoConnexion).toHaveAttribute('src', /\/api\/parametres\/logo\/clair\?v=/);
  await page.evaluate((c) => localStorage.setItem(c, 'sombre'), CLE);
  await page.reload();
  await expect(logoConnexion).toHaveAttribute('src', /\/api\/parametres\/logo\/sombre\?v=/);
  // Sans logo personnalisé : logo PlanerSource, variante sombre.
  await request.delete('/api/parametres/logo');
  await page.reload();
  await expect(logoConnexion).toHaveAttribute('src', /logo-sombre/);
  await page.evaluate((c) => localStorage.setItem(c, 'organisation'), CLE);
  await page.reload();
  await expect(logoConnexion).toHaveAttribute('src', /logo-clair/);
});

test('E2E-981-r2 : vue restreinte de la ressource et écran de connexion : mode appliqué, commande dans la barre latérale seulement', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'Mode', ['Alice']);
  // Écran de connexion : fond du mode du poste, sans commande (D-500).
  await page.goto('/connexion');
  await expect(page.getByLabel('Identifiant')).toBeVisible();
  await expect(commande(page)).toHaveCount(0);
  expect(await fondPage(page)).toBe(FOND_CLAIR);
  await page.evaluate((c) => localStorage.setItem(c, 'sombre'), CLE);
  await page.reload();
  expect(await mode(page)).toBe('sombre');
  expect(await fondPage(page)).toBe(FOND_SOMBRE);
  expect(await css(page.getByLabel('Identifiant'), 'background-color')).not.toBe(SURFACE_CLAIRE);

  // Le choix suit à la connexion : la ressource arrive en sombre, avec la commande dans sa barre latérale.
  await connecterAvec(page, m.gens.Alice!.email);
  await expect(lateral(page)).toBeVisible();
  await ouvrirPreferences(page);
  await expect(commande(page)).toBeVisible();
  await expect(choix(page, 'Sombre')).toHaveAttribute('aria-pressed', 'true');
  expect(await fondPage(page)).toBe(FOND_SOMBRE);
  expect(await css(lateral(page), 'background-color')).toBe(SURFACE_SOMBRE);
  await choix(page, 'Clair').click();
  expect(await fondPage(page)).toBe(FOND_CLAIR);
  await page.reload();
  expect(await mode(page)).toBe('clair');
  await expect(logoLateral(page)).toHaveAttribute('src', /logo-clair/);
});

test('E2E-982-r2 : couleurs choisies (« Vert ») ignorées en sombre, reprises en clair', async ({
  page,
  request,
}) => {
  const r = await request.patch('/api/parametres', { data: { couleurs: VERT } });
  expect(r.ok(), `PATCH couleurs : ${r.status()}`).toBeTruthy();
  await loginAsAdmin(page);
  expect(await css(lateral(page), 'background-color')).toBe('rgb(20, 83, 45)');
  await expect(logoLateral(page)).toHaveAttribute('src', /logo-sombre/);

  await ouvrirPreferences(page);
  await choix(page, 'Sombre').click();
  expect(await css(lateral(page), 'background-color')).toBe(SURFACE_SOMBRE);
  expect(await css(page.locator('main > header'), 'background-color')).toBe(SURFACE_SOMBRE);
  await expect(logoLateral(page)).toHaveAttribute('src', /logo-sombre/);
  await page.reload();
  expect(await css(lateral(page), 'background-color')).toBe(SURFACE_SOMBRE);
  // Accent : celui de la palette sombre (#60A5FA), pas le vert choisi.
  await allerA(page, 'Projets');
  const nouveau = page.getByRole('button', { name: 'Nouveau projet' });
  expect(await css(nouveau, 'background-color')).toBe('rgb(96, 165, 250)');
  expect(await css(nouveau, 'color')).toBe('rgb(11, 18, 32)'); // texte-inverse sombre, #0B1220

  await ouvrirPreferences(page);
  await choix(page, 'Clair').click();
  expect(await css(lateral(page), 'background-color')).toBe('rgb(20, 83, 45)');
  expect(await css(nouveau, 'background-color')).toBe('rgb(21, 128, 61)');
  await expect(logoLateral(page)).toHaveAttribute('src', /logo-sombre/);
});

test('E2E-983-r3 : parcours complet étendu (base : administrateur seul) : mode du poste gardé à la connexion, création à l’écran, Gantt, Pilotage, Imputations en sombre puis en clair', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await page.goto('/connexion');
  await page.evaluate((c) => localStorage.setItem(c, 'sombre'), CLE);
  await page.reload();
  await page.getByLabel('Identifiant').fill(E2E_ADMIN.email);
  await page.getByLabel('Mot de passe').fill(E2E_ADMIN.motDePasse);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('link', { name: 'Accueil', exact: true })).toBeVisible();
  expect(await fondPage(page)).toBe(FOND_SOMBRE);

  // Création par l'écran, en sombre.
  await creerProjetParEcran(page, 'PSOM', 'Projet sombre');
  expect(await fondPage(page)).toBe(FOND_SOMBRE);
  await creerRessourceParEcran(
    page,
    'Alice Sombre',
    'alice-sombre@example.test',
    'Calendrier par défaut',
  );
  expect(await fondPage(page)).toBe(FOND_SOMBRE);

  // Écrans consommateurs, en sombre : aucune surface blanche ni fond de page clair.
  const projets = await (await page.request.get('/api/projets')).json();
  const id = (projets as { id: number; code: string }[]).find((p) => p.code === 'PSOM')!.id;
  const activite = await activiteAvec(request, id, 'Tâche sombre');
  const alice = (await (await page.request.get('/api/utilisateurs')).json()) as {
    id: number;
    email: string;
  }[];
  const a = alice.find((u) => u.email === 'alice-sombre@example.test')!;
  await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  await (await preparer(request)).affectation(id, a.id);
  await (await preparer(request)).assignation(activite.id, a.id, 2);
  await calculer(request, [id]);
  for (const adresse of [`/projets/${id}?onglet=gantt`, '/pilotage', '/imputations']) {
    await page.goto(adresse);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await mode(page)).toBe('sombre');
    expect(await fondPage(page)).toBe(FOND_SOMBRE);
    const blancs = await page.evaluate(() => {
      const tout = [...document.querySelectorAll('body *')].filter((e) => {
        const r = e.getBoundingClientRect();
        return (
          r.width > 40 &&
          r.height > 12 &&
          getComputedStyle(e).backgroundColor === 'rgb(255, 255, 255)'
        );
      });
      return tout.length;
    });
    expect(blancs, `${adresse} : surfaces blanches en mode sombre`).toBe(0);
  }
  // Retour au clair par la commande de la barre latérale.
  await ouvrirPreferences(page);
  await choix(page, 'Clair').click();
  expect(await fondPage(page)).toBe(FOND_CLAIR);
  await page.goto(`/projets/${id}?onglet=gantt`);
  expect(await fondPage(page)).toBe(FOND_CLAIR);
});

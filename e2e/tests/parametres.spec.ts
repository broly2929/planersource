// Révision E2E-964-r1 (D-405, D-031, D-271) : « Rétablir le logo PlanerSource » devient « Rétablir l'organisation par défaut ».
// Lot param-1 (D-376 ; SPEC §8 « Paramètres (param, D-374) » points 1 à 5 et 8 ; CLAUDE.md « Parcours IHM ») :
// E2E-962 à E2E-970. Chaque rubrique est remplie à l'écran ; l'effet est vérifié dans l'écran consommateur (titre de
// l'onglet, écran de connexion, barre latérale, libellés et montants, bandeau vu par un autre rôle).
// Le cache des paramètres de l'API est en mémoire : la remise à zéro passe par l'API (jamais par la base).
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, MOT_DE_PASSE, preparer } from './lot1-helpers.js';
import { allerA, J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

// PNG de 1 × 1 pixel.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const PNG_BIS = Buffer.concat([PNG_1X1, Buffer.from('bis')]);

async function remettreParametres(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
  await request.delete('/api/parametres/logo');
  const p = await request.patch('/api/parametres', {
    data: { nom_organisation: null, monnaie: 'EUR', bandeau_texte: null, bandeau_fin: null },
  });
  expect(p.ok(), `remise à zéro des paramètres : ${p.status()}`).toBeTruthy();
}

async function supprimerTaux(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query(
      "DO $$ BEGIN IF to_regclass('taux_journalier') IS NOT NULL THEN DELETE FROM taux_journalier; END IF; END $$",
    );
  } finally {
    await client.end();
  }
}

test.beforeEach(async ({ page, request }) => {
  await remettreParametres(request);
  await supprimerTaux();
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(async ({ request }) => {
  await remettreParametres(request);
  await supprimerTaux();
  await remettreAdminSeul6b();
});

const rubrique = (page: Page, nom: string): Locator => page.getByRole('form', { name: nom });
const menu = (page: Page) => page.getByRole('navigation', { name: 'Navigation principale' });
const ENREGISTRE = 'Paramètres enregistrés.';

async function ouvrirParametres(page: Page): Promise<void> {
  await allerA(page, 'Paramètres');
  await expect(page).toHaveURL(/\/parametres$/);
}

async function enregistrer(page: Page, nom: string): Promise<void> {
  const r = rubrique(page, nom);
  await r.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(r.getByRole('status')).toHaveText(ENREGISTRE);
}

/** Lecture de l'état enregistré par l'API (administrateur seul), pour prouver « rien d'écrit ». */
async function parametresApi(request: APIRequestContext): Promise<Record<string, unknown>> {
  await preparer(request);
  const r = await request.get('/api/parametres');
  expect(r.ok()).toBeTruthy();
  return (await r.json()) as Record<string, unknown>;
}

test('E2E-962 : « Paramètres » après « Utilisateurs » pour l’administrateur ; absent des autres rôles, /parametres redirigé sans entrée d’historique', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Chef 962', 'chef-962@param.test', 'chef_de_projet');
  await api.utilisateur('Res 962', 'res-962@param.test', 'ressource', true);
  await loginAsAdmin(page);
  const liens = await menu(page).getByRole('link').allTextContents();
  const noms = liens.map((t) => t.trim());
  expect(noms.indexOf('Paramètres')).toBe(noms.indexOf('Utilisateurs') + 1);
  await allerA(page, 'Paramètres');
  await expect(page).toHaveURL(/\/parametres$/);
  for (const nom of ['Organisation', 'Monnaie', 'Bandeau d’information']) {
    await expect(rubrique(page, nom)).toBeVisible();
  }

  const autre = await page.context().browser()!.newContext();
  try {
    const p = await autre.newPage();
    await connecterAvec(p, 'chef-962@param.test');
    await expect(menu(p).getByRole('link', { name: 'Paramètres' })).toHaveCount(0);
    await p.goto('/projets');
    await p.goto('/parametres');
    await expect(p).toHaveURL(/\/$/);
    await p.goBack();
    await expect(p).toHaveURL(/\/projets$/); // pas d'entrée d'historique pour /parametres
    const autre2 = await page.context().browser()!.newContext();
    const q = await autre2.newPage();
    await q.goto('/connexion');
    await q.getByLabel('Identifiant').fill('res-962@param.test');
    await q.getByLabel('Mot de passe').fill(MOT_DE_PASSE);
    await q.getByRole('button', { name: 'Se connecter' }).click();
    await expect(q).toHaveURL(/\/mes-taches$/);
    await expect(menu(q).getByRole('link', { name: 'Paramètres' })).toHaveCount(0);
    await q.goto('/parametres');
    await expect(q).toHaveURL(/\/mes-taches$/);
    await autre2.close();
  } finally {
    await autre.close();
  }
});

test('E2E-963-r1 : organisation par l’écran : nom saisi (compteur) → titre de l’onglet et écran de connexion', async ({
  page,
  browser,
}) => {
  await loginAsAdmin(page);
  await expect(page).toHaveTitle('PlanerSource');
  await ouvrirParametres(page);
  const o = rubrique(page, 'Organisation');
  await expect(o.getByText('0 / 80')).toBeVisible();
  await o.getByLabel("Nom de l'organisation").fill('  Acme E2E  ');
  await expect(o.getByText('8 / 80')).toBeVisible(); // compté après retrait des espaces de bord
  await enregistrer(page, 'Organisation');
  await expect(page).toHaveTitle('Acme E2E · PlanerSource');
  await expect(
    page.getByRole('complementary').getByRole('link', { name: 'Acme E2E', exact: true }),
  ).toBeVisible();

  const anonyme = await browser.newContext();
  try {
    const p = await anonyme.newPage();
    await p.goto('/connexion');
    await expect(p).toHaveTitle('Acme E2E · PlanerSource');
    await expect(p.getByText('Acme E2E', { exact: true })).toBeVisible();
    await expect(p.getByRole('img', { name: 'Acme E2E' })).toBeVisible();
  } finally {
    await anonyme.close();
  }
  // Effacer : retour au titre « PlanerSource » (champ vidé, null).
  await o.getByLabel("Nom de l'organisation").fill('');
  await enregistrer(page, 'Organisation');
  await expect(page).toHaveTitle('PlanerSource');
});

test('E2E-964-r1 : logo par l’écran : envoi, aperçu, barre latérale et connexion, retrait de la sombre, rétablissement', async ({
  page,
  browser,
  request,
}) => {
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  const o = rubrique(page, 'Organisation');
  await o.getByLabel('Logo (fond clair)').setInputFiles({
    name: 'clair.png',
    mimeType: 'image/png',
    buffer: PNG_1X1,
  });
  await o.getByLabel('Logo (fond foncé, facultatif)').setInputFiles({
    name: 'sombre.png',
    mimeType: 'image/png',
    buffer: PNG_BIS,
  });
  await enregistrer(page, 'Organisation');
  const api = (await parametresApi(request)) as { logo: { clair: string; sombre: string } };
  expect(api.logo.clair).toMatch(/^\/api\/parametres\/logo\/clair\?v=[0-9a-f]{16}$/);
  expect(api.logo.sombre).toMatch(/^\/api\/parametres\/logo\/sombre\?v=[0-9a-f]{16}$/);
  await expect(o.getByRole('img', { name: 'Aperçu du logo (fond clair)' })).toHaveAttribute(
    'src',
    api.logo.clair,
  );
  await expect(o.getByRole('img', { name: 'Aperçu du logo (fond foncé)' })).toHaveAttribute(
    'src',
    api.logo.sombre,
  );
  // Barre latérale : le logo remplace le lien texte, `alt` « PlanerSource » sans nom ; lien vers « / ».
  const logo = page
    .getByRole('complementary')
    .getByRole('link', { name: 'PlanerSource', exact: true });
  await expect(logo.getByRole('img')).toHaveAttribute('src', api.logo.clair);
  await expect(logo).toHaveAttribute('href', '/');
  // Écran de connexion (sans session) : variante claire.
  const anonyme = await browser.newContext();
  try {
    const p = await anonyme.newPage();
    await p.goto('/connexion');
    await expect(p.getByRole('img', { name: 'PlanerSource' })).toHaveAttribute(
      'src',
      api.logo.clair,
    );
    const res = await p.request.get(api.logo.clair);
    expect(res.status()).toBe(200);
    expect(res.headers()['content-type']).toBe('image/png');
  } finally {
    await anonyme.close();
  }
  // Retirer la variante sombre.
  await o.getByRole('button', { name: 'Retirer la variante sombre' }).click();
  await expect(o.getByRole('img', { name: 'Aperçu du logo (fond foncé)' })).toHaveCount(0);
  expect(((await parametresApi(request)) as { logo: { sombre: unknown } }).logo.sombre).toBeNull();
  // Rétablir l'organisation par défaut (D-405) : confirmation, Annuler puis confirmer.
  await o.getByRole('button', { name: "Rétablir l'organisation par défaut" }).click();
  const confirmation = page.getByRole('dialog', { name: "Rétablir l'organisation par défaut ?" });
  await confirmation.getByRole('button', { name: 'Annuler' }).click();
  expect(
    ((await parametresApi(request)) as { logo: { clair: unknown } }).logo.clair,
  ).not.toBeNull();
  await o.getByRole('button', { name: "Rétablir l'organisation par défaut" }).click();
  await page
    .getByRole('dialog', { name: "Rétablir l'organisation par défaut ?" })
    .getByRole('button', { name: 'Rétablir', exact: true })
    .click();
  await expect(o.getByRole('img', { name: 'Aperçu du logo (fond clair)' })).not.toHaveAttribute(
    'src',
    api.logo.clair,
  );
  expect(((await parametresApi(request)) as { logo: unknown }).logo).toEqual({
    clair: null,
    sombre: null,
  });
  await expect(logo.getByRole('img')).not.toHaveAttribute('src', api.logo.clair);
});

test('E2E-965 : logo : refus affichés (format, taille), saisie gardée, rien d’écrit', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  const o = rubrique(page, 'Organisation');
  await o.getByLabel("Nom de l'organisation").fill('Refus 965');
  await o.getByLabel('Logo (fond clair)').setInputFiles({
    name: 'logo.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),
  });
  await o.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(o.getByRole('alert')).toHaveText('Format refusé : PNG, JPEG ou WebP seulement.');
  await expect(o.getByLabel("Nom de l'organisation")).toHaveValue('Refus 965');
  const lourd = Buffer.concat([PNG_1X1, Buffer.alloc(512_000)]);
  await o.getByLabel('Logo (fond clair)').setInputFiles({
    name: 'lourd.png',
    mimeType: 'image/png',
    buffer: lourd,
  });
  await o.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(o.getByRole('alert')).toHaveText('Fichier trop volumineux : 500 Ko au plus.');
  await expect(o.getByLabel("Nom de l'organisation")).toHaveValue('Refus 965');
  expect(await parametresApi(request)).toMatchObject({
    nom_organisation: null,
    logo: { clair: null, sombre: null },
  });
  await expect(page).toHaveTitle('PlanerSource');
});

test('E2E-966 : monnaie par l’écran : avertissement, USD, libellé et montants des écrans consommateurs', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const u = await api.utilisateur('Alice 966', 'alice-966@param.test', 'ressource', true);
  const t = await request.post(`/api/utilisateurs/${u.id}/taux`, {
    data: { debut: '2027-01-01', fin: null, montant: 1234.5 },
  });
  expect(t.ok()).toBeTruthy();
  await loginAsAdmin(page);
  const dialogueTaux = async () => {
    await allerA(page, 'Utilisateurs');
    await page.getByRole('button', { name: 'Modifier Alice 966', exact: true }).click();
    return page.getByRole('dialog', { name: 'Modifier Alice 966' });
  };
  let d = await dialogueTaux();
  await expect(d.getByLabel('Montant (€)')).toBeVisible();
  await expect(d.getByRole('region', { name: 'Taux journaliers' })).toContainText('1 234,50 €');
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();

  await ouvrirParametres(page);
  const m = rubrique(page, 'Monnaie');
  await expect(m.getByText('Changer la monnaie ne convertit pas les montants.')).toBeVisible();
  await m.getByLabel('Monnaie', { exact: true }).selectOption('USD');
  await enregistrer(page, 'Monnaie');
  expect(await parametresApi(request)).toMatchObject({ monnaie: 'USD' });

  d = await dialogueTaux();
  await expect(d.getByLabel('Montant ($US)')).toBeVisible();
  await expect(d.getByRole('region', { name: 'Taux journaliers' })).toContainText('1 234,50 $US');
  await expect(d.getByRole('region', { name: 'Taux journaliers' })).not.toContainText('€');
});

test('E2E-967 : bandeau par l’écran : vu par un autre rôle, absent de la connexion', async ({
  page,
  request,
  browser,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Chef 967', 'chef-967@param.test', 'chef_de_projet');
  await api.utilisateur('Res 967', 'res-967@param.test', 'ressource', true);
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  const b = rubrique(page, 'Bandeau d’information');
  await b.getByLabel('Texte', { exact: true }).fill('Maintenance vendredi à 18 h');
  await expect(b.getByText('27 / 150')).toBeVisible();
  await b.getByLabel("Afficher jusqu'au").fill('2027-01-06');
  await expect(b.getByText('Maintenance vendredi à 18 h', { exact: true })).toBeVisible(); // aperçu
  await enregistrer(page, 'Bandeau d’information');
  const autre = await browser.newContext();
  try {
    const p = await autre.newPage();
    await p.clock.setFixedTime(J06);
    await connecterAvec(p, 'chef-967@param.test');
    await p.goto('/projets');
    const bandeau = p.locator('header').getByText('Maintenance vendredi à 18 h');
    await expect(bandeau).toBeVisible();
    await expect(bandeau).toHaveAttribute('title', 'Maintenance vendredi à 18 h');
    await expect(p.locator('header [role="status"], header [role="alert"]')).toHaveCount(0);
    // Vue restreinte de la ressource : aussi.
    const autre2 = await browser.newContext();
    const q = await autre2.newPage();
    await q.clock.setFixedTime(J06);
    await q.goto('/connexion');
    await expect(q.getByText('Maintenance vendredi à 18 h')).toHaveCount(0); // absent de la connexion
    await q.getByLabel('Identifiant').fill('res-967@param.test');
    await q.getByLabel('Mot de passe').fill(MOT_DE_PASSE);
    await q.getByRole('button', { name: 'Se connecter' }).click();
    await expect(q.locator('header').getByText('Maintenance vendredi à 18 h')).toBeVisible();
    await autre2.close();
  } finally {
    await autre.close();
  }
  // Retirer le bandeau : texte vidé, enregistré.
  await b.getByLabel('Texte', { exact: true }).fill('');
  await b.getByLabel("Afficher jusqu'au").fill('');
  await enregistrer(page, 'Bandeau d’information');
  expect(await parametresApi(request)).toMatchObject({ bandeau_texte: null, bandeau_fin: null });
});

for (const largeur of [1440, 1024]) {
  test(`E2E-968-r1 (${largeur} px) : bandeau : hauteur du bandeau de titre inchangée, pas de défilement horizontal, h1 visible et non coupé`, async ({
    page,
    request,
  }) => {
    const api = await preparer(request);
    await api.utilisateur('Chef 968', 'chef-968@param.test', 'chef_de_projet');
    await page.setViewportSize({ width: largeur, height: 900 });
    await connecterAvec(page, 'chef-968@param.test');
    await page.goto('/projets');
    const mesure = async () =>
      page.evaluate(() => {
        const h = document.querySelector('header')!;
        const h1 = document.querySelector('h1')!;
        const r = h1.getBoundingClientRect();
        return {
          hauteur: h.getBoundingClientRect().height,
          debordeH: document.documentElement.scrollWidth > window.innerWidth,
          h1Coupe: h1.scrollWidth > h1.clientWidth,
          h1Visible: r.width > 0 && r.height > 0 && r.right <= window.innerWidth,
        };
      });
    await expect(page.getByRole('heading', { name: 'Projets', level: 1 })).toBeVisible();
    const sans = await mesure();
    expect(sans.debordeH).toBe(false);
    await request.post('/api/auth/login', {
      data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
    });
    const long = `${'Maintenance programmée '.repeat(10)}`.trim().slice(0, 150);
    const p = await request.patch('/api/parametres', { data: { bandeau_texte: long } });
    expect(p.ok()).toBeTruthy();
    await page.reload();
    await expect(page.locator('header').getByText(long.slice(0, 20))).toBeVisible();
    const avec = await mesure();
    expect(avec.hauteur).toBe(sans.hauteur);
    expect(avec.debordeH).toBe(false);
    expect(avec.h1Coupe).toBe(false);
    expect(avec.h1Visible).toBe(true);
    await expect(page.getByRole('heading', { name: 'Projets', level: 1 })).toBeVisible();
  });
}

test('E2E-969 : garde de sortie d’une rubrique modifiée ; refus du serveur affiché en alerte, saisie gardée', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  const o = rubrique(page, 'Organisation');
  await o.getByLabel("Nom de l'organisation").fill('Brouillon 969');
  await menu(page).getByRole('link', { name: 'Utilisateurs', exact: true }).click();
  const garde = page.getByRole('dialog', { name: 'Abandonner les modifications ?' });
  await expect(garde).toBeVisible();
  await garde.getByRole('button', { name: 'Annuler' }).click();
  await expect(page).toHaveURL(/\/parametres$/);
  await expect(o.getByLabel("Nom de l'organisation")).toHaveValue('Brouillon 969');
  // Refus du serveur (réponse simulée) : message en alerte dans la rubrique, saisie gardée, rien d'écrit.
  await page.route('**/api/parametres', async (route) => {
    if (route.request().method() === 'PATCH') {
      await route.fulfill({
        status: 400,
        contentType: 'application/json',
        body: JSON.stringify({ erreur: 'Données invalides' }),
      });
    } else await route.fallback();
  });
  await o.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(o.getByRole('alert')).toBeVisible();
  await expect(o.getByLabel("Nom de l'organisation")).toHaveValue('Brouillon 969');
  expect(await parametresApi(request)).toMatchObject({ nom_organisation: null });
  await page.unroute('**/api/parametres');
  // Abandonner : on part, rien d'écrit.
  await menu(page).getByRole('link', { name: 'Utilisateurs', exact: true }).click();
  await garde.getByRole('button', { name: 'Abandonner', exact: true }).click();
  await expect(page).toHaveURL(/\/utilisateurs$/);
  expect(await parametresApi(request)).toMatchObject({ nom_organisation: null });
});

test('E2E-970 : parcours complet, base « administrateur seul », tout à l’écran : Paramètres (nom, monnaie, bandeau), utilisateur ressource avec taux, puis effets vus par cette ressource et par l’administrateur', async ({
  page,
  browser,
}) => {
  const RESSOURCE = 'Zoé 970';
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  await rubrique(page, 'Organisation').getByLabel("Nom de l'organisation").fill('Parcours 970');
  await enregistrer(page, 'Organisation');
  await rubrique(page, 'Monnaie').getByLabel('Monnaie', { exact: true }).selectOption('GBP');
  await enregistrer(page, 'Monnaie');
  const b = rubrique(page, 'Bandeau d’information');
  await b.getByLabel('Texte', { exact: true }).fill('Bienvenue 970');
  await enregistrer(page, 'Bandeau d’information');
  await expect(page).toHaveTitle('Parcours 970 · PlanerSource');

  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const nu = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await nu.getByLabel('Nom').fill(RESSOURCE);
  await nu.getByLabel('Email').fill('zoe-970@param.test');
  await nu.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE);
  await nu.getByLabel('Calendrier').selectOption({ label: 'Calendrier par défaut' });
  await nu.getByRole('button', { name: 'Créer' }).click();
  await expect(nu).toBeHidden();
  await page.getByRole('button', { name: `Modifier ${RESSOURCE}`, exact: true }).click();
  const d = page.getByRole('dialog', { name: `Modifier ${RESSOURCE}` });
  const taux = d.getByRole('region', { name: 'Taux journaliers' });
  await taux.getByLabel('Du', { exact: true }).fill('2027-01-01');
  await taux.getByLabel('Montant (£GB)').fill('600');
  await taux.getByRole('button', { name: 'Ajouter le taux' }).click();
  await expect(taux).toContainText('600,00 £GB');
  await page.keyboard.press('Escape');
  await expect(d).toBeHidden();

  const autre = await browser.newContext();
  try {
    const p = await autre.newPage();
    await p.goto('/connexion');
    await expect(p).toHaveTitle('Parcours 970 · PlanerSource');
    await p.getByLabel('Identifiant').fill('zoe-970@param.test');
    await p.getByLabel('Mot de passe').fill(MOT_DE_PASSE);
    await p.getByRole('button', { name: 'Se connecter' }).click();
    await expect(p).toHaveURL(/\/mes-taches$/);
    await expect(p.locator('header').getByText('Bienvenue 970')).toBeVisible();
    await expect(
      p.getByRole('complementary').getByRole('link', { name: 'Parcours 970' }),
    ).toBeVisible();
  } finally {
    await autre.close();
  }
});

// Voie rapide D-405 : « Rétablir l'organisation par défaut » (SPEC §8 point 3).
async function poserNomEtLogo(page: Page, nom: string): Promise<Locator> {
  const o = rubrique(page, 'Organisation');
  await o.getByLabel("Nom de l'organisation").fill(nom);
  await o.getByLabel('Logo (fond clair)').setInputFiles({
    name: 'clair.png',
    mimeType: 'image/png',
    buffer: PNG_1X1,
  });
  await enregistrer(page, 'Organisation');
  return o;
}

test('E2E-1009 : Organisation par l’écran : nom et logo posés, « Rétablir l’organisation par défaut » confirmé : nom vide, logo PlanerSource, titre « PlanerSource », base relue', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  const o = rubrique(page, 'Organisation');
  const retablir = o.getByRole('button', { name: "Rétablir l'organisation par défaut" });
  // Rien à rétablir : bouton présent, désactivé.
  await expect(retablir).toBeDisabled();
  await poserNomEtLogo(page, 'Acme E2E');
  await expect(page).toHaveTitle('Acme E2E · PlanerSource');
  const posee = (await parametresApi(request)) as { logo: { clair: string } };
  await expect(page.getByRole('complementary').getByRole('img').first()).toHaveAttribute(
    'src',
    posee.logo.clair,
  );
  await expect(retablir).toBeEnabled();
  await retablir.click();
  const confirmation = page.getByRole('dialog', { name: "Rétablir l'organisation par défaut ?" });
  await expect(
    confirmation.getByText('Le nom de l’organisation sera effacé et le logo PlanerSource rétabli.'),
  ).toBeVisible();
  await confirmation.getByRole('button', { name: 'Rétablir', exact: true }).click();
  await expect(confirmation).toBeHidden();
  // Sans recharger : rubrique, barre latérale, titre de l'onglet.
  await expect(o.getByLabel("Nom de l'organisation")).toHaveValue('');
  await expect(page).toHaveTitle('PlanerSource');
  await expect(page.getByRole('complementary').getByRole('img').first()).not.toHaveAttribute(
    'src',
    posee.logo.clair,
  );
  await expect(retablir).toBeDisabled();
  const lu = (await parametresApi(request)) as {
    nom_organisation: unknown;
    logo: { clair: unknown; sombre: unknown };
  };
  expect(lu.nom_organisation).toBeNull();
  expect(lu.logo).toEqual({ clair: null, sombre: null });
});

test('E2E-1010 : « Rétablir l’organisation par défaut » : Annuler laisse le nom et le logo en base', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  const o = await poserNomEtLogo(page, 'Acme Annule');
  const avant = await parametresApi(request);
  await o.getByRole('button', { name: "Rétablir l'organisation par défaut" }).click();
  const confirmation = page.getByRole('dialog', { name: "Rétablir l'organisation par défaut ?" });
  await confirmation.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(confirmation).toBeHidden();
  expect(await parametresApi(request)).toEqual(avant);
  expect(avant.nom_organisation).toBe('Acme Annule');
  expect((avant.logo as { clair: unknown }).clair).not.toBeNull();
  await expect(page).toHaveTitle('Acme Annule · PlanerSource');
});

// Lot param-2 (D-378 ; SPEC §8 « Paramètres (param, D-374) » points 3, 6 et 9 ; CLAUDE.md « Parcours IHM ») :
// E2E-971 à E2E-976. Les couleurs sont choisies à l'écran (rubrique « Couleurs ») ; l'effet est vérifié dans les
// écrans consommateurs (barre latérale, bandeau de titre, bouton principal, Gantt, logo), vus par l'administrateur
// et par un autre rôle. Valeurs des thèmes recopiées de D-374 (4) ; couleurs lues en rgb dans le navigateur.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, MOT_DE_PASSE, preparer } from './lot1-helpers.js';
import { allerA, creerProjetParEcran, creerRessourceParEcran, J06 } from './lot3c-helpers.js';
import { activiteAvec, calculer, monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

// PNG de 1 × 1 pixel.
const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);
const PNG_BIS = Buffer.concat([PNG_1X1, Buffer.from('bis')]);

// Thèmes (D-374 (4)) et leurs valeurs en rgb.
const VERT = {
  barre_laterale: '#14532D',
  barre_active: '#166534',
  bandeau_titre: '#14532D',
  accent: '#15803D',
  barres_gantt: '#166534',
  lignes_groupe: '#F0FDF4',
};
const RGB_VERT = {
  a: 'rgb(20, 83, 45)',
  b: 'rgb(22, 101, 52)',
  c: 'rgb(20, 83, 45)',
  d: 'rgb(21, 128, 61)',
  e: 'rgb(22, 101, 52)',
  f: 'rgb(240, 253, 244)',
};
const RGB_BLEU_NUIT = {
  a: 'rgb(30, 41, 59)',
  b: 'rgb(51, 65, 85)',
  c: 'rgb(30, 41, 59)',
  d: 'rgb(29, 78, 216)',
  e: 'rgb(30, 64, 175)',
  f: 'rgb(239, 246, 255)',
};
const BLANC = 'rgb(255, 255, 255)';
const RGB_ACTIF_DEFAUT = 'rgb(229, 231, 235)'; // #E5E7EB (gray-200)
const ZONES = [
  ['barre_laterale', 'Barre latérale'],
  ['barre_active', 'Élément actif de la barre latérale'],
  ['bandeau_titre', 'Bandeau de titre'],
  ['accent', 'Accent (boutons, liens)'],
  ['barres_gantt', 'Barres du Gantt'],
  ['lignes_groupe', 'Lignes de groupe du Gantt'],
] as const;
const ENREGISTRE = 'Paramètres enregistrés.';

async function remettreParametres(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
  await request.delete('/api/parametres/logo');
  const p = await request.patch('/api/parametres', {
    data: {
      nom_organisation: null,
      monnaie: 'EUR',
      bandeau_texte: null,
      bandeau_fin: null,
      couleurs: null,
    },
  });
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

const rubrique = (page: Page, nom: string): Locator => page.getByRole('form', { name: nom });
const couleurs = (page: Page) => rubrique(page, 'Couleurs');
const apercu = (page: Page) => couleurs(page).getByRole('group', { name: 'Aperçu des couleurs' });
const champ = (page: Page, zone: string) => couleurs(page).getByLabel(zone, { exact: true });
const lateral = (page: Page) => page.getByRole('complementary');
const entete = (page: Page) => page.locator('main > header');

async function ouvrirParametres(page: Page): Promise<void> {
  await allerA(page, 'Paramètres');
  await expect(page).toHaveURL(/\/parametres$/);
}

async function enregistrerCouleurs(page: Page): Promise<void> {
  const r = couleurs(page);
  await r.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(r.getByRole('status')).toHaveText(ENREGISTRE);
}

/** Valeur calculée d'une propriété CSS, en rgb (canvas : normalise `color-mix`, `color(srgb …)`, etc.). */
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

async function couleursApi(request: APIRequestContext): Promise<unknown> {
  await preparer(request);
  const r = await request.get('/api/parametres');
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { couleurs: unknown }).couleurs;
}

/** Un projet calculé : « Tâche A », un parent « Lot » et son enfant ; le chef et le Gantt du projet. */
async function monde(request: APIRequestContext, suffixe: string) {
  const m = await monde3b(request, suffixe, ['Alice', 'Bob']);
  const p = m.projet.id;
  const a = await activiteAvec(request, p, 'Tâche A');
  await m.api.assignation(a.id, m.gens.Alice!.id, 2);
  const lot = await activiteAvec(request, p, 'Lot');
  const enfant = await activiteAvec(request, p, 'Tâche enfant', { parent_id: lot.id });
  await m.api.assignation(enfant.id, m.gens.Bob!.id, 2);
  await calculer(request, [p]);
  return { ...m, a, lot, enfant };
}

test('E2E-971-r2 : couleurs par l’écran : thème « Vert » choisi puis enregistré → barre latérale, bandeau de titre, bouton, Gantt ; autre rôle idem ; défaut : rendu actuel', async ({
  page,
  browser,
  request,
}) => {
  const m = await monde(request, 'E971');
  await loginAsAdmin(page);
  // Défaut (couleurs null) : rendu actuel.
  expect(await couleursApi(request)).toBeNull();
  await ouvrirParametres(page);
  expect(await css(lateral(page), 'background-color')).toBe(BLANC);
  expect(await css(entete(page), 'background-color')).toBe(BLANC);
  expect(
    await css(
      lateral(page).getByRole('link', { name: 'Paramètres', exact: true }),
      'background-color',
    ),
  ).toBe(RGB_ACTIF_DEFAUT);
  await expect(
    lateral(page).getByRole('link', { name: 'PlanerSource', exact: true }).getByRole('img'),
  ).toHaveAttribute('src', /logo-clair/);

  // Choix à l'écran : thème « Vert », enregistrement.
  await couleurs(page).getByRole('button', { name: 'Vert', exact: true }).click();
  await enregistrerCouleurs(page);
  expect(await couleursApi(request)).toEqual({ ...VERT, teinte_centre: '#D5F5E0' });

  // Écran consommateur : l'écran Paramètres lui-même, sans rechargement.
  expect(await css(lateral(page), 'background-color')).toBe(RGB_VERT.a);
  const actif = lateral(page).getByRole('link', { name: 'Paramètres', exact: true });
  expect(await css(actif, 'background-color')).toBe(RGB_VERT.b);
  expect(await css(actif, 'color')).toBe(BLANC);
  expect(await css(entete(page), 'background-color')).toBe(RGB_VERT.c);
  expect(await css(entete(page).getByRole('heading', { level: 1 }), 'color')).toBe(BLANC);
  // Souris écartée : le pointeur reste sur « Enregistrer » après le clic et le survol change le fond (D-382).
  await page.mouse.move(0, 0);
  const bouton = couleurs(page).getByRole('button', { name: 'Enregistrer', exact: true });
  expect(await css(bouton, 'background-color')).toBe(RGB_VERT.d);
  expect(await css(bouton, 'color')).toBe(BLANC);
  // Zone a de texte blanc : variante sombre du logo (PlanerSource par défaut).
  await expect(
    lateral(page).getByRole('link', { name: 'PlanerSource', exact: true }).getByRole('img'),
  ).toHaveAttribute('src', /logo-sombre/);

  // Autre rôle, nouveau chargement : même rendu, Gantt du projet compris.
  const autre = await browser.newContext();
  try {
    const p = await autre.newPage();
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.clock.setFixedTime(J06);
    await connecterAvec(p, m.emailChef);
    await p.goto(`/projets/${m.projet.id}?onglet=gantt&zoom=jour`);
    await p.locator('svg[data-zoom]').waitFor();
    expect(await css(lateral(p), 'background-color')).toBe(RGB_VERT.a);
    expect(await css(entete(p), 'background-color')).toBe(RGB_VERT.c);
    // Barres : parent pleine en e ; activité : contour et part réalisée en e, fond à 20 % de e sur blanc.
    const parent = p.locator(`svg rect[data-element-id="${m.lot.id}"][data-type="parent"]`);
    expect(await css(parent, 'fill')).toBe(RGB_VERT.e);
    const barre = p.locator(`svg rect[data-element-id="${m.a.id}"][data-type="activite"]`);
    expect(await css(barre, 'stroke')).toBe(RGB_VERT.e);
    expect(await css(barre, 'fill')).toBe('rgb(208, 224, 214)'); // 20 % de #166534 sur blanc
    // Lignes de groupe : fond f derrière la ligne du parent.
    const fond = p.locator('svg rect[data-fond-groupe]');
    await expect(fond.first()).toBeVisible();
    expect(await css(fond.first(), 'fill')).toBe(RGB_VERT.f);
    await expect(
      lateral(p).getByRole('link', { name: 'PlanerSource', exact: true }).getByRole('img'),
    ).toHaveAttribute('src', /logo-sombre/);
  } finally {
    await autre.close();
  }

  // Logo personnalisé (envoyé par l'API : la rubrique Organisation est couverte par E2E-964) : la variante
  // sombre sert sur un fond foncé, la claire sans variante sombre.
  await request.put('/api/parametres/logo/clair', {
    headers: { 'content-type': 'application/octet-stream' },
    data: PNG_1X1,
  });
  await page.reload();
  const logo = lateral(page)
    .getByRole('link', { name: 'PlanerSource', exact: true })
    .getByRole('img');
  await expect(logo).toHaveAttribute('src', /\/api\/parametres\/logo\/clair\?v=/);
  await request.put('/api/parametres/logo/sombre', {
    headers: { 'content-type': 'application/octet-stream' },
    data: PNG_BIS,
  });
  await page.reload();
  await expect(logo).toHaveAttribute('src', /\/api\/parametres\/logo\/sombre\?v=/);
});

test('E2E-972 : aperçu en direct sans enregistrement ; thèmes prêts remplissent les champs sans enregistrer ; champs couleur et texte liés', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  const c = couleurs(page);
  // Défaut : les six champs portent les valeurs de « PlanerSource », l'aperçu les montre.
  await expect(champ(page, 'Barre latérale')).toHaveValue('#FFFFFF');
  await expect(champ(page, 'Accent (boutons, liens)')).toHaveValue('#1D4ED8');
  // Champ texte : aperçu en direct, rien d'enregistré, vraie barre latérale inchangée.
  await champ(page, 'Barre latérale').fill('#14532d');
  expect(
    await css(apercu(page).locator('[data-apercu="barre-laterale"]'), 'background-color'),
  ).toBe(RGB_VERT.a);
  expect(await css(lateral(page), 'background-color')).toBe(BLANC);
  expect(await couleursApi(request)).toBeNull();
  // Sélecteur de couleur lié au champ texte, dans les deux sens.
  const selecteur = c.getByLabel('Barre latérale (sélecteur)', { exact: true });
  await expect(selecteur).toHaveValue('#14532d');
  await selecteur.fill('#1e293b');
  await expect(champ(page, 'Barre latérale')).toHaveValue('#1E293B');
  // Thèmes prêts : remplissent les six champs, sans enregistrer.
  await c.getByRole('button', { name: 'Vert', exact: true }).click();
  for (const [cle, libelle] of ZONES) {
    await expect(champ(page, libelle), cle).toHaveValue(VERT[cle]);
  }
  expect(await css(apercu(page).locator('[data-apercu="bouton"]'), 'background-color')).toBe(
    RGB_VERT.d,
  );
  expect(await css(apercu(page).locator('[data-apercu="ligne-groupe"]'), 'background-color')).toBe(
    RGB_VERT.f,
  );
  expect(await couleursApi(request)).toBeNull();
  await c.getByRole('button', { name: 'Bleu nuit', exact: true }).click();
  expect(await css(apercu(page).locator('[data-apercu="bandeau-titre"]'), 'background-color')).toBe(
    RGB_BLEU_NUIT.c,
  );
  expect(await couleursApi(request)).toBeNull();
  // « PlanerSource » : retour aux valeurs du défaut, enregistré comme null.
  await c.getByRole('button', { name: 'PlanerSource', exact: true }).click();
  await expect(champ(page, 'Barre latérale')).toHaveValue('#FFFFFF');
  expect(await couleursApi(request)).toBeNull();
  // Garde de sortie D-172 / D-188 : couleurs modifiées non enregistrées = modification.
  await c.getByRole('button', { name: 'Vert', exact: true }).click();
  await page
    .getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Utilisateurs', exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Abandonner les modifications ?' })).toBeVisible();
});

test('E2E-973-r1 : refus de contraste : message en clair, « Enregistrer » désactivé, rien d’écrit ; refus du serveur en alerte', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  const c = couleurs(page);
  const enregistrer = c.getByRole('button', { name: 'Enregistrer', exact: true });
  await expect(enregistrer).toBeDisabled(); // rien de modifié
  await champ(page, 'Barre latérale').fill('#7B7B7B');
  await expect(
    c.getByText('Le texte de la barre latérale manque de contraste (4,2:1, 4,5:1 requis).'),
  ).toBeVisible();
  await expect(enregistrer).toBeDisabled();
  // Une ligne par règle violée, dans l'ordre texte, accent, barres.
  await champ(page, 'Accent (boutons, liens)').fill('#9CA3AF');
  await champ(page, 'Barres du Gantt').fill('#D1D5DB');
  await expect(
    c.getByText('L’accent manque de contraste sur le blanc (2,5:1, 4,5:1 requis).'),
  ).toBeVisible();
  await expect(
    c.getByText('Les barres du Gantt manquent de contraste sur le blanc (1,4:1, 3:1 requis).'),
  ).toBeVisible();
  expect(await couleursApi(request)).toBeNull();
  // Format invalide : champ en erreur, enregistrement impossible.
  await champ(page, 'Barre latérale').fill('#ABC');
  await expect(champ(page, 'Barre latérale')).toHaveAttribute('aria-invalid', 'true');
  await expect(enregistrer).toBeDisabled();
  // Retour à des valeurs valides : message retiré, « Enregistrer » activé.
  await c.getByRole('button', { name: 'Bleu nuit', exact: true }).click();
  await expect(c.getByText(/manque de contraste|manquent de contraste/)).toHaveCount(0);
  await expect(enregistrer).toBeEnabled();
  // Refus du serveur (réponse simulée) : alerte dans la rubrique, saisie gardée, rien d'écrit.
  await page.route('**/api/parametres', async (route) => {
    if (route.request().method() === 'PATCH') {
      await route.fulfill({
        status: 422,
        contentType: 'application/json',
        body: JSON.stringify({
          erreur: 'Contraste insuffisant',
          code: 'contraste_texte',
          zone: 'barre_laterale',
        }),
      });
    } else await route.fallback();
  });
  await enregistrer.click();
  await expect(c.getByRole('alert')).toContainText(
    'Contraste insuffisant : le texte de la barre latérale.',
  );
  await expect(champ(page, 'Barre latérale')).toHaveValue('#1E293B');
  expect(await couleursApi(request)).toBeNull();
  await page.unroute('**/api/parametres');
});

test('E2E-974-r1 : « Rétablir les couleurs par défaut » avec confirmation ; l’annulation est sans effet', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  const c = couleurs(page);
  const retablir = c.getByRole('button', { name: 'Rétablir les couleurs par défaut' });
  await expect(retablir).toHaveCount(0); // couleurs par défaut : rien à rétablir
  await c.getByRole('button', { name: 'Vert', exact: true }).click();
  await enregistrerCouleurs(page);
  expect(await css(lateral(page), 'background-color')).toBe(RGB_VERT.a);
  // Annuler : rien ne change.
  await retablir.click();
  const confirmation = page.getByRole('dialog', { name: 'Rétablir les couleurs par défaut ?' });
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button', { name: 'Annuler' }).click();
  await expect(confirmation).toBeHidden();
  expect(await couleursApi(request)).toEqual({ ...VERT, teinte_centre: '#D5F5E0' });
  expect(await css(lateral(page), 'background-color')).toBe(RGB_VERT.a);
  // Confirmer : couleurs null, rendu actuel, champs aux valeurs du défaut.
  await retablir.click();
  await confirmation.getByRole('button', { name: 'Rétablir', exact: true }).click();
  await expect(c.getByRole('status')).toHaveText(ENREGISTRE);
  expect(await couleursApi(request)).toBeNull();
  expect(await css(lateral(page), 'background-color')).toBe(BLANC);
  expect(await css(entete(page), 'background-color')).toBe(BLANC);
  await expect(champ(page, 'Barre latérale')).toHaveValue('#FFFFFF');
  await expect(retablir).toHaveCount(0);
});

test('E2E-975-r1 : accent et lignes de groupe choisis à l’écran : bouton, case cochée, anneau de focus ; fond des lignes de groupe du Gantt', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E975');
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  await champ(page, 'Accent (boutons, liens)').fill('#15803D');
  await champ(page, 'Lignes de groupe du Gantt').fill('#F0FDF4');
  await enregistrerCouleurs(page);
  expect(await couleursApi(request)).toEqual({
    barre_laterale: '#FFFFFF',
    barre_active: '#E5E7EB',
    bandeau_titre: '#FFFFFF',
    accent: '#15803D',
    barres_gantt: '#1D4ED8',
    lignes_groupe: '#F0FDF4',
  });
  // Barre latérale et bandeau inchangés (blancs), bouton principal à l'accent choisi, texte blanc.
  expect(await css(lateral(page), 'background-color')).toBe(BLANC);
  const bouton = couleurs(page).getByRole('button', { name: 'Enregistrer', exact: true });
  expect(await css(bouton, 'background-color')).toBe(RGB_VERT.d);
  expect(await css(bouton, 'color')).toBe(BLANC);
  // Anneau de focus : accent choisi.
  await page.getByRole('heading', { name: 'Paramètres', level: 1 }).click();
  await page.keyboard.press('Tab');
  const focus = page.locator(':focus-visible');
  await expect(focus.first()).toBeVisible();
  expect(await css(focus.first(), 'outline-color')).toBe(RGB_VERT.d);
  // Case cochée : accent choisi (Utilisateurs, case « Ressource planifiable »).
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const dialog = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  expect(
    await css(dialog.getByRole('checkbox', { name: 'Ressource planifiable' }), 'accent-color'),
  ).toBe(RGB_VERT.d);
  await page.keyboard.press('Escape');
  // Gantt du projet : fond des lignes de groupe (parent) ; barres inchangées (e du défaut, #1D4ED8).
  await page.goto(`/projets/${m.projet.id}?onglet=gantt&zoom=jour`);
  await page.locator('svg[data-zoom]').waitFor();
  const fond = page.locator('svg rect[data-fond-groupe]');
  await expect(fond.first()).toBeVisible();
  expect(await css(fond.first(), 'fill')).toBe(RGB_VERT.f);
  const parent = page.locator(`svg rect[data-element-id="${m.lot.id}"][data-type="parent"]`);
  expect(await css(parent, 'fill')).toBe('rgb(29, 78, 216)');
});

test('E2E-976-r1 : parcours complet, base « administrateur seul », tout à l’écran : couleurs (thème « Bleu nuit »), ressource, projet, puis effets vus par cette ressource', async ({
  page,
  browser,
}) => {
  const RESSOURCE = 'Zoé 976';
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  await couleurs(page).getByRole('button', { name: 'Bleu nuit', exact: true }).click();
  await enregistrerCouleurs(page);
  expect(await css(lateral(page), 'background-color')).toBe(RGB_BLEU_NUIT.a);

  await creerRessourceParEcran(page, RESSOURCE, 'zoe-976@param.test', 'Calendrier par défaut');
  await creerProjetParEcran(page, 'P976', 'Projet 976');
  // Écran consommateur : la liste des projets, couleurs posées.
  expect(await css(lateral(page), 'background-color')).toBe(RGB_BLEU_NUIT.a);
  expect(await css(entete(page), 'background-color')).toBe(RGB_BLEU_NUIT.c);
  const nouveau = page.getByRole('button', { name: 'Nouveau projet' });
  expect(await css(nouveau, 'background-color')).toBe(RGB_BLEU_NUIT.d);

  const autre = await browser.newContext();
  try {
    const p = await autre.newPage();
    await p.goto('/connexion');
    await p.getByLabel('Identifiant').fill('zoe-976@param.test');
    await p.getByLabel('Mot de passe').fill(MOT_DE_PASSE);
    await p.getByRole('button', { name: 'Se connecter' }).click();
    await expect(p).toHaveURL(/\/mes-taches$/);
    expect(await css(lateral(p), 'background-color')).toBe(RGB_BLEU_NUIT.a);
    expect(await css(entete(p), 'background-color')).toBe(RGB_BLEU_NUIT.c);
    await expect(
      lateral(p).getByRole('link', { name: 'PlanerSource', exact: true }).getByRole('img'),
    ).toHaveAttribute('src', /logo-sombre/);
  } finally {
    await autre.close();
  }
  // Retour au défaut par l'écran.
  await ouvrirParametres(page);
  await couleurs(page).getByRole('button', { name: 'Rétablir les couleurs par défaut' }).click();
  await page
    .getByRole('dialog', { name: 'Rétablir les couleurs par défaut ?' })
    .getByRole('button', { name: 'Rétablir', exact: true })
    .click();
  await expect(couleurs(page).getByRole('status')).toHaveText(ENREGISTRE);
  expect(await css(lateral(page), 'background-color')).toBe(BLANC);
});

// D-380 : accent-bg (survol des menus, ligne déplacée, cible de glisser) suit la zone d.
// E2E-977-r2 (D-409 (2)) : « Vert » enregistre sa teinte (D-388) : fond de sélection dérivé sur `surface`, 6 % de #15803D.
const RGB_FOND_VERT = 'rgb(233, 246, 238)'; // #E9F6EE (avant : rgb(241, 247, 243), 6 % sur blanc)
const RGB_FOND_DEFAUT = 'rgb(219, 234, 254)'; // #DBEAFE

test('E2E-977-r2 : fond de survol dérivé de la zone d : élément de menu survolé, ligne déplacée, cible de glisser ; sans couleurs, le bleu clair d’origine', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E977');
  await connecterAvec(page, m.emailChef);

  const menuColonnes = async () => {
    await page.goto(`/projets/${m.projet.id}?onglet=gantt&zoom=jour`);
    await page.locator('svg[data-zoom]').waitFor();
    await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
    const item = page.getByRole('menuitemcheckbox').first();
    await item.hover();
    await expect(item).toHaveAttribute('data-highlighted', '');
    return css(item, 'background-color');
  };
  // « Lot » change de rang à chaque appel : Monter, puis Descendre, etc.
  let monte = true;
  const ligneDeplacee = async () => {
    await page.goto(`/projets/${m.projet.id}`);

    await page
      .getByRole('button', { name: `${monte ? 'Monter' : 'Descendre'} Lot`, exact: true })
      .click();
    monte = !monte;
    const ligne = page.locator('tr[data-deplacee]');
    await expect(ligne).toHaveCount(1);
    return css(ligne, 'background-color');
  };
  const cibleGlisser = async () => {
    await page.goto(`/projets/${m.projet.id}?onglet=gantt&zoom=jour`);
    await page.locator('svg[data-zoom]').waitFor();
    const tableau = page.getByRole('region', { name: 'Tableau du Gantt', exact: true });
    const poignee = tableau
      .locator('tbody tr')
      .filter({ hasText: 'Tâche A' })
      .locator('[data-poignee-ligne]');
    const cible = tableau
      .locator('tbody tr')
      .filter({ hasText: /^.*Lot/ })
      .first();
    const p = (await poignee.boundingBox())!;
    await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
    await page.mouse.down();
    const b = (await cible.boundingBox())!;
    await page.mouse.move(b.x + 40, b.y + 0.5 * b.height, { steps: 12 });
    const marquee = tableau.locator('tr[data-insertion="dans"]');
    await expect(marquee).toHaveCount(1);
    const fond = await css(marquee.locator('td').first(), 'background-color');
    // Geste annulé : l'ordre du projet ne change pas.
    await page.keyboard.press('Escape');
    await page.mouse.up();
    return fond;
  };

  // Sans couleurs choisies : bleu clair d'origine.
  expect(await menuColonnes()).toBe(RGB_FOND_DEFAUT);
  expect(await ligneDeplacee()).toBe(RGB_FOND_DEFAUT);
  expect(await cibleGlisser()).toBe(RGB_FOND_DEFAUT);

  // Zone d « Vert » choisie à l'écran par l'administrateur.
  await page.context().clearCookies();
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  await couleurs(page).getByRole('button', { name: 'Vert', exact: true }).click();
  await enregistrerCouleurs(page);
  await page.context().clearCookies();
  await connecterAvec(page, m.emailChef);
  expect(await menuColonnes()).toBe(RGB_FOND_VERT);
  expect(await ligneDeplacee()).toBe(RGB_FOND_VERT);
  expect(await cibleGlisser()).toBe(RGB_FOND_VERT);
});

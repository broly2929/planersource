// Lot param-4 (D-388 ; SPEC §8 « Paramètres (param, D-374) » points 6 et 7 ; CLAUDE.md « Parcours IHM ») :
// E2E-985 à E2E-989. La teinte du centre est choisie à l'écran (rubrique « Couleurs ») ; l'effet est vérifié dans les
// écrans consommateurs : fond de page, cadre, en-têtes de tableaux de l'Accueil, du Gantt et du Pilotage. Fonds
// attendus recopiés de D-387 (3) (« Bleu nuit » #DBEAFE, « Vert » #D5F5E0), couleurs lues en rgb dans le navigateur.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin, ouvrirPreferences } from './helpers.js';
import { MOT_DE_PASSE, preparer } from './lot1-helpers.js';
import { allerA, creerProjetParEcran, creerRessourceParEcran, J06 } from './lot3c-helpers.js';
import { activiteAvec, calculer, monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const ENREGISTRE = 'Paramètres enregistrés.';
// Fonds dérivés (D-387 (3)) : page (50 %), cadre (20 %), en-tête (100 %).
const BLEU = {
  teinte: '#DBEAFE',
  // #EDF5FF pour le moteur ; le navigateur arrondit le demi-pas 254,5 à 254 (écart d'un 255e, sans effet sur les contrastes).
  fond: 'rgb(237, 245, 254)',
  surface: 'rgb(248, 251, 255)', // #F8FBFF
  entete: 'rgb(219, 234, 254)', // #DBEAFE
};
const VERT = {
  teinte: '#D5F5E0',
  fond: 'rgb(234, 250, 240)', // #EAFAF0
  surface: 'rgb(247, 253, 249)', // #F7FDF9
  entete: 'rgb(213, 245, 224)', // #D5F5E0
};
// Rendu actuel (sans teinte).
const DEFAUT = {
  fond: 'rgb(249, 250, 251)',
  surface: 'rgb(255, 255, 255)',
  entete: 'rgb(243, 244, 246)',
};
const SOMBRE = { fond: 'rgb(15, 17, 21)', entete: 'rgb(34, 39, 49)' };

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

const couleurs = (page: Page): Locator => page.getByRole('form', { name: 'Couleurs' });
const champTeinte = (page: Page): Locator =>
  couleurs(page).getByLabel('Teinte du centre', { exact: true });
const enregistrer = (page: Page): Locator =>
  couleurs(page).getByRole('button', { name: 'Enregistrer', exact: true });

async function ouvrirParametres(page: Page): Promise<void> {
  await allerA(page, 'Paramètres');
  await expect(page).toHaveURL(/\/parametres$/);
}

async function enregistrerCouleurs(page: Page): Promise<void> {
  await enregistrer(page).click();
  await expect(couleurs(page).getByRole('status')).toHaveText(ENREGISTRE);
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

async function couleursApi(request: APIRequestContext): Promise<Record<string, string> | null> {
  await preparer(request);
  const r = await request.get('/api/parametres');
  expect(r.ok()).toBeTruthy();
  return ((await r.json()) as { couleurs: Record<string, string> | null }).couleurs;
}

/** Un projet calculé (Accueil, Gantt, Pilotage ont des lignes) : « Tâche A », un parent « Lot » et son enfant. */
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

/** Fonds vus par un écran consommateur : page, en-tête de tableau de l'Accueil, du Gantt et du Pilotage. */
async function verifierCentre(
  page: Page,
  projetId: number,
  attendu: { fond: string; surface: string; entete: string },
): Promise<void> {
  await page.goto('/');
  await page.locator('thead').first().waitFor();
  expect(await css(page.locator('body'), 'background-color'), 'fond de page').toBe(attendu.fond);
  expect(await css(page.locator('thead').first(), 'background-color'), 'Accueil').toBe(
    attendu.entete,
  );
  await page.goto(`/projets/${projetId}?onglet=gantt&zoom=jour`);
  await page.locator('svg[data-zoom]').waitFor();
  expect(await css(page.locator('svg rect.fill-surface-entete').first(), 'fill'), 'Gantt').toBe(
    attendu.entete,
  );
  await page.goto('/pilotage');
  await page.locator('thead').first().waitFor();
  expect(await css(page.locator('thead').first(), 'background-color'), 'Pilotage').toBe(
    attendu.entete,
  );
}

test('E2E-985-r1 : teinte saisie à l’écran (champ texte) puis enregistrée → fond de page, cadre, en-têtes de l’Accueil, du Gantt et du Pilotage', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E985');
  await loginAsAdmin(page);
  expect(await couleursApi(request)).toBeNull();
  await ouvrirParametres(page);
  expect(await css(page.locator('body'), 'background-color')).toBe(DEFAUT.fond);
  // Saisie dans le champ texte, sélecteur couleur lié, aperçu en direct sans enregistrement.
  await champTeinte(page).fill(BLEU.teinte.toLowerCase());
  await expect(
    couleurs(page).locator('input[type="color"][aria-label="Teinte du centre (sélecteur)"]'),
  ).toHaveValue(BLEU.teinte.toLowerCase());
  const apercu = couleurs(page).getByRole('group', { name: 'Aperçu des couleurs' });
  expect(await css(apercu, 'background-color')).toBe(BLEU.fond);
  expect(await css(apercu.locator('[data-apercu="cadre"]'), 'background-color')).toBe(BLEU.surface);
  expect(await css(apercu.locator('[data-apercu="entete-tableau"]'), 'background-color')).toBe(
    BLEU.entete,
  );
  expect(await css(page.locator('body'), 'background-color'), 'pas encore enregistré').toBe(
    DEFAUT.fond,
  );
  expect(await couleursApi(request)).toBeNull();
  await enregistrerCouleurs(page);
  // « PlanerSource » avec une teinte : enregistré tel quel, avec la teinte en majuscules.
  expect(await couleursApi(request)).toMatchObject({
    teinte_centre: BLEU.teinte,
    accent: '#1D4ED8',
  });
  // Écran Paramètres lui-même, sans rechargement : fond de page et cadre.
  expect(await css(page.locator('body'), 'background-color')).toBe(BLEU.fond);
  expect(await css(couleurs(page), 'background-color'), 'cadre').toBe(BLEU.surface);
  await verifierCentre(page, m.projet.id, BLEU);
});

test('E2E-986-r1 : thèmes « Bleu nuit » et « Vert » remplissent la teinte ; enregistrés ; « PlanerSource » la vide', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E986');
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  await couleurs(page).getByRole('button', { name: 'Bleu nuit', exact: true }).click();
  await expect(champTeinte(page)).toHaveValue(BLEU.teinte);
  expect(await couleursApi(request), 'rien d’enregistré').toBeNull();
  await enregistrerCouleurs(page);
  expect(await couleursApi(request)).toMatchObject({ teinte_centre: BLEU.teinte });
  await verifierCentre(page, m.projet.id, BLEU);

  await ouvrirParametres(page);
  await couleurs(page).getByRole('button', { name: 'Vert', exact: true }).click();
  await expect(champTeinte(page)).toHaveValue(VERT.teinte);
  await enregistrerCouleurs(page);
  expect(await couleursApi(request)).toMatchObject({ teinte_centre: VERT.teinte });
  await verifierCentre(page, m.projet.id, VERT);

  // « PlanerSource » : sans teinte, enregistré comme null.
  await ouvrirParametres(page);
  await couleurs(page).getByRole('button', { name: 'PlanerSource', exact: true }).click();
  await expect(champTeinte(page)).toHaveValue('');
  await enregistrerCouleurs(page);
  expect(await couleursApi(request)).toBeNull();
  await verifierCentre(page, m.projet.id, DEFAUT);
});

test('E2E-987 : refus de contraste : message en clair par rôle, « Enregistrer » désactivé, rien d’écrit ; « Aucune teinte »', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  await champTeinte(page).fill('#D9D9D9');
  const liste = couleurs(page).getByRole('list', { name: 'Contrastes insuffisants' });
  await expect(liste).toHaveText(
    'La teinte du centre rend le texte discret peu lisible sur les en-têtes de tableaux (4,4:1, 4,5:1 requis).',
  );
  await expect(enregistrer(page)).toBeDisabled();
  expect(await couleursApi(request)).toBeNull();
  // Une teinte plus foncée échoue plus tôt, sur le fond de page.
  await champTeinte(page).fill('#808080');
  await expect(liste).toContainText('sur le fond de page');
  // Limite acceptée : #DADADA.
  await champTeinte(page).fill('#DADADA');
  await expect(liste).toHaveCount(0);
  await expect(enregistrer(page)).toBeEnabled();
  // « Aucune teinte » : champ vidé ; plus rien à enregistrer.
  await couleurs(page).getByRole('button', { name: 'Aucune teinte', exact: true }).click();
  await expect(champTeinte(page)).toHaveValue('');
  await expect(enregistrer(page)).toBeDisabled();
  expect(await couleursApi(request)).toBeNull();
});

test('E2E-988-r3 : « Rétablir les couleurs par défaut » remet la teinte à null ; mode sombre non affecté par la teinte', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E988');
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  await couleurs(page).getByRole('button', { name: 'Bleu nuit', exact: true }).click();
  await enregistrerCouleurs(page);
  // Mode sombre : palette fixe, la teinte est ignorée.
  await ouvrirPreferences(page);
  await page.getByRole('button', { name: 'Sombre', exact: true }).click();
  await page.goto('/');
  await page.locator('thead').first().waitFor();
  expect(await css(page.locator('body'), 'background-color')).toBe(SOMBRE.fond);
  expect(await css(page.locator('thead').first(), 'background-color')).toBe(SOMBRE.entete);
  await ouvrirPreferences(page);
  await page.getByRole('button', { name: 'Couleurs de l’organisation', exact: true }).click();
  await verifierCentre(page, m.projet.id, BLEU);

  await ouvrirParametres(page);
  await couleurs(page).getByRole('button', { name: 'Rétablir les couleurs par défaut' }).click();
  await page
    .getByRole('dialog', { name: 'Rétablir les couleurs par défaut ?' })
    .getByRole('button', { name: 'Rétablir', exact: true })
    .click();
  await expect(couleurs(page).getByRole('status')).toHaveText(ENREGISTRE);
  expect(await couleursApi(request)).toBeNull();
  await expect(champTeinte(page)).toHaveValue('');
  await verifierCentre(page, m.projet.id, DEFAUT);
});

test('E2E-989-r2 : parcours complet, base « administrateur seul », tout à l’écran : teinte (thème « Bleu nuit »), ressource, projet, puis effets vus par cette ressource', async ({
  page,
  browser,
}) => {
  const RESSOURCE = 'Zoé 989';
  await loginAsAdmin(page);
  await ouvrirParametres(page);
  await couleurs(page).getByRole('button', { name: 'Bleu nuit', exact: true }).click();
  await enregistrerCouleurs(page);
  expect(await css(page.locator('body'), 'background-color')).toBe(BLEU.fond);

  await creerRessourceParEcran(page, RESSOURCE, 'zoe-989@param.test', 'Calendrier par défaut');
  await creerProjetParEcran(page, 'P989', 'Projet 989');
  // Écran consommateur : la liste des projets, en-tête de tableau teinté.
  expect(await css(page.locator('body'), 'background-color')).toBe(BLEU.fond);
  expect(await css(page.locator('thead').first(), 'background-color')).toBe(BLEU.entete);

  const autre = await browser.newContext();
  try {
    const p = await autre.newPage();
    await p.goto('/connexion');
    await p.getByLabel('Identifiant').fill('zoe-989@param.test');
    await p.getByLabel('Mot de passe').fill(MOT_DE_PASSE);
    await p.getByRole('button', { name: 'Se connecter' }).click();
    await expect(p).toHaveURL(/\/mes-taches$/);
    expect(await css(p.locator('body'), 'background-color')).toBe(BLEU.fond);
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
  expect(await css(page.locator('body'), 'background-color')).toBe(DEFAUT.fond);
});

// Lot param-5 (D-393 ; SPEC §8 « Paramètres (param, D-374) » points 5, 6 et 7, marques D-393 ; CLAUDE.md « Parcours IHM ») :
// E2E-990 à E2E-996. Trois choix d'affichage en icônes, Ctrl+Z dans la rubrique « Couleurs », bandeau d'information.
// Valeurs : celles du prompt du lot et de la SPEC, jamais recalculées. Playwright est en mode clair.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin, ouvrirPreferences } from './helpers.js';
import { connecterAvec } from './lot1-helpers.js';
import { allerA, J06 } from './lot3c-helpers.js';
import { monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const CLE = 'planersource-mode';
const NOM_CLAIR = 'Clair (couleurs PlanerSource)';
const NOM_SOMBRE = 'Sombre';
const NOM_ORG = 'Couleurs de l’organisation';
const FOND_CLAIR = 'rgb(249, 250, 251)';
const BLANC = 'rgb(255, 255, 255)';
// « Vert » (D-374 (4), D-387 (3)) : barre latérale #14532D = rgb(20, 83, 45), accent #15803D = rgb(21, 128, 61).
const VERT = {
  barre_laterale: '#14532D',
  barre_active: '#166534',
  bandeau_titre: '#14532D',
  accent: '#15803D',
  barres_gantt: '#166534',
  lignes_groupe: '#F0FDF4',
  teinte_centre: '#D5F5E0',
};
const ENREGISTRE = 'Paramètres enregistrés.';
// Défaut « PlanerSource » (D-374 (4)) : accent #1D4ED8.
const ACCENT_DEFAUT = '#1D4ED8';

async function connecterAdminApi(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
}
async function remettreParametres(request: APIRequestContext): Promise<void> {
  await connecterAdminApi(request);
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
async function poser(request: APIRequestContext, donnees: Record<string, unknown>): Promise<void> {
  const p = await request.patch('/api/parametres', { data: donnees });
  expect(p.ok(), `PATCH : ${p.status()}`).toBeTruthy();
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
const bouton = (page: Page, nom: string): Locator =>
  commande(page).getByRole('button', { name: nom, exact: true });
const attribut = (page: Page, nom: string): Promise<string | null> =>
  page.evaluate((n) => document.documentElement.getAttribute(n), nom);
const entete = (page: Page) => page.locator('main > header');
const couleurs = (page: Page) => page.getByRole('form', { name: 'Couleurs' });
const champ = (page: Page, zone: string) => couleurs(page).getByLabel(zone, { exact: true });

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

test('E2E-990-r1 : trois boutons à icône, infobulle et libellé accessible, état annoncé, clavier ; connexion et vue restreinte', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'P5', ['Alice']);
  // Écran de connexion : plus de commande (D-500) ; elle est dans le menu « Préférences ».
  await page.goto('/connexion');
  await expect(page.getByLabel('Identifiant')).toBeVisible();
  await expect(commande(page)).toHaveCount(0);
  await loginAsAdmin(page);
  await ouvrirPreferences(page);
  await expect(commande(page).getByRole('button')).toHaveCount(3);
  for (const nom of [NOM_CLAIR, NOM_SOMBRE, NOM_ORG]) {
    const b = bouton(page, nom);
    await expect(b).toHaveAttribute('title', nom);
    await expect(b).toHaveAttribute('aria-label', nom);
    await expect(b.locator('svg')).toHaveCount(1);
    await expect(b).toHaveText('');
  }
  await expect(bouton(page, NOM_ORG)).toHaveAttribute('aria-pressed', 'true');

  // L'ordre est Soleil, Lune, Palette ; l'état sélectionné se lit, un seul à la fois.
  await expect(commande(page).getByRole('button')).toHaveText(['', '', '']);
  const noms = await commande(page)
    .getByRole('button')
    .evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label')));
  expect(noms).toEqual([NOM_CLAIR, NOM_SOMBRE, NOM_ORG]);
  await bouton(page, NOM_CLAIR).click();
  await expect(bouton(page, NOM_CLAIR)).toHaveAttribute('aria-pressed', 'true');
  await expect(bouton(page, NOM_SOMBRE)).toHaveAttribute('aria-pressed', 'false');
  await expect(bouton(page, NOM_ORG)).toHaveAttribute('aria-pressed', 'false');
  // L'état sélectionné est visible : fond différent du bouton non sélectionné.
  expect(await css(bouton(page, NOM_CLAIR), 'background-color')).not.toBe(
    await css(bouton(page, NOM_SOMBRE), 'background-color'),
  );

  // Clavier : Tab jusqu'au deuxième bouton, Entrée, puis Tab et Espace.
  await bouton(page, NOM_CLAIR).focus();
  await page.keyboard.press('Tab');
  await expect(bouton(page, NOM_SOMBRE)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(bouton(page, NOM_SOMBRE)).toHaveAttribute('aria-pressed', 'true');
  expect(await attribut(page, 'data-mode')).toBe('sombre');
  await page.keyboard.press('Tab');
  await expect(bouton(page, NOM_ORG)).toBeFocused();
  await page.keyboard.press('Space');
  await expect(bouton(page, NOM_ORG)).toHaveAttribute('aria-pressed', 'true');
  expect(await attribut(page, 'data-mode')).toBe('clair');

  // Vue restreinte de la ressource : mêmes trois boutons dans sa barre latérale, le choix suit.
  await page.evaluate(([c, v]) => localStorage.setItem(c!, v!), [CLE, 'sombre']);
  await page.context().clearCookies();
  await page.goto('/connexion');
  await connecterAvec(page, m.gens.Alice!.email);
  await expect(lateral(page)).toBeVisible();
  await ouvrirPreferences(page);
  await expect(commande(page).getByRole('button')).toHaveCount(3);
  await expect(bouton(page, NOM_SOMBRE)).toHaveAttribute('aria-pressed', 'true');
  await bouton(page, NOM_CLAIR).click();
  await expect(bouton(page, NOM_CLAIR)).toHaveAttribute('aria-pressed', 'true');
});

test('E2E-991-r1 : « Clair » ignore les couleurs de l’administrateur, « Couleurs de l’organisation » les applique ; persistance', async ({
  page,
  request,
}) => {
  await poser(request, { couleurs: VERT });
  await loginAsAdmin(page);
  await ouvrirPreferences(page);
  // Défaut (valeur absente) : couleurs de l'organisation.
  await expect(bouton(page, NOM_ORG)).toHaveAttribute('aria-pressed', 'true');
  expect(await css(lateral(page), 'background-color')).toBe('rgb(20, 83, 45)');
  const fondOrg = await css(page.locator('body'), 'background-color');
  expect(fondOrg).not.toBe(FOND_CLAIR);
  await allerA(page, 'Projets');
  const nouveau = page.getByRole('button', { name: 'Nouveau projet' });
  expect(await css(nouveau, 'background-color')).toBe('rgb(21, 128, 61)');

  // « Clair » : palette d'origine, ni zone ni teinte.
  await ouvrirPreferences(page);
  await bouton(page, NOM_CLAIR).click();
  expect(await attribut(page, 'data-choix')).toBe('origine');
  expect(await attribut(page, 'data-mode')).toBe('clair');
  expect(await css(lateral(page), 'background-color')).toBe(BLANC);
  expect(await css(page.locator('body'), 'background-color')).toBe(FOND_CLAIR);
  expect(await css(nouveau, 'background-color')).toBe('rgb(29, 78, 216)');
  await page.reload();
  await ouvrirPreferences(page);
  await expect(bouton(page, NOM_CLAIR)).toHaveAttribute('aria-pressed', 'true');
  expect(await css(lateral(page), 'background-color')).toBe(BLANC);
  expect(await page.evaluate((c) => localStorage.getItem(c), CLE)).toBe('origine');

  // Retour aux couleurs de l'organisation : appliquées, persistantes.
  await bouton(page, NOM_ORG).click();
  expect(await attribut(page, 'data-choix')).toBe('organisation');
  expect(await css(lateral(page), 'background-color')).toBe('rgb(20, 83, 45)');
  expect(await css(page.locator('body'), 'background-color')).toBe(fondOrg);
  await page.reload();
  await ouvrirPreferences(page);
  await expect(bouton(page, NOM_ORG)).toHaveAttribute('aria-pressed', 'true');
  expect(await css(lateral(page), 'background-color')).toBe('rgb(20, 83, 45)');
  expect(await page.evaluate((c) => localStorage.getItem(c), CLE)).toBe('organisation');

  // « Sombre » reste inchangé : palette sombre fixe.
  await bouton(page, NOM_SOMBRE).click();
  expect(await css(lateral(page), 'background-color')).toBe('rgb(23, 26, 33)');
});

test('E2E-992-r1 : valeurs du stockage (« clair », absente, « origine »), sans couleurs identique à « Clair », aucun flash', async ({
  page,
  request,
}) => {
  await poser(request, { couleurs: VERT });
  await loginAsAdmin(page);
  // L'ancienne valeur « clair » est relue comme « Couleurs de l'organisation » ; valeur absente de même.
  for (const v of ['clair', null, 'systeme', 'violet']) {
    await page.evaluate(
      ([c, x]) => (x === null ? localStorage.removeItem(c!) : localStorage.setItem(c!, x!)),
      [CLE, v],
    );
    await page.reload();
    await ouvrirPreferences(page);
    await expect(bouton(page, NOM_ORG)).toHaveAttribute('aria-pressed', 'true');
    expect(await css(lateral(page), 'background-color'), String(v)).toBe('rgb(20, 83, 45)');
  }
  await page.evaluate(([c, x]) => localStorage.setItem(c!, x!), [CLE, 'origine']);
  await page.reload();
  await ouvrirPreferences(page);
  await expect(bouton(page, NOM_CLAIR)).toHaveAttribute('aria-pressed', 'true');
  expect(await css(lateral(page), 'background-color')).toBe(BLANC);

  // Aucun flash : au premier rendu de l'application, `data-choix` et `data-mode` sont déjà posés.
  await page.addInitScript(() => {
    const w = window as unknown as { __auPremierRendu?: string };
    new MutationObserver((_, o) => {
      const racine = document.getElementById('root');
      if (racine && racine.childElementCount > 0) {
        const h = document.documentElement;
        w.__auPremierRendu = `${h.getAttribute('data-choix')}/${h.getAttribute('data-mode')}`;
        o.disconnect();
      }
    }).observe(document, { childList: true, subtree: true });
  });
  for (const [v, attendu] of [
    ['origine', 'origine/clair'],
    ['sombre', 'sombre/sombre'],
    ['organisation', 'organisation/clair'],
    ['clair', 'organisation/clair'],
  ] as const) {
    await page.evaluate(([c, x]) => localStorage.setItem(c!, x!), [CLE, v]);
    await page.reload();
    await expect(lateral(page)).toBeVisible();
    expect(
      await page.evaluate(
        () => (window as unknown as { __auPremierRendu?: string }).__auPremierRendu,
      ),
      v,
    ).toBe(attendu);
  }

  // Sans couleurs choisies : « Couleurs de l'organisation » rend comme « Clair », les trois icônes restent.
  await poser(request, { couleurs: null });
  await page.evaluate(([c, x]) => localStorage.setItem(c!, x!), [CLE, 'origine']);
  await page.reload();
  const rendu = async () => [
    await css(lateral(page), 'background-color'),
    await css(page.locator('body'), 'background-color'),
    await css(entete(page), 'background-color'),
  ];
  const origine = await rendu();
  await ouvrirPreferences(page);
  await bouton(page, NOM_ORG).click();
  expect(await rendu()).toEqual(origine);
  await expect(commande(page).getByRole('button')).toHaveCount(3);
});

test('E2E-993-r1 : l’aperçu de la rubrique « Couleurs » montre les couleurs de l’organisation avec le choix « Clair »', async ({
  page,
  request,
}) => {
  await poser(request, { couleurs: VERT });
  await loginAsAdmin(page);
  await ouvrirPreferences(page);
  await bouton(page, NOM_CLAIR).click();
  expect(await css(lateral(page), 'background-color')).toBe(BLANC);
  await allerA(page, 'Paramètres');
  const apercu = couleurs(page).getByRole('group', { name: 'Aperçu des couleurs' });
  expect(await css(apercu.locator('[data-apercu="barre-laterale"]'), 'background-color')).toBe(
    'rgb(20, 83, 45)',
  );
  expect(await css(apercu.locator('[data-apercu="bouton"]'), 'background-color')).toBe(
    'rgb(21, 128, 61)',
  );
  // L'écran, lui, reste en palette d'origine.
  expect(await css(lateral(page), 'background-color')).toBe(BLANC);
});

test('E2E-994-r1 : Ctrl+Z annule un champ, un thème, « Rétablir » ; Ctrl+Y et Ctrl+Maj+Z rétablissent', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await allerA(page, 'Paramètres');
  const accent = champ(page, 'Accent (boutons, liens)');
  const enregistrer = couleurs(page).getByRole('button', { name: 'Enregistrer', exact: true });
  await expect(accent).toHaveValue(ACCENT_DEFAUT);
  await expect(enregistrer).toBeDisabled();

  // Champ : saisie valide, annulation (focus dans le champ), rétablissement par Ctrl+Y.
  await accent.fill('#15803D');
  await expect(accent).toHaveValue('#15803D');
  await expect(enregistrer).toBeEnabled();
  await page.keyboard.press('Control+z');
  await expect(accent).toHaveValue(ACCENT_DEFAUT);
  await expect(enregistrer).toBeDisabled();
  const apercuBouton = couleurs(page).locator('[data-apercu="bouton"]');
  expect(await css(apercuBouton, 'background-color')).toBe('rgb(29, 78, 216)');
  await page.keyboard.press('Control+y');
  await expect(accent).toHaveValue('#15803D');
  expect(await css(apercuBouton, 'background-color')).toBe('rgb(21, 128, 61)');
  // Ctrl+Maj+Z et Cmd+Z.
  await page.keyboard.press('Meta+z');
  await expect(accent).toHaveValue(ACCENT_DEFAUT);
  await page.keyboard.press('Control+Shift+Z');
  await expect(accent).toHaveValue('#15803D');

  // Nouvelle modification après une annulation : la pile de rétablissement est vidée.
  await page.keyboard.press('Control+z');
  await expect(accent).toHaveValue(ACCENT_DEFAUT);
  await accent.fill('#0F766E');
  await page.keyboard.press('Control+y');
  await expect(accent).toHaveValue('#0F766E');
  await page.keyboard.press('Control+Shift+Z');
  await expect(accent).toHaveValue('#0F766E');

  // Une saisie en cours (valeur invalide) n'est pas une étape : l'annulation revient à la dernière valeur valide d'avant.
  await accent.fill('#12');
  await page.keyboard.press('Control+z');
  await expect(accent).toHaveValue(ACCENT_DEFAUT);

  // Thème : « Vert » remplit les champs et la teinte ; Ctrl+Z (focus sur le bouton du thème) les remet.
  await couleurs(page).getByRole('button', { name: 'Vert', exact: true }).click();
  await expect(accent).toHaveValue('#15803D');
  await expect(couleurs(page).getByLabel('Teinte du centre', { exact: true })).toHaveValue(
    '#D5F5E0',
  );
  await page.keyboard.press('Control+z');
  await expect(accent).toHaveValue(ACCENT_DEFAUT);
  await expect(couleurs(page).getByLabel('Teinte du centre', { exact: true })).toHaveValue('');
  await page.keyboard.press('Control+y');
  await expect(accent).toHaveValue('#15803D');

  // « Aucune teinte » est une étape.
  await couleurs(page).getByRole('button', { name: 'Aucune teinte' }).click();
  await expect(couleurs(page).getByLabel('Teinte du centre', { exact: true })).toHaveValue('');
  await page.keyboard.press('Control+z');
  await expect(couleurs(page).getByLabel('Teinte du centre', { exact: true })).toHaveValue(
    '#D5F5E0',
  );

  // « Rétablir les couleurs par défaut » : enregistre null ; Ctrl+Z remet la saisie d'avant, non enregistrée.
  await enregistrer.click();
  await expect(couleurs(page).getByRole('status')).toHaveText(ENREGISTRE);
  await accent.fill('#0F766E');
  await couleurs(page).getByRole('button', { name: 'Rétablir les couleurs par défaut' }).click();
  await page
    .getByRole('dialog', { name: 'Rétablir les couleurs par défaut ?' })
    .getByRole('button', { name: 'Rétablir', exact: true })
    .click();
  await expect(accent).toHaveValue(ACCENT_DEFAUT);
  await expect(enregistrer).toBeDisabled();
  // Le focus est resté dans la rubrique (le bouton « Rétablir » a disparu) : Ctrl+Z agit sans geste de plus.
  await page.keyboard.press('Control+z');
  await expect(accent).toHaveValue('#0F766E');
  await expect(enregistrer).toBeEnabled();
});

test('E2E-995 : un glissement du sélecteur est une étape ; pile vidée après « Enregistrer » ; aucun effet hors de la rubrique', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await allerA(page, 'Paramètres');
  const accent = champ(page, 'Accent (boutons, liens)');
  const selecteur = couleurs(page).getByLabel('Accent (boutons, liens) (sélecteur)');

  // Glissement : trois événements `input` successifs, un seul événement `change` natif à la fin.
  await selecteur.evaluate((el: HTMLInputElement) => {
    for (const v of ['#aa0000', '#bb0000', '#cc0000']) {
      // Setter natif : React ne voit un changement que si sa valeur suivie diffère.
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }
    el.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await expect(accent).toHaveValue('#CC0000');
  await selecteur.focus();
  await page.keyboard.press('Control+z');
  // Une seule annulation suffit : on revient à la valeur d'avant le glissement.
  await expect(accent).toHaveValue(ACCENT_DEFAUT);
  await page.keyboard.press('Control+z');
  await expect(accent).toHaveValue(ACCENT_DEFAUT);

  // Aucun effet hors de la rubrique : focus dans « Organisation », Ctrl+Z ne touche pas aux couleurs.
  await accent.fill('#15803D');
  const nom = page.getByRole('form', { name: 'Organisation' }).getByLabel("Nom de l'organisation");
  await nom.fill('Brouillon 995');
  await page.keyboard.press('Control+z');
  await expect(accent).toHaveValue('#15803D');
  await page.getByRole('heading', { name: 'Paramètres', level: 1 }).click();
  await page.keyboard.press('Control+z');
  await expect(accent).toHaveValue('#15803D');

  // Pile vidée après « Enregistrer » : Ctrl+Z ne défait pas ce qui est enregistré.
  await accent.focus();
  await couleurs(page).getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(couleurs(page).getByRole('status')).toHaveText(ENREGISTRE);
  await accent.focus();
  await page.keyboard.press('Control+z');
  await expect(accent).toHaveValue('#15803D');
  await page.keyboard.press('Control+y');
  await expect(accent).toHaveValue('#15803D');

  // En quittant l'écran, la pile est vidée : à la nouvelle visite, rien à annuler.
  await accent.fill('#0F766E');
  await page
    .getByRole('complementary')
    .getByRole('link', { name: 'Utilisateurs', exact: true })
    .click();
  await page
    .getByRole('dialog', { name: 'Abandonner les modifications ?' })
    .getByRole('button', { name: 'Abandonner' })
    .click();
  await allerA(page, 'Paramètres');
  await expect(champ(page, 'Accent (boutons, liens)')).toHaveValue('#15803D');
  await champ(page, 'Accent (boutons, liens)').focus();
  await page.keyboard.press('Control+z');
  await expect(champ(page, 'Accent (boutons, liens)')).toHaveValue('#15803D');
});

/** Luminance relative WCAG 2.x d'un `rgb(r, g, b)`. */
function luminance(rgb: string): number {
  const [r, g, b] = (rgb.match(/\d+/g) ?? []).slice(0, 3).map((x) => {
    const c = Number(x) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}
const rapport = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

test('E2E-996-r1 : bandeau d’information centré, lisible, sans hauteur en plus, titre entier ; contraste en clair et en sombre', async ({
  page,
  request,
}) => {
  const TEXTE = 'Maintenance programmée samedi';
  await loginAsAdmin(page);
  await allerA(page, 'Projets');
  await expect(page.getByRole('heading', { name: 'Projets', level: 1 })).toBeVisible();
  const hauteurSans = (await entete(page).boundingBox())!.height;

  await poser(request, { bandeau_texte: TEXTE });
  await page.reload();
  const bandeau = entete(page).locator(`[title="${TEXTE}"]`);
  await expect(bandeau).toBeVisible();
  const h1 = page.getByRole('heading', { name: 'Projets', level: 1 });

  // Hauteur du bandeau de titre inchangée ; icône présente ; police au moins égale au texte courant.
  expect((await entete(page).boundingBox())!.height).toBe(hauteurSans);
  await expect(bandeau.locator('svg')).toHaveCount(1);
  const tailles = await bandeau.evaluate((el) => ({
    bandeau: parseFloat(getComputedStyle(el).fontSize),
    courant: parseFloat(getComputedStyle(document.body).fontSize),
  }));
  expect(tailles.bandeau).toBeGreaterThanOrEqual(tailles.courant);
  expect(await css(bandeau, 'border-top-width')).not.toBe('');
  expect(
    await bandeau.evaluate((el) => parseFloat(getComputedStyle(el).borderTopLeftRadius)),
  ).toBeGreaterThan(0);

  // Centré dans l'espace libre : écart à gauche (depuis le titre) et à droite (jusqu'au bloc d'actions) égaux.
  const mesures = async () =>
    page.evaluate(
      ([titre]) => {
        const b = document
          .querySelector(`main > header [title="${titre}"]`)!
          .getBoundingClientRect();
        const t = document.querySelector('main > header h1')!.getBoundingClientRect();
        const gauche = document.querySelector('main > header > div')!.getBoundingClientRect();
        return { gauche: b.left - t.right, droite: gauche.right - b.right, largeur: b.width };
      },
      [TEXTE],
    );
  const m = await mesures();
  expect(m.largeur).toBeGreaterThan(0);
  expect(Math.abs(m.gauche - m.droite)).toBeLessThanOrEqual(2);

  // 1024 px : aucun défilement horizontal, hauteur inchangée, titre entier, bandeau réduit d'abord.
  await poser(request, {
    bandeau_texte: `${TEXTE} ${'et de longs détails '.repeat(6)}`.trim().slice(0, 150),
  });
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.reload();
  await expect(h1).toBeVisible();
  const petit = await page.evaluate(() => {
    const t = document.querySelector('main > header h1')!;
    return {
      h1Coupe: t.scrollWidth > t.clientWidth,
      h1Largeur: t.getBoundingClientRect().width,
      deborde: document.documentElement.scrollWidth > window.innerWidth,
      hauteur: document.querySelector('main > header')!.getBoundingClientRect().height,
    };
  });
  expect(petit.h1Coupe).toBe(false);
  expect(petit.h1Largeur).toBeGreaterThan(0);
  expect(petit.deborde).toBe(false);
  expect(petit.hauteur).toBe(hauteurSans);

  // Contraste du texte sur le fond du bandeau : au moins 4,5:1 en clair et en sombre (rapport WCAG 2.x).
  await page.setViewportSize({ width: 1440, height: 900 });
  await poser(request, { bandeau_texte: TEXTE });
  await page.reload();
  await ouvrirPreferences(page);
  for (const nom of [NOM_CLAIR, NOM_SOMBRE]) {
    await bouton(page, nom).click();
    const b = entete(page).locator(`[title="${TEXTE}"]`);
    const texte = await css(b, 'color');
    const fond = await css(b, 'background-color');
    expect(rapport(texte, fond), `${nom} : ${texte} sur ${fond}`).toBeGreaterThanOrEqual(4.5);
  }
});

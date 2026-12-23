// Lot feuille-1024 (D-310) : E2E-804 à E2E-808, E2E-1110 (D-474). Critères recopiés de docs/ui.md « Feuille de temps à 1024 px (D-310) »,
// jamais d'une mesure lue. Monde d'AUT-E (administrateur non ressource), base remise à zéro avant et après.
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec } from './lot1-helpers.js';
import {
  EMAIL_ALICE,
  H14,
  S,
  caseCharge,
  imputerApi,
  remettreAdminSeul4b,
  sessionDe,
  type FeuilleApi,
} from './lot4b-helpers.js';
import {
  EMAIL_ADMIN_RESSOURCE,
  MESSAGE_CHOIX,
  adresseAutrui,
  listeRessource,
  mondeAutrui,
  titreFeuilleDe,
} from './autrui-e-helpers.js';
import { confirmation, quitter, rester } from './garde-dialogue-helpers.js';

const LARGEURS = [1440, 1024];
const FLAG = 'rgb(172, 16, 54)'; // #AC1036 (D-388, avant #BE123C)

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul4b();
  await page.clock.setFixedTime(H14);
});
test.afterEach(remettreAdminSeul4b);

const tableau = (page: Page) =>
  page.getByRole('table', { name: 'Imputations de la semaine', exact: true });

// Révision E2E-804-r1 (D-342 point 6, tag tests-feuille-1024-r5) : la première ligne du tableau est une ligne de chemin (cellule unique) ; mesures sur la première ligne d'activité.
test('E2E-804-r1 : en-têtes sans débordement ni chevauchement, valeurs non tronquées, « 1 Tâche A » entier (1440 et 1024 px)', async ({
  page,
  request,
  playwright,
}) => {
  const m = await mondeAutrui(request);
  const alice = await sessionDe(playwright, EMAIL_ALICE);
  await imputerApi(alice, S, [{ assignation_id: m.sa.id, imputations: [{ jour: S, charge: 1 }] }]);
  await loginAsAdmin(page);
  for (const largeur of LARGEURS) {
    await page.setViewportSize({ width: largeur, height: 800 });
    await page.goto(adresseAutrui(S, m.alice.id));
    await expect(tableau(page)).toBeVisible();
    const mesures = await tableau(page).evaluate((t) => {
      const boite = (e: Element) => e.getBoundingClientRect();
      const ths = [...t.querySelectorAll('thead th')].map((e) => ({
        texte: e.textContent ?? '',
        trop: e.scrollWidth > e.clientWidth,
        gauche: boite(e).left,
        droite: boite(e).right,
      }));
      const ligne = t.querySelector('tbody tr[data-ligne-assignation]')!;
      const tds = [...ligne.querySelectorAll(':scope > th, :scope > td')].map((e) => ({
        texte: e.textContent ?? '',
        trop: e.scrollWidth > e.clientWidth,
        largeur: boite(e).width,
      }));
      return { ths, tds };
    });
    for (const h of mesures.ths)
      expect(h.trop, `${largeur} px : en-tête « ${h.texte} » déborde`).toBe(false);
    for (let i = 1; i < mesures.ths.length; i++)
      expect(
        mesures.ths[i - 1]!.droite,
        `${largeur} px : chevauchement avant « ${mesures.ths[i]!.texte} »`,
      ).toBeLessThanOrEqual(mesures.ths[i]!.gauche);
    for (const c of mesures.tds.slice(2, 4))
      expect(c.trop, `${largeur} px : « ${c.texte} » tronqué`).toBe(false);
    const activite = mesures.tds[1]!;
    expect(activite.trop, `${largeur} px : Activité « ${activite.texte} » tronquée`).toBe(false);
    expect(activite.texte).toBe('1 Tâche A');
    expect(activite.largeur).toBeGreaterThanOrEqual(128);
  }
});

// Lot dates-courtes (D-474) : le mois en lettres est plus long que « 01/12 » ; il ne se coupe pas du numéro du jour.
// Révision E2E-1110-r1 (D-271) : rangs comptés sur le texte ; un bloc compte toujours pour un.
test('E2E-1110-r1 : en-têtes des jours : « lun. » puis « 14 sept. », deux lignes, sans débordement (1440 et 1024 px)', async ({
  page,
  request,
}) => {
  const m = await mondeAutrui(request);
  await page.clock.setFixedTime(new Date('2026-09-20T12:00:00'));
  await loginAsAdmin(page);
  for (const largeur of LARGEURS) {
    await page.setViewportSize({ width: largeur, height: 800 });
    await page.goto(adresseAutrui('2026-09-14', m.alice.id));
    await expect(
      page.getByRole('columnheader', { name: 'lun. 14 sept.', exact: true }),
    ).toBeVisible();
    const entetes = await tableau(page).evaluate((t) =>
      [...t.querySelectorAll<HTMLElement>('thead th[data-jour]')].map((e) => ({
        lignes: e.innerText.split('\n').map((l) => l.trim()),
        rangs: [...e.children].map((c) => {
          const texte = document.createRange();
          texte.selectNodeContents(c);
          return new Set([...texte.getClientRects()].map((r) => r.top)).size;
        }),
        trop: e.scrollWidth > e.clientWidth,
      })),
    );
    expect(entetes).toEqual(
      ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map((jour, i) => ({
        lignes: [jour, `${14 + i} sept.`],
        rangs: [1, 1],
        trop: false,
      })),
    );
  }
});

// Voie rapide entetes-feuille (D-499) : « mars » est le mois abrégé le plus large en DejaVu Sans, police de la CI.
test('E2E-1170 : en-têtes des jours en mars : « 23 mars » sur une ligne, sans débordement (1440 et 1024 px)', async ({
  page,
  request,
}) => {
  const m = await mondeAutrui(request);
  await page.clock.setFixedTime(new Date('2026-03-29T12:00:00'));
  await loginAsAdmin(page);
  for (const largeur of LARGEURS) {
    await page.setViewportSize({ width: largeur, height: 800 });
    await page.goto(adresseAutrui('2026-03-23', m.alice.id));
    await expect(
      page.getByRole('columnheader', { name: 'lun. 23 mars', exact: true }),
    ).toBeVisible();
    const entetes = await tableau(page).evaluate((t) =>
      [...t.querySelectorAll<HTMLElement>('thead th[data-jour]')].map((e) => ({
        lignes: e.innerText.split('\n').map((l) => l.trim()),
        trop: e.scrollWidth > e.clientWidth,
      })),
    );
    expect(entetes, `${largeur} px`).toEqual(
      ['lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.', 'dim.'].map((jour, i) => ({
        lignes: [jour, `${23 + i} mars`],
        trop: false,
      })),
    );
  }
});

// Révision E2E-805-r1 (D-311 (0), tag `tests-dep-robustesse-r1`) : contour visible (`outline-style` différent de `none`).
test('E2E-805-r2 : case invalide avec focus : bordure flag, trait intérieur flag, contour visible de 2 px décalé de 2 px (1440 et 1024 px)', async ({
  page,
  request,
}) => {
  const m = await mondeAutrui(request);
  await loginAsAdmin(page);
  for (const largeur of LARGEURS) {
    await page.setViewportSize({ width: largeur, height: 800 });
    await page.goto(adresseAutrui(S, m.alice.id));
    const c = caseCharge(page, '1 Tâche A', 'lun. 12 janv.');
    await c.click();
    await c.fill('abc');
    await expect(c).toHaveAttribute('aria-invalid', 'true');
    await expect(c).toBeFocused();
    const s = await c.evaluate((e) => {
      const st = getComputedStyle(e);
      return {
        bordure: st.borderTopColor,
        ombre: st.boxShadow,
        style: st.outlineStyle,
        epaisseur: st.outlineWidth,
        decalage: st.outlineOffset,
      };
    });
    expect(s.bordure, `${largeur} px`).toBe(FLAG);
    expect(s.ombre, `${largeur} px`).toContain('inset');
    expect(s.ombre, `${largeur} px`).toContain(FLAG);
    expect(s.style, `${largeur} px : contour au focus`).not.toBe('none');
    expect(s.epaisseur, `${largeur} px`).toBe('2px');
    expect(s.decalage, `${largeur} px`).toBe('2px');
  }
});

test('E2E-806 : en-tête, liste « Ressource » et onglets immobiles à l’arrivée de l’annuaire (1440 et 1024 px)', async ({
  page,
  request,
}) => {
  await mondeAutrui(request);
  await loginAsAdmin(page);
  for (const largeur of LARGEURS) {
    await page.setViewportSize({ width: largeur, height: 800 });
    let liberer: () => void = () => undefined;
    const porte = new Promise<void>((resolve) => (liberer = resolve));
    await page.route('**/api/annuaire', async (route) => {
      await porte;
      await route.continue();
    });
    await page.goto(adresseAutrui(S));
    const zones = {
      entete: page.locator('main > header'),
      liste: listeRessource(page),
      onglets: page.getByRole('tablist'),
    };
    await expect(zones.liste).toBeDisabled();
    const lire = async () => ({
      entete: await zones.entete.boundingBox(),
      liste: await zones.liste.boundingBox(),
      onglets: await zones.onglets.boundingBox(),
    });
    const avant = await lire();
    liberer();
    await expect(zones.liste).toBeEnabled();
    const apres = await lire();
    for (const k of ['entete', 'liste', 'onglets'] as const) {
      expect(apres[k], `${largeur} px : ${k}`).toEqual(avant[k]);
    }
    await page.unroute('**/api/annuaire');
  }
});

// Révision E2E-807-r1 (D-311 (0) b, tag `tests-dep-robustesse-r2`) : assertion inerte `m.alice.id > 0` remplacée par
// la feuille d'Alice affichée avant « Choisir… » et retirée après.
test('E2E-807-r1 : « Choisir… » sélectionnable après un choix : état de la première ouverture, aucune écriture', async ({
  page,
  request,
}) => {
  const m = await mondeAutrui(request);
  await loginAsAdmin(page);
  const ecritures: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' && r.url().includes('/api/feuilles')) ecritures.push(r.url());
  });
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(adresseAutrui(S));
  await listeRessource(page).selectOption({ label: 'Alice 4B' });
  await expect(titreFeuilleDe(page, 'Alice 4B')).toBeVisible();
  await expect(listeRessource(page)).toHaveValue(String(m.alice.id));
  await expect(tableau(page).getByText('1 Tâche A', { exact: true })).toBeVisible();
  const invite = listeRessource(page).locator('option[value=""]');
  await expect(invite).toBeEnabled();
  await listeRessource(page).selectOption({ label: 'Choisir…' });
  await expect(page).toHaveURL(new RegExp(`/imputations\\?semaine=${S}$`));
  await expect(
    page.getByRole('heading', { name: 'Feuille de temps', level: 1, exact: true }),
  ).toBeVisible();
  await expect(page.getByText(MESSAGE_CHOIX)).toBeVisible();
  await expect(listeRessource(page)).toHaveValue('');
  await expect(tableau(page)).toHaveCount(0);
  await expect(titreFeuilleDe(page, 'Alice 4B')).toHaveCount(0);
  expect(ecritures).toEqual([]);
});

test('E2E-808 : « Choisir… » avec une saisie non enregistrée : confirmation ; « Annuler » garde tout, « Abandonner » rétablit l’état initial ; rien en base', async ({
  page,
  request,
}) => {
  const m = await mondeAutrui(request);
  await loginAsAdmin(page);
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(adresseAutrui(S, m.alice.id));
  const c = caseCharge(page, '1 Tâche A', 'lun. 12 janv.');
  await c.click();
  await c.fill('2');
  await listeRessource(page).selectOption({ label: 'Choisir…' });
  await expect(confirmation(page)).toBeVisible();
  await rester(page).click();
  await expect(confirmation(page)).toHaveCount(0);
  await expect(listeRessource(page)).toHaveValue(String(m.alice.id));
  await expect(page).toHaveURL(new RegExp(`ressource=${m.alice.id}`));
  await expect(c).toHaveValue('2');
  await listeRessource(page).selectOption({ label: 'Choisir…' });
  await expect(confirmation(page)).toBeVisible();
  await quitter(page).click();
  await expect(page).toHaveURL(new RegExp(`/imputations\\?semaine=${S}$`));
  await expect(page.getByText(MESSAGE_CHOIX)).toBeVisible();
  const r = await request.get(`/api/feuilles?semaine=${S}&ressource_id=${m.alice.id}`);
  const feuille = (await r.json()) as FeuilleApi;
  expect(feuille.lignes.flatMap((l) => l.imputations)).toEqual([]);
});

test('E2E-810 : administrateur ressource : « Choisir… » après un choix ramène sur lui-même (défaut), adresse sans ressource, aucune écriture', async ({
  page,
  request,
}) => {
  const m = await mondeAutrui(request);
  await page.setViewportSize({ width: 1440, height: 800 });
  await connecterAvec(page, EMAIL_ADMIN_RESSOURCE);
  const ecritures: string[] = [];
  page.on('request', (r) => {
    if (r.method() !== 'GET' && r.url().includes('/api/feuilles')) ecritures.push(r.url());
  });
  await page.goto(adresseAutrui(S));
  await expect(listeRessource(page)).toHaveValue(String(m.adminRessource.id));
  await listeRessource(page).selectOption({ label: 'Alice 4B' });
  await expect(titreFeuilleDe(page, 'Alice 4B')).toBeVisible();
  await listeRessource(page).selectOption({ label: 'Choisir…' });
  await expect(page).toHaveURL(new RegExp(`/imputations\\?semaine=${S}$`));
  await expect(listeRessource(page)).toHaveValue(String(m.adminRessource.id));
  await expect(
    page.getByRole('heading', { name: 'Feuille de temps', level: 1, exact: true }),
  ).toBeVisible();
  expect(ecritures).toEqual([]);
});

// Lot aide-pilotage (D-352 ; SPEC §12.7 points 14 et 17) : E2E-925 à E2E-928. Bouton « ? » des trois onglets du Pilotage.
// Révision D-358 (-r1, D-031, D-271) : AIP-1, AIP-3, E2E-925, E2E-926 portent le texte d'aide « Plan de charge » du point 34 (SPEC §12.7, D-356).
// Base « administrateur seul » avant et après chaque test. Contrat des écrans (phase verte) :
//   - bouton « Aide : <onglet> » (texte « ? », `aria-expanded`, `aria-controls`) ; encadré `role="group"` nommé du nom de
//     l'onglet, d'identifiant `aide-pilotage-<charge|arretes|ecarts>`, non modal ;
//   - « Plan de charge » : après « Exporter CSV » ; « Bilan à date » : après « Enregistrer un bilan » (aucun bilan) ;
//     « Analyse des écarts » : après la liste « Projet » (aucun projet), toujours dans la même rangée.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;
const ADRESSE = '/pilotage?onglet=charge&debut=2027-01';

const ONGLETS = [
  {
    nom: 'Plan de charge',
    id: 'charge',
    texte:
      'Charge ou coût de chaque ressource et de chaque projet sur la période choisie, 12 mois par défaut, recalculés à chaque lecture. Le leader métier voit la charge seulement, sans montants. Pour des chiffres figés à une date, voir Bilan à date.',
  },
  {
    nom: 'Bilan à date',
    id: 'arretes',
    texte:
      "Reporting de tous vos projets, avec des chiffres figés à une date : un bilan enregistré ne change plus, même si le planning ou les imputations évoluent. Administrateur et chef de projet ; seul l'administrateur supprime un bilan. Pour suivre un projet face à sa référence, voir Analyse des écarts.",
  },
  {
    nom: 'Analyse des écarts',
    id: 'ecarts',
    texte:
      'Un projet étudié dans le temps : sa charge et ses dates actuelles comparées à une version de référence enregistrée. Enregistrer une référence demande le droit de modifier le projet. Pour des chiffres de tous vos projets à une date, voir Bilan à date.',
  },
] as const;

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

const onglet = (page: Page, nom: string) => page.getByRole('tab', { name: nom, exact: true });
const aide = (page: Page, nom: string) =>
  page.getByRole('button', { name: `Aide : ${nom}`, exact: true });
const encadre = (page: Page, nom: string) => page.getByRole('group', { name: nom, exact: true });

/** Le bouton est dans la même rangée que `precedent`, entièrement à sa droite. */
async function apres(precedent: Locator, bouton: Locator): Promise<void> {
  await expect(precedent).toBeVisible();
  await expect(bouton).toBeVisible();
  const p = (await precedent.boundingBox())!;
  const b = (await bouton.boundingBox())!;
  expect(b.x).toBeGreaterThanOrEqual(p.x + p.width - 1);
  expect(Math.abs(b.y + b.height / 2 - (p.y + p.height / 2))).toBeLessThan(
    Math.max(p.height, b.height),
  );
}

test('E2E-925-r1 : administrateur : « ? » en bout de rangée dans chacun des trois onglets, texte exact à l’ouverture', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await apres(
    page.getByRole('link', { name: 'Exporter CSV', exact: true }),
    aide(page, 'Plan de charge'),
  );

  await onglet(page, 'Bilan à date').click();
  await expect(page).toHaveURL(/onglet=arretes/);
  await apres(
    page.getByRole('button', { name: 'Enregistrer un bilan', exact: true }),
    aide(page, 'Bilan à date'),
  );

  await onglet(page, 'Analyse des écarts').click();
  await expect(page).toHaveURL(/onglet=ecarts/);
  await apres(page.getByLabel('Projet', { exact: true }), aide(page, 'Analyse des écarts'));

  for (const o of ONGLETS) {
    await onglet(page, o.nom).click();
    const bouton = aide(page, o.nom);
    await expect(bouton).toHaveText('?');
    await expect(bouton).toHaveAttribute('aria-expanded', 'false');
    await bouton.click();
    await expect(bouton).toHaveAttribute('aria-expanded', 'true');
    const zone = encadre(page, o.nom);
    await expect(zone).toBeVisible();
    await expect(zone).toContainText(o.texte);
    await expect(bouton).toHaveAttribute('aria-controls', `aide-pilotage-${o.id}`);
    await bouton.click();
    await expect(zone).toHaveCount(0);
  }
});

test('E2E-926-r3 : leader métier : « ? » des seuls onglets vus, pas d’aide « Bilan à date »', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Leader 926', 'leader-926@aide.test', LEADER);
  await connecterAvec(page, 'leader-926@aide.test');
  await page.goto(ADRESSE);
  await expect(page.getByRole('tab')).toHaveText([
    'Plan de charge',
    'Analyse des écarts',
    'Occupation',
    'Sur mesure',
  ]);
  await apres(
    page.getByRole('link', { name: 'Exporter CSV', exact: true }),
    aide(page, 'Plan de charge'),
  );
  await expect(aide(page, 'Bilan à date')).toHaveCount(0);
  await aide(page, 'Plan de charge').click();
  await expect(encadre(page, 'Plan de charge')).toContainText(ONGLETS[0].texte);
  await onglet(page, 'Analyse des écarts').click();
  await apres(page.getByLabel('Projet', { exact: true }), aide(page, 'Analyse des écarts'));
  await aide(page, 'Analyse des écarts').click();
  await expect(encadre(page, 'Analyse des écarts')).toContainText(ONGLETS[2].texte);
});

test('E2E-927 : clavier, fermetures, un seul encadré, aucun appel réseau, rien de mémorisé', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  const bouton = aide(page, 'Plan de charge');
  const zone = encadre(page, 'Plan de charge');
  const requetes: string[] = [];

  await bouton.focus();
  page.on('request', (r) => requetes.push(r.url()));
  await page.keyboard.press('Enter');
  await expect(bouton).toHaveAttribute('aria-expanded', 'true');
  await expect(zone).toBeVisible();
  await expect(page.locator('[id^="aide-pilotage-"]')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(zone).toHaveCount(0);
  await expect(bouton).toBeFocused();
  await expect(bouton).toHaveAttribute('aria-expanded', 'false');

  await bouton.click();
  await expect(zone).toBeVisible();
  await bouton.click();
  await expect(zone).toHaveCount(0);

  await bouton.click();
  await expect(zone).toBeVisible();
  await page.getByRole('heading', { name: 'Pilotage', exact: true }).click();
  await expect(zone).toHaveCount(0);
  expect(requetes.filter((u) => u.includes('/api/'))).toEqual([]);

  await bouton.click();
  await expect(zone).toBeVisible();
  await onglet(page, 'Bilan à date').click();
  await expect(page.locator('[id^="aide-pilotage-"]')).toHaveCount(0);
  await expect(aide(page, 'Bilan à date')).toHaveAttribute('aria-expanded', 'false');

  await page.goto(ADRESSE);
  await expect(aide(page, 'Plan de charge')).toHaveAttribute('aria-expanded', 'false');
});

test('E2E-928 : encadré ouvert, trois onglets, 1440 et 1024 px : pas de défilement horizontal, encadré dans la fenêtre', async ({
  page,
}) => {
  await loginAsAdmin(page);
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.goto(ADRESSE);
    for (const o of ONGLETS) {
      await onglet(page, o.nom).click();
      await aide(page, o.nom).click();
      const zone = encadre(page, o.nom);
      await expect(zone).toBeVisible();
      const b = (await zone.boundingBox())!;
      expect(b.x, `${o.nom} ${largeur}`).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width, `${o.nom} ${largeur}`).toBeLessThanOrEqual(largeur);
      const defile = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(defile, `${o.nom} ${largeur}`).toBe(false);
      await page.keyboard.press('Escape');
    }
  }
});

// Lot repli-gantt (D-504 ; SPEC §6 « Repli des activités dans le Gantt d'un projet ») : E2E-1181 à E2E-1183.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { activiteAvec, calculer, monde3b } from './lot3b-helpers.js';
import { J06, remettreAdminSeul } from './lot3c-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul);

const tableau = (page: Page) => page.getByRole('region', { name: 'Tableau du Gantt', exact: true });
const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });
const ligne = (page: Page, id: number) => tableau(page).locator(`[data-ligne-element="${id}"]`);
const barre = (page: Page, id: number) => page.locator(`svg [data-element-id="${id}"]`);
/** Identifiants des éléments affichés dans le tableau, dans l'ordre. */
const lignes = (page: Page) =>
  tableau(page)
    .locator('[data-ligne-element]')
    .evaluateAll((l) => l.map((x) => Number(x.getAttribute('data-ligne-element'))));
const largeurSvg = (page: Page) => page.locator('svg[data-zoom]').getAttribute('width');

/** Lot (Étude (Relevé d'Alice), Plan d'Alice) ; Suite d'Alice, après Relevé. */
async function monde(request: APIRequestContext, suffixe: string) {
  const m = await monde3b(request, suffixe, ['Alice']);
  const lot = await activiteAvec(request, m.projet.id, 'Lot');
  const etude = await activiteAvec(request, m.projet.id, 'Étude', { parent_id: lot.id });
  const releve = await activiteAvec(request, m.projet.id, 'Relevé', { parent_id: etude.id });
  const plan = await activiteAvec(request, m.projet.id, 'Plan', { parent_id: lot.id });
  const suite = await activiteAvec(request, m.projet.id, 'Suite');
  for (const a of [releve, plan, suite]) await m.api.assignation(a.id, m.gens.Alice!.id, 2);
  const lien = await request.post(`/api/projets/${m.projet.id}/dependances`, {
    data: { predecesseur_id: releve.id, successeur_id: suite.id, type: 'FD', delai: 0 },
  });
  expect(lien.ok()).toBeTruthy();
  await calculer(request, [m.projet.id]);
  const { id: lienId } = (await lien.json()) as { id: number };
  return { ...m, lot, etude, releve, plan, suite, lienId };
}

test('E2E-1181-r1 : Gantt d’un projet replié à l’ouverture ; déplier, tout déplier, tout replier ; de nouveau replié après rechargement', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E1181');
  const { lot, etude, releve, plan, suite } = m;
  await loginAsAdmin(page);
  await page.goto(`/projets/${m.projet.id}?onglet=gantt`);
  await expect(ligne(page, lot.id)).toBeVisible();
  expect(await lignes(page)).toEqual([lot.id, suite.id]);
  await expect(barre(page, lot.id)).toHaveCount(1);
  await expect(barre(page, releve.id)).toHaveCount(0);
  const lien = page.locator(`svg [data-lien-id="${m.lienId}"]`);
  await expect(lien).toHaveCount(0);
  await expect(bouton(page, 'Déplier Lot')).toHaveAttribute('aria-expanded', 'false');
  await expect(bouton(page, 'Déplier Suite')).toHaveCount(0);
  const largeur = await largeurSvg(page);

  await bouton(page, 'Déplier Lot').click();
  await expect(bouton(page, 'Replier Lot')).toHaveAttribute('aria-expanded', 'true');
  await expect(bouton(page, 'Replier Lot')).toBeFocused();
  expect(await lignes(page)).toEqual([lot.id, etude.id, plan.id, suite.id]);
  await expect(barre(page, plan.id)).toHaveCount(1);

  await bouton(page, 'Tout déplier').click();
  expect(await lignes(page)).toEqual([lot.id, etude.id, releve.id, plan.id, suite.id]);
  await expect(barre(page, releve.id)).toHaveCount(1);
  await expect(lien).not.toHaveCount(0);
  expect(await largeurSvg(page)).toBe(largeur);

  await bouton(page, 'Tout replier').click();
  expect(await lignes(page)).toEqual([lot.id, suite.id]);
  await expect(bouton(page, 'Tout déplier')).toBeVisible();

  await bouton(page, 'Tout déplier').click();
  await page.reload();
  await expect(ligne(page, lot.id)).toBeVisible();
  expect(await lignes(page)).toEqual([lot.id, suite.id]);

  // Retour sur l'onglet sans rechargement : de nouveau replié.
  await bouton(page, 'Tout déplier').click();
  await page.getByRole('tab', { name: 'Planning', exact: true }).click();
  await page.getByRole('tab', { name: 'Gantt', exact: true }).click();
  await expect(ligne(page, lot.id)).toBeVisible();
  expect(await lignes(page)).toEqual([lot.id, suite.id]);

  // Modèle : même repli.
  const modele = await m.api.modele('MOD-1181', 'Modèle 1181');
  const phase = await activiteAvec(request, modele.id, 'Phase');
  const fille = await activiteAvec(request, modele.id, 'Fille', { parent_id: phase.id });
  await page.goto(`/projets/${modele.id}?onglet=gantt`);
  await expect(ligne(page, phase.id)).toBeVisible();
  expect(await lignes(page)).toEqual([phase.id]);
  await bouton(page, 'Déplier Phase').click();
  expect(await lignes(page)).toEqual([phase.id, fille.id]);

  // Projet sans activité parente : ni bouton de ligne, ni « Tout déplier ».
  const plat = await monde3b(request, 'E1181B', []);
  const seule = await activiteAvec(request, plat.projet.id, 'Seule');
  await page.goto(`/projets/${plat.projet.id}?onglet=gantt`);
  await expect(ligne(page, seule.id)).toBeVisible();
  await expect(tableau(page).getByRole('button', { name: /^(Déplier|Replier) / })).toHaveCount(0);
  await expect(bouton(page, 'Tout déplier')).toHaveCount(0);
  await expect(bouton(page, 'Tout replier')).toHaveCount(0);
});

test('E2E-1182 : sous-activité créée par le menu, puis ligne lâchée dans une activité : l’activité se déplie', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E1182');
  const vide = await activiteAvec(request, m.projet.id, 'Vide');
  await loginAsAdmin(page);
  await page.goto(`/projets/${m.projet.id}?onglet=gantt`);
  await expect(ligne(page, m.lot.id)).toBeVisible();

  await ligne(page, m.lot.id).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Nouvelle sous-activité', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Nouvelle sous-activité' });
  await d.getByLabel('Nom', { exact: true }).fill('Fille');
  await d.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(bouton(page, 'Fille')).toBeVisible();
  await expect(bouton(page, 'Replier Lot')).toBeVisible();
  // Étude, dont rien n'a demandé l'ouverture, reste repliée.
  await expect(bouton(page, 'Déplier Étude')).toBeVisible();

  const poignee = (await ligne(page, m.suite.id).locator('[data-poignee-ligne]').boundingBox())!;
  const cible = (await ligne(page, vide.id).boundingBox())!;
  await page.mouse.move(poignee.x + poignee.width / 2, poignee.y + poignee.height / 2);
  await page.mouse.down();
  await page.mouse.move(cible.x + 40, cible.y + cible.height / 2, { steps: 12 });
  await expect(ligne(page, vide.id)).toHaveAttribute('data-insertion', 'dans');
  await page.mouse.up();
  // La ligne lâchée a la réponse « refus » ou « rechargement » : seul le succès la place sous « Vide ».
  await expect(bouton(page, 'Replier Vide')).toBeVisible();
  await expect.poll(async () => (await lignes(page)).slice(-2)).toEqual([vide.id, m.suite.id]);
});

test('E2E-1183-r1 : « ?activite= » d’une sous-activité déplie ses parents ; ↑ et ↓ sautent les éléments masqués', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E1183');
  await loginAsAdmin(page);
  await page.goto(`/projets/${m.projet.id}?onglet=gantt&activite=${m.releve.id}`);
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await expect(d).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(d).toHaveCount(0);
  await expect(barre(page, m.releve.id)).toHaveCount(1);
  expect(await lignes(page)).toEqual([m.lot.id, m.etude.id, m.releve.id, m.plan.id, m.suite.id]);

  // La barre active repliée n'est plus active : la redéplier ne ramène pas le calendrier dessus.
  const anneaux = page.locator('svg [data-anneau-element]');
  await expect(anneaux).toHaveCount(1);
  await bouton(page, 'Replier Lot').click();
  await bouton(page, 'Déplier Lot').click();
  await expect(barre(page, m.releve.id)).toHaveCount(1);
  await expect(anneaux).toHaveCount(0);

  await bouton(page, 'Replier Lot').click();
  const annonce = page.locator('[data-annonce-gantt]');
  const calendrier = page.getByRole('region', { name: 'Calendrier du Gantt', exact: true });
  await calendrier.focus();
  await calendrier.press('ArrowDown');
  await expect(annonce).toContainText('Lot');
  await calendrier.press('ArrowDown');
  await expect(annonce).toContainText('Suite');
  await calendrier.press('ArrowUp');
  await expect(annonce).toContainText('Lot');
});

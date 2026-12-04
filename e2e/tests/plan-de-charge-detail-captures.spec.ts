// Captures du lot dette-1 (D-334) : E2E-893 (révision D-339 : « Par ressource », plus de liste « Vue »). Plan de charge à 1440 et 1024 px, les
// trois niveaux de lignes (ressource, projet, activité) dépliés. Fichiers `e2e/captures/plan-de-charge-detail-
// {1440,1024}.png` (non suivis par git ; l'image est relue visuellement : la hauteur des trois niveaux n'est pas fixée
// par docs/ui.md, aucune assertion de hauteur).
import { expect, test } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';
import { cheminCapture } from './captures.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

test('E2E-893-r1 : captures : Plan de charge, « Par ressource » dépliée à 1440 et 1024 px (trois niveaux de lignes visibles)', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 893', 'chef-893@pcd.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice 893', 'alice-893@pcd.test', 'ressource', true);
  const projet = await api.projet('DET-893', 'Projet détail 893', chef.id);
  await api.affectation(projet.id, alice.id);
  const activite = await activiteAvec(request, projet.id, 'Analyse 893');
  await api.assignation(activite.id, alice.id, 2);
  await calculer(request, [projet.id]);

  await loginAsAdmin(page);
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.goto('/pilotage?onglet=charge&debut=2027-01');
    const tableau = page.getByRole('table', { name: 'Plan de charge' });
    await expect(tableau).toBeVisible();
    const ressource = page.getByRole('button', { name: 'Déplier Alice 893', exact: true });
    await ressource.click();
    await page
      .getByRole('button', { name: 'Déplier Projet détail 893 de Alice 893', exact: true })
      .click();
    const ligne = (texte: string) => tableau.locator('tbody tr').filter({ hasText: texte }).first();
    await expect(ligne('1 Analyse 893')).toBeVisible();
    for (const texte of ['Alice 893', 'Projet détail 893', '1 Analyse 893']) {
      await expect(ligne(texte)).toBeVisible();
    }
    await page.screenshot({ path: cheminCapture(`plan-de-charge-detail-${largeur}.png`) });
  }
});

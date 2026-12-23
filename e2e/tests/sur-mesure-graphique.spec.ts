// Lot sur-mesure-4 (D-511 ; SPEC §12.8 point 15) : E2E-1193. Nombre de personnes par mois, aires et histogramme empilés.
// Imputations passées par SQL (J est la date réelle du serveur) ; période personnalisée sur 2026.
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec } from './lot3b-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

test('E2E-1193 : personnes par projet et par mois : aires, légende, valeurs au survol et au clavier, histogramme, largeurs, mode sombre, retrait', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef GR', 'chef@gr.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice GR', 'alice@gr.test', 'ressource', true);
  const bob = await api.utilisateur('Bob GR', 'bob@gr.test', 'ressource', true);
  const imputations: [number, string][] = [];
  for (const [code, qui, mois] of [
    ['GR1', [alice.id, bob.id], ['2026-01-12', '2026-02-10', '2026-03-10']],
    ['GR2', [alice.id], ['2026-02-11', '2026-03-11']],
  ] as const) {
    const p = await api.projet(code, `Projet ${code}`, chef.id);
    const a = await activiteAvec(request, p.id, 'Lot');
    for (const r of qui) {
      await api.affectation(p.id, r);
      const s = await api.assignation(a.id, r, 0);
      for (const jour of mois) imputations.push([s.id, jour]);
    }
  }
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    for (const i of imputations) {
      await client.query(
        'INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, $2, 0.5)',
        i,
      );
    }
  } finally {
    await client.end();
  }

  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=sur-mesure');
  await page
    .getByLabel('Vue', { exact: true })
    .selectOption({ label: 'Personnes par projet et par mois' });
  await expect(page).toHaveURL(/valeur=personnes&colonnes=mois&periode=exercice&graphique=aires/);
  await page.getByLabel('Période', { exact: true }).selectOption({ label: 'Toute la durée' });

  const figure = page.getByRole('figure', { name: 'Nombre de personnes, aires empilées' });
  const trace = figure.getByRole('application');
  await expect(figure.locator('[data-serie]')).toHaveCount(2);
  await expect(figure.getByRole('listitem')).toHaveText(['GR1 · Projet GR1', 'GR2 · Projet GR2']);
  await expect(
    figure.getByText('Une personne présente dans plusieurs séries est empilée dans chacune'),
  ).toBeVisible();
  // Le tableau reste sous le graphique ; « Total » compte chaque personne une fois.
  await expect(
    page.getByRole('table', { name: 'Tableau sur mesure' }).locator('tfoot tr'),
  ).toHaveText(/Total2222/);

  // Survol du dernier mois, puis clavier : mois précédent.
  const boite = (await trace.boundingBox())!;
  await page.mouse.move(boite.x + boite.width - 20, boite.y + boite.height / 2);
  const bulle = figure.getByRole('status');
  await expect(bulle).toContainText('2026/03');
  await expect(bulle).toContainText('GR1 · Projet GR1');
  await page.mouse.move(0, 0);
  await expect(bulle).toBeEmpty();
  await trace.focus();
  await page.keyboard.press('ArrowRight');
  await expect(bulle).toContainText('2026/01');
  await page.keyboard.press('ArrowRight');
  await expect(bulle).toContainText('2026/02');

  await page.getByLabel('Graphique', { exact: true }).selectOption({ label: 'Histogramme empilé' });
  const histogramme = page.getByRole('figure', {
    name: 'Nombre de personnes, histogramme empilé',
  });
  // GR1 : 3 mois ; GR2 : 2 mois (rien en janvier).
  await expect(histogramme.locator('[data-serie]')).toHaveCount(5);
  for (const mode of ['clair', 'sombre']) {
    await page.evaluate((m) => {
      if (m === 'sombre') document.documentElement.dataset.mode = m;
      else delete document.documentElement.dataset.mode;
    }, mode);
    // Couleurs réellement appliquées (la feuille de style construite doit contenir les neuf teintes).
    const teintes = await histogramme
      .locator('[data-serie]')
      .evaluateAll((l) => [...new Set(l.map((e) => getComputedStyle(e).fill))]);
    expect(teintes, mode).toEqual(
      mode === 'clair'
        ? ['rgb(37, 125, 224)', 'rgb(244, 114, 48)']
        : ['rgb(51, 140, 237)', 'rgb(231, 102, 36)'],
    );
    for (const largeur of [1440, 1024]) {
      await page.setViewportSize({ width: largeur, height: 900 });
      await expect
        .poll(async () => (await histogramme.getByRole('application').boundingBox())!.width)
        .toBeLessThan(largeur - 224);
      const debord = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(debord, `${mode} ${largeur}`).toBeLessThanOrEqual(0);
    }
  }

  await page.getByLabel('Découpage', { exact: true }).selectOption({ label: 'Par projet' });
  await expect(page.getByRole('figure')).toHaveCount(0);
  await expect(page).not.toHaveURL(/graphique=/);
  await page.getByLabel('Graphique', { exact: true }).selectOption({ label: 'Aires empilées' });
  await expect(page).toHaveURL(/colonnes=mois&graphique=aires/);
  await expect(page.getByRole('figure')).toBeVisible();
});

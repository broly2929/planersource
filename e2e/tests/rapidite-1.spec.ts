// Lot rapidite-1 (D-412 (0), (4), SEC-41) : E2E-1017. Verrou de planification tenu plus de 5 s : l'écran affiche
// « Calcul en cours, réessayez » à l'endroit des autres refus, sans perdre la saisie ; verrou rendu, l'ajout réussit.
// Base « administrateur seul » avant et après le test ; données préparées par l'API, geste à l'écran.
import { expect, test, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec } from './lot3b-helpers.js';
import { J06, remettreAdminSeul } from './lot3c-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul);

const region = (d: Locator, nom: string) => d.getByRole('region', { name: nom, exact: true });

async function choisir(l: Locator, option: { label: string }) {
  await l.click();
  await l.selectOption(option);
  await l.blur();
}

async function ouvrirModif(page: Page, projetId: number, nom: string) {
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await expect(d).toBeVisible();
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  return d;
}

test('E2E-1017 : verrou tenu : « Calcul en cours, réessayez » dans la section, choix gardé ; verrou rendu : dépendance ajoutée', async ({
  page,
  request,
}) => {
  test.setTimeout(60000);
  const api = await preparer(request);
  const me = (await (await request.get('/api/auth/me')).json()) as { id: number };
  const p = await api.projet('RAP-1', 'Projet rapidité', me.id);
  await activiteAvec(request, p.id, 'Étude');
  await activiteAvec(request, p.id, 'Réalisation');
  await loginAsAdmin(page);
  const d = await ouvrirModif(page, p.id, 'Réalisation');
  const sect = region(d, 'Prédécesseurs');
  const liste = sect.getByLabel('Prédécesseur à ajouter', { exact: true });
  await expect(liste.locator('option', { hasText: '1 Étude' })).toHaveCount(1);
  await choisir(liste, { label: '1 Étude' });

  const verrou = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await verrou.connect();
  try {
    await verrou.query('BEGIN');
    await verrou.query("SELECT pg_advisory_xact_lock(hashtext('planning_graphe'))");
    await sect.getByRole('button', { name: 'Ajouter un prédécesseur', exact: true }).click();
    await expect(sect.getByText('Calcul en cours, réessayez', { exact: true })).toBeVisible({
      timeout: 15000,
    });
    // la saisie est gardée : l'élément choisi reste choisi, aucune dépendance listée
    await expect(liste).toHaveValue(/\d+/);
    await expect(liste.locator('option:checked')).toHaveText('1 Étude');
    await expect(sect.getByRole('listitem')).toHaveCount(0);
  } finally {
    await verrou.query('ROLLBACK');
    await verrou.end();
  }
  await sect.getByRole('button', { name: 'Ajouter un prédécesseur', exact: true }).click();
  await expect(sect.getByRole('listitem')).toHaveCount(1);
  await expect(sect.getByRole('listitem')).toContainText('Étude');
  await expect(sect.getByText('Calcul en cours, réessayez', { exact: true })).toHaveCount(0);
  // effet dans l'écran consommateur : la dépendance est lue par l'API du projet
  const deps = (await (await request.get(`/api/projets/${p.id}/dependances`)).json()) as unknown[];
  expect(deps).toHaveLength(1);
});

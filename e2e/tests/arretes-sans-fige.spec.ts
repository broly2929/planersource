// Révision -r1 (D-271) : le nettoyage de fin de test supprime d'abord les taux (clé étrangère), comme les autres specs.
// Lot dette-3a (D-360 ; SPEC §12.7 points 13 et 30) : E2E-951. Bilan à date lu avec un mois de départ (12/2026) avant
// le premier mois des lignes de l'arrêté (01/2027) : le mois sans disponible figé n'a pas de disponible (« — »),
// jamais un 0 recalculé. Base « administrateur seul » avant et après ; données posées par l'API ; horloge figée au
// 06/01/2027. Monde : Alice (taux 600) : « Analyse » 2 j en janvier 2027 sur TP1.
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

async function remettre(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('DELETE FROM taux_journalier');
  } finally {
    await client.end();
  }
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettre);

const bilan = (page: Page) => page.getByRole('table', { name: 'Bilan' });
/** Les 12 cellules de mois d'une ligne (les dernières cellules de la ligne). */
async function cellulesMois(page: Page, ligne: ReturnType<Page['locator']>) {
  const tds = ligne.locator('td');
  const n = await tds.count();
  return { tds, premier: n - 12 };
}

test('E2E-951-r1 : Bilan à date, mois de départ 12/2026 avant le premier mois figé : « Disponible » à « — » en 12/2026, valeurs figées ensuite, cellule de la ressource sans disponible ni écart', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 951', 'chef-951@asf.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice 951', 'alice-951@asf.test', 'ressource', true);
  const t = await request.post(`/api/utilisateurs/${alice.id}/taux`, {
    data: { debut: '2000-01-01', montant: 600 },
  });
  expect(t.status(), await t.text()).toBe(201);
  const p1 = await api.projet('TP1-951', 'Projet un 951', chef.id);
  await api.affectation(p1.id, alice.id);
  const act = await activiteAvec(request, p1.id, 'Analyse 951');
  await api.assignation(act.id, alice.id, 2);
  await calculer(request, [p1.id]);
  const r = await request.post('/api/arretes', {
    data: { nom: 'Bilan 951', date_arrete: '2026-11-30' },
  });
  expect(r.status(), await r.text()).toBe(201);
  const { id } = (await r.json()) as { id: number };

  await loginAsAdmin(page);
  await page.goto(`/pilotage?onglet=arretes&debut=2026-12&arrete=${id}`);
  await expect(bilan(page)).toBeVisible();
  const mois = (await bilan(page).getByRole('columnheader').allTextContents())
    .map((x) => x.trim())
    .filter((x) => /^\d{2}\/\d{4}$/.test(x));
  expect(mois[0]).toBe('12/2026');
  expect(mois).toHaveLength(12);

  const disponible = bilan(page)
    .locator('tbody tr')
    .filter({ has: page.getByRole('rowheader', { name: 'Disponible', exact: true }) });
  await expect(disponible).toHaveCount(1);
  const d = await cellulesMois(page, disponible);
  await expect(d.tds.nth(d.premier)).toHaveText('—');
  await expect(d.tds.nth(d.premier + 1)).toHaveText('21');
  await expect(d.tds.nth(d.premier + 2)).toHaveText('20');

  const ressource = bilan(page)
    .locator('tbody tr')
    .filter({ has: page.getByRole('rowheader', { name: /Alice 951/ }) })
    .first();
  const c = await cellulesMois(page, ressource);
  // 12/2026 : pas de disponible figé, donc ni disponible ni écart, aucune surcharge.
  const avant = c.tds.nth(c.premier);
  await expect(avant).toHaveAttribute('title', 'Charge 0 j');
  await expect(avant).not.toContainText('surcharge');
  // 01/2027 : disponible figé, titre complet.
  await expect(c.tds.nth(c.premier + 1)).toHaveAttribute(
    'title',
    'Charge 2 j, disponible 21 j, écart 19 j',
  );
});

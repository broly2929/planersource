// Lot sur-mesure-3 (D-510 ; SPEC §12.8 point 14) : E2E-1192. Découpage par jalon et par maturité, plusieurs Alpha.
// Imputations passées et dates des jalons par SQL (J est la date réelle du serveur) ; la vue est créée par l'écran.
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec } from './lot3b-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

async function enBase(sql: string, valeurs: unknown[] = []): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query(sql, valeurs);
  } finally {
    await client.end();
  }
}
async function remettre(): Promise<void> {
  await enBase('DELETE FROM vue_sur_mesure');
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettre);

const table = (page: Page) => page.getByRole('table', { name: 'Tableau sur mesure' });
const liste = (page: Page, nom: string) => page.getByLabel(nom, { exact: true });
const rangee = (page: Page, i: number) =>
  table(page)
    .locator('tr')
    .nth(i)
    .locator('th, td:not([aria-hidden])')
    .evaluateAll((cs) => cs.map((c) => (c.textContent ?? '').trim()));

test('E2E-1192 : plusieurs Alpha : par jalon, par maturité, choix des jalons, rechargement, vue enregistrée', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef JA', 'chef@ja.test', 'chef_de_projet');
  const alice = await api.utilisateur('Alice JA', 'alice@ja.test', 'ressource', true);
  const p = await api.projet('JA1', 'Projet JA', chef.id);
  await api.affectation(p.id, alice.id);
  const a = await activiteAvec(request, p.id, 'Lot');
  const s = await api.assignation(a.id, alice.id, 0);
  for (const [i, [nom, date]] of [
    ['Alpha 1', '2026-01-31'],
    ['Revue', '2026-02-15'],
    ['Alpha 2', '2026-02-28'],
    ['Beta', '2026-03-31'],
  ].entries()) {
    await enBase(
      `WITH e AS (INSERT INTO element (projet_id, type, rang, nom) VALUES ($1, 'jalon', $2, $3) RETURNING id)
       INSERT INTO jalon (id, date_planifiee) SELECT id, $4 FROM e`,
      [p.id, 50 + i, nom, date],
    );
  }
  await enBase(
    `INSERT INTO imputation (assignation_id, jour, charge)
     VALUES ($1, '2026-01-12', 1), ($1, '2026-02-10', 2), ($1, '2026-02-20', 3), ($1, '2026-03-10', 4), ($1, '2026-04-10', 5)`,
    [s.id],
  );
  await loginAsAdmin(page);
  await page.goto('/pilotage?onglet=sur-mesure');
  await liste(page, 'Vue').selectOption({ label: 'Temps imputé par jalon' });
  await expect
    .poll(() => rangee(page, 0))
    .toEqual([
      'Projet',
      'Équipe',
      'Activité',
      'Sous-activité',
      'Alpha 1',
      'Revue',
      'Alpha 2',
      'Beta',
      'Après le dernier jalon',
      'Total',
    ]);
  expect((await rangee(page, 1)).slice(4)).toEqual(['1', '2', '3', '4', '5', '15']);

  await liste(page, 'Découpage').selectOption({ label: 'Par maturité' });
  await page.getByRole('button', { name: 'Jalons : tous' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Alpha', exact: true }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Beta', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Jalons : 2 choisis' })).toBeFocused();
  // La revue ne compte plus : ses 2 jours passent à l'Alpha suivante.
  const attendu = ['Alpha', 'Beta', 'Après le dernier jalon', 'Total'];
  await expect.poll(async () => (await rangee(page, 0)).slice(4)).toEqual(attendu);
  expect((await rangee(page, 1)).slice(4)).toEqual(['6', '4', '5', '15']);
  await expect(page).toHaveURL(/colonnes=maturite&maturite=Alpha&maturite=Beta/);
  await page.reload();
  await expect.poll(async () => (await rangee(page, 0)).slice(4)).toEqual(attendu);

  await page.getByRole('button', { name: 'Enregistrer la vue', exact: true }).click();
  const dialogue = page.getByRole('dialog', { name: 'Enregistrer la vue' });
  await dialogue.getByLabel('Nom').fill('Livraisons');
  await dialogue.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dialogue).toBeHidden();
  await page.goto('/pilotage?onglet=sur-mesure');
  await liste(page, 'Vue').selectOption({ label: 'Livraisons' });
  await expect.poll(async () => (await rangee(page, 0)).slice(4)).toEqual(attendu);

  await page.getByRole('button', { name: 'Jalons : 2 choisis' }).click();
  await page.getByRole('menuitemcheckbox', { name: 'Tous les jalons' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Jalons : tous' })).toBeVisible();
  await liste(page, 'Découpage').selectOption({ label: 'Par mois' });
  await expect(page.getByRole('button', { name: /^Jalons : / })).toHaveCount(0);
  await expect(page).not.toHaveURL(/maturite=/);
});

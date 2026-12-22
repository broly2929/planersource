// Lot situation (D-495) : situation datée d'une personne, à l'écran. E2E-1163.
// Valeurs recopiées de SPEC §3 « Situation datée d'une personne (situation, D-495) » points 2 et 6.
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { cellule } from './lot6a-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

async function remettre(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('DELETE FROM taux_equipe');
  } finally {
    await client.end();
  }
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettre);

test('E2E-1163 : période dans l’ancienne équipe puis fiche changée : le taux du jour suit la période ; modifiée, chevauchement refusé, supprimée', async ({
  page,
  request,
}) => {
  await page.clock.setFixedTime('2027-01-06T10:00:00');
  const api = await preparer(request);
  const ancienne = await api.equipe('Ancienne 1163');
  const nouvelle = await api.equipe('Nouvelle 1163');
  for (const [id, montant] of [
    [ancienne.id, 400],
    [nouvelle.id, 300],
  ]) {
    const r = await request.post(`/api/equipes/${id}/taux`, {
      data: { debut: '2026-01-01', montant },
    });
    expect(r.status(), await r.text()).toBe(201);
  }
  const u = await api.utilisateur('Zed 1163', 'zed-1163@example.test', 'ressource', true);
  await request.patch(`/api/utilisateurs/${u.id}`, { data: { equipe_id: ancienne.id } });
  await loginAsAdmin(page);
  await page.goto('/utilisateurs');
  const table = page.getByRole('table', { name: 'Liste des utilisateurs' });
  await page.getByRole('button', { name: 'Modifier Zed 1163', exact: true }).click();
  const fiche = page.getByRole('dialog', { name: 'Modifier Zed 1163' });
  const section = fiche.getByRole('region', { name: 'Situation' });
  await expect(section.getByText('Aucune situation.')).toBeVisible();

  await section.getByRole('button', { name: 'Ajouter une situation' }).click();
  const ajout = page.getByRole('dialog', { name: 'Nouvelle situation' });
  await ajout.getByLabel('Du', { exact: true }).fill('2026/01/01');
  await ajout.getByLabel('Au', { exact: true }).fill('2027/01/31');
  await ajout.getByLabel('Interne ou externe').selectOption({ label: 'Externe' });
  await ajout.getByLabel('Poste').fill('Testeur');
  await ajout.getByLabel('Équipe', { exact: true }).selectOption({ label: 'Ancienne 1163' });
  await ajout.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(ajout).toBeHidden();
  const ligne = section.getByRole('row').nth(1);
  await expect(ligne).toContainText('2026/01/01');
  await expect(ligne).toContainText('2027/01/31');
  await expect(ligne).toContainText('Externe');
  await expect(ligne).toContainText('Testeur');
  await expect(ligne).toContainText('Ancienne 1163');

  await fiche.getByLabel('Équipe', { exact: true }).selectOption({ label: 'Nouvelle 1163' });
  await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(fiche).toBeHidden();
  await expect(await cellule(table, 'Zed 1163', 'Équipe')).toHaveText('Nouvelle 1163');
  await expect(await cellule(table, 'Zed 1163', 'Taux du jour')).toHaveText(
    /^400,00.€ \(équipe\)$/,
  );

  await page.getByRole('button', { name: 'Modifier Zed 1163', exact: true }).click();
  await section.getByRole('button', { name: 'Ajouter une situation' }).click();
  await ajout.getByLabel('Du', { exact: true }).fill('2027/01/31');
  await ajout.getByLabel('Poste').fill('Chef');
  await ajout.getByRole('button', { name: 'Ajouter', exact: true }).click();
  await expect(ajout.getByText('Cette période chevauche une autre situation.')).toBeVisible();
  await ajout.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await expect(ajout).toBeHidden();

  await section.getByRole('button', { name: 'Modifier la situation du 2026/01/01' }).click();
  const modif = page.getByRole('dialog', { name: 'Modifier la situation' });
  await modif.getByLabel('Interne ou externe').selectOption({ label: 'Interne' });
  await modif.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(modif).toBeHidden();
  await expect(ligne).toContainText('Interne');

  await section.getByRole('button', { name: 'Supprimer la situation du 2026/01/01' }).click();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(section.getByText('Aucune situation.')).toBeVisible();
});

test('E2E-1167 : personne avec une situation : « Ressource planifiable » décochée est refusé, avec sa raison', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const u = await api.utilisateur('Zed 1167', 'zed-1167@example.test', 'ressource', true);
  const r = await request.post(`/api/utilisateurs/${u.id}/situations`, {
    data: { debut: '2027-01-01', statut: 'externe' },
  });
  expect(r.status(), await r.text()).toBe(201);
  await loginAsAdmin(page);
  await page.goto('/utilisateurs');
  await page.getByRole('button', { name: 'Modifier Zed 1167', exact: true }).click();
  const fiche = page.getByRole('dialog', { name: 'Modifier Zed 1167' });
  await fiche.getByRole('checkbox', { name: 'Ressource planifiable' }).uncheck();
  await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(
    fiche.getByText('Cet utilisateur a une situation : il reste ressource.'),
  ).toBeVisible();
});

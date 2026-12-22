// Lot equipe-activite (D-494) : assigner toute une équipe à une activité. E2E-1161, E2E-1162.
// Valeurs recopiées de SPEC §3 « Assigner une équipe à une activité (equipe-activite, D-494) » point 6.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { notification } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

/** Chef de P, activité « Étude » ; équipe « Dév » : Alice affectée à P, Bob non affecté. */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const emailChef = `chef-${s.toLowerCase()}@example.test`;
  const chef = await api.utilisateur(`Chef ${s}`, emailChef, 'chef_de_projet');
  const projet = await api.projet(`P-${s}`, `Projet ${s}`, chef.id);
  const eq = await api.equipe(`Dév ${s}`);
  const gens: Record<string, number> = {};
  for (const nom of ['Alice', 'Bob']) {
    const email = `${nom.toLowerCase()}-${s.toLowerCase()}@example.test`;
    const u = await api.utilisateur(`${nom} ${s}`, email, 'ressource', true);
    gens[nom] = u.id;
    const r = await request.patch(`/api/utilisateurs/${u.id}`, { data: { equipe_id: eq.id } });
    expect(r.status(), await r.text()).toBe(200);
  }
  const r = await request.post(`/api/projets/${projet.id}/affectations`, {
    data: { ressource_id: gens.Alice },
  });
  expect(r.status(), await r.text()).toBe(201);
  await api.activite(projet.id, 'Étude');
  return { emailChef, projet };
}

const dialogue = (page: Page) => page.getByRole('dialog', { name: 'Assigner une ressource' });
const CASE = 'Affecter aussi au projet les membres qui n’y sont pas';

test('E2E-1161 : équipe choisie, 4 j par personne : Alice et Bob assignés, Bob affecté au projet', async ({
  page,
  request,
}) => {
  const s = 'E2E1161';
  const m = await monde(request, s);
  await connecterAvec(page, m.emailChef);
  await page.goto(`/projets/${m.projet.id}?onglet=planning`);
  await page.getByRole('button', { name: 'Assigner une ressource à Étude', exact: true }).click();
  const d = dialogue(page);
  await d.getByLabel('Ressource').selectOption({ label: `Équipe Dév ${s} (tous ses membres)` });
  await expect(d.getByRole('checkbox', { name: CASE })).toBeChecked();
  await d.getByLabel('Charge par personne (j)').fill('4');
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(notification(page, '2 ressources assignées. 1 affectée au projet.')).toBeVisible();
  for (const nom of ['Alice', 'Bob']) {
    await expect(
      page.getByRole('button', { name: `Retirer ${nom} ${s} de Étude`, exact: true }),
    ).toBeVisible();
  }
  await page.goto(`/projets/${m.projet.id}?onglet=affectations`);
  const ligne = page
    .getByRole('table', { name: 'Affectations du projet' })
    .getByRole('row')
    .filter({ hasText: `Bob ${s}` });
  await expect(ligne.getByRole('cell').nth(1)).toHaveText('100');
});

test('E2E-1162 : onglet Charge, case décochée : Alice assignée, Bob compté non affecté, aucune affectation créée', async ({
  page,
  request,
}) => {
  const s = 'E2E1162';
  const m = await monde(request, s);
  await connecterAvec(page, m.emailChef);
  await page.goto(`/projets/${m.projet.id}?onglet=planning`);
  await page.getByRole('button', { name: 'Modifier Étude', exact: true }).click();
  const fiche = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await fiche.getByRole('tab', { name: 'Charge', exact: true }).click();
  await fiche.getByRole('button', { name: 'Assigner une ressource à Étude', exact: true }).click();
  const d = dialogue(page);
  await d.getByLabel('Ressource').selectOption({ label: `Équipe Dév ${s} (tous ses membres)` });
  await d.getByRole('checkbox', { name: CASE }).uncheck();
  await d.getByLabel('Charge par personne (j)').fill('2.5');
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(notification(page, '1 ressource assignée. 1 non affectée au projet.')).toBeVisible();
  const table = fiche.getByRole('table', { name: 'Assignations de l’activité' });
  await expect(table.getByRole('row').filter({ hasText: `Alice ${s}` })).toContainText('2,5');
  await expect(table.getByRole('row').filter({ hasText: `Bob ${s}` })).toHaveCount(0);
  const r = await request.get(`/api/projets/${m.projet.id}/affectations`);
  expect(((await r.json()) as unknown[]).length).toBe(1);
});

test('E2E-1166 : équipe assignée, puis dialogue d’une autre activité sans recharger la page : Bob, affecté par le geste, y est proposé', async ({
  page,
  request,
}) => {
  const s = 'E2E1166';
  const m = await monde(request, s);
  await (await preparer(request)).activite(m.projet.id, 'Essais');
  await connecterAvec(page, m.emailChef);
  await page.goto(`/projets/${m.projet.id}?onglet=planning`);
  await page.getByRole('button', { name: 'Assigner une ressource à Étude', exact: true }).click();
  const d = dialogue(page);
  await d.getByLabel('Ressource').selectOption({ label: `Équipe Dév ${s} (tous ses membres)` });
  await d.getByLabel('Charge par personne (j)').fill('4');
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toBeHidden();
  await page.getByRole('button', { name: 'Assigner une ressource à Essais', exact: true }).click();
  await expect(
    d
      .getByLabel('Ressource')
      .locator('option')
      .filter({ hasText: `Bob ${s}` }),
  ).toHaveCount(1);
});

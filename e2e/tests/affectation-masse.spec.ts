// Lot affectation-masse (D-450) : « Affecter plusieurs ressources » dans l'onglet Affectations. E2E-1066, E2E-1067.
// Valeurs recopiées de SPEC §3 « Affectation en masse (affectation-masse, D-450) » point 7. Base « administrateur
// seul » avant et après ; utilisateurs, équipe et projet préparés par l'API, les affectations faites à l'écran.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { notification } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

/** Chef C de P ; Alice, Bob, Carla, Dan ressources actives, Eve ressource désactivée ; Alice affectée à P (50 %). */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const emailChef = `chef-${s.toLowerCase()}@example.test`;
  const chef = await api.utilisateur(`Chef ${s}`, emailChef, 'chef_de_projet');
  const projet = await api.projet(`P-${s}`, `Projet ${s}`, chef.id);
  const gens: Record<string, number> = {};
  for (const nom of ['Alice', 'Bob', 'Carla', 'Dan', 'Eve']) {
    const u = await api.utilisateur(
      `${nom} ${s}`,
      `${nom.toLowerCase()}-${s.toLowerCase()}@example.test`,
      'ressource',
      true,
    );
    gens[nom] = u.id;
  }
  const r = await request.post(`/api/projets/${projet.id}/affectations`, {
    data: { ressource_id: gens.Alice, taux: 50 },
  });
  expect(r.status(), await r.text()).toBe(201);
  return { api, emailChef, projet, gens };
}

async function ouvrirDialogue(page: Page, projetId: number) {
  await page.goto(`/projets/${projetId}?onglet=affectations`);
  await page.getByRole('button', { name: 'Affecter plusieurs ressources', exact: true }).click();
  return page.getByRole('dialog', { name: 'Affecter plusieurs ressources' });
}

const ligne = (page: Page, nom: string) =>
  page
    .getByRole('table', { name: 'Affectations du projet' })
    .getByRole('row')
    .filter({ hasText: nom });

test('E2E-1066 : Carla et Dan cochées, taux 80 : « 2 ressources affectées. », tableau à 80 %, proposées dans « Assigner une ressource »', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E2E1066');
  await m.api.activite(m.projet.id, 'Étude');
  await connecterAvec(page, m.emailChef);
  const d = await ouvrirDialogue(page, m.projet.id);
  const groupe = d.getByRole('group', { name: 'Ressources' });
  await expect(groupe.getByRole('checkbox', { name: 'Alice E2E1066' })).toHaveCount(0);
  await groupe.getByRole('checkbox', { name: 'Carla E2E1066' }).check();
  await groupe.getByRole('checkbox', { name: 'Dan E2E1066' }).check();
  await d.getByLabel('Taux (%)').fill('80');
  await d.getByRole('button', { name: 'Affecter', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(notification(page, '2 ressources affectées.')).toBeVisible();
  for (const nom of ['Carla E2E1066', 'Dan E2E1066']) {
    await expect(ligne(page, nom).getByRole('cell').nth(1)).toHaveText('80');
  }
  await page.goto(`/projets/${m.projet.id}?onglet=planning`);
  await page.getByRole('button', { name: 'Assigner une ressource à Étude', exact: true }).click();
  const as = page.getByRole('dialog', { name: 'Assigner une ressource' });
  const options = as.getByLabel('Ressource').locator('option');
  await expect(options.filter({ hasText: 'Carla E2E1066' })).toHaveCount(1);
  await expect(options.filter({ hasText: 'Dan E2E1066' })).toHaveCount(1);
});

test('E2E-1067 : équipe « Dév » choisie : « 1 ressource affectée. 1 déjà affectée. 1 ignorée (non ressource ou inactive). », Bob ajouté, Alice à 50 %', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E2E1067');
  const eq = await m.api.equipe('Dév E2E1067');
  for (const nom of ['Alice', 'Bob', 'Eve']) {
    const r = await request.patch(`/api/utilisateurs/${m.gens[nom]}`, {
      data: { equipe_id: eq.id },
    });
    expect(r.status(), await r.text()).toBe(200);
  }
  const r = await request.patch(`/api/utilisateurs/${m.gens.Eve}`, { data: { actif: false } });
  expect(r.status(), await r.text()).toBe(200);
  await connecterAvec(page, m.emailChef);
  const d = await ouvrirDialogue(page, m.projet.id);
  await d.getByLabel('Équipe').selectOption({ label: 'Dév E2E1067' });
  await d.getByRole('button', { name: 'Affecter', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    notification(
      page,
      '1 ressource affectée. 1 déjà affectée. 1 ignorée (non ressource ou inactive).',
    ),
  ).toBeVisible();
  await expect(ligne(page, 'Bob E2E1067').getByRole('cell').nth(1)).toHaveText('100');
  await expect(ligne(page, 'Alice E2E1067').getByRole('cell').nth(1)).toHaveText('50');
  await expect(ligne(page, 'Eve E2E1067')).toHaveCount(0);
});

test('E2E-1068 : filtre, « Tout cocher », « Tout décocher », envoi sans choix refusé, « Aucune ressource à affecter. »', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E2E1068');
  await connecterAvec(page, m.emailChef);
  const d = await ouvrirDialogue(page, m.projet.id);
  const groupe = d.getByRole('group', { name: 'Ressources' });
  const cases = groupe.getByRole('checkbox');
  await expect(cases).toHaveCount(4);
  const filtre = d.getByLabel('Filtrer');
  await filtre.fill('carla');
  await expect(cases).toHaveCount(1);
  await expect(groupe.getByRole('checkbox', { name: 'Carla E2E1068' })).toBeVisible();
  await filtre.fill('zzz');
  await expect(cases).toHaveCount(0);
  await expect(d.getByText('Aucune ressource ne correspond au filtre.')).toBeVisible();
  await filtre.fill('');
  await d.getByRole('button', { name: 'Tout cocher' }).click();
  for (const c of await cases.all()) await expect(c).toBeChecked();
  await d.getByRole('button', { name: 'Tout décocher' }).click();
  for (const c of await cases.all()) await expect(c).not.toBeChecked();
  await d.getByRole('button', { name: 'Affecter', exact: true }).click();
  await expect(
    d.getByText('Cochez au moins une ressource ou choisissez une équipe.'),
  ).toBeVisible();
  await expect(d).toBeVisible();
  const lues = await request.get(`/api/projets/${m.projet.id}/affectations`);
  expect(((await lues.json()) as unknown[]).length).toBe(1);
  await d.getByRole('button', { name: 'Tout cocher' }).click();
  await d.getByRole('button', { name: 'Affecter', exact: true }).click();
  await expect(d).toBeHidden();
  await notification(page, '4 ressources affectées.').waitFor();
  const d2 = await ouvrirDialogue(page, m.projet.id);
  await expect(d2.getByText('Aucune ressource à affecter.')).toBeVisible();
});

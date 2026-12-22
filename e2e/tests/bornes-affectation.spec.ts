// Lot bornes-affectation (D-449) : texte des bornes de l'affectation au projet dans « Assigner une ressource ».
// E2E-1065. Valeurs recopiées de SPEC §4 « Absences et charge depuis le taux » point 15 (modifié par D-449).
// Base « administrateur seul » avant et après ; utilisateurs, projet, affectations et activité préparés par l'API,
// l'assignation faite à l'écran.
import { expect, test } from '@playwright/test';
import { connecterAvec } from './lot1-helpers.js';
import { monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const TEXTE =
  "Affectation au projet : à partir du 01/06/2027. Rien n'est planifié ni imputé hors de ces dates.";

test('E2E-1065 : « Assigner une ressource » : bornes de l’affectation d’Alice affichées et reliées à la liste ; Bob sans borne : aucun texte', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1065', ['Alice', 'Bob']);
  const liste = await request.get(`/api/projets/${m.projet.id}/affectations`);
  const affAlice = ((await liste.json()) as { id: number; ressource_id: number }[]).find(
    (a) => a.ressource_id === m.gens.Alice!.id,
  )!;
  const p = await request.patch(`/api/affectations/${affAlice.id}`, {
    data: { date_debut: '2027-06-01' },
  });
  expect(p.status(), await p.text()).toBe(200);
  const r = await request.post(`/api/projets/${m.projet.id}/activites`, {
    data: { nom: 'Suivi', mode: 'REGUL', debut_valide: '2027-01-04', fin_valide: '2027-12-31' },
  });
  expect(r.status(), await r.text()).toBe(201);
  await connecterAvec(page, m.emailChef);
  await page.goto(`/projets/${m.projet.id}?onglet=planning`);
  await page.getByRole('button', { name: 'Assigner une ressource à Suivi', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Assigner une ressource' });
  const ressource = d.getByLabel('Ressource');
  await expect(d.getByText(TEXTE)).toHaveCount(0);
  await ressource.selectOption({ label: 'Bob E2E1065' });
  await expect(d.getByText('Affectation au projet', { exact: false })).toHaveCount(0);
  await ressource.selectOption({ label: 'Alice E2E1065' });
  await expect(d.getByText(TEXTE)).toBeVisible();
  await expect(ressource).toHaveAccessibleDescription(TEXTE);
  await d.getByLabel('Charge assignée (j)').fill('3');
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(
    page.getByRole('row').filter({ hasText: 'Suivi' }).filter({ hasText: 'Alice E2E1065' }),
  ).toHaveCount(1);
});

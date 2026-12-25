// Lot parent-atomique (D-525) : E2E-1204. SPEC §6 « Saisie des activités » point 1, « Un seul enregistrement » : le
// parent et la borne d'une activité étalée changent dans le même dialogue, en un seul envoi.
import { expect, test, type Locator } from '@playwright/test';
import { connecterAvec } from './lot1-helpers.js';
import { activiteAvec, jalonAvec, monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(remettreAdminSeul6b);
test.afterEach(remettreAdminSeul6b);

const champ = (d: Locator, nom: string) => d.getByLabel(nom, { exact: true });

/** Choisit dans une liste comme un utilisateur : clic d'abord (garde de D-188), puis la sélection. */
async function choisir(l: Locator, valeur: number) {
  await l.click();
  await l.selectOption(String(valeur));
  await l.blur();
}

test('E2E-1204 : activité étalée passée sous l’activité qui était sa borne « Après », borne changée dans le même dialogue : enregistré', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1204', []);
  const p = m.projet.id;
  const a = await activiteAvec(request, p, 'A');
  const b = await activiteAvec(request, p, 'B');
  const jb = await jalonAvec(request, p, 'JB', { type: 'fixe', date_validee: '2027-01-22' });
  const x = await activiteAvec(request, p, 'X', {
    mode: 'ETAL',
    borne_apres_id: b.id,
    borne_avant_id: jb.id,
  });
  await connecterAvec(page, m.emailChef);
  await page.goto(`/projets/${p}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Modifier X', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await choisir(champ(d, 'Activité parente'), b.id);
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  await expect(champ(d, 'Après')).toHaveValue('');
  await choisir(champ(d, 'Après'), a.id);
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByRole('row', { name: /2\.1 X/ })).toBeVisible();
  const r = await request.get(`/api/projets/${p}/activites`);
  const lue = ((await r.json()) as { id: number }[]).find((l) => l.id === x.id);
  expect(lue).toMatchObject({ parent_id: b.id, borne_apres_id: a.id, borne_avant_id: jb.id });
});

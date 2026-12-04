// Lot hygiene-tests (D-307) : E2E-786 et E2E-787 (E2E-788 non écrit, D-307). Base « administrateur seul » avant et après chaque test.
// Données préparées par l'API, sauf l'entité dont l'écran est l'objet du test. Horloge figée au 15/01/2027.
// Valeurs attendues recopiées de SPEC §4 point 21 (message de durée) et §6 « Lisibilité » point 4 (« 400,00 € »).
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { ouvrirEquipes } from './lot3c-helpers.js';
import { cellule, equipeApi } from './lot6a-helpers.js';
import { nav, remettreAdminSeul6b } from './lot6b-helpers.js';

const J15 = '2027-01-15T10:00:00';
const T_DUREE = 'Une absence dure au plus 366 jours.';

/** Taux d'équipe et taux propres supprimés d'abord (clés étrangères), puis base « administrateur seul ». */
async function remettre(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('DELETE FROM taux_equipe');
    await client.query('DELETE FROM taux_journalier');
  } finally {
    await client.end();
  }
  await remettreAdminSeul6b();
}

test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J15);
});
test.afterEach(remettre);

// Révision E2E-786-r1 (D-342 point 4, tag tests-hygiene-tests-r11) : la case d'absence de la grille remplace le bouton de la liste.
test('E2E-786-r1 : « Modifier l’absence », fin à 367 jours : message du point 21, dialogue ouvert, absence inchangée', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const alice = await api.utilisateur('Alice HT', 'alice@hygiene-tests.test', 'ressource', true);
  const cree = await request.post('/api/absences', {
    data: {
      ressource_id: alice.id,
      debut: '2027-01-12',
      fin: '2027-01-12',
      portion: 'journee',
      motif: 'conge',
    },
  });
  expect(cree.status(), await cree.text()).toBe(201);
  const avant = await (await request.get('/api/absences?du=2000-01-01&au=2099-12-31')).json();
  expect(avant).toHaveLength(1);

  await connecterAvec(page, 'alice@hygiene-tests.test');
  await nav(page).getByRole('link', { name: 'Imputations', exact: true }).click();
  await page.getByRole('tab', { name: 'Absences', exact: true }).click();
  await page
    .getByRole('button', { name: 'Alice HT, 12/01/2027, Congé, journée', exact: true })
    .click();
  const d = page.getByRole('dialog', { name: "Modifier l'absence", exact: true });
  await d.getByLabel('Du', { exact: true }).fill('2027-01-01');
  await d.getByLabel('Au', { exact: true }).fill('2028-01-02'); // 367 jours
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d.getByText(T_DUREE, { exact: true })).toBeVisible();
  await expect(d).toBeVisible();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  // garde D-188 : « Abandonner les modifications ? »
  await page.getByRole('button', { name: 'Abandonner', exact: true }).click();
  await expect(d).toBeHidden();
  const apres = await (await request.get('/api/absences?du=2000-01-01&au=2099-12-31')).json();
  expect(apres).toEqual(avant);
});
test('E2E-787 : onglet Équipes, changer le taux de l’équipe puis fermer le dialogue : « Taux du jour » à jour', async ({
  page,
  request,
}) => {
  const equipeId = await equipeApi(request, 'Dev 787');
  const pose = await request.post(`/api/equipes/${equipeId}/taux`, {
    data: { debut: '2027-01-01', montant: 400 },
  });
  expect(pose.status(), await pose.text()).toBe(201);
  await loginAsAdmin(page);
  await ouvrirEquipes(page);
  const tableau = page.getByRole('table', { name: 'Liste des équipes' });
  await expect(await cellule(tableau, 'Dev 787', 'Taux du jour')).toHaveText('400,00\u00a0€');

  await page.getByRole('button', { name: 'Taux de Dev 787', exact: true }).click();
  const d = page.getByRole('dialog', { name: "Taux de l'équipe Dev 787", exact: true });
  await d.getByRole('button', { name: 'Modifier le taux du 01/01/2027' }).click();
  const m = page.getByRole('dialog', { name: 'Modifier le taux' });
  await m.getByLabel('Montant (€)').fill('650,25');
  await m.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(m).toBeHidden();
  await d.getByRole('button', { name: 'Fermer', exact: true }).click();
  await expect(d).toBeHidden();
  await expect(await cellule(tableau, 'Dev 787', 'Taux du jour')).toHaveText('650,25\u00a0€');
});

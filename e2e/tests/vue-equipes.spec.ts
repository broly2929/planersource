// Lot dette-3a (D-360 ; SPEC §12.7 point 22) : E2E-952 et E2E-953. La liste « Vue » et « Enregistrer la vue » sont
// désactivées tant que la liste « Équipe » n'est pas lue ; si sa lecture échoue, la liste « Vue » est utilisable et un
// modèle à équipe s'applique en « Toutes » (neutralisation existante). Base « administrateur seul » avant et après ;
// modèle préparé par l'API ; horloge figée au 06/01/2027. Interception limitée à GET /api/equipes (D-267).
import { expect, test, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { equipeApi } from './lot6a-helpers.js';
import { J06 } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const ADRESSE = '/pilotage?onglet=charge&debut=2027-01';

async function remettre(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('DELETE FROM modele_vue');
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

const liste = (page: Page) => page.getByLabel('Vue', { exact: true });
const enregistrer = (page: Page) =>
  page.getByRole('button', { name: 'Enregistrer la vue', exact: true });
const equipeListe = (page: Page) => page.getByLabel('Équipe', { exact: true });

/** Équipe « Dev » et un modèle de vue rattaché à cette équipe, par l'API (préparation seulement). */
async function modeleAEquipe(
  request: Parameters<typeof preparer>[0],
  s: string,
): Promise<{ equipe: number }> {
  await preparer(request);
  const equipe = await equipeApi(request, `Dev ${s}`);
  const r = await request.post('/api/modeles-vue', {
    data: {
      nom: `Vue équipe ${s}`,
      affichage: 'charge',
      regroupement: 'ressource',
      colonnes: [],
      equipe,
    },
  });
  expect(r.status(), await r.text()).toBe(201);
  return { equipe };
}

test('E2E-952 : réponse de `/api/equipes` retardée : liste « Vue » et « Enregistrer la vue » désactivées, puis actives ; le modèle choisi ensuite garde son équipe', async ({
  page,
  request,
}) => {
  const s = '952';
  const m = await modeleAEquipe(request, s);
  await loginAsAdmin(page);
  let liberer: () => void = () => {};
  const barriere = new Promise<void>((resolve) => {
    liberer = resolve;
  });
  await page.route(
    (url) => url.pathname === '/api/equipes',
    async (route) => {
      if (route.request().method() !== 'GET') return route.fallback();
      await barriere;
      return route.fallback();
    },
  );
  await page.goto(ADRESSE);
  await expect(liste(page)).toBeDisabled();
  await expect(enregistrer(page)).toBeDisabled();
  liberer();
  await expect(liste(page)).toBeEnabled();
  await expect(enregistrer(page)).toBeEnabled();
  await liste(page).selectOption({ label: `Vue équipe ${s}` });
  await expect(page).toHaveURL(new RegExp(`equipe=${m.equipe}`));
  await expect(equipeListe(page)).toHaveValue(String(m.equipe));
});

test('E2E-953 : lecture de `/api/equipes` en échec : liste « Vue » utilisable, le modèle à équipe s’applique en « Toutes »', async ({
  page,
  request,
}) => {
  const s = '953';
  await modeleAEquipe(request, s);
  await loginAsAdmin(page);
  await page.route(
    (url) => url.pathname === '/api/equipes',
    (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ status: 500, json: { erreur: 'Erreur' } })
        : route.fallback(),
  );
  await page.goto(ADRESSE);
  await expect(liste(page)).toBeEnabled();
  await expect(enregistrer(page)).toBeEnabled();
  await liste(page).selectOption({ label: `Vue équipe ${s}` });
  await expect(liste(page).locator('option:checked')).toHaveText(`Vue équipe ${s}`);
  await expect(equipeListe(page)).toHaveValue('');
  expect(page.url()).not.toContain('equipe=');
});

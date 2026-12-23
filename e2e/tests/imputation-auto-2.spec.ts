// Lot imputation-auto-2 (D-419 ; SPEC §4 point 41 amendé) : E2E-1033 et E2E-1034. La case « Imputation automatique »
// n'est visible que pour une activité REGUL (avec « Charge depuis le taux ») ; absente en ETAL. Base « administrateur
// seul » avant et après chaque test.
import { expect, test, type APIRequestContext } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';
import { avecColonneRessources } from './colonnes-completes.js';
import { deplierTout } from './retouches-rex6-helpers.js';

const CASE_TAUX = 'Charge depuis le taux';
const CASE_AUTO = 'Imputation automatique';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const deux = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
const lundi = new Date();
lundi.setHours(12, 0, 0, 0);
lundi.setDate(lundi.getDate() - ((lundi.getDay() + 6) % 7));
const plus = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};

async function monde(request: APIRequestContext, assigner: boolean) {
  const api = await preparer(request);
  const alice = await api.utilisateur(
    'Alice IA',
    'alice@imputation-auto-2.test',
    'ressource',
    true,
  );
  const p = await request.post('/api/projets', {
    data: { code: 'PIB', nom: 'Programme B', date_debut: iso(lundi) },
  });
  expect(p.status(), await p.text()).toBe(201);
  const projet = (await p.json()) as { id: number };
  await api.affectation(projet.id, alice.id);
  const r = await request.post(`/api/projets/${projet.id}/activites`, {
    data: {
      nom: 'Pilotage',
      mode: 'REGUL',
      debut_valide: iso(lundi),
      fin_valide: iso(plus(lundi, 27)),
    },
  });
  expect(r.status(), await r.text()).toBe(201);
  const j1 = await request.post(`/api/projets/${projet.id}/jalons`, {
    data: { nom: 'Début', type: 'fixe', date_validee: iso(lundi) },
  });
  const j2 = await request.post(`/api/projets/${projet.id}/jalons`, {
    data: { nom: 'Fin', type: 'fixe', date_validee: iso(plus(lundi, 27)) },
  });
  const e = await request.post(`/api/projets/${projet.id}/activites`, {
    data: {
      nom: 'Qualité',
      mode: 'ETAL',
      borne_apres_id: ((await j1.json()) as { id: number }).id,
      borne_avant_id: ((await j2.json()) as { id: number }).id,
    },
  });
  expect(e.status(), await e.text()).toBe(201);
  if (assigner) {
    for (const act of [(await r.json()) as { id: number }, (await e.json()) as { id: number }]) {
      const a = await request.post(`/api/activites/${act.id}/assignations`, {
        data: { ressource_id: alice.id, charge_assignee: 0, taux: 30, charge_depuis_taux: true },
      });
      expect(a.status(), await a.text()).toBe(201);
    }
  }
  return { projet };
}

test('E2E-1033 : dialogue d’assignation du Planning : case « Imputation automatique » présente en REGUL, absente en ETAL', async ({
  page,
  request,
}) => {
  const m = await monde(request, false);
  await loginAsAdmin(page);
  await page.goto(`/projets/${m.projet.id}?onglet=planning`);
  for (const [activite, presente] of [
    ['Pilotage', true],
    ['Qualité', false],
  ] as const) {
    await page
      .getByRole('button', { name: `Assigner une ressource à ${activite}`, exact: true })
      .click();
    const d = page.getByRole('dialog');
    await expect(d.getByRole('checkbox', { name: CASE_TAUX })).toBeVisible();
    await expect(d.getByRole('checkbox', { name: CASE_AUTO })).toHaveCount(presente ? 1 : 0);
    await d.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect(d).toBeHidden();
  }
});

test('E2E-1034-r1 : dialogues « Modifier l’assignation » du Gantt et de l’Accueil : case absente en ETAL, présente en REGUL', async ({
  page,
  request,
}) => {
  await avecColonneRessources(page);
  const m = await monde(request, true);
  await loginAsAdmin(page);
  for (const adresse of [`/projets/${m.projet.id}?onglet=gantt`, '/']) {
    await page.goto(adresse);
    if (adresse === '/') await deplierTout(page);
    for (const [activite, presente] of [
      ['Pilotage', true],
      ['Qualité', false],
    ] as const) {
      await page
        .getByRole('button', {
          name: `Modifier l'assignation de Alice IA à ${activite}`,
          exact: true,
        })
        .click();
      const d = page.getByRole('dialog', { name: 'Modifier l’assignation' });
      await expect(d.getByRole('checkbox', { name: CASE_TAUX })).toBeVisible();
      await expect(
        d.getByRole('checkbox', { name: CASE_AUTO }),
        `${adresse} ${activite}`,
      ).toHaveCount(presente ? 1 : 0);
      await d.getByRole('button', { name: 'Annuler', exact: true }).click();
      await expect(d).toBeHidden();
    }
  }
});

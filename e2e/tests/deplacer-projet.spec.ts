// Lot deplacer-projet (D-503, SPEC §6 « Déplacer vers un autre projet ») : dialogue « Déplacer » de l'onglet Planning.
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { connecterAvec, preparer } from './lot1-helpers.js';
import {
  adresseFeuille,
  EMAIL_ALICE,
  imputerApi,
  jS,
  remettreAdminSeul4b,
  S,
  sessionDe,
} from './lot4b-helpers.js';

const CHEF = 'chef-e2e503@lot503.test';
const AIDE =
  'Les sous-activités, les personnes assignées et les jours déjà imputés suivent. Le réalisé et les coûts passent au projet choisi.';

test.beforeEach(remettreAdminSeul4b);

/** P503 : Phase (Étude, Alice 5 j), Recette ; Q503 : Accueil. Même chef. */
async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef 503', CHEF, 'chef_de_projet');
  const alice = await api.utilisateur('Alice 503', EMAIL_ALICE, 'ressource', true);
  const p = await api.projet('P503', 'Projet départ', chef.id);
  const q = await api.projet('Q503', 'Projet arrivée', chef.id);
  await api.affectation(p.id, alice.id);
  const phase = await api.activite(p.id, 'Phase');
  const r = await request.post(`/api/projets/${p.id}/activites`, {
    data: { nom: 'Étude', parent_id: phase.id },
  });
  expect(r.ok()).toBeTruthy();
  const etude = (await r.json()) as { id: number };
  const recette = await api.activite(p.id, 'Recette');
  const accueil = await api.activite(q.id, 'Accueil');
  const s = await api.assignation(etude.id, alice.id, 5);
  return { api, chef, alice, p, q, phase, etude, recette, accueil, s };
}

const dialogue = (page: Page, nom: string) => page.getByRole('dialog', { name: `Déplacer ${nom}` });
const ouvrirDialogue = async (page: Page, nom: string) => {
  await page.getByRole('button', { name: `Déplacer ${nom}`, exact: true }).click();
  const d = dialogue(page, nom);
  await expect(d.getByLabel('Projet', { exact: true })).toBeVisible();
  return d;
};
const options = (page: Page, nom: string, liste: string) =>
  dialogue(page, nom).getByLabel(liste, { exact: true }).locator('option');
const planning = async (request: APIRequestContext, projetId: number) =>
  (
    (await (await request.get(`/api/projets/${projetId}/planning`)).json()) as {
      wbs: string;
      nom: string;
    }[]
  ).map((l) => `${l.wbs} ${l.nom}`);
const lignes = (page: Page) => page.getByRole('table', { name: 'Planning du projet' });

test('E2E-1177 : activité imputée déplacée par l’écran vers un autre projet : planning, affectation et feuille de temps', async ({
  page,
  request,
  playwright,
}) => {
  const m = await monde(request);
  const alice = await sessionDe(playwright, EMAIL_ALICE);
  await imputerApi(alice, S, [
    { assignation_id: m.s.id, imputations: [{ jour: jS(12), charge: 1 }] },
  ]);
  await alice.dispose();

  await connecterAvec(page, CHEF);
  await page.goto(`/projets/${m.p.id}`);
  const d = await ouvrirDialogue(page, 'Phase');
  await d.getByLabel('Projet', { exact: true }).selectOption({ label: 'Q503 — Projet arrivée' });
  await expect(options(page, 'Phase', 'Activité parente')).toHaveText([
    'Racine du projet',
    '1 Accueil',
  ]);
  await d.getByLabel('Activité parente').selectOption({ label: '1 Accueil' });
  await d.getByRole('button', { name: 'Déplacer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByText('Phase est maintenant dans Q503 — Projet arrivée.')).toBeVisible();
  await expect(lignes(page).getByRole('row', { name: /Recette/ })).toBeVisible();
  await expect(lignes(page).getByRole('row', { name: /Phase|Étude/ })).toHaveCount(0);

  const lien = page.getByRole('link', { name: 'Ouvrir ce projet', exact: true });
  await expect(lien).toBeFocused();
  await lien.click();
  await expect(page).toHaveURL(new RegExp(`/projets/${m.q.id}$`));
  await expect(page.getByRole('heading', { name: 'Projet arrivée', level: 1 })).toBeVisible();
  await expect(lignes(page).getByRole('row', { name: /1\.1\.1 Étude/ })).toContainText('Alice 503');
  await expect(page.getByText('Phase est maintenant dans')).toHaveCount(0);
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await expect(page.getByRole('row', { name: /Alice 503/ })).toBeVisible();

  await page.context().clearCookies();
  await connecterAvec(page, EMAIL_ALICE);
  await page.goto(adresseFeuille(S));
  const ligne = page.locator(`tr[data-ligne-assignation="${m.s.id}"]`);
  await expect(ligne).toContainText('Étude');
  await expect(ligne.getByRole('textbox').first()).toHaveValue('1');
  await expect(page.getByRole('main')).toContainText('Projet arrivée');
  await expect(page.getByRole('main')).not.toContainText('Projet départ');
});

test('E2E-1178 : liste « Projet » : projets ouverts où le chef écrit ; aide et bouton selon le projet choisi', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  const autre = await m.api.utilisateur('Autre 503', 'autre-e2e503@lot503.test', 'chef_de_projet');
  await m.api.projet('L503', 'Projet lu', autre.id);
  const clos = await m.api.projet('C503', 'Projet clos', m.chef.id);
  expect(
    (await request.patch(`/api/projets/${clos.id}`, { data: { clos: true } })).ok(),
  ).toBeTruthy();
  await m.api.projet('A503', 'Projet annexe', m.chef.id);

  await connecterAvec(page, CHEF);
  await page.goto(`/projets/${m.p.id}`);
  const d = await ouvrirDialogue(page, 'Recette');
  await expect(options(page, 'Recette', 'Projet')).toHaveText([
    'P503 — Projet départ',
    'A503 — Projet annexe',
    'Q503 — Projet arrivée',
  ]);
  const bouton = d.getByRole('button', { name: 'Déplacer', exact: true });
  await expect(bouton).toBeDisabled();
  await expect(d.getByText(AIDE)).toHaveCount(0);
  await d.getByLabel('Projet', { exact: true }).selectOption({ label: 'A503 — Projet annexe' });
  await expect(d.getByText(AIDE)).toBeVisible();
  await expect(options(page, 'Recette', 'Activité parente')).toHaveText(['Racine du projet']);
  await expect(bouton).toBeEnabled();
  await d.getByLabel('Projet', { exact: true }).selectOption({ label: 'P503 — Projet départ' });
  await expect(d.getByText(AIDE)).toHaveCount(0);
  await expect(options(page, 'Recette', 'Activité parente')).toHaveText([
    'Racine du projet',
    '1 Phase',
    '1.1 Étude',
  ]);
  await expect(bouton).toBeDisabled();
});

test('E2E-1179 : refus affiché dans le dialogue, base inchangée ; activités illisibles : bouton inactif', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  const r = await request.post(`/api/projets/${m.p.id}/activites`, {
    data: { nom: 'Suivi', mode: 'ETAL', borne_apres_id: m.etude.id, borne_avant_id: m.recette.id },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
  const avant = [await planning(request, m.p.id), await planning(request, m.q.id)];

  await connecterAvec(page, CHEF);
  await page.goto(`/projets/${m.p.id}`);
  const d = await ouvrirDialogue(page, 'Recette');
  const bouton = d.getByRole('button', { name: 'Déplacer', exact: true });
  await d.getByLabel('Projet', { exact: true }).selectOption({ label: 'Q503 — Projet arrivée' });
  await expect(bouton).toBeEnabled();
  await bouton.click();
  await expect(d.getByRole('alert')).toHaveText(
    'Une activité étalée et ses bornes « Après » et « Avant » doivent rester dans le même projet.',
  );
  expect([await planning(request, m.p.id), await planning(request, m.q.id)]).toEqual(avant);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);

  await page.route(`**/api/projets/${m.q.id}/planning`, (route) => route.fulfill({ status: 500 }));
  await ouvrirDialogue(page, 'Recette');
  await d.getByLabel('Projet', { exact: true }).selectOption({ label: 'Q503 — Projet arrivée' });
  await expect(d.getByRole('alert')).toHaveText(
    'Impossible de charger les activités de ce projet.',
  );
  await expect(bouton).toBeDisabled();
});

test('E2E-1180 : pile « Annuler » du Gantt vidée par un déplacement vers un autre projet', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await connecterAvec(page, CHEF);
  await page.goto(`/projets/${m.p.id}`);
  let d = await ouvrirDialogue(page, 'Recette');
  await d.getByLabel('Activité parente').selectOption({ label: '1 Phase' });
  await d.getByRole('button', { name: 'Déplacer', exact: true }).click();
  await expect(d).toHaveCount(0);
  const annuler = page.getByRole('button', { name: 'Annuler', exact: true });
  await page.getByRole('tab', { name: 'Gantt' }).click();
  await expect(annuler).toBeEnabled();

  await page.getByRole('tab', { name: 'Planning' }).click();
  d = await ouvrirDialogue(page, 'Recette');
  await d.getByLabel('Projet', { exact: true }).selectOption({ label: 'Q503 — Projet arrivée' });
  await d.getByRole('button', { name: 'Déplacer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await page.getByRole('tab', { name: 'Gantt' }).click();
  await expect(annuler).toBeVisible();
  await expect(annuler).toBeDisabled();
  expect(await planning(request, m.q.id)).toEqual(['1 Accueil', '2 Recette']);
});

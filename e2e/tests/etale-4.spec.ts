// Lot etale-4 (D-301) : corrections de la relecture d'etale-3. E2E-764 et E2E-765.
// Base « administrateur seul » avant et après chaque test, horloge du navigateur figée au 06/01/2027.
// SPEC §6 Affichage 7 et 12 (modifiés par D-301) : nom accessible d'une feuille ETAL ouverte toujours complet,
// noms lus dans les données du projet ; seuls les traits demandent leurs deux extrémités affichées.
// SPEC §6 Affichage 17 (modifié par D-301) : à la création, le parent choisi et ses ancêtres sont exclus des
// listes « Après » et « Avant », recalculées à chaque changement du parent ; une borne devenue interdite est vidée.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec, calculer, jalonAvec } from './lot3b-helpers.js';
import { J06, remettreAdminSeul } from './lot3c-helpers.js';

const MODE_ETAL = 'Étalé entre deux éléments';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul);

const liste = (d: Locator, nom: string) => d.getByLabel(nom, { exact: true });
const valeursOptions = (l: Locator) =>
  l.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));

/** Choisit une valeur comme un utilisateur : un clic sur la liste d'abord (garde de D-188), puis la sélection. */
async function choisir(l: Locator, option: { label: string } | { value: string }) {
  await l.click();
  await l.selectOption(option);
  await l.blur();
}

async function lireActivite(page: Page, projetId: number, nom: string) {
  const r = await page.request.get(`/api/projets/${projetId}/activites`);
  const toutes = (await r.json()) as {
    id: number;
    nom: string;
    mode: string;
    parent_id: number | null;
    borne_apres_id: number | null;
    borne_avant_id: number | null;
  }[];
  return toutes.find((a) => a.nom === nom);
}

async function projet(request: APIRequestContext) {
  const api = await preparer(request);
  const admin = (await (await request.get('/api/auth/me')).json()) as { id: number };
  const alice = await api.utilisateur('Alice ET4', 'alice@etale-4.test', 'ressource', true);
  const p = await api.projet('PET4', 'Projet étalé 4', admin.id);
  await api.affectation(p.id, alice.id);
  return { alice, p };
}

test('E2E-764 : borne « Après » sans barre (activité MAN sans saisie) : nom accessible complet, trait « Après » absent, trait « Avant » présent', async ({
  page,
  request,
}) => {
  const { alice, p } = await projet(request);
  const man = await activiteAvec(request, p.id, 'Préparation manuelle', { mode: 'MAN' });
  const avant = await jalonAvec(request, p.id, 'Jalon Avant', {
    type: 'fixe',
    date_validee: '2027-01-22',
  });
  const x = await activiteAvec(request, p.id, 'Accompagnement', {
    mode: 'ETAL',
    borne_apres_id: man.id,
    borne_avant_id: avant.id,
  });
  const r = await request.post(`/api/activites/${x.id}/assignations`, {
    data: { ressource_id: alice.id, charge_assignee: 1, taux: 100 },
  });
  expect(r.status(), await r.text()).toBe(201);
  await calculer(request, [p.id]);

  await loginAsAdmin(page);
  await page.goto(`/projets/${p.id}?onglet=gantt&zoom=jour`);
  await page.locator('svg[data-zoom]').waitFor();
  const barre = page.locator(`svg [data-element-id="${x.id}"]`);
  await expect(barre).toHaveAttribute(
    'aria-label',
    /^Accompagnement, du \d\d\/\d\d\/\d{4} au \d\d\/\d\d\/\d{4}, après Préparation manuelle, avant Jalon Avant/,
  );
  await expect(page.locator(`svg [data-element-id="${man.id}"]`)).toHaveCount(0);
  await expect(
    page.locator(`svg polyline[data-borne="apres"][data-borne-element="${x.id}"]`),
  ).toHaveCount(0);
  await expect(
    page.locator(`svg polyline[data-borne="avant"][data-borne-element="${x.id}"]`),
  ).toHaveCount(1);
});

test('E2E-765 : création sous un parent : parent absent des listes « Après » et « Avant » ; parent changé vers la borne choisie : liste vidée, « Créer » inactif ; deux bornes permises : création réussie', async ({
  page,
  request,
}) => {
  const { p } = await projet(request);
  const phase = await activiteAvec(request, p.id, 'Phase');
  const etude = await activiteAvec(request, p.id, 'Étude', { parent_id: phase.id });
  const jApres = await jalonAvec(request, p.id, 'Jalon Après', {
    type: 'fixe',
    date_validee: '2027-01-08',
  });
  const jAvant = await jalonAvec(request, p.id, 'Jalon Avant', {
    type: 'fixe',
    date_validee: '2027-01-22',
  });

  await loginAsAdmin(page);
  await page.goto(`/projets/${p.id}?onglet=planning`);
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  const creation = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await creation.getByLabel('Nom', { exact: true }).fill('Accompagnement');
  await choisir(liste(creation, 'Activité parente'), { value: String(phase.id) });
  await choisir(liste(creation, 'Mode de planification'), { label: MODE_ETAL });

  // Parent « Phase » : absent des deux listes ; « Étude », sœur de la future activité, présente.
  for (const nom of ['Après', 'Avant']) {
    const valeurs = await valeursOptions(liste(creation, nom));
    expect(valeurs, nom).not.toContain(String(phase.id));
    expect(valeurs, nom).toContain(String(etude.id));
    expect(valeurs, nom).toContain(String(jApres.id));
  }

  // « Après » = Étude, « Avant » = Jalon Avant ; puis parent « Étude » : « Après » vidée, « Avant » gardée.
  await choisir(liste(creation, 'Après'), { value: String(etude.id) });
  await choisir(liste(creation, 'Avant'), { value: String(jAvant.id) });
  const creer = creation.getByRole('button', { name: 'Créer', exact: true });
  await expect(creer).toBeEnabled();
  await choisir(liste(creation, 'Activité parente'), { value: String(etude.id) });
  await expect(liste(creation, 'Après')).toHaveValue('');
  await expect(liste(creation, 'Avant')).toHaveValue(String(jAvant.id));
  await expect(creer).toBeDisabled();
  for (const nom of ['Après', 'Avant']) {
    const valeurs = await valeursOptions(liste(creation, nom));
    expect(valeurs, nom).not.toContain(String(etude.id));
    expect(valeurs, nom).not.toContain(String(phase.id));
  }

  // Deux bornes permises : création réussie.
  await choisir(liste(creation, 'Après'), { value: String(jApres.id) });
  await expect(creer).toBeEnabled();
  await creer.click();
  await expect(creation).toHaveCount(0);
  await expect(page.getByRole('row', { name: /Accompagnement/ })).toBeVisible();
  const x = await lireActivite(page, p.id, 'Accompagnement');
  expect(x).toBeDefined();
  expect([x!.mode, x!.parent_id, x!.borne_apres_id, x!.borne_avant_id]).toEqual([
    'ETAL',
    etude.id,
    jApres.id,
    jAvant.id,
  ]);
});

// Lot dep-robustesse (D-311) : E2E-811 à E2E-813. Base « administrateur seul » avant et après chaque test.
// Données préparées par l'API ; le dialogue « Modifier l'activité » est piloté par l'écran.
// Règles recopiées de SPEC §6 « Saisie des activités » point 2, §6 Affichage 17 et §6 « Accueil : planning d'une
// ressource » point 9 (modifiés par D-311).
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec } from './lot1-helpers.js';
import { activiteAvec, calculer, jalonAvec, monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';

const MODE_ETAL = 'Étalé entre deux éléments';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const dlgActivite = (page: Page) => page.getByRole('dialog', { name: 'Modifier l’activité' });
const champ = (d: Locator, nom: string) => d.getByLabel(nom, { exact: true });
const valeursOptions = (l: Locator) =>
  l.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));

/** Choisit dans une liste comme un utilisateur : clic d'abord (garde de D-188), puis la sélection. */
async function choisir(l: Locator, option: { label: string } | { value: string }) {
  await l.click();
  await l.selectOption(option);
  await l.blur();
}

async function ouvrirModif(page: Page, projetId: number, email: string, nom: string) {
  await connecterAvec(page, email);
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const d = dlgActivite(page);
  await expect(d).toBeVisible();
  await expect(champ(d, 'Activité parente')).toBeVisible();
  return d;
}

async function lireActivite(request: APIRequestContext, projetId: number, id: number) {
  const r = await request.get(`/api/projets/${projetId}/activites`);
  const toutes = (await r.json()) as {
    id: number;
    parent_id: number | null;
    mode: string;
    borne_apres_id: number | null;
    borne_avant_id: number | null;
  }[];
  return toutes.find((a) => a.id === id)!;
}

/** 1 A ; 1.1 A1 ; 1.1.1 X ; 2 JA (fixe 08/01) ; 3 JB (fixe 22/01) ; 4 B ; 4.1 B1. */
async function monde(request: APIRequestContext, suffixe: string, etalee: boolean) {
  const m = await monde3b(request, suffixe, []);
  const p = m.projet.id;
  const a = await activiteAvec(request, p, 'A');
  const a1 = await activiteAvec(request, p, 'A1', { parent_id: a.id });
  const ja = await jalonAvec(request, p, 'JA', { type: 'fixe', date_validee: '2027-01-08' });
  const jb = await jalonAvec(request, p, 'JB', { type: 'fixe', date_validee: '2027-01-22' });
  const x = await activiteAvec(
    request,
    p,
    'X',
    etalee
      ? { parent_id: a1.id, mode: 'ETAL', borne_apres_id: ja.id, borne_avant_id: jb.id }
      : { parent_id: a1.id },
  );
  const b = await activiteAvec(request, p, 'B');
  const b1 = await activiteAvec(request, p, 'B1', { parent_id: b.id });
  return { ...m, p, a, a1, x, b, b1, ja, jb };
}

// Révision E2E-811-r1 (D-271, D-311 (2), tag `tests-dep-robustesse-r5`) : X déplacée sous B1 a le numéro 4.1.1
// (jalons JA et JB à la racine avant B), non 2.1.1.
test('E2E-811-r2 : « Modifier l’activité », parent changé sans enregistrer : « Prédécesseur à ajouter » sans le nouveau parent ni ses ancêtres ; « Enregistrer » accepté, parent changé', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E2E811', false);
  const d = await ouvrirModif(page, m.p, m.emailChef, 'X');
  const liste = d
    .getByRole('region', { name: 'Prédécesseurs', exact: true })
    .getByLabel('Prédécesseur à ajouter', { exact: true });
  // D-323 : sections de dépendances dans l'onglet « Planification », parent dans « Général » (règle (a))
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  // Avant : ancêtres actuels (A, A1) exclus ; B et B1 proposés.
  let valeurs = await valeursOptions(liste);
  expect(valeurs).not.toContain(String(m.a.id));
  expect(valeurs).not.toContain(String(m.a1.id));
  expect(valeurs).toContain(String(m.b.id));
  expect(valeurs).toContain(String(m.b1.id));
  // Parent changé vers B1 : B1 et B exclus, A et A1 toujours exclus.
  await d.getByRole('tab', { name: 'Général', exact: true }).click();
  await choisir(champ(d, 'Activité parente'), { value: String(m.b1.id) });
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  await expect.poll(() => valeursOptions(liste)).not.toContain(String(m.b1.id));
  valeurs = await valeursOptions(liste);
  for (const exclu of [m.b1, m.b, m.a1, m.a, m.x]) expect(valeurs).not.toContain(String(exclu.id));
  expect(valeurs).toContain(String(m.ja.id));
  expect(valeurs).toContain(String(m.jb.id));
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByRole('row', { name: /4\.1\.1 X/ })).toBeVisible();
  expect((await lireActivite(request, m.p, m.x.id)).parent_id).toBe(m.b1.id);
});

test('E2E-812-r2 : activité étalée, parent changé : « Après » et « Avant » sans le nouveau parent ni ses ancêtres, anciens ancêtres proposés, borne interdite vidée ; « Enregistrer » accepté ; Gantt à jour', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'E2E812', true);
  const d = await ouvrirModif(page, m.p, m.emailChef, 'X');
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  await expect(champ(d, 'Mode de planification')).toHaveValue('ETAL');
  await expect(champ(d, 'Mode de planification').locator('option:checked')).toHaveText(MODE_ETAL);
  const apres = champ(d, 'Après');
  const avant = champ(d, 'Avant');
  // « Après » = B (permise sous A1), puis parent B1 : B devient un ancêtre, « Après » vidée.
  await choisir(apres, { value: String(m.b.id) });
  await d.getByRole('tab', { name: 'Général', exact: true }).click();
  await choisir(champ(d, 'Activité parente'), { value: String(m.b1.id) });
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  await expect(apres).toHaveValue('');
  await expect(avant).toHaveValue(String(m.jb.id));
  const enregistrer = d.getByRole('button', { name: 'Enregistrer', exact: true });
  await expect(enregistrer).toBeDisabled();
  for (const l of [apres, avant]) {
    const valeurs = await valeursOptions(l);
    for (const exclu of [m.b1, m.b, m.x]) expect(valeurs).not.toContain(String(exclu.id));
    expect(valeurs).toContain(String(m.a.id));
    expect(valeurs).toContain(String(m.a1.id));
  }
  await choisir(apres, { value: String(m.a1.id) });
  await expect(enregistrer).toBeEnabled();
  await enregistrer.click();
  await expect(d).toHaveCount(0);
  const x = await lireActivite(request, m.p, m.x.id);
  expect([x.parent_id, x.mode, x.borne_apres_id, x.borne_avant_id]).toEqual([
    m.b1.id,
    'ETAL',
    m.a1.id,
    m.jb.id,
  ]);
  await calculer(request, [m.p]);
  await page.getByRole('tab', { name: 'Gantt' }).click();
  await deplierTout(page); // D-504 : replié à l’ouverture
  await page.locator('svg[data-zoom]').waitFor();
  await expect(page.locator(`svg [data-element-id="${m.x.id}"]`)).toHaveAttribute(
    'aria-label',
    /^X, du \d{4}\/\d\d\/\d\d au \d{4}\/\d\d\/\d\d, après A1, avant JB/,
  );
});

// Révision E2E-813-r1 (D-312 (0) c, tag `tests-surcharge-accueil-r1`) : infobulle « Dates fixées par les bornes » de la
// barre étalée, absente de la barre ASAP (§6 « Accueil : planning d'une ressource » point 9).
test('E2E-813-r1 : planning d’une ressource : barre de l’activité étalée « …, après <Après>, avant <Avant> » et infobulle « Dates fixées par les bornes », barre ASAP sans « après » ni infobulle', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E813', ['Alice']);
  const p = m.projet.id;
  const alice = m.gens.Alice!;
  const ja = await jalonAvec(request, p, 'Jalon après', {
    type: 'fixe',
    date_validee: '2027-01-08',
  });
  const jb = await jalonAvec(request, p, 'Jalon avant', {
    type: 'fixe',
    date_validee: '2027-01-22',
  });
  const x = await activiteAvec(request, p, 'Accompagnement', {
    mode: 'ETAL',
    borne_apres_id: ja.id,
    borne_avant_id: jb.id,
  });
  const y = await activiteAvec(request, p, 'Analyse');
  for (const a of [x, y]) {
    const r = await request.post(`/api/activites/${a.id}/assignations`, {
      data: { ressource_id: alice.id, charge_assignee: 1 },
    });
    expect(r.status(), await r.text()).toBe(201);
  }
  await calculer(request, [p]);
  await loginAsAdmin(page);
  await page.goto(`/?ressource=${alice.id}`);
  const cal = page.getByRole('region', {
    name: 'Calendrier du planning de la ressource',
    exact: true,
  });
  await expect(cal.getByRole('img')).toHaveCount(2);
  const etalee = cal.getByRole('img', {
    name: /^P-E2E813 · \d+ Accompagnement, du \d{4}\/\d\d\/\d\d au \d{4}\/\d\d\/\d\d, après Jalon après, avant Jalon avant$/,
  });
  await expect(etalee).toHaveCount(1);
  await expect(etalee).toHaveAttribute('title', 'Dates fixées par les bornes');
  const ordinaire = cal.getByRole('img', { name: /Analyse/ });
  await expect(ordinaire).toHaveCount(1);
  await expect(ordinaire).not.toHaveAttribute('aria-label', /après/);
  await expect(ordinaire).not.toHaveAttribute('title', /.+/);
});

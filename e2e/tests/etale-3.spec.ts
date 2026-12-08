// Lot etale-3 (D-299) : écran du mode « Étalé entre deux éléments ». E2E-756 à E2E-763. Révision -r1 (D-271) : E2E-756, E2E-760, E2E-763 (valeur d'un champ numérique, apostrophe droite du message de l'API, colonne Planification masquée par défaut).
// Base « administrateur seul » avant et après chaque test, horloge du navigateur figée au 06/01/2027.
// Valeurs de SPEC §5.6 « ETAL » (ETAL-1) : X après un jalon fixe du ven 08/01, avant un jalon fixe du ven 22/01,
// Alice 4,5 j, D0 04/01/2027 : 0,5 j/jour du 11 au 21/01, dates de la barre du 11 au 21/01.
// E2E-756 et E2E-763 créent tout par l'écran, sans appel API pour l'activité ; les autres tests partent d'un
// monde préparé par l'API (même état que celui d'E2E-756).
// Contrat des écrans (phase verte) :
//   - listes « Après » et « Avant » (labels exacts) dans les dialogues d'activité, après l'aide du mode ;
//   - texte d'aide de sortie d'ETAL relié à la liste des modes par `aria-describedby` ;
//   - traits des bornes : `polyline[data-borne-element="<id>"]` avec `data-borne` « apres » ou « avant »,
//     `stroke-dasharray` posé, `aria-hidden` ; infobulle de la barre : attribut `title`.
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { quitter } from './garde-dialogue-helpers.js';
import { colonnesCompletes } from './colonnes-completes.js';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec, calculer, jalonAvec } from './lot3b-helpers.js';
import {
  boutonsCalculer,
  creerProjetParEcran,
  creerRessourceParEcran,
  dialogueCalcul,
  allerA,
  J06,
  remettreAdminSeul,
} from './lot3c-helpers.js';

const MODE_ETAL = 'Étalé entre deux éléments';
const MODE_ASAP = 'Dès que possible';
const AIDE_ETAL =
  'Charge répartie également sur chaque jour ouvré entre la fin de « Après » et le début de « Avant ».';
const NOM_BARRE =
  'Accompagnement, du 11/01/2027 au 21/01/2027, après Jalon Après, avant Jalon Avant';
const TITRE_ACTIVITE = 'Modifier l’activité';
const CASE_TAUX = 'Charge depuis le taux';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul);

/** Projet, Alice affectée, deux jalons fixes et l'activité étalée assignée à Alice (4,5 j), calculés. */
async function monde(request: APIRequestContext) {
  const api = await preparer(request);
  const admin = (await (await request.get('/api/auth/me')).json()) as { id: number };
  const alice = await api.utilisateur('Alice ET3', 'alice@etale-3.test', 'ressource', true);
  const p = await api.projet('PET3', 'Projet étalé', admin.id);
  await api.affectation(p.id, alice.id);
  const apres = await jalonAvec(request, p.id, 'Jalon Après', {
    type: 'fixe',
    date_validee: '2027-01-08',
  });
  const avant = await jalonAvec(request, p.id, 'Jalon Avant', {
    type: 'fixe',
    date_validee: '2027-01-22',
  });
  const x = await activiteAvec(request, p.id, 'Accompagnement', {
    mode: 'ETAL',
    borne_apres_id: apres.id,
    borne_avant_id: avant.id,
  });
  const r = await request.post(`/api/activites/${x.id}/assignations`, {
    data: { ressource_id: alice.id, charge_assignee: 4.5, taux: 100 },
  });
  expect(r.status(), await r.text()).toBe(201);
  await calculer(request, [p.id]);
  return { api, alice, p, apres, avant, x };
}

const adresseGantt = (projetId: number) => `/projets/${projetId}?onglet=gantt&zoom=jour`;
const barre = (page: Page, id: number) => page.locator(`svg [data-element-id="${id}"]`);
const traits = (page: Page, id: number) => page.locator(`svg polyline[data-borne-element="${id}"]`);
const dialogueModif = (page: Page) => page.getByRole('dialog', { name: TITRE_ACTIVITE });
const liste = (d: Locator, nom: string) => d.getByLabel(nom, { exact: true });

/** Choisit un mode comme un utilisateur : un clic sur la liste d'abord (garde de D-188), puis la sélection. */
async function choisirMode(d: Locator, libelle: string) {
  const l = liste(d, 'Mode de planification');
  await l.click();
  await l.selectOption({ label: libelle });
  await l.blur();
}

async function ouvrirPlanning(page: Page, projetId: number) {
  await page.goto(`/projets/${projetId}?onglet=planning`);
  await expect(page.getByRole('button', { name: 'Nouvelle activité', exact: true })).toBeVisible();
}

async function lireActivite(page: Page, projetId: number, nom: string) {
  const r = await page.request.get(`/api/projets/${projetId}/activites`);
  const toutes = (await r.json()) as {
    id: number;
    nom: string;
    mode: string;
    borne_apres_id: number | null;
    borne_avant_id: number | null;
    debut_planifie: string | null;
    fin_planifiee: string | null;
  }[];
  return toutes.find((a) => a.nom === nom)!;
}

async function glisser(page: Page, cible: Locator, dx: number): Promise<void> {
  await cible.scrollIntoViewIfNeeded();
  const b = (await cible.boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx, y, { steps: Math.max(1, Math.ceil(Math.abs(dx) / 6)) });
  await page.mouse.up();
}

test('E2E-756-r1 : par l’écran, deux jalons et une activité « Étalé entre deux éléments » avec ses bornes, calcul ; Gantt : libellé, barre entre les jalons, deux traits en pointillés, nom accessible, infobulle', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const admin = (await (await request.get('/api/auth/me')).json()) as { id: number };
  const alice = await api.utilisateur('Alice ET3', 'alice@etale-3.test', 'ressource', true);
  const p = await api.projet('PET3', 'Projet étalé', admin.id);
  await api.affectation(p.id, alice.id);
  await colonnesCompletes(page);
  await loginAsAdmin(page);
  await ouvrirPlanning(page, p.id);

  // Deux jalons fixes, créés puis datés par l'écran.
  for (const [nom, date] of [
    ['Jalon Après', '2027-01-08'],
    ['Jalon Avant', '2027-01-22'],
  ] as const) {
    await page.getByRole('button', { name: 'Nouveau jalon', exact: true }).click();
    await page.getByRole('dialog', { name: 'Nouveau jalon' }).getByLabel('Nom').fill(nom);
    await page
      .getByRole('dialog', { name: 'Nouveau jalon' })
      .getByRole('button', { name: 'Créer' })
      .click();
    await page.getByRole('button', { name: nom, exact: true }).click();
    const modif = page.getByRole('dialog', { name: 'Modifier le jalon' });
    await modif.getByLabel('Type').selectOption({ label: 'Fixe' });
    await modif.getByLabel('Date validée').fill(date);
    await modif.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(modif).toHaveCount(0);
  }

  // L'activité : création en mode Étalé, bornes choisies.
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  const creation = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await creation.getByLabel('Nom', { exact: true }).fill('Accompagnement');
  await expect(liste(creation, 'Après')).toHaveCount(0);
  await choisirMode(creation, MODE_ETAL);
  await expect(creation.getByText(AIDE_ETAL)).toBeVisible();
  await expect(liste(creation, 'Après')).toBeVisible();
  await expect(liste(creation, 'Avant')).toBeVisible();
  await expect(creation.getByRole('button', { name: 'Créer', exact: true })).toBeDisabled();
  await liste(creation, 'Après').selectOption({ label: 'Jalon Après' });
  await liste(creation, 'Avant').selectOption({ label: 'Jalon Avant' });
  await creation.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(creation).toHaveCount(0);
  await expect(page.getByRole('row', { name: /Accompagnement/ })).toBeVisible();

  // Assignation d'Alice (4,5 j) par l'écran.
  await page.getByRole('button', { name: 'Assigner une ressource à Accompagnement' }).click();
  const assignation = page.getByRole('dialog');
  await assignation.getByLabel('Ressource').selectOption({ label: 'Alice ET3' });
  await assignation.getByLabel('Charge assignée (j)').fill('4.5');
  await assignation.getByRole('button', { name: 'Assigner' }).click();
  await expect(page.getByRole('row', { name: /Accompagnement.*Alice ET3/ })).toBeVisible();

  // Calcul par l'écran, puis Gantt.
  await page.goto(adresseGantt(p.id));
  await page.locator('svg[data-zoom]').waitFor();
  await boutonsCalculer(page).first().click();
  const calcul = dialogueCalcul(page);
  await expect(calcul).toBeVisible();
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(calcul).toHaveCount(0);

  const x = await lireActivite(page, p.id, 'Accompagnement');
  expect(x.mode).toBe('ETAL');
  expect([x.debut_planifie, x.fin_planifiee]).toEqual(['2027-01-11', '2027-01-21']);

  const ligne = page.getByRole('row', { name: /Accompagnement/ }).first();
  await expect(ligne).toContainText(MODE_ETAL);
  await expect(ligne).not.toContainText('ETAL');
  const b = barre(page, x.id);
  await expect(b).toHaveAttribute('aria-label', NOM_BARRE);
  await expect(b).toHaveAttribute('title', 'Dates fixées par les bornes');
  const t = traits(page, x.id);
  await expect(t).toHaveCount(2);
  await expect(
    page.locator(`svg polyline[data-borne="apres"][data-borne-element="${x.id}"]`),
  ).toHaveCount(1);
  await expect(
    page.locator(`svg polyline[data-borne="avant"][data-borne-element="${x.id}"]`),
  ).toHaveCount(1);
  for (const i of [0, 1]) {
    await expect(t.nth(i)).toHaveAttribute('stroke-dasharray', /\d/);
    await expect(t.nth(i)).toHaveAttribute('aria-hidden', 'true');
  }
  // Barre entre les deux jalons : ni avant la fin du jalon « Après », ni après le début du jalon « Avant ».
  const [bj1, bx, bj2] = await Promise.all([
    barre(page, x.id - 2).boundingBox(),
    b.boundingBox(),
    barre(page, x.id - 1).boundingBox(),
  ]);
  expect(bx!.x).toBeGreaterThan(bj1!.x + bj1!.width);
  expect(bx!.x + bx!.width).toBeLessThan(bj2!.x);
});

test('E2E-757 : glisser la barre étalée ne change rien (dates, historique, aucune poignée)', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await loginAsAdmin(page);
  await page.goto(adresseGantt(m.p.id));
  await page.locator('svg[data-zoom]').waitFor();
  const b = barre(page, m.x.id);
  await expect(b).toHaveAttribute('data-debut', '2027-01-11');
  await expect(b).toHaveAttribute('title', 'Dates fixées par les bornes');
  await expect(page.locator(`svg [data-poignee-element="${m.x.id}"]`)).toHaveCount(0);
  await expect(b).not.toHaveClass(/cursor-grab/);
  const historique = await (await page.request.get('/api/historique')).text();
  const patchs: string[] = [];
  page.on('request', (r) => {
    if (r.method() === 'PATCH') patchs.push(r.url());
  });
  await glisser(page, b, 72);
  await expect(b).toHaveAttribute('data-debut', '2027-01-11');
  await expect(b).toHaveAttribute('data-fin', '2027-01-21');
  await expect(page.locator('svg [data-contour-element]')).toHaveCount(0);
  expect(patchs).toEqual([]);
  const x = await lireActivite(page, m.p.id, 'Accompagnement');
  expect([x.debut_planifie, x.fin_planifiee]).toEqual(['2027-01-11', '2027-01-21']);
  expect(await (await page.request.get('/api/historique')).text()).toBe(historique);
});

test('E2E-758-r1 : rouvrir le dialogue : bornes pré-remplies ; « Dès que possible » : texte d’aide ; retour : bornes rétablies ; Annuler', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await loginAsAdmin(page);
  await ouvrirPlanning(page, m.p.id);
  await page.getByRole('button', { name: 'Modifier Accompagnement', exact: true }).click();
  const d = dialogueModif(page);
  await expect(d).toBeVisible();
  // D-323 : mode, « Après » et « Avant » dans l'onglet « Planification » (règle (a))
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  await expect(liste(d, 'Mode de planification')).toHaveValue('ETAL');
  await expect(liste(d, 'Mode de planification').locator('option:checked')).toHaveText(MODE_ETAL);
  await expect(liste(d, 'Après')).toHaveValue(String(m.apres.id));
  await expect(liste(d, 'Avant')).toHaveValue(String(m.avant.id));
  // Les candidats : jalons et activités du projet, sauf l'activité elle-même.
  const options = await liste(d, 'Après').locator('option').allTextContents();
  expect(options.map((o) => o.trim())).toEqual([
    'Choisir un élément',
    'Jalon Après',
    'Jalon Avant',
  ]);

  await choisirMode(d, MODE_ASAP);
  await expect(liste(d, 'Après')).toHaveCount(0);
  await expect(liste(d, 'Avant')).toHaveCount(0);
  const texte = d.getByText(
    "Les bornes (après Jalon Après, avant Jalon Avant) seront retirées à l'enregistrement.",
  );
  await expect(texte).toBeVisible();
  const idTexte = await texte.getAttribute('id');
  expect(idTexte).toBeTruthy();
  await expect(liste(d, 'Mode de planification')).toHaveAttribute(
    'aria-describedby',
    new RegExp(idTexte!),
  );

  await choisirMode(d, MODE_ETAL);
  await expect(texte).toHaveCount(0);
  await expect(liste(d, 'Après')).toHaveValue(String(m.apres.id));
  await expect(liste(d, 'Avant')).toHaveValue(String(m.avant.id));

  await choisirMode(d, MODE_ASAP);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  // Formulaire modifié : la garde « Abandonner les modifications ? » (D-188) s'ouvre ; on abandonne.
  await quitter(page).click();
  await expect(d).toHaveCount(0);
  const x = await lireActivite(page, m.p.id, 'Accompagnement');
  expect(x.mode).toBe('ETAL');
  expect([x.borne_apres_id, x.borne_avant_id]).toEqual([m.apres.id, m.avant.id]);
});

test('E2E-759-r1 : passer en « Dès que possible » et enregistrer : plus de traits dans le Gantt, bornes à null', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await loginAsAdmin(page);
  await ouvrirPlanning(page, m.p.id);
  await page.getByRole('button', { name: 'Modifier Accompagnement', exact: true }).click();
  const d = dialogueModif(page);
  // D-323 : mode, « Après » et « Avant » dans l'onglet « Planification » (règle (a))
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  await expect(liste(d, 'Mode de planification')).toHaveValue('ETAL');
  await choisirMode(d, MODE_ASAP);
  let corps: Record<string, unknown> | null = null;
  page.on('request', (r) => {
    if (r.method() === 'PATCH' && new URL(r.url()).pathname === `/api/activites/${m.x.id}`) {
      corps = r.postDataJSON() as Record<string, unknown>;
    }
  });
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  expect(corps).not.toBeNull();
  expect(corps).not.toHaveProperty('borne_apres_id');
  expect(corps).not.toHaveProperty('borne_avant_id');
  const x = await lireActivite(page, m.p.id, 'Accompagnement');
  expect([x.mode, x.borne_apres_id, x.borne_avant_id]).toEqual(['ASAP', null, null]);

  await calculer(request, [m.p.id]);
  await page.goto(adresseGantt(m.p.id));
  await page.locator('svg[data-zoom]').waitFor();
  await expect(barre(page, m.x.id)).toHaveAttribute('aria-label', /^Accompagnement, du /);
  await expect(barre(page, m.x.id)).not.toHaveAttribute('aria-label', /après/);
  await expect(page.locator('svg polyline[data-borne-element]')).toHaveCount(0);
});

test('E2E-760-r1 : supprimer le jalon « Après » d’une activité étalée : refus affiché avec le nom de l’activité, jalon présent', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await loginAsAdmin(page);
  await ouvrirPlanning(page, m.p.id);
  await page.getByRole('button', { name: 'Supprimer Jalon Après', exact: true }).click();
  const confirmation = page.getByRole('dialog', { name: 'Supprimer Jalon Après ?' });
  await confirmation.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(confirmation).toContainText('Accompagnement');
  await expect(confirmation).toContainText("Borne de l'activité étalée « Accompagnement »");
  await expect(confirmation).not.toContainText('enfreint une règle du planning');
  await confirmation.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByRole('row', { name: /Jalon Après/ })).toBeVisible();
  const r = await page.request.get(`/api/projets/${m.p.id}/jalons`);
  expect(((await r.json()) as { nom: string }[]).map((j) => j.nom)).toContain('Jalon Après');
});

test('E2E-761 : dialogue d’assignation d’une activité ETAL : case « Charge depuis le taux » visible ; cochée, « Charge assignée » en lecture seule', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  const autre = await activiteAvec(request, m.p.id, 'Étude');
  void autre;
  await loginAsAdmin(page);
  await ouvrirPlanning(page, m.p.id);

  // Création de l'assignation : case absente sur une ASAP, présente sur l'ETAL.
  await page.getByRole('button', { name: 'Assigner une ressource à Étude', exact: true }).click();
  let d = page.getByRole('dialog');
  await expect(d.getByLabel('Ressource')).toBeVisible();
  await expect(d.getByRole('checkbox', { name: CASE_TAUX })).toHaveCount(0);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toBeHidden();

  const bob = await m.api.utilisateur('Bob ET3', 'bob@etale-3.test', 'ressource', true);
  await m.api.affectation(m.p.id, bob.id);
  await page.reload();
  await page
    .getByRole('button', { name: 'Assigner une ressource à Accompagnement', exact: true })
    .click();
  d = page.getByRole('dialog');
  await d.getByLabel('Ressource').selectOption({ label: 'Bob ET3' });
  const caseTaux = d.getByRole('checkbox', { name: CASE_TAUX });
  await expect(caseTaux).toBeVisible();
  await expect(d.getByLabel('Charge assignée (j)')).not.toHaveAttribute('readonly', /.*/);
  await caseTaux.check();
  await expect(d.getByLabel('Charge assignée (j)')).toHaveAttribute('readonly', /.*/);
  await d.getByLabel('Taux (%)').fill('20');
  await d.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(d).toHaveCount(0);
  const r = await page.request.get(`/api/projets/${m.p.id}/assignations`);
  const lignes = (await r.json()) as {
    activite_id: number;
    ressource_id: number;
    charge_depuis_taux: boolean;
  }[];
  expect(lignes.find((a) => a.ressource_id === bob.id)?.charge_depuis_taux).toBe(true);
});

test('E2E-762-r1 : refus 422 `borne_invalide` affiché dans le dialogue avec le message de l’API, rien d’écrit', async ({
  page,
  request,
}) => {
  const m = await monde(request);
  await loginAsAdmin(page);
  await ouvrirPlanning(page, m.p.id);
  await page.getByRole('button', { name: 'Modifier Accompagnement', exact: true }).click();
  const d = dialogueModif(page);
  // D-323 : mode, « Après » et « Avant » dans l'onglet « Planification » (règle (a))
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  await liste(d, 'Après').selectOption({ label: 'Jalon Avant' });
  await page.route(`**/api/activites/${m.x.id}`, async (route) => {
    if (route.request().method() !== 'PATCH') return route.continue();
    await route.fulfill({
      status: 422,
      contentType: 'application/json',
      body: JSON.stringify({ erreur: 'Borne invalide', code: 'borne_invalide' }),
    });
  });
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d.getByRole('alert')).toContainText('Borne invalide');
  await expect(d).toBeVisible();
  const x = await lireActivite(page, m.p.id, 'Accompagnement');
  expect([x.borne_apres_id, x.borne_avant_id]).toEqual([m.apres.id, m.avant.id]);
});

test('E2E-763-r2 : parcours complet, base avec le seul administrateur : ressource, projet, jalons, activité étalée, assignation en charge depuis le taux, calcul, Gantt', async ({
  page,
}) => {
  await colonnesCompletes(page);
  await loginAsAdmin(page);
  await creerRessourceParEcran(
    page,
    'Ressource ET3',
    'ressource-et3@etale-3.test',
    'Calendrier par défaut',
  );
  await creerProjetParEcran(page, 'ET3', 'Projet ET3');

  await allerA(page, 'Projets');
  await page.getByRole('link', { name: 'Projet ET3' }).click();
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await page.getByRole('button', { name: 'Affecter une ressource' }).click();
  await page.getByRole('dialog').getByLabel('Ressource').selectOption({ label: 'Ressource ET3' });
  await page.getByRole('dialog').getByRole('button', { name: 'Affecter' }).click();
  await expect(page.getByRole('row', { name: /Ressource ET3/ })).toBeVisible();

  await page.getByRole('tab', { name: 'Planning' }).click();
  for (const [nom, date] of [
    ['Début ET3', '2027-01-08'],
    ['Fin ET3', '2027-01-22'],
  ] as const) {
    await page.getByRole('button', { name: 'Nouveau jalon', exact: true }).click();
    const nj = page.getByRole('dialog', { name: 'Nouveau jalon' });
    await nj.getByLabel('Nom').fill(nom);
    await nj.getByRole('button', { name: 'Créer' }).click();
    await page.getByRole('button', { name: nom, exact: true }).click();
    const modif = page.getByRole('dialog', { name: 'Modifier le jalon' });
    await modif.getByLabel('Type').selectOption({ label: 'Fixe' });
    await modif.getByLabel('Date validée').fill(date);
    await modif.getByRole('button', { name: 'Enregistrer' }).click();
    await expect(modif).toHaveCount(0);
  }

  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  const creation = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await creation.getByLabel('Nom', { exact: true }).fill('Étalée ET3');
  await choisirMode(creation, MODE_ETAL);
  await liste(creation, 'Après').selectOption({ label: 'Début ET3' });
  await liste(creation, 'Avant').selectOption({ label: 'Fin ET3' });
  await creation.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(creation).toHaveCount(0);

  await page.getByRole('button', { name: 'Assigner une ressource à Étalée ET3' }).click();
  const assignation = page.getByRole('dialog');
  await assignation.getByLabel('Ressource').selectOption({ label: 'Ressource ET3' });
  await assignation.getByRole('checkbox', { name: CASE_TAUX }).check();
  await assignation.getByLabel('Taux (%)').fill('50');
  await assignation.getByRole('button', { name: 'Assigner' }).click();
  await expect(page.getByRole('row', { name: /Étalée ET3.*Ressource ET3/ })).toBeVisible();

  await page.getByRole('tab', { name: 'Gantt' }).click();
  await page.getByRole('group', { name: 'Zoom' }).getByRole('button', { name: 'Jour' }).click();
  await boutonsCalculer(page).first().click();
  const calcul = dialogueCalcul(page);
  await expect(calcul).toBeVisible();
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(calcul).toHaveCount(0);

  const b = page.getByRole('img', { name: /^Étalée ET3, du .*, après Début ET3, avant Fin ET3/ });
  await expect(b).toHaveCount(1);
  const id = Number(await b.getAttribute('data-element-id'));
  await expect(traits(page, id)).toHaveCount(2);
  await expect(page.getByRole('row', { name: /Étalée ET3/ }).first()).toContainText(MODE_ETAL);
});

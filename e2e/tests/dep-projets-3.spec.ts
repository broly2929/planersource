// Lot dep-projets-3 (D-305) : écrans des dépendances entre projets. E2E-766 à E2E-778.
// SPEC §6 « Dépendances entre projets (dep-projets, D-303) » points 2 à 8, §6 « Saisie des activités » 2, §11.2.
// Base « administrateur seul » avant et après chaque test, horloge du navigateur figée au 06/01/2027.
// Monde : P « Projet amont » (PDP-A, activité « Étude amont », Alice 5 j) et Q « Projet aval » (PDP-B, activité
// « Réalisation aval », Bob 2 j) ; lien FD « Étude amont » → « Réalisation aval » ; calcul de P et Q (D0 04/01/2027) :
// A du 04 au 08/01, B les 11 et 12/01.
// Contrat des écrans (docs/ui.md, « Repères de dépendance entre projets ») : `<g role="img">` avec `aria-label`,
// `<title>` de même texte, `data-repere-lien`, `data-sens`, `data-repere-element`, `data-drapeaux` ; classes `*flag*` si
// `dependance_non_respectee` ; aucun `tabindex`. Section « Prédécesseurs » : liste « Projet » avant « Prédécesseur à
// ajouter » ; prédécesseurs d'un autre projet dans une région « <nom> (<code projet>) ».
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { activiteAvec, calculer, lier } from './lot3b-helpers.js';
import { allerA, creerProjetParEcran, J06, remettreAdminSeul } from './lot3c-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul);

const ALERTE_REGLE = 'Cette opération enfreint une règle du planning.';

async function lire<T>(request: APIRequestContext, chemin: string): Promise<T> {
  const r = await request.get(chemin);
  expect(r.ok(), `GET ${chemin} : ${r.status()}`).toBeTruthy();
  return (await r.json()) as T;
}
interface LienExt {
  id: number;
  type: string;
  delai: number;
  drapeaux: string[];
  sens: string;
  peut_modifier: boolean;
}
const liensDe = async (request: APIRequestContext, projetId: number) =>
  (await lire<{ liens_externes: LienExt[] }>(request, `/api/projets/${projetId}/liens-externes`))
    .liens_externes;
/** État complet lu par l'API : prouve qu'un refus n'a rien écrit. */
async function etat(request: APIRequestContext, ids: number[]): Promise<string> {
  const parties: unknown[] = [];
  for (const id of ids) {
    for (const p of ['liens-externes', 'dependances', 'historique', 'activites']) {
      parties.push(await lire<unknown>(request, `/api/projets/${id}/${p}`));
    }
  }
  return JSON.stringify(parties);
}

/** Monde de référence ; `reguliere` : B en REGUL (drapeau `dependance_non_respectee`, DEPX-8). */
async function monde(request: APIRequestContext, s: string, options: { reguliere?: boolean } = {}) {
  const api = await preparer(request);
  const admin = (await lire<{ id: number }>(request, '/api/auth/me')).id;
  const emailP = `chef-p-${s}@example.test`;
  const emailQ = `chef-q-${s}@example.test`;
  const chefP = await api.utilisateur(`Chef P ${s}`, emailP, 'chef_de_projet');
  const chefQ = await api.utilisateur(`Chef Q ${s}`, emailQ, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@example.test`, 'ressource', true);
  const bob = await api.utilisateur(`Bob ${s}`, `bob-${s}@example.test`, 'ressource', true);
  const p = await api.projet('PDP-A', 'Projet amont', chefP.id);
  const q = await api.projet('PDP-B', 'Projet aval', chefQ.id);
  await api.affectation(p.id, alice.id);
  await api.affectation(q.id, bob.id);
  const a = await activiteAvec(request, p.id, 'Étude amont');
  await api.assignation(a.id, alice.id, 5);
  const b = await activiteAvec(
    request,
    q.id,
    'Réalisation aval',
    options.reguliere
      ? { mode: 'REGUL', debut_valide: '2027-01-04', fin_valide: '2027-01-08' }
      : {},
  );
  await api.assignation(b.id, bob.id, 2);
  const lien = await lier(request, q.id, a.id, b.id, 'FD');
  await calculer(request, [p.id, q.id]);
  return { api, admin, emailP, emailQ, chefP, chefQ, alice, bob, p, q, a, b, lien };
}

async function ouvrirGantt(page: Page, projetId: number) {
  await page.goto(`/projets/${projetId}?onglet=gantt&zoom=jour`);
  await page.locator('svg[data-zoom]').waitFor();
}
const repere = (page: Page, lienId: number) => page.locator(`[data-repere-lien="${lienId}"]`);
const barre = (page: Page, elementId: number) =>
  page.locator(`svg [data-element-id="${elementId}"]`);
async function boite(l: Locator) {
  const b = await l.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}
const dlgLien = (page: Page) => page.getByRole('dialog', { name: 'Modifier la dépendance' });
const confirmation = (page: Page) => page.getByRole('dialog', { name: /^Supprimer / });
const region = (d: Locator, nom: string) => d.getByRole('region', { name: nom, exact: true });

/** Choisit dans une liste comme un utilisateur : clic d'abord (garde de D-188), puis la sélection. */
async function choisir(l: Locator, option: { label: string } | { value: string }) {
  await l.click();
  await l.selectOption(option);
  await l.blur();
}
async function ouvrirModif(page: Page, projetId: number, nom: string) {
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await expect(d).toBeVisible();
  // D-323 : sections « Prédécesseurs » et « Successeurs » dans l'onglet « Planification » (règle (a))
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  return d;
}

test('E2E-766-r1 : repère « Après » au début de la barre du successeur : nom accessible et infobulle exacts (FD, FF, DD, sans date ; P clos en base, D-318)', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'e766');
  await loginAsAdmin(page);
  await ouvrirGantt(page, m.q.id);
  const r = repere(page, m.lien.id);
  await expect(r).toHaveCount(1);
  await expect(r).toHaveAttribute('role', 'img');
  await expect(r).toHaveAttribute('data-sens', 'apres');
  await expect(r).toHaveAttribute('data-repere-element', String(m.b.id));
  await expect(r).not.toHaveAttribute('tabindex', /.*/);
  // position : au début de la barre du successeur
  const bb = await boite(barre(page, m.b.id));
  const br = await boite(r);
  expect(Math.abs(br.x + br.width / 2 - bb.x)).toBeLessThanOrEqual(12);
  // aucune ligne ajoutée, aucune flèche
  await expect(page.locator('svg [data-element-id]')).toHaveCount(1);
  await expect(page.locator('svg [data-lien-id]')).toHaveCount(0);
  // FD puis FF : date de fin ; DD : date de début
  const attendu: [string, string][] = [
    ['FD', 'Après Étude amont (PDP-A), fin le 2027/01/08'],
    ['FF', 'Après Étude amont (PDP-A), fin le 2027/01/08'],
    ['DD', 'Après Étude amont (PDP-A), début le 2027/01/04'],
  ];
  for (const [type, texte] of attendu) {
    const patch = await request.patch(`/api/dependances/${m.lien.id}`, { data: { type } });
    expect(patch.ok()).toBeTruthy();
    await calculer(request, [m.p.id, m.q.id]);
    await ouvrirGantt(page, m.q.id);
    await expect(page.getByRole('img', { name: texte, exact: true })).toHaveCount(1);
    await expect(repere(page, m.lien.id)).toHaveAttribute('aria-label', texte);
    await expect(repere(page, m.lien.id).locator('title')).toHaveText(texte);
  }
  // sans date planifiée de l'autre élément
  const a2 = await activiteAvec(request, m.p.id, 'Étude sans date');
  const b2 = await activiteAvec(request, m.q.id, 'Suite sans date');
  await m.api.assignation(b2.id, m.bob.id, 1);
  const l2 = await lier(request, m.q.id, a2.id, b2.id, 'FD');
  // Révision D-318 (règle (b), SPEC « Calcul global » point 11) : P, hors de l'entrée, est clos en base.
  await clorePoseEnBase(m.p.id);
  await calculer(request, [m.q.id]);
  await ouvrirGantt(page, m.q.id);
  await expect(repere(page, l2.id)).toHaveAttribute('aria-label', 'Après Étude sans date (PDP-A)');
  await expect(repere(page, l2.id).locator('title')).toHaveText('Après Étude sans date (PDP-A)');
});

test('E2E-767 : repère « Avant » à la fin de la barre du prédécesseur, aucun repère « Après » dans ce projet', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'e767');
  await loginAsAdmin(page);
  await ouvrirGantt(page, m.p.id);
  const r = repere(page, m.lien.id);
  await expect(r).toHaveCount(1);
  await expect(r).toHaveAttribute('data-sens', 'avant');
  await expect(r).toHaveAttribute('data-repere-element', String(m.a.id));
  await expect(r).toHaveAttribute('aria-label', 'Avant Réalisation aval (PDP-B)');
  await expect(r.locator('title')).toHaveText('Avant Réalisation aval (PDP-B)');
  await expect(r).not.toHaveAttribute('tabindex', /.*/);
  const bb = await boite(barre(page, m.a.id));
  const br = await boite(r);
  expect(Math.abs(br.x + br.width / 2 - (bb.x + bb.width))).toBeLessThanOrEqual(12);
  await expect(page.locator('[data-sens="apres"]')).toHaveCount(0);
});

test('E2E-768 : repère en couleur flag avec `dependance_non_respectee`, couleur ordinaire sinon', async ({
  page,
  request,
}) => {
  const ordinaire = await monde(request, 'e768a');
  await loginAsAdmin(page);
  await ouvrirGantt(page, ordinaire.q.id);
  await expect(repere(page, ordinaire.lien.id)).toHaveAttribute('data-drapeaux', '');
  await expect(repere(page, ordinaire.lien.id).locator('[class*="flag"]')).toHaveCount(0);
  await remettreAdminSeul();
  const m = await monde(request, 'e768b', { reguliere: true });
  expect((await liensDe(request, m.q.id))[0]!.drapeaux).toContain('dependance_non_respectee');
  await loginAsAdmin(page);
  await ouvrirGantt(page, m.q.id);
  const r = repere(page, m.lien.id);
  await expect(r).toHaveAttribute('data-drapeaux', /dependance_non_respectee/);
  await expect(r.locator('[class*="flag"]').first()).toBeVisible();
});

test('E2E-769 : « Autre projet » (réponse du Gantt masquée) : ni nom ni date ; un clic n’ouvre aucun dialogue', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'e769');
  await loginAsAdmin(page);
  await page.route(`**/api/projets/${m.q.id}/gantt`, async (route) => {
    const reponse = await route.fetch();
    const corps = (await reponse.json()) as { liens_externes: Record<string, unknown>[] };
    corps.liens_externes = corps.liens_externes.map((l) => ({
      ...l,
      autre: null,
      drapeaux: [],
      peut_modifier: false,
    }));
    await route.fulfill({ response: reponse, json: corps });
  });
  await ouvrirGantt(page, m.q.id);
  const r = repere(page, m.lien.id);
  await expect(r).toHaveAttribute('aria-label', 'Autre projet');
  await expect(r.locator('title')).toHaveText('Autre projet');
  const html = await page.locator('svg[data-zoom]').innerHTML();
  expect(html).not.toContain('Étude amont');
  expect(html).not.toContain('PDP-A');
  await r.click();
  await page.waitForTimeout(300);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('E2E-770 : clic sur un repère modifiable : dialogue du lien, modification (Gantt rechargé), suppression avec confirmation', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'e770');
  await loginAsAdmin(page);
  await ouvrirGantt(page, m.q.id);
  await repere(page, m.lien.id).click();
  const d = dlgLien(page);
  await expect(d).toBeVisible();
  await choisir(d.getByLabel('Type', { exact: true }), { label: 'Début → début (DD)' });
  await d.getByLabel('Délai (j)').fill('2');
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  const apres = (await liensDe(request, m.q.id))[0]!;
  expect([apres.type, apres.delai]).toEqual(['DD', 2]);
  await expect(repere(page, m.lien.id)).toHaveAttribute(
    'aria-label',
    'Après Étude amont (PDP-A), début le 2027/01/04',
  );
  // suppression : annuler la confirmation ne supprime rien
  await repere(page, m.lien.id).click();
  await dlgLien(page).getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(confirmation(page)).toBeVisible();
  await confirmation(page).getByRole('button', { name: 'Annuler', exact: true }).click();
  expect(await liensDe(request, m.q.id)).toHaveLength(1);
  await dlgLien(page).getByRole('button', { name: 'Supprimer', exact: true }).click();
  await confirmation(page).getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(repere(page, m.lien.id)).toHaveCount(0);
  expect(await liensDe(request, m.q.id)).toEqual([]);
  expect(await liensDe(request, m.p.id)).toEqual([]);
});

test('E2E-771 : repère non modifiable (chef de P sur le Gantt de Q) : aucun dialogue, base inchangée, hors tabulation', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'e771');
  expect((await liensDe(request, m.q.id))[0]!.peut_modifier).toBe(true);
  const avant = await etat(request, [m.p.id, m.q.id]);
  await connecterAvec(page, m.emailP);
  await ouvrirGantt(page, m.q.id);
  const r = repere(page, m.lien.id);
  await expect(r).toHaveCount(1);
  await r.click();
  await page.waitForTimeout(300);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(r).not.toBeFocused();
  expect(await etat(request, [m.p.id, m.q.id])).toBe(avant);
});

test('E2E-772-r2 : création par l’écran depuis « Prédécesseurs » : liste « Projet » (ordre, libellés, exclusions), effet sur les deux Gantt', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const admin = (await lire<{ id: number }>(request, '/api/auth/me')).id;
  const p = await api.projet('PDP-A', 'Projet amont', admin);
  const q = await api.projet('PDP-B', 'Projet aval', admin);
  await api.projet('PDP-0', 'Projet zéro', admin);
  await api.modele('MOD-X', 'Modèle exclu');
  const clos = await api.projet('PDP-C', 'Projet clos', admin);
  const sous = await request.post('/api/projets', {
    data: {
      code: 'PDP-CS',
      nom: 'Sous clos',
      chef_id: admin,
      parent_id: clos.id,
      date_debut: '2027-01-04',
    },
  });
  expect(sous.ok()).toBeTruthy();
  const idSous = ((await sous.json()) as { id: number }).id;
  for (const id of [idSous, clos.id]) {
    const cl = await request.patch(`/api/projets/${id}`, { data: { clos: true } });
    expect(cl.ok(), await cl.text()).toBeTruthy();
  }
  const a = await activiteAvec(request, p.id, 'Étude amont');
  await activiteAvec(request, p.id, 'Étude bis');
  const b = await activiteAvec(request, q.id, 'Réalisation aval');
  await calculer(request, [p.id, q.id]);
  await loginAsAdmin(page);
  const d = await ouvrirModif(page, q.id, 'Réalisation aval');
  const sect = region(d, 'Prédécesseurs');
  const projets = sect.getByLabel('Projet', { exact: true });
  await expect(projets).toHaveValue(String(q.id));
  expect(await projets.locator('option').allTextContents()).toEqual([
    'PDP-0 — Projet zéro',
    'PDP-A — Projet amont',
    'PDP-B — Projet aval',
  ]);
  // la liste « Projet » précède la liste des éléments
  const yProjet = (await boite(projets)).y;
  const yElements = (await boite(sect.getByLabel('Prédécesseur à ajouter', { exact: true }))).y;
  expect(yProjet).toBeLessThan(yElements);
  await choisir(projets, { label: 'PDP-A — Projet amont' });
  const elements = sect.getByLabel('Prédécesseur à ajouter', { exact: true });
  // E2E-772-r1 : attendre l'option attendue avant de lire la liste (même assertion)
  await expect(elements.locator('option', { hasText: '1 Étude amont' })).toHaveCount(1);
  expect(await elements.locator('option').allTextContents()).toEqual([
    'Choisir un élément',
    '1 Étude amont',
    '2 Étude bis',
  ]);
  await choisir(elements, { label: '1 Étude amont' });
  await sect.getByRole('button', { name: 'Ajouter un prédécesseur', exact: true }).click();
  const autre = region(d, 'Projet amont (PDP-A)');
  await expect(autre.getByRole('listitem')).toHaveCount(1);
  await expect(autre.getByRole('listitem')).toContainText('Étude amont');
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  // effets : repères dans les deux Gantt
  const liens = await liensDe(request, q.id);
  expect(liens).toHaveLength(1);
  await ouvrirGantt(page, q.id);
  await expect(repere(page, liens[0]!.id)).toHaveAttribute('data-sens', 'apres');
  await ouvrirGantt(page, p.id);
  await expect(repere(page, liens[0]!.id)).toHaveAttribute('data-sens', 'avant');
  void a;
  void b;
});

test('E2E-773-r2 : projet courant clos : la liste « Projet » ne propose que lui ; section « <nom> (<code>) » : modifiable, lecture seule sinon', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'e773');
  // modifiable : administrateur, boutons présents
  await loginAsAdmin(page);
  let d = await ouvrirModif(page, m.q.id, 'Réalisation aval');
  let autre = region(d, 'Projet amont (PDP-A)');
  await expect(autre.getByRole('listitem')).toContainText('Étude amont');
  await autre.getByRole('button', { name: /^Modifier la dépendance/ }).click();
  await expect(dlgLien(page)).toBeVisible();
  await dlgLien(page).getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(autre.getByRole('button', { name: /^Supprimer la dépendance/ })).toHaveCount(1);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  // lecture seule : `peut_modifier` faux (réponse de la route des liens interceptée)
  await page.route(`**/api/projets/${m.q.id}/liens-externes`, async (route) => {
    const reponse = await route.fetch();
    const corps = (await reponse.json()) as { liens_externes: Record<string, unknown>[] };
    corps.liens_externes = corps.liens_externes.map((l) => ({ ...l, peut_modifier: false }));
    await route.fulfill({ response: reponse, json: corps });
  });
  d = await ouvrirModif(page, m.q.id, 'Réalisation aval');
  autre = region(d, 'Projet amont (PDP-A)');
  await expect(autre.getByRole('listitem')).toHaveCount(1);
  await expect(autre.getByRole('button')).toHaveCount(0);
  await page.unroute(`**/api/projets/${m.q.id}/liens-externes`);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  // projet courant clos : liste « Projet » réduite à lui seul
  d = await ouvrirModif(page, m.q.id, 'Réalisation aval');
  const sect = region(d, 'Prédécesseurs');
  expect(
    await sect.getByLabel('Projet', { exact: true }).locator('option').allTextContents(),
  ).toEqual(['PDP-A — Projet amont', 'PDP-B — Projet aval']);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  const clo = await request.patch(`/api/activites/${m.b.id}`, { data: { close: true } });
  expect(clo.ok(), await clo.text()).toBeTruthy();
  const cl = await request.patch(`/api/projets/${m.q.id}`, { data: { clos: true } });
  expect(cl.ok(), await cl.text()).toBeTruthy();
  d = await ouvrirModif(page, m.q.id, 'Réalisation aval');
  expect(
    await region(d, 'Prédécesseurs')
      .getByLabel('Projet', { exact: true })
      .locator('option')
      .allTextContents(),
  ).toEqual(['PDP-B — Projet aval']);
});

test('E2E-774-r1 : Accueil : flèche entre les deux éléments, aucun repère, aucun dialogue', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'e774');
  await loginAsAdmin(page);
  await page.goto('/');
  await deplierTout(page);
  const fleche = page.locator('svg [data-lien-id]');
  await expect(fleche).toHaveCount(1);
  await expect(page.locator('[data-repere-lien]')).toHaveCount(0);
  await fleche.first().click({ force: true });
  await page.waitForTimeout(300);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  void m;
});

test('E2E-775-r1 : refus de cycle depuis le dialogue : alerte, dialogue ouvert, base inchangée', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'e775');
  const avant = await etat(request, [m.p.id, m.q.id]);
  await loginAsAdmin(page);
  const d = await ouvrirModif(page, m.p.id, 'Étude amont');
  const sect = region(d, 'Prédécesseurs');
  await choisir(sect.getByLabel('Projet', { exact: true }), { label: 'PDP-B — Projet aval' });
  await choisir(sect.getByLabel('Prédécesseur à ajouter', { exact: true }), {
    label: '1 Réalisation aval',
  });
  await sect.getByRole('button', { name: 'Ajouter un prédécesseur', exact: true }).click();
  await expect(sect.getByRole('alert')).toHaveText(ALERTE_REGLE);
  await expect(d).toBeVisible();
  expect(await etat(request, [m.p.id, m.q.id])).toBe(avant);
});

test('E2E-776-r1 : « Successeurs », onglet Planning et connecteurs du Gantt limités au seul projet', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'e776');
  await loginAsAdmin(page);
  // « Successeurs » de A : aucun successeur listé, aucune liste « Projet »
  const d = await ouvrirModif(page, m.p.id, 'Étude amont');
  const succ = region(d, 'Successeurs');
  await expect(succ.getByRole('listitem')).toHaveCount(0);
  await expect(succ.getByLabel('Projet', { exact: true })).toHaveCount(0);
  await expect(succ.getByLabel('Successeur à ajouter', { exact: true })).toBeVisible();
  expect(
    await succ
      .getByLabel('Successeur à ajouter', { exact: true })
      .locator('option')
      .allTextContents(),
  ).toEqual(['Choisir un élément']);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  // onglet Planning : section Dépendances sans lien d'un autre projet
  await expect(page.getByText('Réalisation aval')).toHaveCount(0);
  // Gantt : seuls les connecteurs des éléments du projet
  await ouvrirGantt(page, m.q.id);
  await expect(page.locator(`[data-connecteur-element="${m.a.id}"]`)).toHaveCount(0);
  await expect(page.locator(`[data-connecteur-element="${m.b.id}"]`)).toHaveCount(1);
});

test('E2E-777 : copie d’un projet portant un lien vers un autre projet : notification ; sans lien : aucune', async ({
  page,
  request,
}) => {
  const m = await monde(request, 'e777');
  const r = await m.api.projet('PDP-R', 'Projet seul', m.admin);
  await loginAsAdmin(page);
  await allerA(page, 'Projets');
  await page.getByRole('button', { name: 'Copier Projet amont', exact: true }).click();
  let c = page.getByRole('dialog');
  await c.getByLabel('Code', { exact: true }).fill('PDP-A2');
  await c.getByRole('button', { name: 'Copier', exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Copie de Projet amont', level: 1 }),
  ).toBeVisible();
  await expect(
    page
      .locator('[role="status"]')
      .filter({ hasText: '1 lien(s) vers un autre projet non copié(s)' }),
  ).toBeVisible();
  await allerA(page, 'Projets');
  await page.getByRole('button', { name: 'Copier Projet seul', exact: true }).click();
  c = page.getByRole('dialog');
  await c.getByLabel('Code', { exact: true }).fill('PDP-R2');
  await c.getByRole('button', { name: 'Copier', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Copie de Projet seul', level: 1 })).toBeVisible();
  await expect(page.getByText('lien(s) vers un autre projet')).toHaveCount(0);
  void r;
});

test('E2E-778-r2 : parcours complet, base « administrateur seul » : deux projets, lien depuis « Prédécesseurs », calcul, repère « Après »', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await creerProjetParEcran(page, 'PDP-A', 'Projet amont');
  await creerProjetParEcran(page, 'PDP-B', 'Projet aval');
  const projets = await lire<{ id: number; code: string }[]>(page.request, '/api/projets');
  const p = projets.find((x) => x.code === 'PDP-A')!;
  const q = projets.find((x) => x.code === 'PDP-B')!;
  for (const [proj, nom] of [
    [p, 'Étude amont'],
    [q, 'Réalisation aval'],
  ] as const) {
    await page.goto(`/projets/${proj.id}`);
    await page.getByRole('tab', { name: 'Planning' }).click();
    await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
    const n = page.getByRole('dialog', { name: 'Nouvelle activité' });
    await n.getByLabel('Nom').fill(nom);
    await n.getByRole('button', { name: 'Créer', exact: true }).click();
    await expect(n).toHaveCount(0);
  }
  const d = await ouvrirModif(page, q.id, 'Réalisation aval');
  const sect = region(d, 'Prédécesseurs');
  await choisir(sect.getByLabel('Projet', { exact: true }), { label: 'PDP-A — Projet amont' });
  await choisir(sect.getByLabel('Prédécesseur à ajouter', { exact: true }), {
    label: '1 Étude amont',
  });
  await sect.getByRole('button', { name: 'Ajouter un prédécesseur', exact: true }).click();
  await expect(region(d, 'Projet amont (PDP-A)').getByRole('listitem')).toHaveCount(1);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await calculer(page.request, [p.id, q.id]);
  await ouvrirGantt(page, q.id);
  await expect(page.locator('[data-repere-lien][data-sens="apres"]')).toHaveCount(1);
  await expect(page.locator('[data-repere-lien]')).toHaveAttribute(
    'aria-label',
    /^Après Étude amont \(PDP-A\)/,
  );
});

/** Clôture posée en base (activités laissées ouvertes), seul moyen de tenir un projet hors calcul (D-318). */
async function clorePoseEnBase(projetId: number): Promise<void> {
  const pg = (await import('pg')).default;
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('UPDATE projet SET clos = true WHERE id = $1', [projetId]);
  } finally {
    await client.end();
  }
}

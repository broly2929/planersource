// Planning de référence et écarts (D-325 ; SPEC §7 « Planning de référence et écarts (reference, D-325) », point 6) :
// E2E-872 à E2E-877. Base « administrateur seul » avant et après chaque test ; horloge du navigateur figée au
// 06/01/2027. Données préparées par l'API (calcul depuis D0 = 04/01/2027), sauf les gestes dont l'écran est l'objet du
// test (référence enregistrée ou supprimée, reste saisi, calcul de E2E-872). Dates des versions posées en base quand
// le libellé « <nom> (<JJ/MM/AAAA>) » est vérifié (date du serveur sinon).
// Contrat de l'écran (phase verte) :
//   - Pilotage, onglet « Analyse des écarts » (`/pilotage?onglet=ecarts`) ; listes « Projet » et « Comparer à » ;
//   - boutons « Enregistrer une référence » (dialogue du même nom, « Nom », « Date : JJ/MM/AAAA », « Enregistrer »),
//     « Supprimer la référence <nom> » (confirmation « Supprimer la référence ? », bouton « Supprimer ») ;
//   - lien « Exporter (CSV) » ; tableau « Analyse des écarts » : première cellule `th` (libellé), sept cellules `td`.
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, MOT_DE_PASSE, preparer, type Role } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { allerA, J06, NOM_ADMIN, notification, ouvrirDialogueCalcul } from './lot3c-helpers.js';
import { nav, remettreAdminSeul6b } from './lot6b-helpers.js';

const ADRESSE = '/pilotage?onglet=ecarts';
const LEADER = 'leader_metier' as unknown as Role;

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul6b);

const tableau = (page: Page) => page.getByRole('table', { name: 'Analyse des écarts' });
const listeProjet = (page: Page) => page.getByLabel('Projet', { exact: true });
const listeVersion = (page: Page) => page.getByLabel('Comparer à', { exact: true });
const ligne = (page: Page, texte: string) =>
  tableau(page)
    .locator('tbody tr')
    .filter({ has: page.locator('th', { hasText: texte }) });
const textes = async (l: Locator) =>
  (await l.locator('th, td').allTextContents()).map((t) => t.trim());

async function requeteBase<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []) {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    return (await client.query<T>(sql, params)).rows;
  } finally {
    await client.end();
  }
}

/** Versions d'un projet relues en base : nom et charges assignées figées. */
const versionsEnBase = (projetId: number) =>
  requeteBase<{ nom: string; charges: string }>(
    `SELECT r.nom, string_agg(a.charge::text, ',' ORDER BY a.charge) AS charges
       FROM reference r LEFT JOIN reference_assignation a ON a.reference_id = r.id
      WHERE r.projet_id = $1 GROUP BY r.id, r.nom ORDER BY r.id`,
    [projetId],
  );

/** Chef, Alice, projet « Projet <s> » (code REF-<s>), « Étude <s> » (Alice 4 j) ; calcul depuis D0. */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@ref.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@ref.test`, 'ressource', true);
  const p = await api.projet(`REF-${s}`, `Projet ${s}`, chef.id);
  await api.affectation(p.id, alice.id);
  const etude = await activiteAvec(request, p.id, `Étude ${s}`);
  const assignation = await api.assignation(etude.id, alice.id, 4);
  await calculer(request, [p.id]);
  return { api, chef, alice, p, etude, assignation };
}

/** Version enregistrée par l'API (administrateur), datée en base. */
async function versionApi(
  request: APIRequestContext,
  projetId: number,
  nom: string,
  creeLe: string,
): Promise<number> {
  const r = await request.fetch(`/api/projets/${projetId}/references`, {
    method: 'POST',
    data: { nom },
  });
  expect(r.status(), await r.text()).toBe(201);
  const { id } = (await r.json()) as { id: number };
  await requeteBase('UPDATE reference SET cree_le = $2 WHERE id = $1', [id, creeLe]);
  return id;
}

async function chargeApi(request: APIRequestContext, assignationId: number, charge: number) {
  const r = await request.fetch(`/api/assignations/${assignationId}`, {
    method: 'PATCH',
    data: { charge_assignee: charge },
  });
  expect(r.ok(), await r.text()).toBeTruthy();
}

async function choisirProjet(page: Page, nom: string): Promise<void> {
  await listeProjet(page).selectOption({ label: nom });
}

test('E2E-872-r1 : parcours IHM : le chef enregistre « Initiale », modifie un reste et calcule à l’écran ; écarts affichés ; base relue', async ({
  page,
  request,
}) => {
  const s = '872';
  const { p } = await monde(request, s);
  await connecterAvec(page, `chef-${s}@ref.test`);
  await page.goto(ADRESSE);
  await expect(page.getByRole('tab', { name: 'Analyse des écarts', exact: true })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await choisirProjet(page, `Projet ${s}`);
  await expect(page.getByText('Aucune référence pour ce projet.')).toBeVisible();

  await page.getByRole('button', { name: 'Enregistrer une référence', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Enregistrer une référence' });
  await expect(d.getByText('Date : 2027/01/06')).toBeVisible();
  await expect(d.getByRole('button', { name: 'Enregistrer', exact: true })).toBeDisabled();
  await d.getByLabel('Nom').fill('Initiale');
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(listeVersion(page).locator('option:checked')).toHaveText(
    /^Initiale \(\d{4}\/\d{2}\/\d{2}\)$/,
  );
  await expect(ligne(page, `1 Étude ${s}`)).toHaveCount(1);
  expect(await textes(ligne(page, `1 Étude ${s}`))).toEqual([
    `1 Étude ${s}`,
    '4',
    '4',
    '0',
    '0',
    '2027/01/07',
    '2027/01/07',
    '0',
  ]);
  expect(await versionsEnBase(p.id)).toEqual([{ nom: 'Initiale', charges: '4.00' }]);

  // Reste saisi à l'écran (onglet Charge), puis calcul à l'écran depuis le 06/01/2027.
  await page.goto(`/projets/${p.id}`);
  await page.getByRole('tab', { name: 'Planning', exact: true }).click();
  await page.getByRole('button', { name: `Modifier Étude ${s}`, exact: true }).click();
  const dialogue = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await dialogue.getByRole('tab', { name: 'Charge', exact: true }).click();
  await dialogue
    .getByRole('button', {
      name: `Modifier l'assignation de Alice ${s} à Étude ${s}`,
      exact: true,
    })
    .click();
  const modif = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  await modif.getByLabel('Reste à faire (j)').fill('6');
  await expect(modif.getByLabel('Charge assignée (j)')).toHaveValue('6');
  await modif.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(modif).toHaveCount(0);
  await page.goto(`/projets/${p.id}?onglet=gantt`);
  const calcul = await ouvrirDialogueCalcul(page);
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(notification(page, 'Planning calculé.')).toBeVisible();

  // Retour dans Écarts : projet gardé, version choisie, écarts.
  await page.goto(ADRESSE);
  await expect(listeProjet(page).locator('option:checked')).toHaveText(`Projet ${s}`);
  await expect(ligne(page, `1 Étude ${s}`)).toHaveCount(1);
  await expect
    .poll(() => textes(ligne(page, `1 Étude ${s}`)))
    .toEqual([`1 Étude ${s}`, '4', '6', '2', '50', '2027/01/07', '2027/01/13', '4']);
  expect(await textes(ligne(page, `Projet ${s}`))).toEqual([
    `Projet ${s}`,
    '4',
    '6',
    '2',
    '50',
    '2027/01/07',
    '2027/01/13',
    '4',
  ]);
  await expect(ligne(page, `Projet ${s}`).locator('th')).toHaveAttribute('title', `REF-${s}`);
  // La version est figée.
  expect(await versionsEnBase(p.id)).toEqual([{ nom: 'Initiale', charges: '4.00' }]);
});

test('E2E-873-r2 : deux versions : « Comparer à » propose les deux, la plus récente choisie ; changer de version change les valeurs', async ({
  page,
  request,
}) => {
  const s = '873';
  const { p, assignation } = await monde(request, s);
  await versionApi(request, p.id, 'V1', '2027-01-05T09:00:00Z');
  await chargeApi(request, assignation.id, 5);
  await versionApi(request, p.id, 'V2', '2027-01-06T09:00:00Z');
  await chargeApi(request, assignation.id, 8);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await choisirProjet(page, `Projet ${s}`);
  // Révision r1 (D-271) : assertion qui attend le rendu (allTextContents ne réessaie pas).
  await expect(listeVersion(page).locator('option')).toHaveText([
    'V2 (2027/01/06)',
    'V1 (2027/01/05)',
  ]);
  await expect(listeVersion(page).locator('option:checked')).toHaveText('V2 (2027/01/06)');
  await expect
    .poll(async () => (await textes(ligne(page, `1 Étude ${s}`))).slice(1, 5))
    .toEqual(['5', '8', '3', '60']);
  await listeVersion(page).selectOption({ label: 'V1 (2027/01/05)' });
  await expect
    .poll(async () => (await textes(ligne(page, `1 Étude ${s}`))).slice(1, 5))
    .toEqual(['4', '8', '4', '100']);
});

test('E2E-874-r1 : « Exporter (CSV) » : fichier téléchargé conforme au tableau de l’écran', async ({
  page,
  request,
}) => {
  const s = '874';
  const { api, p, alice, assignation } = await monde(request, s);
  await api.jalon(p.id, `Recette ${s}`);
  await calculer(request, [p.id]);
  await versionApi(request, p.id, 'Initiale', '2027-01-06T09:00:00Z');
  await chargeApi(request, assignation.id, 5.5);
  const support = await activiteAvec(request, p.id, `Support ${s}`);
  await api.assignation(support.id, alice.id, 1);
  await calculer(request, [p.id]);

  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await choisirProjet(page, `Projet ${s}`);
  await expect(ligne(page, `3 Support ${s}`)).toHaveCount(1);
  const lien = page.getByRole('link', { name: 'Exporter (CSV)', exact: true });
  await expect(lien).toHaveAttribute(
    'href',
    new RegExp(`^/api/ecarts/export\\?projet=${p.id}&reference=\\d+$`),
  );
  const [t] = await Promise.all([page.waitForEvent('download'), lien.click()]);
  expect(t.suggestedFilename()).toBe(`ecarts-REF-${s}-2027-01-06.csv`);
  const texte = await readFile((await t.path())!, 'utf8');
  const lignes = texte.slice(1, -2).split('\r\n');
  expect(lignes[0]).toBe(
    'Projet;Élément;Charge de référence;Charge actuelle;Écart de charge (j);Écart de charge (%);Fin de référence;Fin actuelle;Écart de fin (j ouvrés)',
  );
  // Chaque ligne du fichier reprend la ligne de l'écran (« — » : champ vide).
  const ecran = await tableau(page).locator('tbody tr').all();
  expect(lignes.length - 1).toBe(ecran.length);
  for (let i = 0; i < ecran.length; i += 1) {
    const cellules = await textes(ecran[i]!);
    const champs = lignes[i + 1]!.split(';');
    expect(champs[0]).toBe(`REF-${s} · Projet ${s}`);
    expect(champs.slice(2)).toEqual(cellules.slice(1).map((c) => (c === '—' ? '' : c)));
  }
  expect(lignes.slice(1).map((l) => l.split(';')[1])).toEqual([
    'Total',
    `1 Étude ${s}`,
    `2 Recette ${s} (jalon)`,
    `3 Support ${s} (nouvelle)`,
  ]);
  expect(lignes[2]).toBe(
    `REF-${s} · Projet ${s};1 Étude ${s};4;5,5;1,5;38;2027/01/07;2027/01/11;2`,
  );
});

test('E2E-875-r4 : leader : onglets « Plan de charge », « Analyse des écarts », « Occupation » et « Sur mesure », aucun montant ; ressource : pas de Pilotage', async ({
  page,
  request,
}) => {
  const s = '875';
  const { api, p } = await monde(request, s);
  await versionApi(request, p.id, 'Initiale', '2027-01-06T09:00:00Z');
  await api.utilisateur(`Leader ${s}`, `leader-${s}@ref.test`, LEADER);
  await connecterAvec(page, `leader-${s}@ref.test`);
  await page.goto(ADRESSE);
  // Révision r1 (D-271) : assertion qui attend le rendu (allTextContents ne réessaie pas).
  await expect(page.getByRole('tab')).toHaveText([
    'Plan de charge',
    'Analyse des écarts',
    'Occupation',
    'Sur mesure',
  ]);
  await choisirProjet(page, `Projet ${s}`);
  await expect(ligne(page, `1 Étude ${s}`)).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Enregistrer une référence' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Supprimer la référence/ })).toHaveCount(0);
  await expect(page.locator('main')).not.toContainText('€');
  await expect(page.locator('main')).not.toContainText(/Coût|Vendu|Marge|Taux/);

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByLabel('Identifiant')).toBeVisible();
  await connecterAvec(page, `alice-${s}@ref.test`);
  await expect(nav(page).getByRole('link', { name: 'Pilotage' })).toHaveCount(0);
  await page.goto(ADRESSE);
  await expect(page).toHaveURL(/\/mes-taches$/);
  await expect(tableau(page)).toHaveCount(0);
});

test('E2E-876-r1 : l’administrateur supprime une version (confirmation, Annuler sans effet) ; le chef n’a pas le bouton', async ({
  page,
  request,
}) => {
  const s = '876';
  const { p } = await monde(request, s);
  await versionApi(request, p.id, 'Ancienne', '2027-01-05T09:00:00Z');
  await versionApi(request, p.id, 'Récente', '2027-01-06T09:00:00Z');

  await connecterAvec(page, `chef-${s}@ref.test`);
  await page.goto(ADRESSE);
  await choisirProjet(page, `Projet ${s}`);
  await expect(listeVersion(page).locator('option:checked')).toHaveText('Récente (2027/01/06)');
  await expect(page.getByRole('button', { name: 'Enregistrer une référence' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Supprimer la référence/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByLabel('Identifiant')).toBeVisible();
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await choisirProjet(page, `Projet ${s}`);
  const supprimer = page.getByRole('button', {
    name: 'Supprimer la référence Récente',
    exact: true,
  });
  await supprimer.click();
  const confirmation = page.getByRole('alertdialog', { name: 'Supprimer la référence ?' });
  await expect(confirmation).toContainText('La référence Récente sera supprimée définitivement.');
  await confirmation.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  expect((await versionsEnBase(p.id)).map((v) => v.nom)).toEqual(['Ancienne', 'Récente']);

  await supprimer.click();
  await confirmation.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(confirmation).toHaveCount(0);
  // Révision r1 (D-271) : assertion qui attend le rendu (allTextContents ne réessaie pas).
  await expect(listeVersion(page).locator('option')).toHaveText(['Ancienne (2027/01/05)']);
  await expect(listeVersion(page).locator('option:checked')).toHaveText('Ancienne (2027/01/05)');
  expect((await versionsEnBase(p.id)).map((v) => v.nom)).toEqual(['Ancienne']);
  expect(
    await requeteBase<{ n: number }>(
      'SELECT count(*)::int AS n FROM reference_element e WHERE NOT EXISTS (SELECT 1 FROM reference r WHERE r.id = e.reference_id)',
    ),
  ).toEqual([{ n: 0 }]);
});

test('E2E-877-r1 : invite sans projet, message sans version ; projet gardé par compte, hors adresse ; nom en double : message', async ({
  page,
  request,
}) => {
  const s = '877';
  const { p } = await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(page.getByText('Choisissez un projet.')).toBeVisible();
  await expect(tableau(page)).toHaveCount(0);
  await choisirProjet(page, `Projet ${s}`);
  await expect(page.getByText('Aucune référence pour ce projet.')).toBeVisible();
  expect(new URL(page.url()).searchParams.has('projet')).toBe(false);

  await page.getByRole('button', { name: 'Enregistrer une référence', exact: true }).click();
  const d = page.getByRole('dialog', { name: 'Enregistrer une référence' });
  await d.getByLabel('Nom').fill('Initiale');
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await page.getByRole('button', { name: 'Enregistrer une référence', exact: true }).click();
  await d.getByLabel('Nom').fill('INITIALE');
  await d.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(d.getByText('Une référence porte déjà ce nom.')).toBeVisible();
  await expect(d).toBeVisible();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  expect((await versionsEnBase(p.id)).map((v) => v.nom)).toEqual(['Initiale']);

  await page.reload();
  await expect(listeProjet(page).locator('option:checked')).toHaveText(`Projet ${s}`);
  await expect(ligne(page, `1 Étude ${s}`)).toHaveCount(1);

  // Autre compte, même navigateur : aucun projet choisi.
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page.getByLabel('Identifiant')).toBeVisible();
  await connecterAvec(page, `chef-${s}@ref.test`);
  await page.goto(ADRESSE);
  await expect(page.getByText('Choisissez un projet.')).toBeVisible();
});

/** Calcul lancé à l'écran depuis le Gantt du projet (D0 = date du navigateur, 06/01/2027). */
async function calculerAEcran(page: Page, adresseProjet: string): Promise<void> {
  await page.goto(`${adresseProjet}?onglet=gantt`);
  const calcul = await ouvrirDialogueCalcul(page);
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(notification(page, 'Planning calculé.')).toBeVisible();
}

test('E2E-878-r2 : parcours complet, base « administrateur seul », tout à l’écran : référence, reste, calcul, écarts ; pas de défilement horizontal', async ({
  page,
}) => {
  const RESSOURCE = 'Zoé 878';
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const nu = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await nu.getByLabel('Nom').fill(RESSOURCE);
  await nu.getByLabel('Email').fill('zoe-878@ref.test');
  await nu.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE);
  await nu.getByLabel('Calendrier').selectOption({ label: 'Calendrier par défaut' });
  await nu.getByRole('button', { name: 'Créer' }).click();
  await expect(nu).toBeHidden();

  await allerA(page, 'Projets');
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const np = page.getByRole('dialog');
  await np.getByLabel('Code', { exact: true }).fill('P878');
  await np.getByLabel('Nom').fill('Projet 878');
  await np.getByLabel('Chef de projet').selectOption({ label: NOM_ADMIN });
  await np.getByLabel('Pas avant le').fill('2027-01-04');
  await np.getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('link', { name: 'Projet 878' }).click();
  await expect(page).toHaveURL(/\/projets\/\d+/);
  const adresseProjet = page.url().split('?')[0]!;
  const projetId = Number(adresseProjet.split('/').pop());
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await page.getByRole('button', { name: 'Affecter une ressource' }).click();
  const af = page.getByRole('dialog', { name: 'Affecter une ressource' });
  await af.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await af.getByRole('button', { name: 'Affecter' }).click();
  await expect(af).toBeHidden();
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  const na = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await na.getByLabel('Nom').fill('Étude 878');
  await na.getByRole('button', { name: 'Créer' }).click();
  await expect(na).toBeHidden();
  await page.getByRole('button', { name: 'Modifier Étude 878', exact: true }).click();
  let d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  await d.getByRole('button', { name: 'Assigner une ressource à Étude 878', exact: true }).click();
  const as = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await as.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await as.getByLabel('Charge assignée (j)').fill('4');
  await as.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(as).toBeHidden();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);
  await calculerAEcran(page, adresseProjet);

  // Référence enregistrée à l'écran.
  await page.goto(ADRESSE);
  await choisirProjet(page, 'Projet 878');
  await expect(page.getByText('Aucune référence pour ce projet.')).toBeVisible();
  await page.getByRole('button', { name: 'Enregistrer une référence', exact: true }).click();
  const dr = page.getByRole('dialog', { name: 'Enregistrer une référence' });
  await dr.getByLabel('Nom').fill('Initiale');
  await dr.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dr).toHaveCount(0);
  await expect
    .poll(() => textes(ligne(page, '1 Étude 878')))
    .toEqual(['1 Étude 878', '4', '4', '0', '0', '2027/01/11', '2027/01/11', '0']);

  // Reste mis à 6 à l'écran, puis calcul à l'écran.
  await page.goto(adresseProjet);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Modifier Étude 878', exact: true }).click();
  d = page.getByRole('dialog', { name: 'Modifier l’activité' });
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  await d
    .getByRole('button', {
      name: `Modifier l'assignation de ${RESSOURCE} à Étude 878`,
      exact: true,
    })
    .click();
  const modif = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  await modif.getByLabel('Reste à faire (j)').fill('6');
  await modif.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(modif).toHaveCount(0);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);
  await calculerAEcran(page, adresseProjet);

  // Écarts.
  await page.goto(ADRESSE);
  await expect(listeProjet(page).locator('option:checked')).toHaveText('Projet 878');
  await expect
    .poll(() => textes(ligne(page, '1 Étude 878')))
    .toEqual(['1 Étude 878', '4', '6', '2', '50', '2027/01/11', '2027/01/13', '2']);
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await expect(ligne(page, '1 Étude 878')).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      `largeur ${largeur}`,
    ).toBe(true);
  }
  expect(await versionsEnBase(projetId)).toEqual([{ nom: 'Initiale', charges: '4.00' }]);
});

test('E2E-889-r2 : changement de projet pendant le chargement des références : les versions du premier projet, arrivées après, ne s’appliquent pas (D-334)', async ({
  page,
  request,
}) => {
  const a = await monde(request, '889a');
  const b = await monde(request, '889b');
  await versionApi(request, a.p.id, 'Va', '2027-01-05T09:00:00Z');
  await versionApi(request, b.p.id, 'Vb', '2027-01-05T09:00:00Z');
  await loginAsAdmin(page);
  const adresseA = `/api/projets/${a.p.id}/references`;
  let liberer!: () => void;
  const retenue = new Promise<void>((resoudre) => (liberer = resoudre));
  let demandee = false;
  await page.route(`**${adresseA}`, async (route) => {
    demandee = true;
    await retenue;
    await route.continue().catch(() => undefined);
  });
  await page.goto(ADRESSE);
  await choisirProjet(page, 'Projet 889a');
  await expect.poll(() => demandee).toBe(true);
  const finie = Promise.race([
    page.waitForEvent('requestfinished', (r) => r.url().endsWith(adresseA)),
    page.waitForEvent('requestfailed', (r) => r.url().endsWith(adresseA)),
  ]);
  await choisirProjet(page, 'Projet 889b');
  await expect(listeVersion(page).locator('option')).toHaveText(['Vb (2027/01/05)']);
  await expect(ligne(page, '1 Étude 889b')).toHaveCount(1);

  // La réponse du projet A arrive maintenant, après celle de B (ou sa requête a été abandonnée).
  liberer();
  await finie;
  await page.evaluate(
    () =>
      new Promise<void>((resoudre) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resoudre())),
      ),
  );

  await expect(listeVersion(page).locator('option')).toHaveText(['Vb (2027/01/05)']);
  await expect(listeProjet(page).locator('option:checked')).toHaveText('Projet 889b');
  await expect(ligne(page, '1 Étude 889b')).toHaveCount(1);
  await expect(page.getByText('Impossible de charger les écarts.')).toHaveCount(0);
  await expect(page.getByText('Impossible de charger les références.')).toHaveCount(0);
});

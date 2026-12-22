// Reste à faire par assignation (D-324 ; SPEC §6 « Reste à faire par assignation (reste-activite, D-324) ») :
// E2E-865 à E2E-870. Base « administrateur seul » avant et après chaque test ; horloge du navigateur figée au
// 14/01/2026 (semaine du 12/01/2026). Données préparées par l'API, sauf les gestes dont l'écran est l'objet du test
// (reste saisi, « Activité finie », parcours complet E2E-870). Le réel est posé par la feuille de la ressource (API).
// Contrat des écrans (phase verte) :
//   - « Modifier l’assignation » ouvert depuis l'onglet « Charge » : `[data-lecture="reel-assignation"]` (« X j »),
//     champs liés « Charge assignée (j) » et « Reste à faire (j) » ; reste calculé : champ désactivé, `title` ;
//   - onglet « Charge » : bouton « Activité finie » (feuille ouverte seulement), confirmation « Terminer l'activité ? » ;
//   - Feuille de temps : colonne « Reste à faire » en texte, sans champ.
import { expect, test, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { MOT_DE_PASSE, connecterAvec } from './lot1-helpers.js';
import { activiteAvec, monde3b } from './lot3b-helpers.js';
import { allerA, NOM_ADMIN } from './lot3c-helpers.js';
import {
  H14,
  S,
  caseCharge,
  caseReste,
  imputerApi,
  jS,
  ligneFeuille,
  sessionDe,
} from './lot4b-helpers.js';
import { lignesTaches } from './mes-taches-helpers.js';
import { nav, remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.clock.setFixedTime(H14);
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const MOTIF_TAUX = 'Reste calculé depuis le taux à chaque calcul.';
const MOTIF_MAN = 'Reste calculé depuis le planning manuel à chaque calcul.';
const CONFIRMATION = "Terminer l'activité ?";
const TEXTE_CONFIRMATION = "Les restes à faire passent à 0 et l'activité est close.";
const REFUS_REEL = 'La charge assignée ne peut pas être inférieure au réel.';

const dialogueModif = (page: Page) => page.getByRole('dialog', { name: 'Modifier l’activité' });
const dialogueAssignation = (page: Page) =>
  page.getByRole('dialog', { name: 'Modifier l’assignation' });
const onglet = (d: Locator, nom: string) => d.getByRole('tab', { name: nom, exact: true });
const lecture = (d: Locator, cle: string) => d.locator(`[data-lecture="${cle}"]`);

async function ouvrirCharge(page: Page, projetId: number, email: string, nom: string) {
  await connecterAvec(page, email);
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('tab', { name: 'Planning', exact: true }).click();
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const d = dialogueModif(page);
  await expect(d).toBeVisible();
  await onglet(d, 'Charge').click();
  return d;
}

/** (charge, réel, reste) de l'assignation, relus en base (texte SQL). */
async function enBase(id: number): Promise<{ charge: string; reel: string; reste: string }> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    const { rows } = await client.query<{ charge: string; reel: string; reste: string }>(
      `SELECT charge_assignee::text AS charge, charge_reelle::text AS reel, reste_a_faire::text AS reste
         FROM assignation WHERE id = $1`,
      [id],
    );
    return rows[0]!;
  } finally {
    await client.end();
  }
}

async function activiteClose(id: number): Promise<boolean> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    const { rows } = await client.query<{ close: boolean }>(
      'SELECT close FROM activite WHERE id = $1',
      [id],
    );
    return rows[0]!.close;
  } finally {
    await client.end();
  }
}

/** Monde : chef, projet, « Tâche A », Alice 5 j, réel 2 posé par sa feuille (lun. 12 et mar. 13/01/2026). */
async function depart(
  request: Parameters<typeof monde3b>[0],
  playwright: Parameters<typeof sessionDe>[0],
  suffixe: string,
) {
  const m = await monde3b(request, suffixe, ['Alice']);
  const a = await activiteAvec(request, m.projet.id, 'Tâche A');
  const s = await m.api.assignation(a.id, m.gens.Alice!.id, 5);
  const alice = await sessionDe(playwright, m.gens.Alice!.email);
  await imputerApi(alice, S, [
    {
      assignation_id: s.id,
      imputations: [
        { jour: jS(12), charge: 1 },
        { jour: jS(13), charge: 1 },
      ],
    },
  ]);
  await alice.dispose();
  return { m, a, s };
}

test('E2E-865 : onglet « Charge » : reste saisi (3 → 1), charge liée 3 ; liste et en-tête (réel 2 j non nul) ; base relue', async ({
  page,
  request,
  playwright,
}) => {
  const { m, s } = await depart(request, playwright, 'E2E865');
  const d = await ouvrirCharge(page, m.projet.id, m.emailChef, 'Tâche A');
  await expect(lecture(d, 'charge-reelle')).toHaveText('2 j');
  await d
    .getByRole('button', { name: "Modifier l'assignation de Alice E2E865 à Tâche A", exact: true })
    .click();
  const modif = dialogueAssignation(page);
  await expect(lecture(modif, 'reel-assignation')).toHaveText('2 j');
  await expect(modif.getByLabel('Reste à faire (j)')).toHaveValue('3');
  await modif.getByLabel('Reste à faire (j)').fill('1');
  await expect(modif.getByLabel('Charge assignée (j)')).toHaveValue('3');
  await modif.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(modif).toHaveCount(0);

  const ligne = d
    .getByRole('table', { name: 'Assignations de l’activité', exact: true })
    .getByRole('row', { name: /Alice E2E865/ });
  await expect(ligne.getByRole('cell')).toHaveText([
    'Alice E2E865',
    '100 %',
    '3 j',
    '2 j',
    '1 j',
    '',
  ]);
  await expect(lecture(d, 'charge-assignee')).toHaveText('3 j');
  await expect(lecture(d, 'charge-reelle')).toHaveText('2 j');
  await expect(lecture(d, 'reste-a-faire')).toHaveText('1 j');
  expect(await enBase(s.id)).toEqual({ charge: '3.00', reel: '2.00', reste: '1.00' });
});

test('E2E-866-r1 : reste 1 : Mes tâches de la ressource (reste 1) ; Feuille de temps : reste en lecture seule, sans champ', async ({
  page,
  request,
  playwright,
}) => {
  const { m, s } = await depart(request, playwright, 'E2E866');
  const chef = await sessionDe(playwright, m.emailChef);
  const r = await chef.patch(`/api/assignations/${s.id}`, { data: { reste_a_faire: 1 } });
  expect(r.status(), await r.text()).toBe(200);
  await chef.dispose();

  await connecterAvec(page, m.gens.Alice!.email);
  await page.goto('/mes-taches');
  const tache = lignesTaches(page).filter({ hasText: 'Tâche A' });
  await expect(tache.getByRole('cell')).toContainText(['Tâche A']);
  await expect(tache.getByRole('cell').nth(3)).toHaveText('3');
  await expect(tache.getByRole('cell').nth(4)).toHaveText('2');
  await expect(tache.getByRole('cell').nth(5)).toHaveText('1');

  await page.goto(`/imputations?semaine=${S}`);
  await expect(caseCharge(page, '1 Tâche A', 'lun. 12 janv.')).toBeVisible();
  await expect(caseReste(page, '1 Tâche A')).toHaveCount(0);
  const derniere = ligneFeuille(page, s.id).locator(':scope > td').last();
  await expect(derniere).toHaveText('1');
  await expect(derniere.locator('input')).toHaveCount(0);
});

test('E2E-867 : « Activité finie » : confirmation, « Annuler » sans effet ; confirmé : reste 0, « Close », case cochée ; Mes tâches sans la tâche ; base relue', async ({
  page,
  request,
  playwright,
}) => {
  const { m, a, s } = await depart(request, playwright, 'E2E867');
  const d = await ouvrirCharge(page, m.projet.id, m.emailChef, 'Tâche A');
  await d.getByRole('button', { name: 'Activité finie', exact: true }).click();
  let conf = page.getByRole('dialog', { name: CONFIRMATION });
  await expect(conf).toBeVisible();
  await expect(conf.getByText(TEXTE_CONFIRMATION, { exact: true })).toBeVisible();
  await conf.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(conf).toHaveCount(0);
  await expect(lecture(d, 'etat')).toHaveText('Ouverte');
  expect(await enBase(s.id)).toEqual({ charge: '5.00', reel: '2.00', reste: '3.00' });
  expect(await activiteClose(a.id)).toBe(false);

  await d.getByRole('button', { name: 'Activité finie', exact: true }).click();
  conf = page.getByRole('dialog', { name: CONFIRMATION });
  await conf.getByRole('button', { name: 'Activité finie', exact: true }).click();
  await expect(conf).toHaveCount(0);
  await expect(d).toBeVisible();
  await expect(lecture(d, 'reste-a-faire')).toHaveText('0 j');
  await expect(lecture(d, 'charge-assignee')).toHaveText('2 j');
  await expect(lecture(d, 'etat')).toHaveText('Close');
  await expect(d.getByRole('button', { name: 'Activité finie', exact: true })).toHaveCount(0);
  await onglet(d, 'Général').click();
  await expect(d.getByRole('checkbox', { name: 'Close', exact: true })).toBeChecked();
  expect(await enBase(s.id)).toEqual({ charge: '2.00', reel: '2.00', reste: '0.00' });
  expect(await activiteClose(a.id)).toBe(true);
  // la case cochée par « Activité finie » n'est pas une modification à abandonner (D-324 (xii))
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.context().clearCookies();
  await connecterAvec(page, m.gens.Alice!.email);
  await page.goto('/mes-taches');
  await expect(page.getByRole('heading', { name: 'Mes tâches', level: 1 })).toBeVisible();
  await expect(page.getByText('Tâche A', { exact: true })).toHaveCount(0);
});

test('E2E-868-r1 : « Reste à faire (j) » désactivé avec son motif (infobulle et aide visible reliée au champ) : activité MAN, assignation « charge depuis le taux »', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E868', ['Alice', 'Bob']);
  const man = await activiteAvec(request, m.projet.id, 'Tâche M', { mode: 'MAN' });
  await m.api.assignation(man.id, m.gens.Alice!.id, 2);
  const regul = await activiteAvec(request, m.projet.id, 'Tâche R', {
    mode: 'REGUL',
    debut_valide: '2027-01-04',
    fin_valide: '2027-01-15',
  });
  const r = await request.post(`/api/activites/${regul.id}/assignations`, {
    data: { ressource_id: m.gens.Bob!.id, charge_assignee: 0, charge_depuis_taux: true },
  });
  expect(r.status(), await r.text()).toBe(201);

  let d = await ouvrirCharge(page, m.projet.id, m.emailChef, 'Tâche M');
  await d
    .getByRole('button', { name: "Modifier l'assignation de Alice E2E868 à Tâche M", exact: true })
    .click();
  let modif = dialogueAssignation(page);
  await expect(modif.getByLabel('Reste à faire (j)')).toBeDisabled();
  await expect(modif.getByLabel('Reste à faire (j)')).toHaveAttribute('title', MOTIF_MAN);
  await expect(modif.getByText(MOTIF_MAN, { exact: true })).toBeVisible();
  await expect(modif.getByLabel('Reste à faire (j)')).toHaveAccessibleDescription(MOTIF_MAN);
  await modif.getByRole('button', { name: 'Annuler', exact: true }).click();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);

  await page.getByRole('button', { name: 'Modifier Tâche R', exact: true }).click();
  d = dialogueModif(page);
  await onglet(d, 'Charge').click();
  await d
    .getByRole('button', { name: "Modifier l'assignation de Bob E2E868 à Tâche R", exact: true })
    .click();
  modif = dialogueAssignation(page);
  await expect(modif.getByLabel('Reste à faire (j)')).toBeDisabled();
  await expect(modif.getByLabel('Reste à faire (j)')).toHaveAttribute('title', MOTIF_TAUX);
  await expect(modif.getByText(MOTIF_TAUX, { exact: true })).toBeVisible();
  await expect(modif.getByLabel('Reste à faire (j)')).toHaveAccessibleDescription(MOTIF_TAUX);
});

test('E2E-869 : « Activité finie » absent (parente, close) ; charge sous le réel refusée, dialogue ouvert, base inchangée', async ({
  page,
  request,
  playwright,
}) => {
  const { m, s } = await depart(request, playwright, 'E2E869');
  const phase = await activiteAvec(request, m.projet.id, 'Phase');
  await activiteAvec(request, m.projet.id, 'Sous-tâche', { parent_id: phase.id });
  const close = await activiteAvec(request, m.projet.id, 'Tâche C');
  const rc = await request.patch(`/api/activites/${close.id}`, { data: { close: true } });
  expect(rc.status(), await rc.text()).toBe(200);

  let d = await ouvrirCharge(page, m.projet.id, m.emailChef, 'Phase');
  await expect(d.getByRole('button', { name: 'Activité finie', exact: true })).toHaveCount(0);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await page.getByRole('button', { name: 'Modifier Tâche C', exact: true }).click();
  d = dialogueModif(page);
  await onglet(d, 'Charge').click();
  await expect(d.getByRole('button', { name: 'Activité finie', exact: true })).toHaveCount(0);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();

  await page.getByRole('button', { name: 'Modifier Tâche A', exact: true }).click();
  d = dialogueModif(page);
  await onglet(d, 'Charge').click();
  await expect(d.getByRole('button', { name: 'Activité finie', exact: true })).toBeVisible();
  await d
    .getByRole('button', { name: "Modifier l'assignation de Alice E2E869 à Tâche A", exact: true })
    .click();
  const modif = dialogueAssignation(page);
  await modif.getByLabel('Charge assignée (j)').fill('1');
  await modif.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(modif.getByText(REFUS_REEL, { exact: true })).toBeVisible();
  await expect(modif).toBeVisible();
  expect(await enBase(s.id)).toEqual({ charge: '5.00', reel: '2.00', reste: '3.00' });
});

test('E2E-871 : assignation sans réel : reste mis à 0, charge liée 0, enregistré ; liste et base', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E871', ['Alice']);
  const a = await activiteAvec(request, m.projet.id, 'Tâche A');
  const s = await m.api.assignation(a.id, m.gens.Alice!.id, 2);
  const d = await ouvrirCharge(page, m.projet.id, m.emailChef, 'Tâche A');
  await d
    .getByRole('button', { name: "Modifier l'assignation de Alice E2E871 à Tâche A", exact: true })
    .click();
  const modif = dialogueAssignation(page);
  await modif.getByLabel('Reste à faire (j)').fill('0');
  await expect(modif.getByLabel('Charge assignée (j)')).toHaveValue('0');
  await modif.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(modif).toHaveCount(0);
  const ligne = d
    .getByRole('table', { name: 'Assignations de l’activité', exact: true })
    .getByRole('row', { name: /Alice E2E871/ });
  await expect(ligne.getByRole('cell')).toHaveText([
    'Alice E2E871',
    '100 %',
    '0 j',
    '0 j',
    '0 j',
    '',
  ]);
  expect(await enBase(s.id)).toEqual({ charge: '0.00', reel: '0.00', reste: '0.00' });
});

test('E2E-870-r1 : parcours complet, base « administrateur seul » : ressource, projet, affectation, activité, assignation, imputation, reste saisi, « Activité finie » ; en-tête et Mes tâches', async ({
  page,
}) => {
  const RESSOURCE = 'Zoé 870';
  const EMAIL = 'zoe-870@reste.test';
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const nu = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await nu.getByLabel('Nom').fill(RESSOURCE);
  await nu.getByLabel('Email').fill(EMAIL);
  await nu.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE);
  await nu.getByLabel('Calendrier').selectOption({ label: 'Calendrier par défaut' });
  await nu.getByRole('button', { name: 'Créer' }).click();
  await expect(nu).toBeHidden();

  await allerA(page, 'Projets');
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const np = page.getByRole('dialog');
  await np.getByLabel('Code', { exact: true }).fill('P870');
  await np.getByLabel('Nom').fill('Projet 870');
  await np.getByLabel('Chef de projet').selectOption({ label: NOM_ADMIN });
  await np.getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('link', { name: 'Projet 870' }).click();
  const adresseProjet = page.url();
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await page.getByRole('button', { name: 'Affecter une ressource' }).click();
  const af = page.getByRole('dialog', { name: 'Affecter une ressource' });
  await af.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await af.getByRole('button', { name: 'Affecter' }).click();
  await expect(af).toBeHidden();
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  const na = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await na.getByLabel('Nom').fill('Étude 870');
  await na.getByRole('button', { name: 'Créer' }).click();
  await expect(na).toBeHidden();
  await page.getByRole('button', { name: 'Modifier Étude 870', exact: true }).click();
  let d = dialogueModif(page);
  await onglet(d, 'Charge').click();
  await d.getByRole('button', { name: 'Assigner une ressource à Étude 870', exact: true }).click();
  const as = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await as.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await as.getByLabel('Charge assignée (j)').fill('5');
  await as.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(as).toBeHidden();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);

  // la ressource impute 2 j à l'écran
  await page.context().clearCookies();
  await connecterAvec(page, EMAIL);
  await page.goto(`/imputations?semaine=${S}`);
  await caseCharge(page, '1 Étude 870', 'lun. 12 janv.').fill('1');
  await caseCharge(page, '1 Étude 870', 'mar. 13 janv.').fill('1');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByText('Feuille enregistrée.', { exact: true })).toBeVisible();

  // l'administrateur saisit le reste (3 → 1) dans l'onglet Charge, puis « Activité finie »
  await page.context().clearCookies();
  await loginAsAdmin(page);
  await page.goto(adresseProjet);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Modifier Étude 870', exact: true }).click();
  d = dialogueModif(page);
  await onglet(d, 'Charge').click();
  await d
    .getByRole('button', {
      name: `Modifier l'assignation de ${RESSOURCE} à Étude 870`,
      exact: true,
    })
    .click();
  const modif = dialogueAssignation(page);
  await modif.getByLabel('Reste à faire (j)').fill('1');
  await modif.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(modif).toHaveCount(0);
  await expect(lecture(d, 'charge-assignee')).toHaveText('3 j');
  await expect(lecture(d, 'charge-reelle')).toHaveText('2 j');
  await expect(lecture(d, 'reste-a-faire')).toHaveText('1 j');
  await d.getByRole('button', { name: 'Activité finie', exact: true }).click();
  const conf = page.getByRole('dialog', { name: CONFIRMATION });
  await conf.getByRole('button', { name: 'Activité finie', exact: true }).click();
  await expect(conf).toHaveCount(0);
  await expect(lecture(d, 'reste-a-faire')).toHaveText('0 j');
  await expect(lecture(d, 'charge-assignee')).toHaveText('2 j');
  await expect(lecture(d, 'etat')).toHaveText('Close');
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();

  await page.context().clearCookies();
  await connecterAvec(page, EMAIL);
  await nav(page).getByRole('link', { name: 'Mes tâches', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Mes tâches', level: 1 })).toBeVisible();
  await expect(page.getByText('Étude 870', { exact: true })).toHaveCount(0);
});

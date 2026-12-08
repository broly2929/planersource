// Révision E2E-935-r1 (D-399, D-271) : le leader métier voit la bascule « Afficher » (Charge, Réalisé / Reste), sans « Coût ».
// Lot vues-2 (D-355 ; SPEC §12.7 points 14, 22, 23 et 25) : E2E-929 à E2E-939. Modèles de vue du Pilotage, onglet
// « Plan de charge ». Base « administrateur seul » avant et après chaque test ; données du tableau posées par l'API ;
// les modèles de vue sont créés par l'écran (E2E-929, E2E-930, E2E-933), ou préparés par l'API quand le test porte sur
// autre chose (D-355). Horloge figée au 06/01/2027. Contrat des écrans (phase verte) :
//   - liste « Vue » (label visible, « — Aucune — » puis les modèles), en tête de la barre des filtres, avant « Équipe » ;
//   - boutons « Enregistrer la vue », « Renommer la vue <nom> », « Mettre à jour la vue <nom> », « Supprimer la vue
//     <nom> » (les trois derniers seulement avec un modèle choisi) ; texte « (modifiée) » rattaché à la liste par
//     `aria-describedby` ; message `role="status"` « Vue <nom> mise à jour. » ;
//   - dialogues « Enregistrer la vue », « Renommer la vue » (champ « Nom ») et confirmation « Supprimer la vue ? »
//     (`alertdialog`, boutons « Supprimer » et « Annuler »).
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec, preparer, type Role } from './lot1-helpers.js';
import { equipeApi, utilisateurApi } from './lot6a-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { J06, NOM_ADMIN, allerA, notification, ouvrirDialogueCalcul } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const LEADER = 'leader_metier' as unknown as Role;
const ADRESSE = '/pilotage?onglet=charge&debut=2027-01';
const AUCUNE = '— Aucune —';

async function enBase<T>(f: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    return await f(client);
  } finally {
    await client.end();
  }
}
async function remettre(): Promise<void> {
  await enBase(async (c) => {
    await c.query('DELETE FROM modele_vue');
    await c.query('DELETE FROM taux_journalier');
  });
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettre);

interface LigneVue {
  nom: string;
  affichage: string;
  regroupement: string;
  colonnes: string[];
  equipe: string | null;
  modifie_le: string;
}
/** Tous les modèles en base, relevé complet trié par identifiant. */
const vuesEnBase = (): Promise<LigneVue[]> =>
  enBase(
    async (c) =>
      (
        await c.query(
          'SELECT nom, affichage, regroupement, colonnes, equipe, modifie_le::text FROM modele_vue ORDER BY id',
        )
      ).rows as LigneVue[],
  );

const table = (page: Page) => page.getByRole('table', { name: 'Plan de charge' });
const entetes = async (page: Page) =>
  (await table(page).getByRole('columnheader').allTextContents()).map((t) => t.trim());
/** Les `n` premiers en-têtes du tableau, relus jusqu'à ce qu'ils valent `attendu` (le tableau se recharge). */
const entetesDebut = (page: Page, table: Locator, attendu: string[]) =>
  expect
    .poll(async () =>
      (await table.getByRole('columnheader').allTextContents())
        .map((t) => t.trim())
        .slice(0, attendu.length),
    )
    .toEqual(attendu);
/** Ferme par « Annuler » un dialogue dont le champ a été modifié : la confirmation d'abandon est attendue, puis acceptée. */
async function annuler(page: Page, dialogue: Locator): Promise<void> {
  await dialogue.getByRole('button', { name: 'Annuler', exact: true }).click();
  const abandon = page.getByRole('dialog', { name: 'Abandonner les modifications ?' });
  await abandon.getByRole('button', { name: 'Abandonner', exact: true }).click();
  await expect(abandon).toBeHidden();
  await expect(dialogue).toBeHidden();
}
const liste = (page: Page) => page.getByLabel('Vue', { exact: true });
const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });
const modifiee = (page: Page) => page.getByText('(modifiée)', { exact: true });
const regroupement = (page: Page) => page.getByLabel('Regroupement', { exact: true });
const equipeListe = (page: Page) => page.getByLabel('Équipe', { exact: true });
const boutonColonnes = (page: Page) => bouton(page, 'Colonnes');
const caseColonne = (page: Page, nom: string) =>
  page.getByRole('menuitemcheckbox', { name: nom, exact: true });
const choisie = (page: Page) => liste(page).locator('option:checked');
const choisir = (page: Page, nom: string) => liste(page).selectOption({ label: nom });
const options = async (page: Page) =>
  (await liste(page).locator('option').allTextContents()).map((t) => t.trim());
const messageVue = (page: Page, texte: string) => page.getByText(texte, { exact: true });

type Corps = {
  affichage: 'charge' | 'cout';
  regroupement: 'ressource' | 'projet';
  colonnes: string[];
  equipe?: number | 'aucune' | null;
};
/** Modèle de vue de la session de `request`, créé par l'API (préparation seulement). */
async function creerVue(request: APIRequestContext, nom: string, corps: Partial<Corps> = {}) {
  const r = await request.post('/api/modeles-vue', {
    data: { nom, affichage: 'charge', regroupement: 'ressource', colonnes: [], ...corps },
  });
  expect(r.status(), await r.text()).toBe(201);
  return ((await r.json()) as { id: number }).id;
}

/** Alice (équipe « Dev », taux 600) : « Analyse » 2 j sur TV1 ; Bob (taux 400, sans équipe) : « Étude » 1 j sur TV1. */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const equipe = await equipeApi(request, `Dev ${s}`);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@mv.test`, 'chef_de_projet');
  const alice = await utilisateurApi(request, `Alice ${s}`, `alice-${s}@mv.test`, equipe);
  const bob = await api.utilisateur(`Bob ${s}`, `bob-${s}@mv.test`, 'ressource', true);
  for (const [id, montant] of [
    [alice, 600],
    [bob.id, 400],
  ] as const) {
    const r = await request.post(`/api/utilisateurs/${id}/taux`, {
      data: { debut: '2000-01-01', montant },
    });
    expect(r.status(), await r.text()).toBe(201);
  }
  const p1 = await api.projet(`TV1-${s}`, `Projet un ${s}`, chef.id);
  await request.fetch(`/api/projets/${p1.id}`, { method: 'PATCH', data: { otp: 'OTP-TV1' } });
  for (const [nom, ressource, jours] of [
    ['Analyse', alice, 2],
    ['Étude', bob.id, 1],
  ] as const) {
    await api.affectation(p1.id, ressource);
    const a = await activiteAvec(request, p1.id, `${nom} ${s}`);
    await api.assignation(a.id, ressource, jours);
  }
  await calculer(request, [p1.id]);
  return { api, equipe, chef, alice, bob, p1 };
}

test('E2E-929-r1 : parcours complet, base « administrateur seul », tout à l’écran : ressource, projet, activité, assignation, calcul, puis une vue du Pilotage enregistrée par le dialogue et choisie après rechargement', async ({
  page,
}) => {
  const RESSOURCE = 'Zoé 929';
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const nu = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await nu.getByLabel('Nom').fill(RESSOURCE);
  await nu.getByLabel('Email').fill('zoe-929@mv.test');
  await nu.getByLabel('Mot de passe', { exact: true }).fill('mot-de-passe-e2e-lot1');
  await nu.getByLabel('Calendrier').selectOption({ label: 'Calendrier par défaut' });
  await nu.getByRole('button', { name: 'Créer' }).click();
  await expect(nu).toBeHidden();

  await allerA(page, 'Projets');
  await page.getByRole('button', { name: 'Nouveau projet' }).click();
  const np = page.getByRole('dialog');
  await np.getByLabel('Code', { exact: true }).fill('P929');
  await np.getByLabel('Nom').fill('Projet 929');
  await np.getByLabel('Chef de projet').selectOption({ label: NOM_ADMIN });
  await np.getByLabel('Pas avant le').fill('2027-01-04');
  await np.getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('link', { name: 'Projet 929' }).click();
  await page.getByRole('tab', { name: 'Affectations' }).click();
  await page.getByRole('button', { name: 'Affecter une ressource' }).click();
  const af = page.getByRole('dialog', { name: 'Affecter une ressource' });
  await af.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await af.getByRole('button', { name: 'Affecter' }).click();
  await expect(af).toBeHidden();
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  await page.getByRole('dialog').getByLabel('Nom').fill('Étude 929');
  await page.getByRole('dialog').getByRole('button', { name: 'Créer' }).click();
  await expect(page.getByRole('row', { name: /Étude 929/ })).toBeVisible();
  await page.getByRole('button', { name: 'Assigner une ressource à Étude 929' }).click();
  const as = page.getByRole('dialog');
  await as.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await as.getByLabel('Charge assignée (j)').fill('4');
  await as.getByRole('button', { name: 'Assigner' }).click();
  await expect(
    page.getByRole('row', { name: new RegExp(`Étude 929.*${RESSOURCE}`) }),
  ).toBeVisible();
  await allerA(page, 'Accueil');
  const calcul = await ouvrirDialogueCalcul(page);
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(notification(page, 'Planning calculé.')).toBeVisible();

  // Pilotage : « Par projet », colonne « OTP », enregistrement de la vue par le dialogue.
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await expect(choisie(page)).toHaveText(AUCUNE);
  await regroupement(page).selectOption({ label: 'Par projet' });
  await boutonColonnes(page).click();
  await caseColonne(page, "Code d'imputation").click();
  await page.keyboard.press('Escape');
  await bouton(page, 'Enregistrer la vue').click();
  const dialogue = page.getByRole('dialog', { name: 'Enregistrer la vue' });
  await dialogue.getByLabel('Nom').fill('Vue 929');
  await dialogue.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dialogue).toBeHidden();
  await expect(choisie(page)).toHaveText('Vue 929');
  await expect(modifiee(page)).toHaveCount(0);

  // Rechargement : « — Aucune — » ; état d'origine rétabli sans passer par l'écran du modèle, puis choix de la vue.
  await page.evaluate(() => localStorage.clear());
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await expect(choisie(page)).toHaveText(AUCUNE);
  await expect(regroupement(page)).toHaveValue('ressource');
  await choisir(page, 'Vue 929');
  await expect(page).toHaveURL(/regroupement=projet/);
  await expect(regroupement(page)).toHaveValue('projet');
  await entetesDebut(page, table(page), ['Projet', 'Total de la période', "Code d'imputation"]);
  await expect(table(page).locator('tbody tr').filter({ hasText: 'Projet 929' })).toHaveCount(1);
  await expect(modifiee(page)).toHaveCount(0);
});

test('E2E-930-r1 : enregistrer par l’écran un état Coût, « Par projet », équipe et colonnes ; base relue ; choix du modèle depuis une adresse neuve : adresse, tableau, équipe, colonnes', async ({
  page,
  request,
}) => {
  const s = '930';
  const m = await monde(request, s);
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await page.getByRole('radio', { name: 'Coût', exact: true }).check();
  await regroupement(page).selectOption({ label: 'Par projet' });
  await equipeListe(page).selectOption({ label: `Dev ${s}` });
  await boutonColonnes(page).click();
  await caseColonne(page, "Code d'imputation").click();
  await page.keyboard.press('Escape');

  await bouton(page, 'Enregistrer la vue').click();
  const dialogue = page.getByRole('dialog', { name: 'Enregistrer la vue' });
  await expect(
    dialogue.getByText('Affichage, regroupement, équipe et colonnes actuels.', { exact: true }),
  ).toBeVisible();
  const envoi = dialogue.getByRole('button', { name: 'Enregistrer', exact: true });
  await expect(dialogue.getByRole('button', { name: 'Annuler', exact: true })).toBeVisible();
  await expect(envoi).toBeDisabled();
  await dialogue.getByLabel('Nom').fill('   ');
  await expect(envoi).toBeDisabled();
  await dialogue.getByLabel('Nom').fill('Vue 930');
  await expect(envoi).toBeEnabled();
  await envoi.click();
  await expect(dialogue).toBeHidden();
  await expect(choisie(page)).toHaveText('Vue 930');
  expect(await options(page)).toEqual([AUCUNE, 'Vue 930']);
  await expect(bouton(page, 'Renommer la vue Vue 930')).toBeVisible();
  await expect(bouton(page, 'Mettre à jour la vue Vue 930')).toBeVisible();
  await expect(bouton(page, 'Supprimer la vue Vue 930')).toBeVisible();
  await expect(modifiee(page)).toHaveCount(0);

  const lignes = await vuesEnBase();
  expect(lignes).toHaveLength(1);
  expect(lignes[0]).toMatchObject({
    nom: 'Vue 930',
    affichage: 'cout',
    regroupement: 'projet',
    colonnes: ['mesure.total', 'projet.otp'],
    equipe: String(m.equipe),
  });

  // Adresse neuve, colonnes locales effacées : le modèle écrit adresse et colonnes.
  await page.evaluate(() => localStorage.clear());
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await expect(choisie(page)).toHaveText(AUCUNE);
  await expect(equipeListe(page)).toHaveValue('');
  await choisir(page, 'Vue 930');
  await expect(page).toHaveURL(
    new RegExp(`affichage=cout&regroupement=projet`) /* adresse : affichage et regroupement */,
  );
  await expect(page).toHaveURL(new RegExp(`equipe=${m.equipe}`));
  await expect(page).toHaveURL(/debut=2027-01/);
  await expect(page.getByRole('radio', { name: 'Coût', exact: true })).toBeChecked();
  await expect(regroupement(page)).toHaveValue('projet');
  await expect(equipeListe(page)).toHaveValue(String(m.equipe));
  await entetesDebut(page, table(page), ['Projet', 'Total de la période', "Code d'imputation"]);
  await expect(table(page).locator('tbody tr').first()).toContainText(`Projet un ${s}`);
  await expect(modifiee(page)).toHaveCount(0);
});

test('E2E-931-r1 : « (modifiée) » après un changement, rattaché à la liste ; pas pour le mois ; retiré par « Mettre à jour » et par le choix d’un autre modèle ou de « — Aucune — »', async ({
  page,
  request,
}) => {
  const s = '931';
  const m = await monde(request, s);
  await creerVue(request, 'Vue A');
  await creerVue(request, 'Vue B', {
    regroupement: 'projet',
    colonnes: ['mesure.total'],
  });
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  expect(await options(page)).toEqual([AUCUNE, 'Vue A', 'Vue B']);
  await expect(bouton(page, 'Enregistrer la vue')).toBeVisible();
  for (const nom of ['Renommer la vue', 'Mettre à jour la vue', 'Supprimer la vue']) {
    await expect(page.getByRole('button', { name: new RegExp(`^${nom}`) })).toHaveCount(0);
  }

  await choisir(page, 'Vue A');
  await expect(modifiee(page)).toHaveCount(0);
  await bouton(page, 'Mois suivant').click();
  await expect(page).toHaveURL(/debut=2027-02/);
  await expect(modifiee(page)).toHaveCount(0);
  await bouton(page, 'Mois précédent').click();
  await expect(page).toHaveURL(/debut=2027-01/);

  await regroupement(page).selectOption({ label: 'Par projet' });
  await expect(modifiee(page)).toBeVisible();
  await expect(choisie(page)).toHaveText('Vue A');
  const idDecrit = await liste(page).getAttribute('aria-describedby');
  expect(idDecrit).toBeTruthy();
  await expect(page.locator(`[id="${idDecrit}"]`)).toHaveText('(modifiée)');

  await bouton(page, 'Mettre à jour la vue Vue A').click();
  await expect(messageVue(page, 'Vue Vue A mise à jour.')).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Vue Vue A mise à jour.' })).toHaveCount(
    1,
  );
  await expect(modifiee(page)).toHaveCount(0);
  await expect(choisie(page)).toHaveText('Vue A');
  const apres = await vuesEnBase();
  expect(apres[0]).toMatchObject({ nom: 'Vue A', regroupement: 'projet', equipe: null });

  await equipeListe(page).selectOption({ label: `Dev ${s}` });
  await expect(modifiee(page)).toBeVisible();
  await choisir(page, 'Vue B');
  await expect(modifiee(page)).toHaveCount(0);
  await expect(page).toHaveURL(/regroupement=projet/);
  expect(page.url()).not.toContain('equipe=');
  await expect(equipeListe(page)).toHaveValue('');

  await boutonColonnes(page).click();
  await caseColonne(page, "Code d'imputation").click();
  await page.keyboard.press('Escape');
  await expect(modifiee(page)).toBeVisible();
  const entetesAvant = await entetes(page);
  await choisir(page, AUCUNE);
  await expect(modifiee(page)).toHaveCount(0);
  for (const nom of ['Renommer la vue', 'Mettre à jour la vue', 'Supprimer la vue']) {
    await expect(page.getByRole('button', { name: new RegExp(`^${nom}`) })).toHaveCount(0);
  }
  expect(await entetes(page)).toEqual(entetesAvant);
  expect(entetesAvant).toContain("Code d'imputation");

  // « Rétablir l'affichage par défaut » compte comme une modification.
  await creerVue(request, 'Vue C', { regroupement: 'projet', colonnes: ['projet.otp'] });
  await page.reload();
  await expect(table(page)).toBeVisible();
  await choisir(page, 'Vue C');
  await expect(modifiee(page)).toHaveCount(0);
  await boutonColonnes(page).click();
  await page
    .getByRole('menuitem', { name: "Rétablir l'affichage par défaut", exact: true })
    .click();
  await page.keyboard.press('Escape');
  await expect(modifiee(page)).toBeVisible();
  expect(m.p1.id).toBeGreaterThan(0);
});

test('E2E-932 : Renommer (champ prérempli, « (modifiée) » gardé) puis Supprimer (confirmation, Annuler, succès : « — Aucune — », boutons retirés, tableau inchangé)', async ({
  page,
  request,
}) => {
  const s = '932';
  await monde(request, s);
  await creerVue(request, 'Vue R', { regroupement: 'projet', colonnes: ['mesure.total'] });
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await choisir(page, 'Vue R');
  await equipeListe(page).selectOption({ label: `Dev ${s}` });
  await expect(modifiee(page)).toBeVisible();
  const avant = (await vuesEnBase())[0]!;

  await bouton(page, 'Renommer la vue Vue R').click();
  const dr = page.getByRole('dialog', { name: 'Renommer la vue' });
  const nom = dr.getByLabel('Nom');
  await expect(nom).toHaveValue('Vue R');
  const renommer = dr.getByRole('button', { name: 'Renommer', exact: true });
  await expect(dr.getByRole('button', { name: 'Annuler', exact: true })).toBeVisible();
  await nom.fill('  ');
  await expect(renommer).toBeDisabled();
  await nom.fill('Vue S');
  await renommer.click();
  await expect(dr).toBeHidden();
  await expect(choisie(page)).toHaveText('Vue S');
  await expect(modifiee(page)).toBeVisible();
  await expect(bouton(page, 'Renommer la vue Vue S')).toBeVisible();
  await expect(bouton(page, 'Mettre à jour la vue Vue S')).toBeVisible();
  await expect(bouton(page, 'Supprimer la vue Vue S')).toBeVisible();
  const renomme = (await vuesEnBase())[0]!;
  expect(renomme).toMatchObject({
    nom: 'Vue S',
    affichage: avant.affichage,
    regroupement: avant.regroupement,
    colonnes: avant.colonnes,
    equipe: avant.equipe,
  });

  const entetesAvant = await entetes(page);
  const urlAvant = page.url();
  await bouton(page, 'Supprimer la vue Vue S').click();
  const conf = page.getByRole('alertdialog', { name: 'Supprimer la vue ?' });
  await expect(
    conf.getByText('La vue Vue S sera supprimée définitivement.', { exact: true }),
  ).toBeVisible();
  await conf.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(conf).toBeHidden();
  expect(await vuesEnBase()).toHaveLength(1);
  await expect(choisie(page)).toHaveText('Vue S');

  await bouton(page, 'Supprimer la vue Vue S').click();
  await conf.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(conf).toBeHidden();
  await expect(choisie(page)).toHaveText(AUCUNE);
  expect(await options(page)).toEqual([AUCUNE]);
  for (const n of ['Renommer la vue', 'Mettre à jour la vue', 'Supprimer la vue']) {
    await expect(page.getByRole('button', { name: new RegExp(`^${n}`) })).toHaveCount(0);
  }
  await expect(modifiee(page)).toHaveCount(0);
  expect(await entetes(page)).toEqual(entetesAvant);
  expect(page.url()).toBe(urlAvant);
  expect(await vuesEnBase()).toHaveLength(0);
});

test('E2E-933 : messages exacts : nom déjà pris (Enregistrer, Renommer), plafond de 50 vues, vue supprimée entre-temps (Mettre à jour, Renommer, Supprimer) ; base inchangée à chaque refus', async ({
  page,
  request,
}) => {
  await monde(request, '933');
  await creerVue(request, 'Déjà');
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();

  // nom_existant à l'enregistrement, casse ignorée, dialogue ouvert.
  await bouton(page, 'Enregistrer la vue').click();
  const de = page.getByRole('dialog', { name: 'Enregistrer la vue' });
  await de.getByLabel('Nom').fill('DÉJÀ');
  const avant = await vuesEnBase();
  await de.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(messageVue(page, 'Vous avez déjà une vue de ce nom.')).toBeVisible();
  await expect(de).toBeVisible();
  expect(await vuesEnBase()).toEqual(avant);
  await annuler(page, de);

  // nom_existant au renommage d'un autre modèle.
  await creerVue(request, 'Autre');
  await page.reload();
  await expect(table(page)).toBeVisible();
  await choisir(page, 'Autre');
  await bouton(page, 'Renommer la vue Autre').click();
  const dr = page.getByRole('dialog', { name: 'Renommer la vue' });
  await dr.getByLabel('Nom').fill('déjà');
  const avantRenommage = await vuesEnBase();
  await dr.getByRole('button', { name: 'Renommer', exact: true }).click();
  await expect(messageVue(page, 'Vous avez déjà une vue de ce nom.')).toBeVisible();
  await expect(dr).toBeVisible();
  expect(await vuesEnBase()).toEqual(avantRenommage);
  await annuler(page, dr);

  // 404 : vue supprimée par l'API entre-temps. Mettre à jour (message dans la barre).
  const liste404 = async (nom: string) => {
    const lignes = await request.get('/api/modeles-vue');
    const vues = (await lignes.json()) as { id: number; nom: string }[];
    return vues.find((v) => v.nom === nom)!.id;
  };
  await regroupement(page).selectOption({ label: 'Par projet' });
  await expect(modifiee(page)).toBeVisible();
  expect((await request.delete(`/api/modeles-vue/${await liste404('Autre')}`)).status()).toBe(204);
  await bouton(page, 'Mettre à jour la vue Autre').click();
  await expect(messageVue(page, "Cette vue n'existe plus.")).toBeVisible();
  await expect(choisie(page)).toHaveText(AUCUNE);
  expect(await options(page)).toEqual([AUCUNE, 'Déjà']);
  await expect(modifiee(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Mettre à jour la vue/ })).toHaveCount(0);

  // 404 au renommage : message dans le dialogue, liste relue.
  await creerVue(request, 'Éphémère');
  await page.reload();
  await expect(table(page)).toBeVisible();
  await choisir(page, 'Éphémère');
  await bouton(page, 'Renommer la vue Éphémère').click();
  await page.getByRole('dialog', { name: 'Renommer la vue' }).getByLabel('Nom').fill('Éphémère 2');
  expect((await request.delete(`/api/modeles-vue/${await liste404('Éphémère')}`)).status()).toBe(
    204,
  );
  await page
    .getByRole('dialog', { name: 'Renommer la vue' })
    .getByRole('button', { name: 'Renommer', exact: true })
    .click();
  await expect(messageVue(page, "Cette vue n'existe plus.")).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Renommer la vue' })).toBeVisible();
  await expect(choisie(page)).toHaveText(AUCUNE);
  await annuler(page, page.getByRole('dialog', { name: 'Renommer la vue' }));
  expect(await options(page)).toEqual([AUCUNE, 'Déjà']);

  // 404 à la suppression : message dans la confirmation.
  await creerVue(request, 'Éphémère 3');
  await page.reload();
  await expect(table(page)).toBeVisible();
  await choisir(page, 'Éphémère 3');
  await bouton(page, 'Supprimer la vue Éphémère 3').click();
  expect((await request.delete(`/api/modeles-vue/${await liste404('Éphémère 3')}`)).status()).toBe(
    204,
  );
  const conf = page.getByRole('alertdialog', { name: 'Supprimer la vue ?' });
  await conf.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(messageVue(page, "Cette vue n'existe plus.")).toBeVisible();
  await expect(choisie(page)).toHaveText(AUCUNE);
  await conf.getByRole('button', { name: 'Annuler', exact: true }).click();
  expect(await options(page)).toEqual([AUCUNE, 'Déjà']);

  // Plafond de 50 vues (préparées par l'API) : message dans le dialogue, base inchangée.
  for (let i = 2; i <= 50; i++) await creerVue(request, `Plafond ${i}`);
  await page.reload();
  await expect(table(page)).toBeVisible();
  const plein = await vuesEnBase();
  expect(plein).toHaveLength(50);
  await bouton(page, 'Enregistrer la vue').click();
  const dp = page.getByRole('dialog', { name: 'Enregistrer la vue' });
  await dp.getByLabel('Nom').fill('Cinquante et une');
  await dp.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(
    messageVue(
      page,
      'Vous avez atteint le plafond de 50 vues : supprimez-en une pour en enregistrer une autre.',
    ),
  ).toBeVisible();
  await expect(dp).toBeVisible();
  expect(await vuesEnBase()).toEqual(plein);
});

test('E2E-934 : échec de lecture de la liste (message, liste réduite, tableau normal) ; échecs d’écriture : « Impossible d’enregistrer la vue. » (dialogue, mise à jour) et « Impossible de supprimer la vue. » ; base inchangée', async ({
  page,
  request,
}) => {
  await monde(request, '934');
  await creerVue(request, 'Vue F');
  await loginAsAdmin(page);

  // Lecture en échec.
  await page.route('**/api/modeles-vue', (route) =>
    route.request().method() === 'GET'
      ? route.fulfill({ status: 500, json: { erreur: 'Erreur serveur' } })
      : route.continue(),
  );
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await expect(messageVue(page, 'Impossible de charger les vues.')).toBeVisible();
  expect(await options(page)).toEqual([AUCUNE]);
  await expect(table(page).locator('tbody tr').first()).toContainText('Alice 934');
  await page.unroute('**/api/modeles-vue');

  // Écritures en échec (500) : rien n'est modifié en base.
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await choisir(page, 'Vue F');
  const avant = await vuesEnBase();
  await page.route('**/api/modeles-vue**', (route) =>
    route.request().method() === 'GET'
      ? route.continue()
      : route.fulfill({ status: 500, json: { erreur: 'Erreur' } }),
  );
  await regroupement(page).selectOption({ label: 'Par projet' });
  await bouton(page, 'Mettre à jour la vue Vue F').click();
  await expect(messageVue(page, "Impossible d'enregistrer la vue.")).toBeVisible();
  await expect(modifiee(page)).toBeVisible();

  await bouton(page, 'Enregistrer la vue').click();
  const de = page.getByRole('dialog', { name: 'Enregistrer la vue' });
  await de.getByLabel('Nom').fill('Vue G');
  await de.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(de.getByText("Impossible d'enregistrer la vue.", { exact: true })).toBeVisible();
  await annuler(page, de);

  await bouton(page, 'Supprimer la vue Vue F').click();
  const conf = page.getByRole('alertdialog', { name: 'Supprimer la vue ?' });
  await conf.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(conf.getByText('Impossible de supprimer la vue.', { exact: true })).toBeVisible();
  await conf.getByRole('button', { name: 'Annuler', exact: true }).click();
  expect(await vuesEnBase()).toEqual(avant);
});

test('E2E-935-r1 : leader métier : modèle en Coût (préparé en son nom) choisi → Charge, sans message ni « (modifiée) », le modèle reste choisi', async ({
  page,
  request,
}) => {
  const s = '935';
  const m = await monde(request, s);
  const leader = await m.api.utilisateur(`Leader ${s}`, `leader-${s}@mv.test`, LEADER);
  expect(leader.id).toBeGreaterThan(0);
  await connecterAvec(page, `leader-${s}@mv.test`);
  const r = await page.request.post('/api/modeles-vue', {
    data: {
      nom: 'Vue coût',
      affichage: 'cout',
      regroupement: 'projet',
      colonnes: ['mesure.total'],
      equipe: m.equipe,
    },
  });
  expect(r.status(), await r.text()).toBe(201);
  await page.goto(`${ADRESSE}&affichage=charge&regroupement=ressource`);
  await expect(table(page)).toBeVisible();
  await expect(page.getByRole('radiogroup', { name: 'Afficher' }).locator('label')).toHaveText([
    'Charge',
    'Réalisé / Reste',
  ]);
  await choisir(page, 'Vue coût');
  await expect(page).toHaveURL(/affichage=charge&regroupement=projet/);
  await expect(page).toHaveURL(new RegExp(`equipe=${m.equipe}`));
  await expect(choisie(page)).toHaveText('Vue coût');
  await expect(modifiee(page)).toHaveCount(0);
  await expect(page.getByRole('alert')).toHaveCount(0);
  await expect(table(page)).not.toContainText('€');
  await expect(bouton(page, 'Mettre à jour la vue Vue coût')).toBeVisible();
});

test('E2E-936 : neutralisations : équipe disparue → « Toutes » ; colonne en euros d’un modèle Charge gardée mais non affichée, affichée en Coût (alors « (modifiée) »)', async ({
  page,
  request,
}) => {
  const s = '936';
  await monde(request, s);
  await creerVue(request, 'Vue équipe', { equipe: 999999 });
  await creerVue(request, 'Vue taux', { colonnes: ['ressource.taux', 'ressource.equipe'] });
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();

  await choisir(page, 'Vue équipe');
  await expect(equipeListe(page)).toHaveValue('');
  expect(page.url()).not.toContain('equipe=');
  await expect(choisie(page)).toHaveText('Vue équipe');
  await expect(modifiee(page)).toHaveCount(0);

  await choisir(page, 'Vue taux');
  await expect(modifiee(page)).toHaveCount(0);
  await entetesDebut(page, table(page), ['Ressource', 'Équipe']);
  expect(await entetes(page)).not.toContain('Taux du jour');
  await page.getByRole('radio', { name: 'Coût', exact: true }).check();
  await expect(modifiee(page)).toBeVisible();
  await entetesDebut(page, table(page), ['Ressource', 'Taux du jour', 'Équipe']);
});

test('E2E-937-r1 : colonnes partagées avec le Bilan à date ; liste « Vue » absente de cet onglet ; rechargement et retour sur l’onglet : « — Aucune — » ; ancienne clé ignorée', async ({
  page,
  request,
}) => {
  const s = '937';
  await monde(request, s);
  const r = await request.post('/api/arretes', {
    data: { nom: 'Bilan 937', date_arrete: '2026-11-30' },
  });
  expect(r.status(), await r.text()).toBe(201);
  await creerVue(request, 'Vue 937', {
    regroupement: 'projet',
    colonnes: ['mesure.total', 'projet.otp'],
  });
  await loginAsAdmin(page);
  await page.addInitScript(() => localStorage.setItem('planersource.pilotage.vue.1', '"detail"'));
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();
  await expect(choisie(page)).toHaveText(AUCUNE);
  await entetesDebut(page, table(page), ['Ressource', '01/2027']);
  await choisir(page, 'Vue 937');
  await entetesDebut(page, table(page), ['Projet', 'Total de la période', "Code d'imputation"]);

  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  await expect(page).toHaveURL(/onglet=arretes/);
  await expect(page.getByRole('table', { name: 'Bilan', exact: true })).toBeVisible();
  await entetesDebut(page, page.getByRole('table', { name: 'Bilan', exact: true }), [
    'Projet',
    'Total de la période',
    "Code d'imputation",
  ]);
  await expect(page.getByLabel('Vue', { exact: true })).toHaveCount(0);
  await expect(bouton(page, 'Enregistrer la vue')).toHaveCount(0);

  await page.getByRole('tab', { name: 'Plan de charge', exact: true }).click();
  await expect(table(page)).toBeVisible();
  await expect(choisie(page)).toHaveText(AUCUNE);
  await expect(modifiee(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Supprimer la vue/ })).toHaveCount(0);

  await choisir(page, 'Vue 937');
  await regroupement(page).selectOption({ label: 'Par ressource' });
  await expect(modifiee(page)).toBeVisible();
  await page.reload();
  await expect(table(page)).toBeVisible();
  await expect(choisie(page)).toHaveText(AUCUNE);
  await expect(modifiee(page)).toHaveCount(0);
  for (const n of ['Renommer la vue', 'Mettre à jour la vue', 'Supprimer la vue']) {
    await expect(page.getByRole('button', { name: new RegExp(`^${n}`) })).toHaveCount(0);
  }
});

test('E2E-938 : clavier : Entrée ouvre les dialogues, le focus est dans le dialogue (« Annuler » pour la confirmation), Échap rend le focus au bouton qui les a ouverts', async ({
  page,
  request,
}) => {
  await monde(request, '938');
  await creerVue(request, 'Vue K');
  await loginAsAdmin(page);
  await page.goto(ADRESSE);
  await expect(table(page)).toBeVisible();

  const enregistrer = bouton(page, 'Enregistrer la vue');
  await enregistrer.focus();
  await page.keyboard.press('Enter');
  const de = page.getByRole('dialog', { name: 'Enregistrer la vue' });
  await expect(de.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(de).toBeHidden();
  await expect(enregistrer).toBeFocused();

  await choisir(page, 'Vue K');
  const renommer = bouton(page, 'Renommer la vue Vue K');
  await renommer.focus();
  await page.keyboard.press('Enter');
  const dr = page.getByRole('dialog', { name: 'Renommer la vue' });
  await expect(dr.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(dr).toBeHidden();
  await expect(renommer).toBeFocused();

  const supprimer = bouton(page, 'Supprimer la vue Vue K');
  await supprimer.focus();
  await page.keyboard.press('Enter');
  const conf = page.getByRole('alertdialog', { name: 'Supprimer la vue ?' });
  await expect(conf.getByRole('button', { name: 'Annuler', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(conf).toBeHidden();
  await expect(supprimer).toBeFocused();
  expect(await vuesEnBase()).toHaveLength(1);
});

for (const largeur of [1440, 1024]) {
  test(`E2E-939 : à ${largeur} px, vue choisie, « (modifiée) » puis message de mise à jour : pas de défilement horizontal de la page, contrôles visibles`, async ({
    page,
    request,
  }) => {
    const s = `939-${largeur}`;
    await monde(request, s);
    await creerVue(request, 'Une vue au nom assez long pour la barre');
    await loginAsAdmin(page);
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.goto(ADRESSE);
    await expect(table(page)).toBeVisible();
    const sansDefilement = async () => {
      const t = await page.evaluate(() => ({
        s: document.documentElement.scrollWidth,
        c: document.documentElement.clientWidth,
      }));
      expect(t.s).toBeLessThanOrEqual(t.c);
    };
    await choisir(page, 'Une vue au nom assez long pour la barre');
    await regroupement(page).selectOption({ label: 'Par projet' });
    await expect(modifiee(page)).toBeVisible();
    for (const n of [
      'Enregistrer la vue',
      'Renommer la vue Une vue au nom assez long pour la barre',
      'Mettre à jour la vue Une vue au nom assez long pour la barre',
      'Supprimer la vue Une vue au nom assez long pour la barre',
      'Exporter CSV',
    ]) {
      await expect(
        page
          .getByRole('button', { name: n, exact: true })
          .or(page.getByRole('link', { name: n, exact: true })),
      ).toBeVisible();
    }
    await sansDefilement();
    await bouton(page, 'Mettre à jour la vue Une vue au nom assez long pour la barre').click();
    await expect(
      messageVue(page, 'Vue Une vue au nom assez long pour la barre mise à jour.'),
    ).toBeVisible();
    await sansDefilement();
  });
}

// Voie rapide D-405 : trois commandes d'une vue choisie en icônes seules (SPEC §12.7 point 23).
test('E2E-1008 : vue choisie : trois boutons à icône sans texte, infobulle et nom accessible, zone de 24 px au moins (1440 et 1024 px)', async ({
  page,
  request,
}) => {
  await monde(request, '1008');
  await creerVue(request, 'Vue I');
  await loginAsAdmin(page);
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.goto(ADRESSE);
    await expect(table(page)).toBeVisible();
    await choisir(page, 'Vue I');
    for (const nom of [
      'Renommer la vue Vue I',
      'Mettre à jour la vue Vue I',
      'Supprimer la vue Vue I',
    ]) {
      const b = bouton(page, nom);
      await expect(b).toBeVisible();
      await expect(b).toHaveAttribute('title', nom);
      expect(((await b.textContent()) ?? '').trim()).toBe('');
      const zone = await b.boundingBox();
      expect(zone!.width).toBeGreaterThanOrEqual(24);
      expect(zone!.height).toBeGreaterThanOrEqual(24);
      // Même hauteur que « Enregistrer la vue ».
      const ref = await bouton(page, 'Enregistrer la vue').boundingBox();
      expect(zone!.height).toBe(ref!.height);
    }
    // Focus clavier : le bouton reçoit le focus et garde son nom.
    await bouton(page, 'Renommer la vue Vue I').focus();
    await expect(bouton(page, 'Renommer la vue Vue I')).toBeFocused();
    await expect(page.getByText('(modifiée)', { exact: true })).toHaveCount(0);
    await expect(bouton(page, 'Enregistrer la vue')).toHaveText('Enregistrer la vue');
  }
});

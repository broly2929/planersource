// Suppression d'un utilisateur (D-326 ; SPEC §2 « Suppression d'un utilisateur (suppression-utilisateur, D-326) »,
// points 3, 4 et 6) : E2E-879 à E2E-882. Base « administrateur seul » avant et après chaque test ; horloge du
// navigateur figée au 14/01/2026 (semaine du 12/01/2026).
// Contrat de l'écran (phase verte) :
//   - dialogue « Modifier <nom> » : bouton « Supprimer <nom> » (administrateur seul, absent pour soi-même) ;
//   - confirmation : dialogue « Supprimer définitivement <nom> ? », texte « Ses données passées restent, sous
//     « <nom> (supprimé) ». Cette action est irréversible. », boutons « Supprimer » et « Annuler » ;
//   - refus 422 : le dialogue de confirmation reste ouvert, message (role « alert ») d'une ligne par motif ;
//   - succès : dialogue fermé, ligne retirée de la liste.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { MOT_DE_PASSE, connecterAvec, preparer } from './lot1-helpers.js';
import { allerA, NOM_ADMIN } from './lot3c-helpers.js';
import { H14, S, caseCharge } from './lot4b-helpers.js';
import { nav, remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.clock.setFixedTime(H14);
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const dialogueModifUtilisateur = (page: Page, nom: string) =>
  page.getByRole('dialog', { name: `Modifier ${nom}`, exact: true });
const confirmation = (page: Page, nom: string) =>
  page.getByRole('dialog', { name: `Supprimer définitivement ${nom} ?`, exact: true });
const dialogueActivite = (page: Page) => page.getByRole('dialog', { name: 'Modifier l’activité' });
const onglet = (d: Locator, nom: string) => d.getByRole('tab', { name: nom, exact: true });

async function ouvrirUtilisateur(page: Page, nom: string) {
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const d = dialogueModifUtilisateur(page, nom);
  await expect(d).toBeVisible();
  return d;
}

async function supprimerAvecConfirmation(page: Page, nom: string) {
  const d = await ouvrirUtilisateur(page, nom);
  await d.getByRole('button', { name: `Supprimer ${nom}`, exact: true }).click();
  const c = confirmation(page, nom);
  await expect(c).toBeVisible();
  await expect(c).toContainText(
    `Ses données passées restent, sous « ${nom} (supprimé) ». Cette action est irréversible.`,
  );
  return { d, c };
}

test('E2E-879-r1 : parcours complet, base « administrateur seul », tout à l’écran : utilisateur, projet, affectation, activité, assignation, imputation, activité finie ; suppression avec confirmation ; absent des listes, « (supprimé) » dans le plan de charge', async ({
  page,
}) => {
  const RESSOURCE = 'Zoé 879';
  const EMAIL = 'zoe-879@suppression.test';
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
  await np.getByLabel('Code', { exact: true }).fill('P879');
  await np.getByLabel('Nom').fill('Projet 879');
  await np.getByLabel('Chef de projet').selectOption({ label: NOM_ADMIN });
  await np.getByRole('button', { name: 'Créer' }).click();
  await page.getByRole('link', { name: 'Projet 879' }).click();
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
  await na.getByLabel('Nom').fill('Étude 879');
  await na.getByRole('button', { name: 'Créer' }).click();
  await expect(na).toBeHidden();
  await page.getByRole('button', { name: 'Modifier Étude 879', exact: true }).click();
  let d = dialogueActivite(page);
  await onglet(d, 'Charge').click();
  await d.getByRole('button', { name: 'Assigner une ressource à Étude 879', exact: true }).click();
  const as = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await as.getByLabel('Ressource').selectOption({ label: RESSOURCE });
  await as.getByLabel('Charge assignée (j)').fill('2');
  await as.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(as).toBeHidden();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);

  // la ressource impute 2 j à l'écran
  await page.context().clearCookies();
  await connecterAvec(page, EMAIL);
  await page.goto(`/imputations?semaine=${S}`);
  await caseCharge(page, '1 Étude 879', 'lun. 12 janv.').fill('1');
  await caseCharge(page, '1 Étude 879', 'mar. 13 janv.').fill('1');
  await page.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(page.getByText('Feuille enregistrée.', { exact: true })).toBeVisible();

  // l'administrateur termine l'activité (reste 0)
  await page.context().clearCookies();
  await loginAsAdmin(page);
  await page.goto(adresseProjet);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Modifier Étude 879', exact: true }).click();
  d = dialogueActivite(page);
  await onglet(d, 'Charge').click();
  await d.getByRole('button', { name: 'Activité finie', exact: true }).click();
  const fin = page.getByRole('dialog', { name: "Terminer l'activité ?" });
  await fin.getByRole('button', { name: 'Activité finie', exact: true }).click();
  await expect(fin).toHaveCount(0);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(d).toHaveCount(0);

  // suppression : « Annuler » sans effet, puis confirmée
  const { d: dm, c: c0 } = await supprimerAvecConfirmation(page, RESSOURCE);
  await c0.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(c0).toHaveCount(0);
  await expect(dm).toBeVisible();
  await dm.getByRole('button', { name: `Supprimer ${RESSOURCE}`, exact: true }).click();
  const c = confirmation(page, RESSOURCE);
  await c.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(c).toHaveCount(0);
  await expect(dm).toHaveCount(0);

  // absent de l'écran Utilisateurs et de la liste d'assignation
  await allerA(page, 'Utilisateurs');
  await expect(
    page.getByRole('button', { name: `Modifier ${NOM_ADMIN}`, exact: true }),
  ).toBeVisible();
  await expect(page.getByText(RESSOURCE)).toHaveCount(0);
  await page.goto(adresseProjet);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Nouvelle activité', exact: true }).click();
  const nb = page.getByRole('dialog', { name: 'Nouvelle activité' });
  await nb.getByLabel('Nom').fill('Suite 879');
  await nb.getByRole('button', { name: 'Créer' }).click();
  await expect(nb).toBeHidden();
  await page.getByRole('button', { name: 'Modifier Suite 879', exact: true }).click();
  d = dialogueActivite(page);
  await onglet(d, 'Charge').click();
  await d.getByRole('button', { name: 'Assigner une ressource à Suite 879', exact: true }).click();
  const choix = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await expect(choix.getByLabel('Ressource').locator('option', { hasText: 'Zoé' })).toHaveCount(0);
  await choix.getByRole('button', { name: 'Annuler', exact: true }).click();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();

  // « Zoé 879 (supprimé) » dans le plan de charge, sur le mois où elle a de la charge
  await page.goto('/plan-de-charge?debut=2026-01');
  const ligne = page
    .getByRole('table', { name: 'Plan de charge' })
    .locator('tbody tr')
    .filter({ hasText: `${RESSOURCE} (supprimé)` });
  await expect(ligne).toHaveCount(1);
  await expect(ligne.locator('th, td').nth(1)).toContainText('2');
});

test('E2E-880 : refus d’un chef de projet avec du reste à faire : message listant les motifs, utilisateur présent ; après correction à l’écran (chef changé, activité finie), suppression acceptée', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const chef = await api.utilisateur(
    'Chef 880',
    'chef-880@suppression.test',
    'chef_de_projet',
    true,
  );
  const p = await api.projet('P880', 'Projet 880', chef.id);
  await api.affectation(p.id, chef.id);
  const a = await api.activite(p.id, 'Tâche 880');
  await api.assignation(a.id, chef.id, 4);
  await loginAsAdmin(page);

  const premiere = await supprimerAvecConfirmation(page, 'Chef 880');
  let { d, c } = premiere;
  await c.getByRole('button', { name: 'Supprimer', exact: true }).click();
  // refus : le dialogue de confirmation reste ouvert et liste les motifs
  await expect(c).toBeVisible();
  const message = c.getByRole('alert');
  await expect(message).toContainText('Chef 880 ne peut pas être supprimé.');
  await expect(message).toContainText('Chef des projets : P880');
  await expect(message).toContainText('Reste à faire : 4 j sur 1 activité : 1 Tâche 880 (P880)');
  await c.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(c).toHaveCount(0);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Modifier Chef 880', exact: true })).toBeVisible();

  // correction : chef changé (Projets), activité finie (Charge)
  await allerA(page, 'Projets');
  await page.getByRole('button', { name: 'Modifier Projet 880', exact: true }).click();
  const mp = page.getByRole('dialog', { name: 'Modifier le projet' });
  await mp.getByLabel('Chef de projet').selectOption({ label: NOM_ADMIN });
  await mp.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(mp).toHaveCount(0);
  await page.getByRole('link', { name: 'Projet 880' }).click();
  await page.getByRole('tab', { name: 'Planning' }).click();
  await page.getByRole('button', { name: 'Modifier Tâche 880', exact: true }).click();
  const da = dialogueActivite(page);
  await onglet(da, 'Charge').click();
  await da.getByRole('button', { name: 'Activité finie', exact: true }).click();
  const fin = page.getByRole('dialog', { name: "Terminer l'activité ?" });
  await fin.getByRole('button', { name: 'Activité finie', exact: true }).click();
  await expect(fin).toHaveCount(0);
  await da.getByRole('button', { name: 'Annuler', exact: true }).click();

  ({ d, c } = await supprimerAvecConfirmation(page, 'Chef 880'));
  await c.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Modifier Chef 880', exact: true })).toHaveCount(0);
});

test('E2E-881 : le chef de projet n’a aucun bouton « Supprimer » ; l’administrateur n’en a pas pour lui-même ; « Annuler » ne supprime rien', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Chef 881', 'chef-881@suppression.test', 'chef_de_projet');
  await api.utilisateur('Bob 881', 'bob-881@suppression.test', 'ressource', true);
  await connecterAvec(page, 'chef-881@suppression.test');
  await expect(nav(page).getByRole('link', { name: 'Utilisateurs', exact: true })).toHaveCount(0);
  await page.goto('/utilisateurs');
  await expect(page.getByRole('button', { name: /^Supprimer/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Modifier / })).toHaveCount(0);

  await page.context().clearCookies();
  await loginAsAdmin(page);
  const moi = await ouvrirUtilisateur(page, NOM_ADMIN);
  await expect(moi.getByRole('button', { name: /^Supprimer/ })).toHaveCount(0);
  await moi.getByRole('button', { name: 'Annuler', exact: true }).click();

  const { d, c } = await supprimerAvecConfirmation(page, 'Bob 881');
  await c.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(c).toHaveCount(0);
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Modifier Bob 881', exact: true })).toBeVisible();
});

test('E2E-882 : l’utilisateur supprimé ne peut plus se connecter ; son email sert à créer un nouvel utilisateur à l’écran', async ({
  page,
  request,
}) => {
  const EMAIL = 'dora-882@suppression.test';
  const api = await preparer(request);
  await api.utilisateur('Dora 882', EMAIL, 'ressource', true);
  await loginAsAdmin(page);
  const { c } = await supprimerAvecConfirmation(page, 'Dora 882');
  await c.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(c).toHaveCount(0);

  await page.context().clearCookies();
  await page.goto('/connexion');
  await page.getByLabel('Identifiant').fill(EMAIL);
  await page.getByLabel('Mot de passe').fill(MOT_DE_PASSE);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page).toHaveURL(/\/connexion/);

  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const nu = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await nu.getByLabel('Nom').fill('Dora bis 882');
  await nu.getByLabel('Email').fill(EMAIL);
  await nu.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE);
  await nu.getByLabel('Calendrier').selectOption({ label: 'Calendrier par défaut' });
  await nu.getByRole('button', { name: 'Créer' }).click();
  await expect(nu).toBeHidden();
  await expect(
    page.getByRole('button', { name: 'Modifier Dora bis 882', exact: true }),
  ).toBeVisible();
  await page.context().clearCookies();
  await connecterAvec(page, EMAIL);
});

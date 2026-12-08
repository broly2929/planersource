// Correctif suppression (D-327) : E2E-883 et E2E-884. Base « administrateur seul » avant et après chaque test.
// Contrat de l'écran (phase verte) :
//   - dialogue « Modifier <modèle> » : champ « Chef de projet » visible pour l'administrateur, liste = administrateurs
//     actifs plus le chef actuel ;
//   - suppression d'une équipe dont les seuls membres sont supprimés : acceptée, ligne retirée.
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { MOT_DE_PASSE, connecterAvec, ouvrirModeles } from './lot1-helpers.js';
import { allerA, NOM_ADMIN } from './lot3c-helpers.js';
import { creerEquipeParEcran, ligneEquipe } from './lot6a-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(remettreAdminSeul6b);
test.afterEach(remettreAdminSeul6b);

async function creerUtilisateurParEcran(
  page: Page,
  nom: string,
  email: string,
  champs: { role?: string; equipe?: string } = {},
) {
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: 'Nouvel utilisateur' }).click();
  const d = page.getByRole('dialog', { name: 'Nouvel utilisateur' });
  await d.getByLabel('Nom').fill(nom);
  await d.getByLabel('Email').fill(email);
  await d.getByLabel('Mot de passe', { exact: true }).fill(MOT_DE_PASSE);
  if (champs.role) await d.getByLabel('Rôle').selectOption({ label: champs.role });
  if (champs.equipe) await d.getByLabel('Équipe').selectOption({ label: champs.equipe });
  await d.getByRole('button', { name: 'Créer' }).click();
  await expect(d).toBeHidden();
}

async function supprimerUtilisateurParEcran(page: Page, nom: string) {
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: `Modifier ${nom}`, exact: true }).click();
  const d = page.getByRole('dialog', { name: `Modifier ${nom}`, exact: true });
  await d.getByRole('button', { name: `Supprimer ${nom}`, exact: true }).click();
  const c = page.getByRole('dialog', { name: `Supprimer définitivement ${nom} ?`, exact: true });
  await c.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(d).toHaveCount(0);
  await expect(page.getByRole('button', { name: `Modifier ${nom}`, exact: true })).toHaveCount(0);
}

test('E2E-883-r1 : par l’écran, le chef d’un modèle est remplacé (« Modifier <modèle> », champ « Chef de projet »), puis l’ancien chef est supprimé', async ({
  page,
}) => {
  const ANCIEN = 'Admin 883';
  const EMAIL = 'admin-883@correctif.test';
  await loginAsAdmin(page);
  await creerUtilisateurParEcran(page, ANCIEN, EMAIL, { role: 'Administrateur' });

  // l'ancien administrateur crée le modèle : il en est le chef
  await page.context().clearCookies();
  await connecterAvec(page, EMAIL);
  await ouvrirModeles(page);
  await page.getByRole('button', { name: 'Nouveau modèle' }).click();
  const n = page.getByRole('dialog');
  await n.getByLabel('Code', { exact: true }).fill('M883');
  await n.getByLabel('Nom').fill('Modèle 883');
  await n.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Modifier Modèle 883', exact: true }),
  ).toBeVisible();

  // l'administrateur de base : suppression refusée tant qu'il est chef du modèle
  await page.context().clearCookies();
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('button', { name: `Modifier ${ANCIEN}`, exact: true }).click();
  const du = page.getByRole('dialog', { name: `Modifier ${ANCIEN}`, exact: true });
  await du.getByRole('button', { name: `Supprimer ${ANCIEN}`, exact: true }).click();
  const c = page.getByRole('dialog', { name: `Supprimer définitivement ${ANCIEN} ?`, exact: true });
  await c.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(c.getByRole('alert')).toContainText('Chef des projets : M883');
  await c.getByRole('button', { name: 'Annuler', exact: true }).click();
  await du.getByRole('button', { name: 'Annuler', exact: true }).click();

  // le chef du modèle est remplacé à l'écran
  await ouvrirModeles(page);
  await page.getByRole('button', { name: 'Modifier Modèle 883', exact: true }).click();
  const m = page.getByRole('dialog', { name: 'Modifier le projet' });
  const chef = m.getByLabel('Chef de projet');
  await expect(chef).toBeVisible();
  await expect(chef.locator('option')).toHaveText([NOM_ADMIN, ANCIEN].sort());
  await chef.selectOption({ label: NOM_ADMIN });
  await m.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(m).toHaveCount(0);

  // l'ancien chef peut être supprimé
  await supprimerUtilisateurParEcran(page, ANCIEN);
});

test('E2E-884 : par l’écran, une équipe dont le seul membre est supprimé se supprime', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await allerA(page, 'Utilisateurs');
  await page.getByRole('tab', { name: 'Équipes', exact: true }).click();
  await creerEquipeParEcran(page, 'Équipe 884');
  await page.getByRole('tab', { name: 'Utilisateurs', exact: true }).click();
  await creerUtilisateurParEcran(page, 'Membre 884', 'membre-884@correctif.test', {
    equipe: 'Équipe 884',
  });
  await supprimerUtilisateurParEcran(page, 'Membre 884');

  await page.getByRole('tab', { name: 'Équipes', exact: true }).click();
  await page.getByRole('button', { name: 'Supprimer Équipe 884', exact: true }).click();
  const c = page.getByRole('dialog');
  await c.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(c).toHaveCount(0);
  await expect(ligneEquipe(page, 'Équipe 884')).toHaveCount(0);
});

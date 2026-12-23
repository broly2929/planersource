// Lot actions-calendriers (D-501 ; SPEC §3 « Écran Utilisateurs : équipes et calendriers ») : E2E-1173, E2E-1174.
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { ouvrirCalendriers } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await loginAsAdmin(page);
  await ouvrirCalendriers(page);
});
test.afterEach(async () => remettreAdminSeul6b());

const liste = (page: Page) => page.getByRole('table', { name: 'Liste des calendriers' });
const ligne = (page: Page, nom: string) =>
  liste(page)
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: nom, exact: true }) });

async function creer(page: Page, nom: string): Promise<void> {
  await page.getByRole('button', { name: 'Nouveau calendrier' }).click();
  const dialogue = page.getByRole('dialog', { name: 'Nouveau calendrier' });
  await dialogue.getByLabel('Nom', { exact: true }).fill(nom);
  await dialogue.getByRole('button', { name: 'Créer', exact: true }).click();
  await expect(dialogue).toBeHidden();
  await expect(ligne(page, nom)).toBeVisible();
}

const nomsEnBase = async (page: Page): Promise<string[]> =>
  ((await (await page.request.get('/api/calendriers')).json()) as { nom: string }[]).map(
    (c) => c.nom,
  );

test('E2E-1173 : liste des calendriers : « Modifier <nom> » change le nom et les jours travaillés, effet lu dans la liste et sur la page du calendrier', async ({
  page,
}) => {
  await creer(page, 'Quatre jours');
  await expect(liste(page).getByRole('columnheader')).toHaveText([
    'Nom',
    'Jours travaillés',
    'Jours fériés',
    'Actions',
  ]);
  await ligne(page, 'Quatre jours').getByRole('button', { name: 'Modifier Quatre jours' }).click();
  const dialogue = page.getByRole('dialog', { name: 'Modifier Quatre jours' });
  await expect(dialogue.getByLabel('Nom', { exact: true })).toHaveValue('Quatre jours');
  await dialogue.getByLabel('Nom', { exact: true }).fill('Sans vendredi');
  await dialogue.getByLabel('Vendredi').uncheck();
  await dialogue.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialogue).toBeHidden();
  await expect(ligne(page, 'Quatre jours')).toHaveCount(0);
  await expect(ligne(page, 'Sans vendredi').getByRole('cell').nth(1)).toHaveText(
    'Lun, Mar, Mer, Jeu',
  );

  await page.getByRole('link', { name: 'Sans vendredi', exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sans vendredi' })).toBeVisible();
  await expect(page.getByLabel('Jeudi')).toBeChecked();
  await expect(page.getByLabel('Vendredi')).not.toBeChecked();
});

test('E2E-1174 : liste des calendriers : « Supprimer <nom> » après confirmation ; calendrier par défaut ou utilisé refusé avec sa raison', async ({
  page,
}) => {
  const REFUS =
    'Suppression refusée : ce calendrier est celui par défaut ou il est encore utilisé.';
  await creer(page, 'À supprimer');

  // « Annuler » ne supprime rien.
  await ligne(page, 'À supprimer').getByRole('button', { name: 'Supprimer À supprimer' }).click();
  const dialogue = page.getByRole('dialog', { name: 'Supprimer À supprimer ?' });
  await dialogue.getByRole('button', { name: 'Annuler' }).click();
  await expect(ligne(page, 'À supprimer')).toBeVisible();

  await ligne(page, 'À supprimer').getByRole('button', { name: 'Supprimer À supprimer' }).click();
  await dialogue.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(dialogue).toBeHidden();
  await expect(ligne(page, 'À supprimer')).toHaveCount(0);
  expect(await nomsEnBase(page)).not.toContain('À supprimer');

  // Calendrier par défaut : refus dans le dialogue, dans la liste comme sur la page du calendrier.
  const avant = await nomsEnBase(page);
  const defaut = 'Calendrier par défaut';
  await ligne(page, defaut)
    .getByRole('button', { name: `Supprimer ${defaut}` })
    .click();
  const refus = page.getByRole('dialog', { name: `Supprimer ${defaut} ?` });
  await refus.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(refus.getByRole('alert')).toHaveText(REFUS);
  await refus.getByRole('button', { name: 'Annuler' }).click();
  await expect(ligne(page, defaut)).toBeVisible();
  await page.getByRole('link', { name: defaut, exact: true }).click();
  await page.getByRole('button', { name: 'Supprimer le calendrier' }).click();
  await refus.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(refus.getByRole('alert')).toHaveText(REFUS);
  expect(await nomsEnBase(page)).toEqual(avant);

  // Calendrier utilisé par une personne : même refus, il reste en base.
  await page.goto('/utilisateurs?onglet=calendriers');
  await creer(page, 'Utilisé');
  const calendriers = (await (await page.request.get('/api/calendriers')).json()) as {
    id: number;
    nom: string;
  }[];
  const cree = await page.request.post('/api/utilisateurs', {
    data: {
      nom: 'Alice',
      email: 'alice@calendriers.test',
      mot_de_passe: 'mot-de-passe-alice',
      role: 'ressource',
      est_ressource: true,
      calendrier_id: calendriers.find((c) => c.nom === 'Utilisé')!.id,
    },
  });
  expect(cree.status()).toBe(201);
  await ligne(page, 'Utilisé').getByRole('button', { name: 'Supprimer Utilisé' }).click();
  const utilise = page.getByRole('dialog', { name: 'Supprimer Utilisé ?' });
  await utilise.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(utilise.getByRole('alert')).toHaveText(REFUS);
  expect(await nomsEnBase(page)).toContain('Utilisé');
});

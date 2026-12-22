// Lot champs-libres (D-497) : champs libres d'une personne, à l'écran. E2E-1165.
// Textes recopiés de SPEC §3 « Champs libres d'une personne (champs-libres, D-497) » points 5 et 6.
import { expect, test } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { cellule } from './lot6a-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

async function remettre(): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    await client.query('DELETE FROM champ_libre');
  } finally {
    await client.end();
  }
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page }) => {
  await remettre();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettre);

test('E2E-1165 : champ créé, doublon refusé, valeur remplie et relue, champ renommé puis supprimé avec ses valeurs', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  await api.utilisateur('Zed 1165', 'zed-1165@example.test', 'chef_de_projet', false);
  await loginAsAdmin(page);
  await page.goto('/utilisateurs');
  const fiche = page.getByRole('dialog', { name: 'Modifier Zed 1165' });
  const section = fiche.getByRole('region', { name: 'Champs libres' });
  const ouvrirFiche = () =>
    page.getByRole('button', { name: 'Modifier Zed 1165', exact: true }).click();
  const fermerFiche = async () => {
    await fiche.getByRole('button', { name: 'Annuler' }).click();
    await expect(fiche).toBeHidden();
  };
  await ouvrirFiche();
  await expect(fiche.getByLabel('Nom', { exact: true })).toHaveValue('Zed 1165');
  await expect(section).toBeHidden();
  await fermerFiche();

  await page.getByRole('button', { name: 'Champs libres', exact: true }).click();
  const champs = page.getByRole('dialog', { name: 'Champs libres', exact: true });
  await expect(champs.getByText('Aucun champ pour le moment.')).toBeVisible();
  const nouveau = page.getByRole('dialog', { name: 'Nouveau champ' });
  const creer = async (nom: string) => {
    await champs.getByRole('button', { name: 'Nouveau champ' }).click();
    await nouveau.getByLabel('Nom').fill(nom);
    await nouveau.getByRole('button', { name: 'Créer' }).click();
  };
  await creer('Site 1165');
  await expect(nouveau).toBeHidden();
  const table = champs.getByRole('table', { name: 'Liste des champs libres' });
  await expect(await cellule(table, 'Site 1165', 'Personnes renseignées')).toHaveText('0');
  await creer('site 1165');
  await expect(nouveau.getByText('Ce champ existe déjà.')).toBeVisible();
  await nouveau.getByRole('button', { name: 'Annuler' }).click();
  await page.getByRole('button', { name: 'Abandonner' }).click();
  await champs.getByRole('button', { name: 'Fermer' }).first().click();
  await expect(champs).toBeHidden();

  await ouvrirFiche();
  await section.getByRole('button', { name: 'Remplir les champs libres' }).click();
  const saisie = page.getByRole('dialog', { name: 'Champs libres de Zed 1165' });
  await saisie.getByLabel('Site 1165').fill('Lyon');
  await saisie.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(saisie).toBeHidden();
  await expect(section).toContainText('Lyon');
  await fermerFiche();
  await page.reload();
  await ouvrirFiche();
  await expect(section).toContainText('Lyon');
  await fermerFiche();

  await page.getByRole('button', { name: 'Champs libres', exact: true }).click();
  await expect(await cellule(table, 'Site 1165', 'Personnes renseignées')).toHaveText('1');
  await champs.getByRole('button', { name: 'Renommer Site 1165' }).click();
  const renommer = page.getByRole('dialog', { name: 'Renommer Site 1165' });
  await renommer.getByLabel('Nom').fill('Lieu 1165');
  await renommer.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(renommer).toBeHidden();
  await champs.getByRole('button', { name: 'Supprimer Lieu 1165' }).click();
  await expect(page.getByText('1 valeur sera effacée. Cette action est définitive.')).toBeVisible();
  await page.getByRole('button', { name: 'Supprimer', exact: true }).click();
  await expect(champs.getByText('Aucun champ pour le moment.')).toBeVisible();
});

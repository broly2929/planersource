// Lot mes-taches (D-314, SPEC « Vue restreinte de la ressource (lot 6b, D-148) », point « Écran « Mes tâches » »,
// modifié par D-314) : Mes tâches groupé par projet, sans colonne Projet ; en-tête « <nom> (<n>) » ; groupes
// dépliés à l'ouverture, replis gardés par compte (localStorage). E2E-825 à E2E-829. Base « administrateur
// seul » avant et après chaque test ; données préparées par l'API.
import { expect, test, type Page } from '@playwright/test';
import { connecterAvec, preparer } from './lot1-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { nav, remettreAdminSeul6b, tableauMesTaches } from './lot6b-helpers.js';
import { enteteGroupe, lignesDuGroupe, lignesTaches } from './mes-taches-helpers.js';

const EMAIL_RES = 'ressource-mt@mes-taches.test';
const EMAIL_RES2 = 'ressource2-mt@mes-taches.test';
const EMAIL_CHEF_RES = 'chef-res-mt@mes-taches.test';
const COLONNES = ['Activité', 'Début', 'Fin', 'Assigné', 'Réel', 'Reste'];
const ZETA = 'Zêta projet (2)';
const ALPHA = 'Alpha projet (1)';

test.beforeEach(remettreAdminSeul6b);
test.afterEach(remettreAdminSeul6b);

/**
 * Projet ZZ « Zêta projet » : « Z tôt » (START 11/01/2027), « Z tard » (START 25/01/2027) ; projet AA « Alpha
 * projet » : « A milieu » (START 18/01/2027). Ressources R (et R2 si demandé) assignées aux trois. Calculé.
 * Ordre de l'API (début planifié) : Z tôt, A milieu, Z tard.
 */
async function monde(request: Parameters<typeof preparer>[0], deuxRessources = false) {
  const api = await preparer(request);
  const chef = await api.utilisateur('Chef MT', 'chef-mt@mes-taches.test', 'chef_de_projet');
  const ressources = [await api.utilisateur('Ressource MT', EMAIL_RES, 'ressource', true)];
  if (deuxRessources) {
    ressources.push(await api.utilisateur('Ressource MT2', EMAIL_RES2, 'ressource', true));
  }
  const zz = await api.projet('ZZ', 'Zêta projet', chef.id);
  const aa = await api.projet('AA', 'Alpha projet', chef.id);
  const taches = [
    [zz.id, 'Z tôt', '2027-01-11'],
    [aa.id, 'A milieu', '2027-01-18'],
    [zz.id, 'Z tard', '2027-01-25'],
  ] as const;
  for (const r of ressources) {
    await api.affectation(zz.id, r.id);
    await api.affectation(aa.id, r.id);
  }
  for (const [projetId, nom, debut] of taches) {
    const a = await activiteAvec(request, projetId, nom, { mode: 'START', debut_valide: debut });
    for (const r of ressources) await api.assignation(a.id, r.id, 1);
  }
  await calculer(request, [zz.id, aa.id]);
  return { api, chef, zz, aa };
}

/** Texte de la première cellule (Activité) de chaque ligne. */
const textes = async (lignes: ReturnType<typeof lignesTaches>) =>
  (await lignes.locator('td:first-child').allTextContents()).map((t) => t.trim());

async function seDeconnecter(page: Page) {
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL('/connexion');
}

test('E2E-825 : rôle ressource : colonnes sans Projet ; groupes dans l’ordre de première apparition (ZZ avant AA) ; en-tête « <nom> (<n>) » ; lignes dans l’ordre de l’API ; tout déplié', async ({
  page,
  request,
}) => {
  await monde(request);
  await connecterAvec(page, EMAIL_RES);
  await expect(page).toHaveURL('/mes-taches');
  // Jeu de test : ordre de l'API.
  const api = (await (await page.request.get('/api/mes-taches')).json()) as {
    activite: { nom: string };
  }[];
  expect(api.map((t) => t.activite.nom)).toEqual(['Z tôt', 'A milieu', 'Z tard']);

  const tableau = tableauMesTaches(page);
  await expect(tableau.getByRole('columnheader')).toHaveText(COLONNES);
  await expect(tableau.getByRole('columnheader', { name: 'Projet', exact: true })).toHaveCount(0);
  await expect(tableau.getByRole('button')).toHaveText([ZETA, ALPHA]);
  for (const nom of [ZETA, ALPHA]) {
    await expect(enteteGroupe(page, nom)).toHaveAttribute('aria-expanded', 'true');
  }
  await expect(lignesTaches(page)).toHaveCount(3);
  expect(await textes(await lignesDuGroupe(page, ZETA))).toEqual(['Z tôt', 'Z tard']);
  expect(await textes(await lignesDuGroupe(page, ALPHA))).toEqual(['A milieu']);
  // Ordre à l'écran : en-tête ZZ, ses lignes, en-tête AA, sa ligne.
  const ordre = await tableau
    .locator('tbody tr')
    .evaluateAll((rs) => rs.map((r) => (r as HTMLTableRowElement).cells[0]!.textContent!.trim()));
  expect(ordre).toEqual([ZETA, 'Z tôt', 'Z tard', ALPHA, 'A milieu']);
  await expect(tableau.getByText('ZZ', { exact: true })).toHaveCount(0);
});

test('E2E-826 : repli et dépli d’un groupe à la souris puis au clavier (Entrée, Espace) ; aria-expanded, aria-controls ; l’autre groupe inchangé', async ({
  page,
  request,
}) => {
  await monde(request);
  await connecterAvec(page, EMAIL_RES);
  const zeta = enteteGroupe(page, ZETA);
  const lignesZeta = await lignesDuGroupe(page, ZETA);
  await expect(lignesZeta).toHaveCount(2);
  await expect(lignesZeta.first()).toBeVisible();

  await zeta.click();
  await expect(zeta).toHaveAttribute('aria-expanded', 'false');
  await expect(lignesZeta.first()).toBeHidden();
  await expect(lignesTaches(page)).toHaveCount(1);
  await expect(lignesTaches(page)).toContainText('A milieu');
  await expect(enteteGroupe(page, ALPHA)).toHaveAttribute('aria-expanded', 'true');

  await zeta.click();
  await expect(zeta).toHaveAttribute('aria-expanded', 'true');
  await expect(lignesTaches(page)).toHaveCount(3);

  await zeta.focus();
  await page.keyboard.press('Enter');
  await expect(zeta).toHaveAttribute('aria-expanded', 'false');
  await expect(lignesTaches(page)).toHaveCount(1);
  await page.keyboard.press(' ');
  await expect(zeta).toHaveAttribute('aria-expanded', 'true');
  await expect(lignesTaches(page)).toHaveCount(3);
  await expect(zeta).toBeFocused();
});

test('E2E-827 : repli gardé après rechargement ; dépli gardé aussi', async ({ page, request }) => {
  await monde(request);
  await connecterAvec(page, EMAIL_RES);
  await enteteGroupe(page, ALPHA).click();
  await expect(enteteGroupe(page, ALPHA)).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(enteteGroupe(page, ALPHA)).toHaveAttribute('aria-expanded', 'false');
  await expect(enteteGroupe(page, ZETA)).toHaveAttribute('aria-expanded', 'true');
  await expect(lignesTaches(page)).toHaveCount(2);

  await enteteGroupe(page, ALPHA).click();
  await expect(enteteGroupe(page, ALPHA)).toHaveAttribute('aria-expanded', 'true');
  await page.reload();
  await expect(enteteGroupe(page, ALPHA)).toHaveAttribute('aria-expanded', 'true');
  await expect(lignesTaches(page)).toHaveCount(3);
});

test('E2E-828 : deux comptes sur le même navigateur : le repli de l’un ne s’applique pas à l’autre', async ({
  page,
  request,
}) => {
  await monde(request, true);
  await connecterAvec(page, EMAIL_RES);
  await enteteGroupe(page, ZETA).click();
  await expect(enteteGroupe(page, ZETA)).toHaveAttribute('aria-expanded', 'false');
  await seDeconnecter(page);

  await connecterAvec(page, EMAIL_RES2);
  await expect(page).toHaveURL('/mes-taches');
  await expect(enteteGroupe(page, ZETA)).toHaveAttribute('aria-expanded', 'true');
  await expect(lignesTaches(page)).toHaveCount(3);
  await enteteGroupe(page, ALPHA).click();
  await expect(enteteGroupe(page, ALPHA)).toHaveAttribute('aria-expanded', 'false');
  await seDeconnecter(page);

  await connecterAvec(page, EMAIL_RES);
  await expect(enteteGroupe(page, ZETA)).toHaveAttribute('aria-expanded', 'false');
  await expect(enteteGroupe(page, ALPHA)).toHaveAttribute('aria-expanded', 'true');
  await expect(lignesTaches(page)).toHaveCount(1);
});

test('E2E-829 : chef de projet `est_ressource` : Mes tâches groupé, sans colonne Projet ; repli', async ({
  page,
  request,
}) => {
  const { api, zz } = await monde(request);
  const chefRes = await api.utilisateur('Chef R MT', EMAIL_CHEF_RES, 'chef_de_projet', true);
  await api.affectation(zz.id, chefRes.id);
  const t = await activiteAvec(request, zz.id, 'Tâche du chef', {
    mode: 'START',
    debut_valide: '2027-01-12',
  });
  await api.assignation(t.id, chefRes.id, 1);

  await connecterAvec(page, EMAIL_CHEF_RES);
  await expect(page).toHaveURL('/');
  await nav(page).getByRole('link', { name: 'Mes tâches', exact: true }).click();
  await expect(page).toHaveURL('/mes-taches');
  await expect(tableauMesTaches(page).getByRole('columnheader')).toHaveText(COLONNES);
  const entete = enteteGroupe(page, 'Zêta projet (1)');
  await expect(entete).toHaveAttribute('aria-expanded', 'true');
  await expect(lignesTaches(page)).toHaveCount(1);
  await expect(lignesTaches(page)).toContainText('Tâche du chef');
  await entete.click();
  await expect(entete).toHaveAttribute('aria-expanded', 'false');
  await expect(lignesTaches(page)).toHaveCount(0);
});

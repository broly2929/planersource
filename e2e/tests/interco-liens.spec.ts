// Lots interco-3 et interco-4 (D-535, D-536 ; SPEC §14 points 5 à 7) : E2E-1212 et E2E-1213. La copie d'une instance est
// posée en base (aucun réseau) ; projet, activité et assignation préparés par l'API ; les liens se font à l'écran.
import { expect, test, type Page } from '@playwright/test';
import { connecterAvec } from './lot1-helpers.js';
import { activiteAvec, jalonAvec, monde3b } from './lot3b-helpers.js';
import { ouvrirDialogueCalcul } from './lot3c-helpers.js';
import { enBase, remettreInterco } from './interco-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreInterco();
  await page.clock.setFixedTime('2027-01-04T10:00:00');
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreInterco);

const bouton = (page: Page, nom: string) => page.getByRole('button', { name: nom, exact: true });
const modification = (page: Page) => page.getByRole('dialog', { name: 'Modifier l’activité' });

async function poserInstance(): Promise<void> {
  const commun = { parent_id: null, debut: null, fin: null, clos: false, charge: 0 };
  const projets = [
    {
      ...commun,
      id: 1,
      code: 'SOC',
      nom: 'Socle',
      debut: '2027-01-11',
      fin: '2027-01-15',
      reel: 1,
      reste: 1.5,
      jalons: [{ id: 7, nom: 'Livraison', date: '2027-01-13' }],
    },
    {
      ...commun,
      id: 2,
      code: 'SOC-1',
      nom: 'Lot un',
      parent_id: 1,
      reel: 0,
      reste: 0.5,
      jalons: [],
    },
  ];
  await enBase(
    `INSERT INTO instance_distante (nom, adresse, jeton_chiffre, copie, lue_le)
     VALUES ('Lyon', 'https://lyon.example.test', 'x', $1, now())`,
    [JSON.stringify({ version: 1, instance: null, lu_le: '2027-01-04T02:00:00Z', projets })],
  );
}

async function ouvrirOnglet(page: Page, projetId: number, onglet: string) {
  await page.goto(`/projets/${projetId}`);
  await page.getByRole('tab', { name: 'Planning' }).click();
  await bouton(page, 'Modifier Pose').click();
  const d = modification(page);
  await d.getByRole('tab', { name: onglet, exact: true }).click();
  return d;
}

async function calculer(page: Page) {
  await page.getByRole('tab', { name: 'Gantt' }).click();
  const calcul = await ouvrirDialogueCalcul(page);
  await calcul.getByRole('button', { name: 'Calculer', exact: true }).click();
  await expect(calcul).toBeHidden();
}

test('E2E-1212 : jalon d’une autre instance ajouté puis retiré dans le dialogue ; repère du Gantt et date déplacée', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1212', ['Alice']);
  const pose = await activiteAvec(request, m.projet.id, 'Pose');
  await m.api.assignation(pose.id, m.gens.Alice!.id, 2);
  const recette = await jalonAvec(request, m.projet.id, 'Recette');
  await connecterAvec(page, m.emailChef);

  // aucune instance lue : section absente
  let d = await ouvrirOnglet(page, m.projet.id, 'Planification');
  await expect(d.getByRole('heading', { name: 'Prédécesseurs' })).toBeVisible();
  await expect(d.getByRole('region', { name: 'Jalons d’une autre instance' })).toHaveCount(0);

  await poserInstance();
  d = await ouvrirOnglet(page, m.projet.id, 'Planification');
  const section = d.getByRole('region', { name: 'Jalons d’une autre instance' });
  await section
    .getByLabel('Jalon', { exact: true })
    .selectOption({ label: 'Livraison · SOC · Lyon · 2027/01/13' });
  await section.getByLabel('Délai (j)', { exact: true }).fill('1');
  await section.getByRole('button', { name: 'Ajouter le jalon', exact: true }).click();
  const ligne = section.getByRole('listitem');
  await expect(ligne).toContainText('Livraison · SOC · Lyon');
  await expect(ligne).toContainText('2027/01/13');
  await expect(ligne).toContainText('délai 1');
  await section
    .getByLabel('Jalon', { exact: true })
    .selectOption({ label: 'Livraison · SOC · Lyon · 2027/01/13' });
  await section.getByRole('button', { name: 'Ajouter le jalon', exact: true }).click();
  await expect(section.getByRole('alert')).toContainText('déjà');
  await page.keyboard.press('Escape');

  await page.goto(`/projets/${m.projet.id}`);
  await calculer(page);
  const debut = () =>
    enBase<{ d: string }>('SELECT debut_planifie::text AS d FROM activite WHERE id = $1', [
      pose.id,
    ]);
  // 13/01 mercredi ; jour ouvré suivant 14/01, décalé d'un jour : 15/01
  expect(await debut()).toEqual([{ d: '2027-01-15' }]);
  await expect(
    page.getByRole('img', { name: 'Après Livraison (SOC, Lyon), fin le 2027/01/13' }),
  ).toBeVisible();

  d = await ouvrirOnglet(page, m.projet.id, 'Planification');
  await section.getByRole('button', { name: 'Supprimer le lien vers Livraison' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Supprimer', exact: true })
    .click();
  await expect(section.getByRole('listitem')).toHaveCount(0);
  expect(await enBase('SELECT 1 FROM lien_distant')).toEqual([]);
  // la confirmation se ferme avant : sinon Échap irait à elle
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(modification(page)).toHaveCount(0);

  // même section dans le dialogue d'un jalon
  await bouton(page, 'Modifier Recette').click();
  const dj = page.getByRole('dialog', { name: 'Modifier le jalon' });
  const sj = dj.getByRole('region', { name: 'Jalons d’une autre instance' });
  await sj
    .getByLabel('Jalon', { exact: true })
    .selectOption({ label: 'Livraison · SOC · Lyon · 2027/01/13' });
  await sj.getByRole('button', { name: 'Ajouter le jalon', exact: true }).click();
  await expect(sj.getByRole('listitem')).toContainText('Livraison · SOC · Lyon');
  expect(await enBase('SELECT element_id FROM lien_distant')).toEqual([{ element_id: recette.id }]);
});

test('E2E-1213 : « Charge d’équipe » reliée à un projet d’une autre instance ; charge déduite montrée et appliquée', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E1213', ['Alice']);
  await poserInstance();
  const pose = await activiteAvec(request, m.projet.id, 'Pose', {
    mode: 'EQUIPE',
    charge_commune: 5,
  });
  await m.api.assignation(pose.id, m.gens.Alice!.id, 0);
  await connecterAvec(page, m.emailChef);
  const d = await ouvrirOnglet(page, m.projet.id, 'Charge');
  const section = d.getByRole('region', { name: 'Projet d’une autre instance' });
  await section.getByLabel('Projet', { exact: true }).selectOption({ label: 'Socle · SOC · Lyon' });
  await section.getByRole('button', { name: 'Relier le projet', exact: true }).click();
  // 1 réalisé, 1,5 + 0,5 restants : sous-projet compris
  await expect(section).toContainText('Socle · SOC · Lyon');
  await expect(section).toContainText('3 j déduits de la charge commune (réalisé 1 j, reste 2 j)');
  await expect(section).toContainText('Du 2027/01/11 au 2027/01/15');
  await expect(section.getByLabel('Projet', { exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await page.goto(`/projets/${m.projet.id}`);
  await calculer(page);
  expect(
    await enBase('SELECT sum(charge)::float8 AS c FROM travail_planifie', []),
    '5 − 3 = 2 jours planifiés',
  ).toEqual([{ c: 2 }]);

  // autre mode : le lien reste visible, sans effet, et se retire
  await enBase(`UPDATE activite SET mode = 'ASAP' WHERE id = $1`, [pose.id]);
  await ouvrirOnglet(page, m.projet.id, 'Charge');
  await expect(section).toContainText('Sans effet : l’activité n’est plus en « Charge d’équipe ».');
  await section.getByRole('button', { name: 'Supprimer le lien vers Socle' }).click();
  await page
    .getByRole('alertdialog')
    .getByRole('button', { name: 'Supprimer', exact: true })
    .click();
  await expect(section).toHaveCount(0);
  expect(await enBase('SELECT 1 FROM lien_distant')).toEqual([]);
});

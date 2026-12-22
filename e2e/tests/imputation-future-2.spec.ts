// Lot imputation-future-2 (D-294 ; SPEC §7 « Écran Feuille de temps », points 2, 3 et 7) : E2E-749 à E2E-755.
// Base « administrateur seul » avant et après chaque test. Horloge du navigateur fixée par `page.clock` ;
// la pile e2e n'a pas de date serveur réglable : le serveur est à la date réelle (postérieure à 2026-11),
// donc tout jour de 2027 y est futur. La soumission réussie à date commune est couverte par IFU-4 (API).
// Contrat des écrans (phase verte, docs/ui.md) : en-tête de jour `th[data-jour]` d'un jour à venir avec le
// texte « à venir » ; case d'un jour au-delà de la borne désactivée, `title` « Au-delà de 52 semaines » ;
// « Soumettre » désactivé et texte « Soumission possible à partir du JJ/MM/AAAA. » relié par
// `aria-describedby` ; « Semaine suivante » désactivé au-delà de la borne.
import { expect, test, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { connecterAvec } from './lot1-helpers.js';
import { allerA } from './lot3c-helpers.js';
import { calculer } from './lot3b-helpers.js';
import {
  EMAIL_ALICE,
  adresseFeuille,
  alerte,
  bouton,
  caseCharge,
  ligneFeuille,
  lireFeuilleApi,
  monde4b,
  remettreAdminSeul4b,
  sessionDe,
  statutFeuille,
} from './lot4b-helpers.js';
import { adresseAutrui } from './autrui-e-helpers.js';

const A = '1 Tâche A';
const JEUDI = '2027-01-07T10:00:00';
const SAMEDI = '2027-01-09T10:00:00';
const S27 = '2027-01-04';
const TEXTE_SOUMISSION = 'Soumission possible à partir du 2027/01/09.';
const AU_DELA = 'Au-delà de 52 semaines';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul4b();
  await page.clock.setFixedTime(JEUDI);
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul4b);

const enteteJour = (page: Page, jour: string) => page.locator(`th[data-jour="${jour}"]`);

async function ouvrirAlice(page: Page, semaine = S27) {
  await connecterAvec(page, EMAIL_ALICE);
  await page.goto(adresseFeuille(semaine));
  await expect(page.getByRole('heading', { name: 'Feuille de temps', level: 1 })).toBeVisible();
}

/** Alice saisit 1 j le vendredi 08/01/2027 et enregistre. */
async function saisirEtEnregistrer(page: Page) {
  await caseCharge(page, A, 'ven. 8 janv.').fill('1');
  await bouton(page, 'Enregistrer').click();
  await expect(page.getByText('Feuille enregistrée.')).toBeVisible();
}

test('E2E-749-r2 : navigateur jeudi 2027/01/07 : vendredi 08/01 saisissable, en-tête « à venir » ; jeudi sans cette mention ; saisie 1 j le 08/01, « Feuille enregistrée. », reste diminué de 1', async ({
  page,
  request,
  playwright,
}) => {
  const m4 = await monde4b(request);
  await ouvrirAlice(page);
  // D-324 : le reste est en lecture seule dans la feuille (texte de la dernière cellule de la ligne)
  const reste = ligneFeuille(page, m4.sa.id).locator(':scope > td').last();
  await expect(enteteJour(page, '2027-01-08')).toContainText('à venir');
  await expect(enteteJour(page, '2027-01-07')).not.toContainText('à venir');
  // D-295 (1) : nom accessible de l'en-tête d'un jour futur « <jour>, à venir » ; celui des cases est inchangé.
  await expect(
    page.getByRole('columnheader', { name: 'ven. 8 janv., à venir', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'jeu. 7 janv.', exact: true })).toBeVisible();
  await expect(
    page.getByRole('textbox', { name: `${A}, ven. 8 janv.`, exact: true }),
  ).toBeVisible();
  await expect(caseCharge(page, A, 'jeu. 7 janv.')).toBeEnabled();
  await expect(caseCharge(page, A, 'ven. 8 janv.')).toBeEnabled();
  await expect(reste).toHaveText('5');
  await saisirEtEnregistrer(page);
  await expect(caseCharge(page, A, 'ven. 8 janv.')).toHaveValue('1');
  await expect(reste).toHaveText('4');
  const f = await lireFeuilleApi(await sessionDe(playwright, EMAIL_ALICE), S27);
  expect(f.lignes[0]!.imputations).toEqual([{ jour: '2027-01-08', charge: 1 }]);
  expect(f.lignes[0]!.reste).toBe(4);
});

test('E2E-750 : après enregistrement, « Soumettre » désactivé avec « Soumission possible à partir du 2027/01/09. » relié par aria-describedby ; navigateur au 2027/01/09 (serveur à la date réelle) : bouton actif, refus imputation_future, base inchangée', async ({
  page,
  request,
  playwright,
}) => {
  await monde4b(request);
  await ouvrirAlice(page);
  await saisirEtEnregistrer(page);
  const soumettre = bouton(page, 'Soumettre');
  await expect(soumettre).toBeDisabled();
  const texte = page.getByText(TEXTE_SOUMISSION, { exact: true });
  await expect(texte).toBeVisible();
  const id = await texte.getAttribute('id');
  expect(id).toBeTruthy();
  await expect(soumettre).toHaveAttribute('aria-describedby', id!);

  await page.clock.setFixedTime(SAMEDI);
  await page.reload();
  await expect(caseCharge(page, A, 'ven. 8 janv.')).toHaveValue('1');
  await expect(page.getByText(TEXTE_SOUMISSION, { exact: true })).toHaveCount(0);
  await expect(soumettre).toBeEnabled();
  await soumettre.click();
  await expect(
    alerte(page, 'Impossible de soumettre : la semaine contient des imputations futures.'),
  ).toBeVisible();
  const f = await lireFeuilleApi(await sessionDe(playwright, EMAIL_ALICE), S27);
  expect(f.feuille.statut).toBe('brouillon');
});

test('E2E-751 : semaine du 2028/01/03 : dimanche 2028/01/09 saisissable, « Semaine suivante » désactivé ; semaine du 2028/01/10 par l’adresse : cases désactivées, title « Au-delà de 52 semaines », adresse gardée', async ({
  page,
  request,
}) => {
  await monde4b(request);
  await ouvrirAlice(page, '2027-12-27');
  await expect(bouton(page, 'Semaine suivante')).toBeEnabled();
  await bouton(page, 'Semaine suivante').click();
  await expect(page).toHaveURL(adresseFeuille('2028-01-03'));
  await expect(caseCharge(page, A, 'dim. 9 janv.')).toBeEnabled();
  await expect(caseCharge(page, A, 'lun. 3 janv.')).toBeEnabled();
  await expect(bouton(page, 'Semaine suivante')).toBeDisabled();

  await page.goto(adresseFeuille('2028-01-10'));
  await expect(page).toHaveURL(adresseFeuille('2028-01-10'));
  for (const jour of ['lun. 10 janv.', 'mar. 11 janv.', 'dim. 16 janv.']) {
    const c = caseCharge(page, A, jour);
    await expect(c).toBeDisabled();
    await expect(c).toHaveAttribute('title', AU_DELA);
  }
  await expect(bouton(page, 'Semaine suivante')).toBeDisabled();
  await expect(statutFeuille(page)).toHaveText('Brouillon');
});

test('E2E-752-r1 : jour futur d’absence en journée : case non saisissable, title « Absence (Congé) » (la règle de D-276 passe avant)', async ({
  page,
  request,
}) => {
  const m = await monde4b(request);
  const r = await request.post('/api/absences', {
    data: {
      ressource_id: m.alice.id,
      debut: '2027-01-08',
      fin: '2027-01-08',
      portion: 'journee',
      motif: 'conge',
    },
  });
  expect(r.status(), await r.text()).toBe(201);
  await ouvrirAlice(page);
  const absente = caseCharge(page, A, 'ven. 8 janv.');
  await expect(absente).toHaveAttribute('title', 'Absence (Congé)');
  await expect(absente).toHaveAttribute('aria-disabled', 'true');
  await absente.fill('1').catch(() => undefined);
  await expect(absente).toHaveValue('');
  await expect(caseCharge(page, A, 'sam. 9 janv.')).toBeEnabled();
});

test('E2E-753 : administrateur saisissant pour Alice : cases futures saisissables, « Soumettre » désactivé avec le même texte', async ({
  page,
  request,
  playwright,
}) => {
  const m = await monde4b(request);
  await loginAsAdmin(page);
  await page.goto(adresseAutrui(S27, m.alice.id));
  await expect(
    page.getByRole('heading', { name: 'Feuille de temps de Alice 4B', level: 1 }),
  ).toBeVisible();
  await expect(enteteJour(page, '2027-01-08')).toContainText('à venir');
  await saisirEtEnregistrer(page);
  await expect(bouton(page, 'Soumettre')).toBeDisabled();
  await expect(page.getByText(TEXTE_SOUMISSION, { exact: true })).toBeVisible();
  const f = await lireFeuilleApi(await sessionDe(playwright, EMAIL_ALICE), S27);
  expect(f.feuille.statut).toBe('brouillon');
});

test('E2E-754-r2 : parcours à l’écran : Alice saisit un jour futur et enregistre, l’administrateur met le reste à 0 (D-324, D-334) ; le Plan de charge de janvier 2027 montre sa charge', async ({
  page,
  request,
}) => {
  const m = await monde4b(request, { avecB: false });
  await calculer(request, [m.p.id]);
  await ouvrirAlice(page);
  await caseCharge(page, A, 'ven. 8 janv.').fill('1');
  await bouton(page, 'Enregistrer').click();
  await expect(page.getByText('Feuille enregistrée.')).toBeVisible();
  // D-324 : le reste n'est plus saisi par la ressource ; l'administrateur le met à 0
  const r0 = await request.patch(`/api/assignations/${m.sa.id}`, { data: { reste_a_faire: 0 } });
  expect(r0.status(), await r0.text()).toBe(200);
  await page.getByRole('button', { name: 'Se déconnecter' }).click();
  await expect(page).toHaveURL('/connexion');

  await calculer(request, [m.p.id]);
  await loginAsAdmin(page);
  await allerA(page, 'Pilotage');
  await page.getByLabel('Mois de départ').fill('2027-01');
  const ligne = page
    .getByRole('table', { name: 'Plan de charge' })
    .locator('tbody tr')
    .filter({ hasText: 'Alice 4B' });
  await expect(ligne).toHaveCount(1);
  await expect(ligne.locator('th, td').nth(1)).toHaveText('1');
});

for (const largeur of [1440, 1024]) {
  test(`E2E-755 (${largeur} px) : contraste AA mesuré de l’en-tête d’un jour « à venir » : texte et texte secondaire sur le fond teinté`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize({ width: largeur, height: 900 });
    await monde4b(request);
    await ouvrirAlice(page);
    const entete = enteteJour(page, '2027-01-08');
    await expect(entete).toContainText('à venir');
    const mesures = await entete.evaluate((th) => {
      const analyser = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = ([r, g, b]: number[]) => {
        const [x, y, z] = [r, g, b].map((v) => {
          const c = v! / 255;
          return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * x! + 0.7152 * y! + 0.0722 * z!;
      };
      const ratio = (a: string, b: string) => {
        const [h, l] = [lum(analyser(a)), lum(analyser(b))].sort((p, q) => q - p);
        return (h! + 0.05) / (l! + 0.05);
      };
      const fond = getComputedStyle(th).backgroundColor;
      const secondaire = Array.from(th.querySelectorAll('*')).find(
        (e) => e.textContent?.trim() === 'à venir',
      )!;
      return {
        fond,
        texte: ratio(getComputedStyle(th).color, fond),
        secondaire: ratio(getComputedStyle(secondaire).color, fond),
      };
    });
    expect(mesures.fond).not.toBe('rgba(0, 0, 0, 0)');
    expect(mesures.texte).toBeGreaterThanOrEqual(4.5);
    expect(mesures.secondaire).toBeGreaterThanOrEqual(4.5);
  });
}

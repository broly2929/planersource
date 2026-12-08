// Lot libelles (D-400 ; SPEC §8 « Paramètres (param, D-374) » point 10 ; CLAUDE.md « Parcours IHM ») : E2E-1002 à E2E-1004.
// Base « administrateur seul » avant et après chaque test. Les libellés sont renommés à l'écran (rubrique « Libellés »
// de Paramètres) ; l'effet est lu dans les écrans consommateurs (Pilotage, menu « Colonnes », Gantt d'un projet, dialogue
// « Modifier le projet ») et dans le fichier téléchargé. Valeurs du porteur : « Actual », « ETC », « OTP » (2026-12-07).
// Contrat des écrans (phase verte) :
//   - rubrique « Libellés » (formulaire nommé par son titre) de Paramètres : trois champs
//     s'appelant par leur défaut (« Réalisé », « Reste », « Code d'imputation »), texte d'aide « Défaut : <défaut> »,
//     bouton « Rétablir le défaut de <défaut> » par champ, bouton « Enregistrer » ; succès « Paramètres enregistrés. » ;
//   - refus affichés (`role="alert"`) : vide « Un libellé ne peut pas être vide. », 41 caractères « Un libellé ne peut
//     pas dépasser 40 caractères. », doublon (refus 422 de l'API) « Deux libellés identiques : choisissez des
//     libellés distincts. » ; rien n'est écrit (relu par `GET /api/parametres`) ;
//   - Pilotage : option « Actual / ETC » de la bascule « Afficher », sous-colonnes « Actual » et « ETC », menu
//     « Colonnes » : « Actual à date » et « ETC à faire » ; Gantt d'un projet : colonne et champ « OTP ».
import { readFile } from 'node:fs/promises';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { allerA } from './lot3c-helpers.js';
import { activiteAvec } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const DEFAUTS = {
  realise: 'Réalisé',
  reste: 'Reste',
  code_imputation: "Code d'imputation",
  terminaison: 'Terminaison',
};
const ENREGISTRE = 'Paramètres enregistrés.';

/** Libellés remis aux défauts par l'API (le cache des paramètres est en mémoire : jamais par la base). */
async function remettreLibelles(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
  const p = await request.patch('/api/parametres', { data: { libelles: null } });
  expect(p.ok(), `remise à zéro des libellés : ${p.status()}`).toBeTruthy();
}
async function remettre(request: APIRequestContext): Promise<void> {
  await remettreLibelles(request);
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page, request }) => {
  await remettre(request);
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(async ({ request }) => {
  await remettre(request);
});

const rubrique = (page: Page) => page.getByRole('form', { name: 'Libellés', exact: true });
const champ = (page: Page, nom: string) => rubrique(page).getByLabel(nom, { exact: true });
const mois = (n: number): string => {
  const d = new Date();
  const t = d.getFullYear() * 12 + d.getMonth() + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
};
const mmaaaa = (m: string): string => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
const table = (page: Page) => page.getByRole('table', { name: 'Plan de charge', exact: true });
const bascule = (page: Page) => page.getByRole('radiogroup', { name: 'Afficher', exact: true });
const lienExport = (page: Page) => page.getByRole('link', { name: 'Exporter CSV', exact: true });

async function sql(requetes: [string, unknown[]][]): Promise<void> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    for (const [texte, valeurs] of requetes) await client.query(texte, valeurs);
  } finally {
    await client.end();
  }
}

/** Alice assignée à « Analyse » (1 j imputé au mois M−1, 2 j planifiés au mois M+1) sur un projet de l'administrateur. */
async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@lib.test`, 'chef_de_projet');
  const alice = await api.utilisateur(`Alice ${s}`, `alice-${s}@lib.test`, 'ressource', true);
  const p = await api.projet(`LB-${s}`, `Projet ${s}`, chef.id);
  await api.affectation(p.id, alice.id);
  const a = await activiteAvec(request, p.id, `Analyse ${s}`);
  const assignation = await api.assignation(a.id, alice.id, 6);
  await sql([
    [
      `INSERT INTO feuille_temps (ressource_id, lundi, statut)
       SELECT s.ressource_id, date_trunc('week', $2::date)::date, 'brouillon'
         FROM assignation s WHERE s.id = $1 ON CONFLICT DO NOTHING`,
      [assignation.id, `${mois(-1)}-10`],
    ],
    [
      'INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, $2, $3)',
      [assignation.id, `${mois(-1)}-10`, 1],
    ],
    [
      'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, $3)',
      [assignation.id, `${mois(1)}-15`, 2],
    ],
  ]);
  return { p };
}

async function enregistrer(page: Page): Promise<void> {
  await rubrique(page).getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(rubrique(page).getByRole('status')).toHaveText(ENREGISTRE);
}

async function parametresApi(request: APIRequestContext): Promise<Record<string, unknown>> {
  await preparer(request);
  const r = await request.get('/api/parametres');
  expect(r.ok()).toBeTruthy();
  return (await r.json()) as Record<string, unknown>;
}

test('E2E-1002-r1 : Paramètres, « Libellés » : défauts affichés ; « Réalisé » devient « Actual » et « Reste » devient « ETC » ; Pilotage (bascule, sous-colonnes, menu « Colonnes ») ; défauts rétablis', async ({
  page,
  request,
}) => {
  const s = '1002';
  await monde(request, s);
  await loginAsAdmin(page);
  await allerA(page, 'Paramètres');
  await expect(rubrique(page)).toBeVisible();
  for (const [nom, defaut] of [
    ['Réalisé', 'Réalisé'],
    ['Reste', 'Reste'],
    ["Code d'imputation", "Code d'imputation"],
  ] as const) {
    await expect(champ(page, nom)).toHaveValue(defaut);
    await expect(rubrique(page)).toContainText(`Défaut : ${defaut}`);
  }
  await expect(
    rubrique(page).getByRole('button', { name: 'Enregistrer', exact: true }),
  ).toBeDisabled();

  await champ(page, 'Réalisé').fill('Actual');
  await champ(page, 'Reste').fill('ETC');
  await enregistrer(page);
  expect((await parametresApi(request))['libelles']).toEqual({
    realise: 'Actual',
    reste: 'ETC',
    code_imputation: "Code d'imputation",
    terminaison: 'Terminaison',
  });
  // Les champs s'appellent toujours par leur défaut ; le bouton de retour cite le défaut.
  await expect(champ(page, 'Réalisé')).toHaveValue('Actual');
  await expect(
    rubrique(page).getByRole('button', { name: 'Rétablir le défaut de Réalisé', exact: true }),
  ).toBeVisible();

  // Écran consommateur : Pilotage.
  const debut = mois(-1);
  const fin = mois(1);
  await page.goto(`/pilotage?onglet=charge&debut=${debut}&fin=${fin}`);
  await expect(table(page)).toBeVisible();
  await expect(bascule(page).locator('label')).toHaveText(['Charge', 'Actual / ETC', 'Coût']);
  await bascule(page).getByRole('radio', { name: 'Actual / ETC', exact: true }).check();
  await expect(page).toHaveURL(/affichage=realise-reste/); // la valeur d'adresse ne change pas
  await expect(table(page).locator('thead th[colspan="2"]')).toHaveCount(3);
  await expect(table(page).getByRole('columnheader', { name: 'Actual', exact: true })).toHaveCount(
    3,
  );
  await expect(table(page).getByRole('columnheader', { name: 'ETC', exact: true })).toHaveCount(3);
  await expect(table(page).getByRole('columnheader', { name: 'Réalisé', exact: true })).toHaveCount(
    0,
  );
  await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
  const menu = page.getByRole('menu');
  await expect(
    menu.getByRole('menuitemcheckbox', { name: 'Actual à date', exact: true }),
  ).toBeVisible();
  await expect(
    menu.getByRole('menuitemcheckbox', { name: 'ETC à faire', exact: true }),
  ).toBeVisible();
  await expect(
    menu.getByRole('menuitemcheckbox', { name: 'Réalisé à date', exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Retour aux défauts par le geste de chaque champ, puis relecture de Pilotage.
  await allerA(page, 'Paramètres');
  await rubrique(page)
    .getByRole('button', { name: 'Rétablir le défaut de Réalisé', exact: true })
    .click();
  await expect(champ(page, 'Réalisé')).toHaveValue('Réalisé');
  await rubrique(page)
    .getByRole('button', { name: 'Rétablir le défaut de Reste', exact: true })
    .click();
  await expect(champ(page, 'Reste')).toHaveValue('Reste');
  await enregistrer(page);
  expect((await parametresApi(request))['libelles']).toEqual(DEFAUTS);
  await page.goto(`/pilotage?onglet=charge&debut=${debut}&fin=${fin}&affichage=realise-reste`);
  await expect(table(page).getByRole('columnheader', { name: 'Réalisé', exact: true })).toHaveCount(
    3,
  );
  await expect(table(page).getByRole('columnheader', { name: 'Reste', exact: true })).toHaveCount(
    3,
  );
  await expect(bascule(page).locator('label')).toHaveText(['Charge', 'Réalisé / Reste', 'Coût']);
});

test('E2E-1003-r1 : « Libellés » : refus affichés (vide, 41 caractères, doublon) base inchangée ; « Code d’imputation » renommé « OTP » : menu du Gantt d’un projet et dialogue « Modifier le projet »', async ({
  page,
  request,
}) => {
  const s = '1003';
  const mondeCree = await monde(request, s);
  await loginAsAdmin(page);
  await allerA(page, 'Paramètres');
  const alerte = rubrique(page).getByRole('alert');

  await champ(page, 'Réalisé').fill('   ');
  await rubrique(page).getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(alerte).toHaveText('Un libellé ne peut pas être vide.');
  await champ(page, 'Réalisé').fill('A'.repeat(41));
  await rubrique(page).getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(alerte).toHaveText('Un libellé ne peut pas dépasser 40 caractères.');
  // Doublon : refusé par l'API (422), message affiché.
  await champ(page, 'Réalisé').fill('reste');
  await rubrique(page).getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(alerte).toHaveText('Deux libellés identiques : choisissez des libellés distincts.');
  expect((await parametresApi(request))['libelles']).toEqual(DEFAUTS);

  // « Code d'imputation » devient « OTP » (libellé choisi, identique à l'ancien mot).
  await champ(page, 'Réalisé').fill('Réalisé');
  await champ(page, "Code d'imputation").fill('OTP');
  await enregistrer(page);
  expect((await parametresApi(request))['libelles']).toEqual({
    ...DEFAUTS,
    code_imputation: 'OTP',
  });

  const { p } = mondeCree;
  await page.goto(`/projets/${p.id}?onglet=gantt`);
  await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
  await expect(page.getByRole('menuitemcheckbox', { name: 'OTP', exact: true })).toBeVisible();
  await expect(
    page.getByRole('menuitemcheckbox', { name: "Code d'imputation", exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.goto(`/projets/${p.id}`);
  await page.getByRole('button', { name: 'Modifier le projet' }).click();
  const d = page.getByRole('dialog', { name: 'Modifier le projet' });
  await expect(d.getByLabel('OTP', { exact: true })).toBeVisible();
  await expect(d.getByLabel("Code d'imputation", { exact: true })).toHaveCount(0);
});

test('E2E-1004-r1 : export CSV du Pilotage « Actual / ETC » avec « OTP » ; défaut « Code d’imputation » ; aucune requête de plus au chargement du Pilotage', async ({
  page,
  request,
}) => {
  const s = '1004';
  await monde(request, s);
  const debut = mois(-1);
  const fin = mois(1);
  const adresse = `/pilotage?onglet=charge&debut=${debut}&fin=${fin}&affichage=realise-reste&regroupement=ressource`;
  await loginAsAdmin(page);

  /** Requêtes d'API émises par le chargement de la page de Pilotage (hors logo et paramètres du navigateur). */
  const requetes = async (): Promise<string[]> => {
    const vues: string[] = [];
    const ecouteur = (r: { url: () => string; method: () => string }) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith('/api/')) vues.push(`${r.method()} ${u.pathname}`);
    };
    page.on('request', ecouteur);
    await page.goto(adresse);
    await expect(table(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    page.off('request', ecouteur);
    return vues.sort();
  };
  /** Coche (sans jamais décocher) les colonnes nommées du menu « Colonnes », puis télécharge l'export. */
  const telecharger = async (colonnes: string[]): Promise<string[]> => {
    await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
    for (const nom of colonnes) {
      const c = page.getByRole('menu').getByRole('menuitemcheckbox', { name: nom, exact: true });
      if ((await c.getAttribute('aria-checked')) !== 'true') await c.click();
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
    const [t] = await Promise.all([page.waitForEvent('download'), lienExport(page).click()]);
    const texte = await readFile((await t.path())!, 'utf8');
    return texte.slice(1).split('\r\n')[0]!.split(';');
  };

  const avant = await requetes();
  expect(await telecharger(["Code d'imputation", 'Réalisé à date', 'Reste à faire'])).toEqual([
    'Ressource',
    'Projet',
    'Activité',
    "Code d'imputation",
    'Réalisé à date',
    'Reste à faire',
    `${mmaaaa(debut)} Réalisé`,
    `${mmaaaa(debut)} Reste`,
    `${mmaaaa(mois(0))} Réalisé`,
    `${mmaaaa(mois(0))} Reste`,
    `${mmaaaa(fin)} Réalisé`,
    `${mmaaaa(fin)} Reste`,
  ]);

  await allerA(page, 'Paramètres');
  await champ(page, 'Réalisé').fill('Actual');
  await champ(page, 'Reste').fill('ETC');
  await champ(page, "Code d'imputation").fill('OTP');
  await enregistrer(page);

  const apres = await requetes();
  expect(apres, 'même liste de requêtes d’API après le renommage').toEqual(avant);
  expect(await telecharger(['OTP', 'Actual à date', 'ETC à faire'])).toEqual([
    'Ressource',
    'Projet',
    'Activité',
    'OTP',
    'Actual à date',
    'ETC à faire',
    `${mmaaaa(debut)} Actual`,
    `${mmaaaa(debut)} ETC`,
    `${mmaaaa(mois(0))} Actual`,
    `${mmaaaa(mois(0))} ETC`,
    `${mmaaaa(fin)} Actual`,
    `${mmaaaa(fin)} ETC`,
  ]);
});

test('E2E-1006 : Paramètres, « Libellés » : « Terminaison » renommé « EAC » : colonnes « EAC » et « Écart à EAC (j) » du menu et du tableau de Pilotage ; doublon refusé base inchangée ; retour au défaut ; aucune requête de plus au chargement', async ({
  page,
  request,
}) => {
  const s = '1006';
  await monde(request, s);
  const debut = mois(-1);
  const fin = mois(1);
  const adresse = `/pilotage?onglet=charge&debut=${debut}&fin=${fin}&affichage=charge&regroupement=ressource`;
  await loginAsAdmin(page);

  /** Requêtes d'API émises par le chargement de la page de Pilotage. */
  const requetes = async (): Promise<string[]> => {
    const vues: string[] = [];
    const ecouteur = (r: { url: () => string; method: () => string }) => {
      const u = new URL(r.url());
      if (u.pathname.startsWith('/api/')) vues.push(`${r.method()} ${u.pathname}`);
    };
    page.on('request', ecouteur);
    await page.goto(adresse);
    await expect(table(page)).toBeVisible();
    await page.waitForLoadState('networkidle');
    page.off('request', ecouteur);
    return vues.sort();
  };
  const cocher = async (colonnes: string[]): Promise<void> => {
    await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
    for (const nom of colonnes) {
      const c = page.getByRole('menu').getByRole('menuitemcheckbox', { name: nom, exact: true });
      if ((await c.getAttribute('aria-checked')) !== 'true') await c.click();
    }
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menu')).toHaveCount(0);
  };
  const entete = (nom: string) => table(page).getByRole('columnheader', { name: nom, exact: true });

  const avant = await requetes();
  await cocher(['Terminaison', 'Écart à terminaison (j)']);
  await expect(entete('Terminaison')).toHaveCount(1);
  await expect(entete('Écart à terminaison (j)')).toHaveCount(1);

  await allerA(page, 'Paramètres');
  await expect(rubrique(page).getByRole('textbox')).toHaveCount(4);
  await expect(champ(page, 'Terminaison')).toHaveValue('Terminaison');
  await expect(rubrique(page)).toContainText('Défaut : Terminaison');
  await expect(
    rubrique(page).getByRole('button', { name: 'Rétablir le défaut de Terminaison', exact: true }),
  ).toBeDisabled();

  // Doublon avec un autre libellé (sans la casse) : refus affiché, base inchangée.
  await champ(page, 'Terminaison').fill('reste');
  await rubrique(page).getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(rubrique(page).getByRole('alert')).toHaveText(
    'Deux libellés identiques : choisissez des libellés distincts.',
  );
  expect((await parametresApi(request))['libelles']).toEqual(DEFAUTS);

  await champ(page, 'Terminaison').fill('EAC');
  await enregistrer(page);
  expect((await parametresApi(request))['libelles']).toEqual({ ...DEFAUTS, terminaison: 'EAC' });

  // Écran consommateur : le choix de colonnes gardé suit le nouveau libellé, le menu aussi.
  const apres = await requetes();
  expect(apres, 'même liste de requêtes d’API après le renommage').toEqual(avant);
  await expect(entete('EAC')).toHaveCount(1);
  await expect(entete('Écart à EAC (j)')).toHaveCount(1);
  await expect(entete('Terminaison')).toHaveCount(0);
  await expect(entete('Écart à terminaison (j)')).toHaveCount(0);
  await page.getByRole('button', { name: 'Colonnes', exact: true }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitemcheckbox', { name: 'EAC', exact: true })).toBeVisible();
  await expect(
    menu.getByRole('menuitemcheckbox', { name: 'Écart à EAC (j)', exact: true }),
  ).toBeVisible();
  await expect(
    menu.getByRole('menuitemcheckbox', { name: 'Terminaison', exact: true }),
  ).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Retour au défaut par le geste du champ.
  await allerA(page, 'Paramètres');
  await rubrique(page)
    .getByRole('button', { name: 'Rétablir le défaut de Terminaison', exact: true })
    .click();
  await expect(champ(page, 'Terminaison')).toHaveValue('Terminaison');
  await enregistrer(page);
  expect((await parametresApi(request))['libelles']).toEqual(DEFAUTS);
  await requetes();
  await expect(entete('Terminaison')).toHaveCount(1);
  await expect(entete('Écart à terminaison (j)')).toHaveCount(1);
  await expect(entete('EAC')).toHaveCount(0);
});

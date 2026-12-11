// Lot imputation-auto-3 (D-421 ; SPEC §4 points 35 et 41 amendés ; CLAUDE.md « Parcours IHM ») : E2E-1035 à E2E-1037.
// Base « administrateur seul » avant et après chaque test. Le serveur et le navigateur partagent la machine : dates
// relatives au jour réel (projet commençant aujourd'hui, activité REGUL ouverte le lundi de la semaine précédente,
// taux 100 %, capacité 1 : 1 j imputé chaque jour ouvré jusqu'à aujourd'hui).
// Contrat des écrans (phase verte) :
//   - dialogue d'activité, onglet « Planification », mode REGUL, début validé antérieur au début du projet : texte
//     « L'activité commence avant le projet (JJ/MM/AAAA) : rien n'est planifié ni imputé avant cette date. » sous les
//     dates, relié au champ « Début validé » par `aria-describedby` ;
//   - en-tête « Résumé de l'activité » : « Réel » relu après une assignation faite depuis l'onglet « Charge ».
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
});
test.afterEach(remettreAdminSeul6b);

const deux = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}`;
const fr = (d: Date) => `${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()}`;
const aujourdhui = new Date();
aujourdhui.setHours(12, 0, 0, 0);
const plus = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
/** Lundi de la semaine précédente : au moins 5 jours ouvrés avant aujourd'hui. */
const debutFenetre = plus(aujourdhui, -((aujourdhui.getDay() + 6) % 7) - 7);
const ouvre = (d: Date) => d.getDay() >= 1 && d.getDay() <= 5;
function ouvres(du: Date, au: Date): number {
  let n = 0;
  for (let d = new Date(du); d <= au; d = plus(d, 1)) if (ouvre(d)) n += 1;
  return n;
}
const jours = (n: number) => `${n} j`;

const TEXTE_AVERT = (d: Date) =>
  `L'activité commence avant le projet (${fr(d)}) : rien n'est planifié ni imputé avant cette date.`;

/** Projet commençant aujourd'hui, activité REGUL « Pilotage » depuis `debutFenetre`, Alice affectée. */
async function monde(request: APIRequestContext, assigner: boolean) {
  const api = await preparer(request);
  const alice = await api.utilisateur(
    'Alice IA',
    'alice@imputation-auto-3.test',
    'ressource',
    true,
  );
  const p = await request.post('/api/projets', {
    data: { code: 'PI3', nom: 'Programme trois', date_debut: iso(aujourdhui) },
  });
  expect(p.status(), await p.text()).toBe(201);
  const projet = (await p.json()) as { id: number };
  await api.affectation(projet.id, alice.id);
  const r = await request.post(`/api/projets/${projet.id}/activites`, {
    data: {
      nom: 'Pilotage',
      mode: 'REGUL',
      debut_valide: iso(debutFenetre),
      fin_valide: iso(plus(debutFenetre, 27)),
    },
  });
  expect(r.status(), await r.text()).toBe(201);
  const activite = (await r.json()) as { id: number };
  if (assigner) {
    const a = await request.post(`/api/activites/${activite.id}/assignations`, {
      data: {
        ressource_id: alice.id,
        charge_assignee: 0,
        taux: 100,
        charge_depuis_taux: true,
        imputation_auto: true,
      },
    });
    expect(a.status(), await a.text()).toBe(201);
  }
  return { projet, activite, alice };
}

const dialogueActivite = (page: Page) => page.getByRole('dialog', { name: 'Modifier l’activité' });

async function ouvrirActivite(page: Page, projetId: number) {
  await page.goto(`/projets/${projetId}?onglet=planning`);
  await page.getByRole('button', { name: 'Modifier Pilotage', exact: true }).click();
  const d = dialogueActivite(page);
  await expect(d).toBeVisible();
  return d;
}

const reel = (d: ReturnType<Page['locator']>) =>
  d.getByRole('group', { name: 'Résumé de l’activité' }).locator('[data-lecture="charge-reelle"]');

test('E2E-1035 : parcours du porteur : la date « Pas avant le » du projet reculée à l’écran, le Réel de l’activité mis à jour sans toucher à l’assignation', async ({
  page,
  request,
}) => {
  const m = await monde(request, true);
  await loginAsAdmin(page);
  // avant : seul aujourd'hui est imputé (la date du projet est aujourd'hui)
  let d = await ouvrirActivite(page, m.projet.id);
  await expect(
    d.getByText(jours(ouvre(aujourdhui) ? 1 : 0), { exact: true }).first(),
  ).toBeVisible();
  await d.getByRole('button', { name: 'Annuler', exact: true }).click();
  // le chef de projet recule le projet au début de la fenêtre
  await page.getByRole('button', { name: 'Modifier le projet', exact: true }).click();
  const dp = page.getByRole('dialog', { name: 'Modifier le projet' });
  await dp.getByLabel('Pas avant le').fill(iso(debutFenetre));
  await dp.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dp).toBeHidden();
  // après : les jours manquants sont remplis, l'assignation n'a pas été touchée
  d = await ouvrirActivite(page, m.projet.id);
  await expect(reel(d)).toContainText(jours(ouvres(debutFenetre, aujourdhui)));
  const r = await request.get(`/api/projets/${m.projet.id}/assignations`);
  const [a] = (await r.json()) as { charge_reelle: number; imputation_auto: boolean }[];
  expect(a!.imputation_auto).toBe(true);
  expect(a!.charge_reelle).toBe(ouvres(debutFenetre, aujourdhui));
});

test('E2E-1036 : dialogue d’activité, onglet « Planification » : avertissement présent si le début validé précède le projet (relié par aria-describedby), absent sinon', async ({
  page,
  request,
}) => {
  const m = await monde(request, false);
  await loginAsAdmin(page);
  const d = await ouvrirActivite(page, m.projet.id);
  await d.getByRole('tab', { name: 'Planification', exact: true }).click();
  const avert = d.getByText(TEXTE_AVERT(aujourdhui), { exact: true });
  await expect(avert).toBeVisible();
  const champ = d.getByLabel('Début validé', { exact: true });
  const idAvert = await avert.getAttribute('id');
  expect(idAvert).toBeTruthy();
  expect(await champ.getAttribute('aria-describedby')).toContain(idAvert!);
  // début validé égal au début du projet : plus d'avertissement
  await champ.fill(iso(aujourdhui));
  await expect(avert).toHaveCount(0);
  // avant le projet de nouveau : il revient ; début vidé : absent
  await champ.fill(iso(plus(aujourdhui, -1)));
  await expect(d.getByText(TEXTE_AVERT(aujourdhui), { exact: true })).toBeVisible();
  await champ.fill('');
  await expect(d.getByText(TEXTE_AVERT(aujourdhui), { exact: true })).toHaveCount(0);
});

test('E2E-1037 : en-tête du dialogue d’activité relu après l’enregistrement d’une assignation faite depuis l’onglet « Charge » (Réel)', async ({
  page,
  request,
}) => {
  const m = await monde(request, false);
  // le projet commence avec la fenêtre : toute la période est imputée à la création
  const maj = await request.patch(`/api/projets/${m.projet.id}`, {
    data: { date_debut: iso(debutFenetre) },
  });
  expect(maj.status(), await maj.text()).toBe(200);
  await loginAsAdmin(page);
  const d = await ouvrirActivite(page, m.projet.id);
  await expect(reel(d)).toContainText(jours(0));
  await d.getByRole('tab', { name: 'Charge', exact: true }).click();
  await d.getByRole('button', { name: 'Assigner une ressource à Pilotage', exact: true }).click();
  const da = page.getByRole('dialog', { name: 'Assigner une ressource' });
  await da.getByLabel('Ressource').selectOption({ label: 'Alice IA' });
  await da.getByRole('checkbox', { name: 'Charge depuis le taux' }).check();
  await da.getByRole('checkbox', { name: 'Imputation automatique' }).check();
  await da.getByRole('button', { name: 'Assigner', exact: true }).click();
  await expect(da).toBeHidden();
  await expect(reel(d)).toContainText(jours(ouvres(debutFenetre, aujourdhui)));
  // modification : taux ramené à 50 % ; la ligne d'aujourd'hui est recalculée (point 36), le passé ne change pas
  await d.getByRole('button', { name: /^Modifier l'assignation de Alice IA/ }).click();
  const dm = page.getByRole('dialog', { name: 'Modifier l’assignation' });
  await dm.getByLabel('Taux (%)', { exact: true }).fill('50');
  await dm.getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(dm).toBeHidden();
  const apresTaux = ouvres(debutFenetre, aujourdhui) - (ouvre(aujourdhui) ? 0.5 : 0);
  await expect(reel(d)).toContainText(`${String(apresTaux).replace('.', ',')} j`);
});

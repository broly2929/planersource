// Captures du lot exercice-fiscal (D-416) : Paramètres « Exercice fiscal », Pilotage « Plan de charge » et « Bilan à date »
// en « Exercice », en clair et en mode sombre, à 1440 et 1024 px. Fichiers `e2e/captures/exercice-fiscal-*.png`.
// Monde et remises à zéro copiés de exercice-fiscal.spec.ts (le cache des paramètres est en mémoire : remise par l'API).
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import pg from 'pg';
import { exigerBaseTest } from '../../scripts/lib/garde-base-test.mjs';
import { cheminCapture } from './captures.js';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { equipeApi, utilisateurApi } from './lot6a-helpers.js';
import { activiteAvec, calculer } from './lot3b-helpers.js';
import { allerA } from './lot3c-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';

const HORLOGE = '2026-12-15T10:00:00';
const CLE_MODE = 'planersource-mode';

async function enBase<T>(f: (c: pg.Client) => Promise<T>): Promise<T> {
  const client = new pg.Client({ connectionString: exigerBaseTest(process.env) });
  await client.connect();
  try {
    return await f(client);
  } finally {
    await client.end();
  }
}

async function remettre(request: APIRequestContext): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
  await request.delete('/api/parametres/logo');
  const p = await request.patch('/api/parametres', {
    data: { nom_organisation: null, exercice_debut: 1 },
  });
  expect(p.ok(), `remise à zéro des paramètres : ${p.status()}`).toBeTruthy();
  await enBase(async (c) => {
    await c.query('DELETE FROM modele_vue');
    await c.query('DELETE FROM taux_journalier');
  });
  await remettreAdminSeul6b();
}
test.beforeEach(async ({ page, request }) => {
  await remettre(request);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(HORLOGE);
});
test.afterEach(async ({ request }) => {
  await remettre(request);
});

const rubrique = (page: Page): Locator => page.getByRole('form', { name: 'Exercice fiscal' });
const periode = (page: Page) => page.getByLabel('Période', { exact: true });
const tableau = (page: Page, nom = 'Plan de charge') => page.getByRole('table', { name: nom });

async function monde(request: APIRequestContext, s: string) {
  const api = await preparer(request);
  const equipe = await equipeApi(request, `Dev ${s}`);
  const chef = await api.utilisateur(`Chef ${s}`, `chef-${s}@ex.test`, 'chef_de_projet');
  const alice = await utilisateurApi(request, `Alice ${s}`, `alice-${s}@ex.test`, equipe);
  const bob = await api.utilisateur(`Bob ${s}`, `bob-${s}@ex.test`, 'ressource', true);
  const p1 = await api.projet(`TP1-${s}`, `Projet un ${s}`, chef.id);
  const p2 = await api.projet(`TP2-${s}`, `Projet deux ${s}`, chef.id);
  const patch = await request.fetch(`/api/projets/${p2.id}`, {
    method: 'PATCH',
    data: { date_debut: '2027-04-01' },
  });
  expect(patch.ok(), await patch.text()).toBeTruthy();
  for (const [p, nom, ressource, jours] of [
    [p1, 'Analyse', alice, 2],
    [p1, 'Étude', bob.id, 1],
    [p2, 'Suite', alice, 4],
  ] as const) {
    await api.affectation(p.id, ressource);
    const act = await activiteAvec(request, p.id, `${nom} ${s}`);
    await api.assignation(act.id, ressource, jours);
  }
  await calculer(request, [p1.id, p2.id]);
}

/** Mesures de la page : défilement horizontal, barre des filtres, contrastes des textes donnés. */
async function mesurer(page: Page, nom: string, textes: string[]) {
  return page.evaluate(
    ({ nom, textes }) => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      const rvb = (couleur: string): [number, number, number, number] => {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = '#000';
        ctx.fillStyle = couleur;
        ctx.fillRect(0, 0, 1, 1);
        const d = ctx.getImageData(0, 0, 1, 1).data;
        return [d[0]!, d[1]!, d[2]!, d[3]! / 255];
      };
      const lum = ([r, g, b]: number[]) => {
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(r!) + 0.7152 * f(g!) + 0.0722 * f(b!);
      };
      const fond = (el: Element): number[] => {
        let e: Element | null = el;
        while (e) {
          const c = rvb(getComputedStyle(e).backgroundColor);
          if (c[3] > 0.99) return c;
          e = e.parentElement;
        }
        return [255, 255, 255, 1];
      };
      const contrastes = textes.map((t) => {
        const el = [...document.querySelectorAll('main *')]
          .filter((x) => x.children.length === 0 && (x.textContent ?? '').trim() === t)
          .at(0);
        if (!el) return { texte: t, ratio: null as number | null };
        const a = lum(rvb(getComputedStyle(el).color));
        const b = lum(fond(el));
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        return { texte: t, ratio: Math.round(ratio * 100) / 100 };
      });
      const barre = [...document.querySelectorAll('select, input, button, [role=radio]')]
        .filter((x) => {
          const r = x.getBoundingClientRect();
          return r.width > 0 && r.top > 60 && r.top < 320;
        })
        .map((x) => {
          const r = x.getBoundingClientRect();
          return {
            nom: x.getAttribute('aria-label') ?? (x.textContent ?? '').trim().slice(0, 24),
            top: Math.round(r.top),
            bas: Math.round(r.bottom),
            gauche: Math.round(r.left),
            droite: Math.round(r.right),
          };
        });
      return {
        nom,
        defilement: [document.documentElement.scrollWidth, window.innerWidth],
        contrastes,
        barre,
      };
    },
    { nom, textes },
  );
}

const mesures: unknown[] = [];

async function capturer(page: Page, nom: string, textes: string[]): Promise<void> {
  for (const largeur of [1440, 1024]) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await page.screenshot({ path: cheminCapture(`exercice-fiscal-${nom}-${largeur}.png`) });
    const m = await mesurer(page, `${nom}-${largeur}`, textes);
    mesures.push(m);
    expect(m.defilement[0]).toBeLessThanOrEqual(m.defilement[1]!);
  }
}

test('Captures exercice-fiscal : Paramètres, Pilotage « Exercice », Bilan à date « Exercice », clair et sombre, 1440 et 1024 px', async ({
  page,
  request,
}) => {
  await monde(request, 'cap');
  const a = await request.post('/api/arretes', {
    data: { nom: 'Bilan cap', date_arrete: '2026-11-30' },
  });
  expect(a.status(), await a.text()).toBe(201);
  await loginAsAdmin(page);
  await allerA(page, 'Paramètres');
  await rubrique(page)
    .getByLabel("Début de l'exercice", { exact: true })
    .selectOption({ label: 'avril' });
  await rubrique(page).getByRole('button', { name: 'Enregistrer', exact: true }).click();
  await expect(rubrique(page).getByRole('status')).toHaveText('Paramètres enregistrés.');

  const textesParam = ['Fin : mars', 'Exercice en cours : Exercice 2026-2027'];
  await capturer(page, 'parametres', textesParam);

  await allerA(page, 'Pilotage');
  await expect(tableau(page)).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  const avant = await mesurer(page, 'pilotage-12-mois', []);
  await periode(page).selectOption({ label: 'Exercice' });
  await expect(page).toHaveURL(/periode=exercice/);
  await expect(page.getByLabel('Exercice', { exact: true })).toBeVisible();
  await capturer(page, 'pilotage', []);
  mesures.push(avant);

  await page.getByRole('tab', { name: 'Bilan à date', exact: true }).click();
  await expect(tableau(page, 'Bilan')).toBeVisible();
  await periode(page).selectOption({ label: 'Exercice' });
  await expect(page.getByLabel('Exercice', { exact: true })).toBeVisible();
  await capturer(page, 'bilan', []);

  await page.evaluate((c) => localStorage.setItem(c, 'sombre'), CLE_MODE);
  await page.reload();
  await expect(tableau(page, 'Bilan')).toBeVisible();
  await capturer(page, 'bilan-sombre', []);
  await page.getByRole('tab', { name: 'Plan de charge', exact: true }).click();
  await expect(tableau(page)).toBeVisible();
  await capturer(page, 'pilotage-sombre', []);
  await allerA(page, 'Paramètres');
  await expect(rubrique(page)).toBeVisible();
  await capturer(page, 'parametres-sombre', textesParam);
  console.log('MESURES ' + JSON.stringify(mesures));
});

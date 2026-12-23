// Voie rapide D-385 (backlog famille B, D-371 (0)) : E2E-984. En-tête « Ressources » coupé à 1440 px (Gantt
// global de l'Accueil : cadre de 80 px pour un texte de 76,8 px). Critère D-069 : titre lisible en entier,
// aucun défilement horizontal ajouté. Marge de 8 px exigée entre le texte et son cadre (polices de poste).
import { expect, test, type Page } from '@playwright/test';
import { E2E_ADMIN } from './credentials.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';
import { avecColonneRessources } from './colonnes-completes.js';

const MARGE = 8;
test.beforeEach(remettreAdminSeul6b);
test.afterEach(remettreAdminSeul6b);

type Vue = 'projet' | 'accueil';
const REGION: Record<Vue, string> = {
  projet: 'Tableau du Gantt',
  accueil: 'Tableau du Gantt global',
};

for (const mode of ['clair', 'sombre']) {
  for (const largeur of [1440, 1024]) {
    test(`E2E-984-r1 : en-tête « Ressources » lisible en entier, ${mode}, ${largeur} px, Gantt du projet et de l'Accueil`, async ({
      page,
      request,
    }) => {
      await avecColonneRessources(page);
      const api = await preparer(request);
      const chef = await api.utilisateur('Chef EN', 'chef-en@example.test', 'chef_de_projet');
      const projet = await api.projet('P-EN', 'Projet EN', chef.id);
      await activiteAvec(request, projet.id, 'Tâche EN');
      await page.addInitScript((m) => localStorage.setItem('planersource-mode', m), mode);
      await page.setViewportSize({ width: largeur, height: 900 });
      await page.goto('/connexion');
      await page.getByLabel('Identifiant').fill(E2E_ADMIN.email);
      await page.getByLabel('Mot de passe').fill(E2E_ADMIN.motDePasse);
      await page.getByRole('button', { name: 'Se connecter' }).click();
      await expect(page).toHaveURL(/\/$/);
      for (const v of ['accueil', 'projet'] as Vue[]) {
        await page.goto(
          v === 'accueil' ? '/?zoom=jour' : `/projets/${projet.id}?onglet=gantt&zoom=jour`,
        );
        await page.locator('svg[data-zoom]').waitFor();
        await verifier(page, v);
      }
    });
  }
}

async function verifier(page: Page, v: Vue) {
  const th = page
    .getByRole('region', { name: REGION[v], exact: true })
    .locator('th[data-colonne="ressources"]');
  await expect(th).toBeVisible();
  const m = await th.evaluate((e) => {
    const cadre = e.querySelector('[data-cadre]')!;
    const r = document.createRange();
    r.selectNodeContents(cadre);
    return {
      texte: r.getBoundingClientRect().width,
      cadre: cadre.clientWidth,
      debord: cadre.scrollWidth - cadre.clientWidth,
      page: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  expect(m.debord, `${v} : débordement du cadre`).toBeLessThanOrEqual(0);
  expect(m.cadre - m.texte, `${v} : marge texte/cadre`).toBeGreaterThanOrEqual(MARGE);
  expect(m.page, `${v} : défilement horizontal de la page`).toBeLessThanOrEqual(0);
}

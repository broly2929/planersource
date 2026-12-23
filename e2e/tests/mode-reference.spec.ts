// Lot param-3 (D-382 ; SPEC §8 « Paramètres » point 7, « Mode clair : rendu actuel inchangé, à l'octet près des
// couleurs calculées ») : SMB-5. La référence (mode-reference-clair.json) est relevée AVANT la migration des classes,
// sans couleurs choisies et avec le thème « Vert » ; elle est comparée ensuite : identique exigé en mode clair.
// Révision SMB-5-r3 (D-271, D-415) : clé de la liste « Regroupement » renommée (option « Par équipe »), valeurs inchangées.
// Révision SMB-5-r6 (D-271, D-437) : le relevé écarte le bouton « Changer de projet » du titre de la fiche (`mode-releve.ts`).
// Révision SMB-5-r4 (D-271, D-415) : clé tronquée à 30 caractères comme le relevé (`Par ressourcePar projetPar équ`).
// Révision SMB-5-r5 (D-271, D-416) : clé de la liste « Période » renommée (option « Exercice », `12 mois24 mois36 moisExerciceP`), valeurs inchangées.
// Régénération de la référence : MAJ_REFERENCE_CLAIR=1 (jamais après la migration sans décision du porteur).
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { E2E_ADMIN } from './credentials.js';
import { loginAsAdmin, ouvrirPreferences } from './helpers.js';
import { releverEcran, type Releve } from './mode-releve.js';
import { J06 } from './lot3c-helpers.js';
import { activiteAvec, calculer, monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul6b } from './lot6b-helpers.js';
import { deplierTout } from './retouches-rex6-helpers.js';
import { avecColonneRessources } from './colonnes-completes.js';

const FICHIER = fileURLToPath(new URL('./mode-reference-clair.json', import.meta.url));
const VERT = {
  barre_laterale: '#14532D',
  barre_active: '#166534',
  bandeau_titre: '#14532D',
  accent: '#15803D',
  barres_gantt: '#166534',
  lignes_groupe: '#F0FDF4',
};

async function patcherCouleurs(request: APIRequestContext, couleurs: unknown): Promise<void> {
  const r = await request.post('/api/auth/login', {
    data: { email: E2E_ADMIN.email, mot_de_passe: E2E_ADMIN.motDePasse },
  });
  expect(r.ok()).toBeTruthy();
  const p = await request.patch('/api/parametres', { data: { couleurs } });
  expect(p.ok(), `PATCH couleurs : ${p.status()}`).toBeTruthy();
}

async function attendre(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(300);
}

/** Les six écrans, relevés dans la configuration courante. */
async function releverTout(page: Page, projetId: number): Promise<Releve> {
  const tout: Releve = {};
  const ajouter = async (nom: string): Promise<void> => {
    await attendre(page);
    // Menu déroulé (D-500) : la référence a « Changer mon mot de passe » dans la barre latérale.
    if (nom !== 'Connexion') await ouvrirPreferences(page);
    for (const [cle, v] of Object.entries(await releverEcran(page))) tout[`${nom} :: ${cle}`] = v;
  };
  await loginAsAdmin(page);
  // D-502 : la référence date des anciens défauts (semaine, Ressources, Accueil déplié, Gantt sans initiales).
  await page.goto('/?zoom=semaine');
  await deplierTout(page);
  await ajouter('Accueil');
  await page.goto(`/projets/${projetId}?onglet=gantt&zoom=semaine&initiales=0`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await deplierTout(page); // D-504
  await ajouter('Gantt');
  await page.goto('/pilotage');
  await expect(page.getByRole('heading', { level: 1, name: 'Pilotage' })).toBeVisible();
  await ajouter('Pilotage');
  await page.goto('/imputations');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await ajouter('Imputations');
  await page.goto('/parametres');
  await expect(page.getByRole('heading', { level: 1, name: 'Paramètres' })).toBeVisible();
  await ajouter('Parametres');
  // Connexion : session fermée.
  await page.context().clearCookies();
  await page.goto('/');
  await expect(page.getByLabel('Identifiant')).toBeVisible();
  await ajouter('Connexion');
  return tout;
}

test.beforeEach(async ({ page, request }) => {
  await remettreAdminSeul6b();
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(J06);
  await patcherCouleurs(request, null).catch(() => undefined);
});
test.afterEach(async ({ request }) => {
  await patcherCouleurs(request, null).catch(() => undefined);
  await remettreAdminSeul6b();
});

test('SMB-5-r10 : mode clair : couleurs calculées de six écrans identiques à la référence (sans couleurs, puis thème « Vert »)', async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  await avecColonneRessources(page);
  const m = await monde3b(request, 'Ref', ['Alice', 'Bob']);
  const p = m.projet.id;
  const a = await activiteAvec(request, p, 'Tâche A');
  await m.api.assignation(a.id, m.gens.Alice!.id, 2);
  const lot = await activiteAvec(request, p, 'Lot');
  const enfant = await activiteAvec(request, p, 'Tâche enfant', { parent_id: lot.id });
  await m.api.assignation(enfant.id, m.gens.Bob!.id, 2);
  await calculer(request, [p]);

  const releve: Record<string, Releve> = {};
  releve['sans-couleurs'] = await releverTout(page, p);
  await patcherCouleurs(request, VERT);
  releve['vert'] = await releverTout(page, p);

  if (process.env.MAJ_REFERENCE_CLAIR === '1') {
    writeFileSync(FICHIER, `${JSON.stringify(releve, null, 1)}\n`);
    return;
  }
  const reference = JSON.parse(readFileSync(FICHIER, 'utf8')) as Record<string, Releve>;
  for (const config of ['sans-couleurs', 'vert']) {
    const ref = reference[config]!;
    expect(Object.keys(ref).length, `${config} : référence non vide`).toBeGreaterThan(300);
    const ecarts: string[] = [];
    for (const [cle, valeurs] of Object.entries(ref)) {
      const actuel = releve[config]![cle];
      if (!actuel) {
        ecarts.push(`${cle} : absent`);
        continue;
      }
      for (const [prop, v] of Object.entries(valeurs)) {
        if (actuel[prop] !== v) ecarts.push(`${cle} ${prop} : ${v} → ${actuel[prop]}`);
      }
    }
    expect(
      ecarts.slice(0, Number(process.env.NB_ECARTS ?? 20)),
      `${config} : écarts à la référence (${ecarts.length})`,
    ).toEqual([]);
  }
});

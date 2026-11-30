// Captures du lot couverture-ecrans (D-308) : E2E-793. Repère d'un jalon ; plusieurs repères sur une même barre.
// Fichiers `e2e/captures/dep-projets-3-{jalon,reperes-multiples}-{1440,1024}.png` (noms prévus par docs/ui.md,
// « Repères de dépendance entre projets », point 8). Le nombre, le sens et le pas des repères sont vérifiés par
// attribut et par position (docs/ui.md, D-306 : `PAS_REPERE` 12) ; l'image elle-même est relue visuellement.
import { expect, test, type Locator, type Page } from '@playwright/test';
import { loginAsAdmin } from './helpers.js';
import { preparer } from './lot1-helpers.js';
import { activiteAvec, calculer, lier } from './lot3b-helpers.js';
import { J06, remettreAdminSeul } from './lot3c-helpers.js';
import { cheminCapture } from './captures.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime(J06);
});
test.afterEach(remettreAdminSeul);

const PAS_REPERE = 12;
const LARGEURS = [1440, 1024] as const;

async function boite(l: Locator) {
  const b = await l.boundingBox();
  expect(b).not.toBeNull();
  return b!;
}
async function ouvrirGantt(page: Page, projetId: number) {
  await page.goto(`/projets/${projetId}?onglet=gantt&zoom=jour`);
  await page.locator('svg[data-zoom]').waitFor();
}

test('E2E-793 : captures : repère d’un jalon ; plusieurs repères sur une même barre (pas de 12 px, « avant » vers la gauche)', async ({
  page,
  request,
}) => {
  const api = await preparer(request);
  const admin = ((await (await request.get('/api/auth/me')).json()) as { id: number }).id;
  const alice = await api.utilisateur('Alice 793', 'alice-793@example.test', 'ressource', true);
  const p1 = await api.projet('PCC-1', 'Amont un', admin);
  const p2 = await api.projet('PCC-2', 'Amont deux', admin);
  const q = await api.projet('PCC-Q', 'Projet central', admin);
  const r = await api.projet('PCC-R', 'Aval', admin);
  for (const p of [p1, p2, q, r]) await api.affectation(p.id, alice.id);
  const a1 = await activiteAvec(request, p1.id, 'Amont 1');
  const a2 = await activiteAvec(request, p2.id, 'Amont 2');
  const b = await activiteAvec(request, q.id, 'Barre centrale');
  const jalon = await api.jalon(q.id, 'Jalon central');
  const c = await activiteAvec(request, r.id, 'Aval 1');
  for (const [a, charge] of [
    [a1, 3],
    [a2, 2],
    [b, 4],
    [c, 2],
  ] as const) {
    await api.assignation(a.id, alice.id, charge);
  }
  const liens = [
    await lier(request, q.id, a1.id, b.id, 'FD'),
    await lier(request, q.id, a2.id, b.id, 'FD'),
    await lier(request, r.id, b.id, c.id, 'FD'),
    await lier(request, q.id, a1.id, jalon.id, 'FD'),
  ];
  await calculer(request, [p1.id, p2.id, q.id, r.id]);
  await loginAsAdmin(page);
  await ouvrirGantt(page, q.id);

  // Jalon : un repère « Après » sur le jalon seul
  const surJalon = page.locator(`[data-repere-element="${jalon.id}"]`);
  await expect(surJalon).toHaveCount(1);
  await expect(surJalon).toHaveAttribute('data-sens', 'apres');
  await expect(surJalon).toHaveAttribute('data-repere-lien', String(liens[3]!.id));

  // Même barre : deux « Après » (rang 0 et 1, vers la droite), un « Avant » (rang 0, vers la gauche)
  const surBarre = page.locator(`[data-repere-element="${b.id}"]`);
  await expect(surBarre).toHaveCount(3);
  const apres0 = page.locator(`[data-repere-lien="${liens[0]!.id}"]`);
  const apres1 = page.locator(`[data-repere-lien="${liens[1]!.id}"]`);
  const avant = page.locator(`[data-repere-lien="${liens[2]!.id}"]`);
  await expect(apres0).toHaveAttribute('data-sens', 'apres');
  await expect(apres1).toHaveAttribute('data-sens', 'apres');
  await expect(avant).toHaveAttribute('data-sens', 'avant');
  const [b0, b1, bv] = [await boite(apres0), await boite(apres1), await boite(avant)];
  expect(Math.abs(b1.x - b0.x - PAS_REPERE)).toBeLessThanOrEqual(1);
  expect(bv.x).toBeGreaterThan(b0.x + b0.width);

  for (const largeur of LARGEURS) {
    await page.setViewportSize({ width: largeur, height: 900 });
    await ouvrirGantt(page, q.id);
    await expect(surBarre).toHaveCount(3);
    await page.screenshot({
      path: cheminCapture(`dep-projets-3-reperes-multiples-${largeur}.png`),
    });
    await surJalon.scrollIntoViewIfNeeded();
    await page.screenshot({ path: cheminCapture(`dep-projets-3-jalon-${largeur}.png`) });
  }
});

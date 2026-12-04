// Abandon du chargement au nettoyage de l'effet (D-331, SPEC.md §6 Gantt ; D-209, D-311, D-314). `useListe` lançait
// des GET dont seul le dernier s'applique (D-311) ; le nettoyage de l'effet abandonne maintenant le chargement en
// cours. Les e2e tournent sur le build du front, sans double montage de `StrictMode` (D-333) : E2E-885-r2 provoque
// le nettoyage en quittant l'écran pendant le chargement.
import { expect, test, type Request } from '@playwright/test';
import { connecterAvec } from './lot1-helpers.js';
import { activiteAvec, calculer, monde3b } from './lot3b-helpers.js';
import { remettreAdminSeul } from './lot3c-helpers.js';

test.beforeEach(async ({ page }) => {
  await remettreAdminSeul();
  await page.clock.setFixedTime('2027-01-06T10:00:00');
  await page.setViewportSize({ width: 1600, height: 900 });
});
test.afterEach(remettreAdminSeul);

test('E2E-885-r2 : quitter l’écran du projet pendant le chargement du Gantt : la requête …/gantt est abandonnée (requestfailed, ERR_ABORTED), jamais répondue', async ({
  page,
  request,
}) => {
  const m = await monde3b(request, 'E2E885', ['Alice']);
  const a = await activiteAvec(request, m.projet.id, 'Tâche A', {
    mode: 'START',
    debut_valide: '2027-01-11',
  });
  await m.api.assignation(a.id, m.gens.Alice!.id, 5);
  await calculer(request, [m.projet.id]);

  const cible = `/api/projets/${m.projet.id}/gantt`;
  const estGantt = (r: Request) => r.method() === 'GET' && new URL(r.url()).pathname === cible;
  // seuls comptent les GET lancés depuis la page du projet (ceux de l'Accueil, avant la navigation, sont écartés)
  const lances: Request[] = [];
  const finis: Request[] = [];
  const echoues: { requete: Request; erreur: string }[] = [];
  const duProjet = (r: Request) =>
    estGantt(r) && r.frame().url().includes(`/projets/${m.projet.id}`);
  page.on('request', (r) => duProjet(r) && lances.push(r));
  page.on('requestfinished', (r) => lances.includes(r) && finis.push(r));
  page.on('requestfailed', (r) => {
    if (lances.includes(r)) echoues.push({ requete: r, erreur: r.failure()?.errorText ?? '' });
  });

  await connecterAvec(page, m.emailChef);
  // le GET du Gantt est retenu : l'écran reste en « Chargement du Gantt… » jusqu'à ce qu'on le quitte
  let libere = (): void => undefined;
  const retenue = new Promise<void>((ok) => (libere = ok));
  await page.route(`**${cible}`, async (route) => {
    await retenue;
    await route.continue().catch(() => undefined);
  });
  await page.goto(`/projets/${m.projet.id}?onglet=gantt&zoom=jour`);
  await expect(page.getByText('Chargement du Gantt…')).toBeVisible();
  await expect
    .poll(() => lances.length, { message: 'GET …/gantt lancés' })
    .toBeGreaterThanOrEqual(1);

  // quitter l'écran : le nettoyage de l'effet abandonne le chargement en cours
  await page.getByRole('link', { name: 'Accueil', exact: true }).click();
  await expect(page).toHaveURL('/');
  await expect
    .poll(() => echoues.map((e) => e.erreur), { message: `lancés : ${lances.length}` })
    .not.toEqual([]);
  libere();

  for (const e of echoues) expect(e.erreur, 'échec d’un GET …/gantt').toContain('ERR_ABORTED');
  expect(finis, 'GET …/gantt répondus').toHaveLength(0);
});

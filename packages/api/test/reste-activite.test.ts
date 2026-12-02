// Reste à faire par assignation (D-324) : RST-1 à RST-13. Valeurs recopiées de SPEC §6 « Reste à faire par
// assignation (reste-activite, D-324) » point 9 (RST-1 à RST-10) ; RST-11 à RST-13 : points 2, 3, 4 et 6. Tout
// refus : empreinte de la base relue, inchangée (historique compris).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { MIGRATIONS_DIR } from '../src/db/migrate.js';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel, corps, creerActeur, type Acteur } from './lot1-helpers.js';
import { creerActivite, creerAssignation, creerJalon, creerMonde, url } from './lot1-t2-helpers.js';
import { calculer, empreinte } from './lot2a-helpers.js';
import { activiteMan, journee, JANV, poser } from './lot2e-helpers.js';
import {
  chargesAssignation,
  ecrireFeuille,
  historiqueAssignation,
  imputer,
  j,
  S1,
} from './lot4a-helpers.js';
import { chefLecteur } from './lot6c-helpers.js';
import { JOUR, LEADER } from './droits-helpers.js';

const finir = (id: number) => `/api/activites/${id}/finir`;

/** Pose (charge, réel, reste) d'une assignation par SQL, comme les tests de D-323 posent le réel. */
async function poserEtat(
  ctx: TestCtx,
  id: number,
  charge: number,
  reel: number,
  reste: number,
): Promise<void> {
  await ctx.pool.query(
    'UPDATE assignation SET charge_assignee = $2, charge_reelle = $3, reste_a_faire = $4 WHERE id = $1',
    [id, charge, reel, reste],
  );
}

/** Refus : code et corps attendus, empreinte de la base inchangée. */
async function refusSansEffet(
  ctx: TestCtx,
  envoi: () => Promise<{ statusCode: number; body: string; json: () => unknown }>,
  code: number,
  attendu?: Record<string, unknown>,
): Promise<void> {
  const avant = await empreinte(ctx);
  const res = await envoi();
  expect(res.statusCode, res.body).toBe(code);
  if (attendu) expect(res.json()).toMatchObject(attendu);
  expect(await empreinte(ctx)).toEqual(avant);
}

/** Monde : projet P (chef C), feuille F, Alice assignée (charge 5, réel 2, reste 3). */
async function depart(ctx: TestCtx) {
  const m = await creerMonde(ctx);
  const f = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'F' });
  const a = await creerAssignation(ctx, m.admin, f.id, m.alice.id, { charge_assignee: 5 });
  await poserEtat(ctx, a.id, 5, 2, 3);
  return { m, f, a };
}

describe('Reste à faire : saisie par PATCH /api/assignations/:id (D-324, point 3)', () => {
  const ctx = useTestApp(() => JOUR);

  it('RST-1 : le chef met le reste à 1 → charge 3, réel 2, reste 1 ; historique avec le chef pour auteur', async () => {
    const { m, a } = await depart(ctx);
    const res = await appel(ctx, m.chef).patch(url.assignation(a.id), { reste_a_faire: 1 });
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res)).toMatchObject({ charge_assignee: 3, charge_reelle: 2, reste_a_faire: 1 });
    expect(await chargesAssignation(ctx, a.id)).toEqual({
      charge_assignee: 3,
      charge_reelle: 2,
      reste_a_faire: 1,
    });
    const h = (await historiqueAssignation(ctx, a.id)).filter((e) => e.operation !== 'creation');
    const champs = h.map((e) => e.champ).sort();
    expect(champs).toEqual(['charge_assignee', 'reste_a_faire']);
    for (const e of h) expect(e.utilisateur_id).toBe(m.chef.id);
  });

  it('RST-2 : charge passée à 6 → reste 4', async () => {
    const { m, a } = await depart(ctx);
    const res = await appel(ctx, m.chef).patch(url.assignation(a.id), { charge_assignee: 6 });
    expect(res.statusCode, res.body).toBe(200);
    expect(await chargesAssignation(ctx, a.id)).toEqual({
      charge_assignee: 6,
      charge_reelle: 2,
      reste_a_faire: 4,
    });
  });

  it('RST-3 : charge passée à 1 (réel 2) → 422 charge_inferieure_au_reel, base inchangée', async () => {
    const { m, a } = await depart(ctx);
    await refusSansEffet(
      ctx,
      () => appel(ctx, m.chef).patch(url.assignation(a.id), { charge_assignee: 1 }),
      422,
      { code: 'charge_inferieure_au_reel' },
    );
  });

  it('RST-4 : sans droit d’écriture → 403 (chef hors portée) ou 404 (rôle ressource), base inchangée ; leader métier → 200', async () => {
    const { m, f, a } = await depart(ctx);
    const lecteur = await chefLecteur(ctx, m);
    const sienne = await creerAssignation(ctx, m.admin, f.id, lecteur.id, { charge_assignee: 2 });
    await refusSansEffet(
      ctx,
      () => appel(ctx, lecteur).patch(url.assignation(sienne.id), { reste_a_faire: 1 }),
      403,
    );
    await refusSansEffet(
      ctx,
      () => appel(ctx, m.alice).patch(url.assignation(a.id), { reste_a_faire: 1 }),
      404,
    );
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    const res = await appel(ctx, leader).patch(url.assignation(a.id), { reste_a_faire: 1 });
    expect(res.statusCode, res.body).toBe(200);
    expect(await chargesAssignation(ctx, a.id)).toEqual({
      charge_assignee: 3,
      charge_reelle: 2,
      reste_a_faire: 1,
    });
  });

  it('RST-10 : assignation « charge depuis le taux » → 422 reste_calcule, base inchangée ; de même en la cochant dans le même corps', async () => {
    const m = await creerMonde(ctx);
    const r = await creerActivite(ctx, m.admin, m.projet.id, {
      nom: 'R',
      mode: 'REGUL',
      debut_valide: '2027-01-04',
      fin_valide: '2027-01-15',
    });
    const taux = await creerAssignation(ctx, m.admin, r.id, m.alice.id, {
      charge_assignee: 0,
      charge_depuis_taux: true,
    });
    const simple = await creerAssignation(ctx, m.admin, r.id, m.bob.id, { charge_assignee: 2 });
    await refusSansEffet(
      ctx,
      () => appel(ctx, m.chef).patch(url.assignation(taux.id), { reste_a_faire: 1 }),
      422,
      { code: 'reste_calcule' },
    );
    await refusSansEffet(
      ctx,
      () =>
        appel(ctx, m.chef).patch(url.assignation(simple.id), {
          charge_depuis_taux: true,
          reste_a_faire: 1,
        }),
      422,
      { code: 'reste_calcule' },
    );
  });

  it('RST-11 : feuille MAN → 422 reste_calcule ; charge et reste dans le même corps → 400 ; base inchangée', async () => {
    const m = await creerMonde(ctx);
    const man = await activiteMan(ctx, m.admin, m.projet.id, m.alice.id, 2);
    await refusSansEffet(
      ctx,
      () => appel(ctx, m.chef).patch(url.assignation(man.assignation.id), { reste_a_faire: 1 }),
      422,
      { code: 'reste_calcule' },
    );
    const f = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'F' });
    const b = await creerAssignation(ctx, m.admin, f.id, m.bob.id, { charge_assignee: 5 });
    await refusSansEffet(
      ctx,
      () =>
        appel(ctx, m.chef).patch(url.assignation(b.id), { charge_assignee: 3, reste_a_faire: 1 }),
      400,
    );
  });
});

describe('Reste à faire : feuille de temps (D-324, point 4)', () => {
  const ctx = useTestApp(() => JOUR);

  it('RST-5 : la ressource envoie un reste dans le corps de sa feuille → 400, base inchangée', async () => {
    const { m, a } = await depart(ctx);
    await refusSansEffet(
      ctx,
      () =>
        ecrireFeuille(ctx, m.alice, S1, {
          lignes: [{ assignation_id: a.id, imputations: [{ jour: j(4), charge: 1 }], reste: 1 }],
        }),
      400,
    );
  });

  it('RST-6 : imputation de 1 sur (5, 2, 3) → réel 3, reste 2, charge 5 ; puis imputation de 4 → réel 7, reste 0, charge 7', async () => {
    const m = await creerMonde(ctx);
    const f = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'F' });
    const a = await creerAssignation(ctx, m.admin, f.id, m.alice.id, { charge_assignee: 5 });
    const deux = [
      { jour: j(4), charge: 1 },
      { jour: j(5), charge: 1 },
    ];
    await imputer(ctx, m.alice, S1, [{ assignation_id: a.id, imputations: deux }]);
    expect(await chargesAssignation(ctx, a.id)).toEqual({
      charge_assignee: 5,
      charge_reelle: 2,
      reste_a_faire: 3,
    });
    const trois = [...deux, { jour: j(6), charge: 1 }];
    await imputer(ctx, m.alice, S1, [{ assignation_id: a.id, imputations: trois }]);
    expect(await chargesAssignation(ctx, a.id)).toEqual({
      charge_assignee: 5,
      charge_reelle: 3,
      reste_a_faire: 2,
    });
    await imputer(ctx, m.alice, S1, [
      { assignation_id: a.id, imputations: [...trois, { jour: j(7), charge: 4 }] },
    ]);
    expect(await chargesAssignation(ctx, a.id)).toEqual({
      charge_assignee: 7,
      charge_reelle: 7,
      reste_a_faire: 0,
    });
  });

  it('RST-13 : imputation diminuée de 1 → reste augmenté de 1, charge inchangée (réel + reste)', async () => {
    const m = await creerMonde(ctx);
    const f = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'F' });
    const a = await creerAssignation(ctx, m.admin, f.id, m.alice.id, { charge_assignee: 5 });
    await imputer(ctx, m.alice, S1, [
      {
        assignation_id: a.id,
        imputations: [
          { jour: j(4), charge: 1 },
          { jour: j(5), charge: 1 },
        ],
      },
    ]);
    expect(await chargesAssignation(ctx, a.id)).toEqual({
      charge_assignee: 5,
      charge_reelle: 2,
      reste_a_faire: 3,
    });
    await imputer(ctx, m.alice, S1, [
      { assignation_id: a.id, imputations: [{ jour: j(4), charge: 1 }] },
    ]);
    expect(await chargesAssignation(ctx, a.id)).toEqual({
      charge_assignee: 5,
      charge_reelle: 1,
      reste_a_faire: 4,
    });
  });
});

describe('Reste à faire : « Activité finie » (D-324, point 6)', () => {
  const ctx = useTestApp(() => JOUR);

  it('RST-7 : deux assignations (2, 3) et (1, 1) → restes 0, charges 2 et 1, activité close ; rouverte → restes 0', async () => {
    const { m, f, a } = await depart(ctx);
    const b = await creerAssignation(ctx, m.admin, f.id, m.bob.id, { charge_assignee: 2 });
    await poserEtat(ctx, b.id, 2, 1, 1);
    const res = await appel(ctx, m.chef).post(finir(f.id));
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res)).toMatchObject({ id: f.id, close: true, reste_a_faire: 0 });
    expect(await chargesAssignation(ctx, a.id)).toEqual({
      charge_assignee: 2,
      charge_reelle: 2,
      reste_a_faire: 0,
    });
    expect(await chargesAssignation(ctx, b.id)).toEqual({
      charge_assignee: 1,
      charge_reelle: 1,
      reste_a_faire: 0,
    });
    const { rows } = await ctx.pool.query<{ close: boolean }>(
      'SELECT close FROM activite WHERE id = $1',
      [f.id],
    );
    expect(rows[0]!.close).toBe(true);
    const rouverte = await appel(ctx, m.chef).patch(url.activite(f.id), { close: false });
    expect(rouverte.statusCode, rouverte.body).toBe(200);
    expect((await chargesAssignation(ctx, a.id)).reste_a_faire).toBe(0);
    expect((await chargesAssignation(ctx, b.id)).reste_a_faire).toBe(0);
  });

  it('RST-12 : refus, base inchangée : jalon 404, lecture seule 403, corps 400, parente, close, parent clos', async () => {
    const { m, f } = await depart(ctx);
    const jalon = await creerJalon(ctx, m.admin, m.projet.id);
    await refusSansEffet(ctx, () => appel(ctx, m.chef).post(finir(jalon.id)), 404);
    const lecteur: Acteur = await chefLecteur(ctx, m);
    await refusSansEffet(ctx, () => appel(ctx, lecteur).post(finir(f.id)), 403);
    await refusSansEffet(ctx, () => appel(ctx, m.chef).post(finir(f.id), { x: 1 }), 400);
    const parente = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'P' });
    await creerActivite(ctx, m.admin, m.projet.id, { nom: 'E', parent_id: parente.id });
    await refusSansEffet(ctx, () => appel(ctx, m.chef).post(finir(parente.id)), 422, {
      code: 'activite_parente',
    });
    const close = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'C' });
    await appel(ctx, m.chef).patch(url.activite(close.id), { close: true });
    await refusSansEffet(ctx, () => appel(ctx, m.chef).post(finir(close.id)), 422, {
      code: 'activite_close',
    });
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.projet.id]);
    await refusSansEffet(ctx, () => appel(ctx, m.chef).post(finir(f.id)), 422, {
      code: 'parent_clos',
    });
  });
});

describe('Reste à faire : calcul MAN et migration 027 (D-324, points 5 et 7)', () => {
  const ctx = useTestApp(() => JOUR);

  it('RST-8 : MAN, saisies de 2 j à partir de D0, réel 1 → après calcul, reste 2, charge 3', async () => {
    const m = await creerMonde(ctx);
    const man = await activiteMan(ctx, m.admin, m.projet.id, m.alice.id, 4);
    await poserEtat(ctx, man.assignation.id, 4, 1, 3);
    await poser(ctx, m.admin, man.activite.id, JANV, [
      ...journee(man.assignation.id, '2027-01-05'),
      ...journee(man.assignation.id, '2027-01-06'),
    ]);
    const res = await calculer(ctx, m.admin, { d0: '2027-01-04' });
    expect(res.statusCode, res.body).toBe(200);
    expect(await chargesAssignation(ctx, man.assignation.id)).toEqual({
      charge_assignee: 3,
      charge_reelle: 1,
      reste_a_faire: 2,
    });
  });

  it('RST-9 : migration 027 sur une ligne incohérente (charge 4, réel 1, reste 2) → charge 3 ; ligne cohérente inchangée', async () => {
    const { m, f, a } = await depart(ctx);
    const b = await creerAssignation(ctx, m.admin, f.id, m.bob.id, { charge_assignee: 2 });
    await poserEtat(ctx, a.id, 4, 1, 2);
    await poserEtat(ctx, b.id, 2, 0.5, 1.5);
    const sql = readFileSync(join(MIGRATIONS_DIR, '027_reste_activite.sql'), 'utf8');
    await ctx.pool.query(sql);
    expect(await chargesAssignation(ctx, a.id)).toEqual({
      charge_assignee: 3,
      charge_reelle: 1,
      reste_a_faire: 2,
    });
    expect(await chargesAssignation(ctx, b.id)).toEqual({
      charge_assignee: 2,
      charge_reelle: 0.5,
      reste_a_faire: 1.5,
    });
  });
});

describe('Reste à faire : bornes et corps (SEC-50, SEC-51)', () => {
  const ctx = useTestApp(() => JOUR);

  it('RST-14 : charge au-delà de numeric(8, 2) → 400, base inchangée ; débordement du reste avant les 422', async () => {
    const { m, f, a } = await depart(ctx);
    await refusSansEffet(
      ctx,
      () => appel(ctx, m.chef).patch(url.assignation(a.id), { charge_assignee: 1000000 }),
      400,
    );
    await refusSansEffet(
      ctx,
      () =>
        appel(ctx, m.chef).post(url.assignationsActivite(f.id), {
          ressource_id: m.bob.id,
          charge_assignee: 1000000,
        }),
      400,
    );
    const man = await activiteMan(ctx, m.admin, m.projet.id, m.bob.id, 2);
    await poserEtat(ctx, man.assignation.id, 2, 1, 1);
    await refusSansEffet(
      ctx,
      () =>
        appel(ctx, m.chef).patch(url.assignation(man.assignation.id), {
          reste_a_faire: 999999.99,
        }),
      400,
    );
  });

  it('RST-15 : « Activité finie » sans corps → 400, base inchangée ; avec {} → 200', async () => {
    const { m, f } = await depart(ctx);
    await refusSansEffet(
      ctx,
      () =>
        ctx.app.inject({
          method: 'POST',
          url: finir(f.id),
          headers: { cookie: m.chef.cookie },
        }),
      400,
    );
    const res = await appel(ctx, m.chef).post(finir(f.id), {});
    expect(res.statusCode, res.body).toBe(200);
  });
});

describe('Reste à faire : historique de la feuille et de « Activité finie » (RST-16)', () => {
  const ctx = useTestApp(() => JOUR);

  it('RST-16 : charge recalée par une imputation historisée (auteur la ressource) ; « Activité finie » historisée (auteur le chef)', async () => {
    const m = await creerMonde(ctx);
    const f = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'F' });
    const a = await creerAssignation(ctx, m.admin, f.id, m.alice.id, { charge_assignee: 5 });
    const trois = [
      { jour: j(4), charge: 1 },
      { jour: j(5), charge: 1 },
      { jour: j(6), charge: 1 },
    ];
    await imputer(ctx, m.alice, S1, [{ assignation_id: a.id, imputations: trois }]);
    const avant = (await historiqueAssignation(ctx, a.id)).length;
    await imputer(ctx, m.alice, S1, [
      { assignation_id: a.id, imputations: [...trois, { jour: j(7), charge: 4 }] },
    ]);
    const nouvelles = (await historiqueAssignation(ctx, a.id)).slice(avant);
    expect(nouvelles).toContainEqual({
      operation: 'modification',
      champ: 'charge_assignee',
      utilisateur_id: m.alice.id,
      ancienne_valeur: 5,
      nouvelle_valeur: 7,
    });

    const g = await creerActivite(ctx, m.admin, m.projet.id, { nom: 'G' });
    const b = await creerAssignation(ctx, m.admin, g.id, m.bob.id, { charge_assignee: 3 });
    await poserEtat(ctx, b.id, 3, 1, 2);
    const res = await appel(ctx, m.chef).post(finir(g.id), {});
    expect(res.statusCode, res.body).toBe(200);
    const hb = (await historiqueAssignation(ctx, b.id)).filter(
      (e) => e.operation === 'modification',
    );
    expect(
      hb.map((e) => [e.champ, e.ancienne_valeur, e.nouvelle_valeur, e.utilisateur_id]),
    ).toEqual(
      expect.arrayContaining([
        ['charge_assignee', 3, 1, m.chef.id],
        ['reste_a_faire', 2, 0, m.chef.id],
      ]),
    );
    const { rows } = await ctx.pool.query<{ utilisateur_id: number }>(
      `SELECT utilisateur_id FROM historique
        WHERE entite = 'activite' AND entite_id = $1 AND champ = 'close'`,
      [g.id],
    );
    expect(rows.map((r) => r.utilisateur_id)).toEqual([m.chef.id]);
  });
});

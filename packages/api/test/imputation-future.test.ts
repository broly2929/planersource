import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import { appel, creerActeur, creerProjet, affecter } from './lot1-helpers.js';
import { creerActivite, creerAssignation } from './lot1-t2-helpers.js';
import { calculer, datesActivite, empreinte, travail } from './lot2a-helpers.js';
import { poserTaux } from './couts-helpers.js';
import { action, idFeuille, imputer, S1, type LigneEnvoyee } from './lot4a-helpers.js';
import { planLu } from './lecture-service.js';

/**
 * Imputer à l'avance (D-292, SPEC §7 4a points 6, 7 et 10 (a), D-181, §4 points 4 et 12, §5.1) : IFU-1 à IFU-8.
 * Date du jour du serveur : jeudi 07/01/2027 sauf mention (variable `aujourdhui`, remise à chaque test).
 * Valeurs recopiées de D-292 et de la SPEC.
 */
const JEUDI = '2027-01-07';
let aujourdhui = JEUDI;

const TROP_LOIN = { erreur: 'Jour trop lointain', code: 'jour_trop_lointain' };
const FUTURE = { erreur: 'Imputation future', code: 'imputation_future' };

interface Monde {
  admin: Acteur;
  chef: Acteur;
  alice: Acteur;
  projet: { id: number };
  activite: { id: number };
  assignation: { id: number; reste_a_faire: number };
}

/** Projet de chef ; activité ASAP d'Alice, charge 5 j, reste 5 j. */
async function monde(ctx: TestCtx): Promise<Monde> {
  aujourdhui = JEUDI;
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const projet = await creerProjet(ctx, admin, { chef_id: chef.id });
  await affecter(ctx, projet.id, alice.id);
  const activite = await creerActivite(ctx, admin, projet.id, { nom: 'A' });
  const assignation = await creerAssignation(ctx, admin, activite.id, alice.id, {
    charge_assignee: 5,
  });
  await ctx.pool.query('UPDATE assignation SET reste_a_faire = charge_assignee');
  return { admin, chef, alice, projet, activite, assignation } as unknown as Monde;
}

const ligne = (id: number, jour: string, charge: number, reste?: number): LigneEnvoyee => ({
  assignation_id: id,
  imputations: [{ jour, charge }],
  ...(reste === undefined ? {} : { reste }),
});

const put = (ctx: TestCtx, qui: Acteur, semaine: string, lignes: LigneEnvoyee[], pour?: number) =>
  ctx.app.inject({
    method: 'PUT',
    url: `/api/feuilles?semaine=${semaine}${pour === undefined ? '' : `&ressource_id=${pour}`}`,
    payload: { lignes },
    headers: { cookie: qui.cookie },
  });

async function refus(
  ctx: TestCtx,
  reponse: () => Promise<{ statusCode: number; body: string; json: () => unknown }>,
  attendu: { erreur: string; code: string },
) {
  const avant = await empreinte(ctx);
  const res = await reponse();
  expect(res.statusCode, res.body).toBe(422);
  expect(res.json()).toEqual(attendu);
  expect(await empreinte(ctx), 'base inchangée').toEqual(avant);
}

const resteDe = async (ctx: TestCtx, id: number): Promise<number> =>
  Number(
    (await ctx.pool.query('SELECT reste_a_faire FROM assignation WHERE id = $1', [id])).rows[0]
      .reste_a_faire,
  );
const imputations = async (ctx: TestCtx, id: number): Promise<[string, number][]> =>
  (
    await ctx.pool.query(
      'SELECT jour::text AS jour, charge FROM imputation WHERE assignation_id = $1 ORDER BY jour',
      [id],
    )
  ).rows.map((r) => [r.jour, Number(r.charge)]);

describe('imputation à l’avance (D-292)', () => {
  const ctx = useTestApp(() => aujourdhui);

  it('IFU-1 : 1 j le vendredi 08/01/2027, reste 5 j : 200, imputation écrite, reste 4 j', async () => {
    const m = await monde(ctx);
    const res = await put(ctx, m.alice, S1, [ligne(m.assignation.id, '2027-01-08', 1)]);
    expect(res.statusCode, res.body).toBe(200);
    expect(await imputations(ctx, m.assignation.id)).toEqual([['2027-01-08', 1]]);
    expect(await resteDe(ctx, m.assignation.id)).toBe(4);
  });

  it('IFU-2 : dimanche 09/01/2028 accepté ; lundi 10/01/2028 : 422 jour_trop_lointain ; charge 0 le 10/01/2028 : 200 sans écriture', async () => {
    const m = await monde(ctx);
    const a = m.assignation.id;
    const ok = await put(ctx, m.alice, '2028-01-03', [ligne(a, '2028-01-09', 1)]);
    expect(ok.statusCode, ok.body).toBe(200);
    await refus(ctx, () => put(ctx, m.alice, '2028-01-10', [ligne(a, '2028-01-10', 1)]), TROP_LOIN);
    const avant = await empreinte(ctx);
    const zero = await put(ctx, m.alice, '2028-01-10', [ligne(a, '2028-01-10', 0)]);
    expect(zero.statusCode, zero.body).toBe(200);
    expect(await empreinte(ctx), 'sans écriture').toEqual(avant);
  });

  it('IFU-3 : ordre des refus : assignation_invalide avant jour_trop_lointain ; jour_trop_lointain avant feuille_verrouillee', async () => {
    const m = await monde(ctx);
    const a = m.assignation.id;
    const avant = await empreinte(ctx);
    const inv = await put(ctx, m.alice, '2028-01-10', [
      ligne(999999, '2028-01-11', 1),
      ligne(a, '2028-01-10', 1),
    ]);
    expect(inv.statusCode).toBe(422);
    expect(inv.json()).toMatchObject({ code: 'assignation_invalide' });
    expect(await empreinte(ctx)).toEqual(avant);
    await ctx.pool.query(
      `INSERT INTO feuille_temps (ressource_id, lundi, statut) VALUES ($1, '2028-01-10', 'soumise')`,
      [m.alice.id],
    );
    await refus(ctx, () => put(ctx, m.alice, '2028-01-10', [ligne(a, '2028-01-10', 1)]), TROP_LOIN);
  });

  it('IFU-4 : soumettre avec 1 j le 08/01 : 422 imputation_future ; avec aujourd’hui = 08/01 : 200 ; futur remis à 0 : 200', async () => {
    const m = await monde(ctx);
    const a = m.assignation.id;
    await imputer(ctx, m.alice, S1, [ligne(a, '2027-01-08', 1)]);
    const id = (await idFeuille(ctx, m.alice.id, S1))!;
    await refus(ctx, () => action(ctx, m.alice, id, 'soumettre'), FUTURE);
    aujourdhui = '2027-01-08';
    const ok = await action(ctx, m.alice, id, 'soumettre');
    expect(ok.statusCode, ok.body).toBe(200);
    expect(ok.json()).toMatchObject({ feuille: { statut: 'soumise' } });
  });

  it('IFU-9 : du passé seulement et une charge future remise à 0 : soumission acceptée', async () => {
    const m = await monde(ctx);
    const a = m.assignation.id;
    await imputer(ctx, m.alice, S1, [
      {
        assignation_id: a,
        imputations: [
          { jour: '2027-01-05', charge: 1 },
          { jour: '2027-01-08', charge: 1 },
        ],
      },
    ]);
    await imputer(ctx, m.alice, S1, [
      {
        assignation_id: a,
        imputations: [
          { jour: '2027-01-05', charge: 1 },
          { jour: '2027-01-08', charge: 0 },
        ],
      },
    ]);
    const id = (await idFeuille(ctx, m.alice.id, S1))!;
    const ok = await action(ctx, m.alice, id, 'soumettre');
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it('IFU-5 : administrateur pour autrui : mêmes réponses (IFU-1, IFU-2, IFU-4)', async () => {
    const m = await monde(ctx);
    const a = m.assignation.id;
    const r1 = await put(ctx, m.admin, S1, [ligne(a, '2027-01-08', 1)], m.alice.id);
    expect(r1.statusCode, r1.body).toBe(200);
    expect(await resteDe(ctx, a)).toBe(4);
    const r2 = await put(ctx, m.admin, '2028-01-03', [ligne(a, '2028-01-09', 1)], m.alice.id);
    expect(r2.statusCode, r2.body).toBe(200);
    await refus(
      ctx,
      () => put(ctx, m.admin, '2028-01-10', [ligne(a, '2028-01-10', 1)], m.alice.id),
      TROP_LOIN,
    );
    const avant = await empreinte(ctx);
    const zero = await put(ctx, m.admin, '2028-01-10', [ligne(a, '2028-01-10', 0)], m.alice.id);
    expect(zero.statusCode, zero.body).toBe(200);
    expect(await empreinte(ctx)).toEqual(avant);
    const id = (await idFeuille(ctx, m.alice.id, S1))!;
    await refus(ctx, () => action(ctx, m.admin, id, 'soumettre'), FUTURE);
    aujourdhui = '2027-01-08';
    const ok = await action(ctx, m.admin, id, 'soumettre');
    expect(ok.statusCode, ok.body).toBe(200);
  });

  it('IFU-6 : absence en journée entière le 08/01 avec 1 j imputé : 422 jour_impute, base inchangée', async () => {
    const m = await monde(ctx);
    await imputer(ctx, m.alice, S1, [ligne(m.assignation.id, '2027-01-08', 1)]);
    const avant = await empreinte(ctx);
    const res = await appel(ctx, m.alice).post('/api/absences', {
      ressource_id: m.alice.id,
      debut: '2027-01-08',
      fin: '2027-01-08',
      portion: 'journee',
      motif: 'conge',
    });
    expect(res.statusCode, res.body).toBe(422);
    expect(res.json()).toMatchObject({ code: 'jour_impute' });
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('IFU-7-r1 : calcul après imputation du 08/01 : disponibilité consommée, rien d’autre posé ce jour, dates couvrant le 08/01', async () => {
    const m = await monde(ctx);
    const a = m.assignation.id;
    // reste 5 j après l'imputation : saisi par le chef (D-324 : plus de clé `reste` dans la feuille)
    await imputer(ctx, m.alice, S1, [ligne(a, '2027-01-08', 1)]);
    const r5 = await appel(ctx, m.chef).patch(`/api/assignations/${a}`, { reste_a_faire: 5 });
    expect(r5.statusCode, r5.body).toBe(200);
    const r = await calculer(ctx, m.admin, { d0: '2027-01-04' });
    expect(r.statusCode, r.body).toBe(200);
    const jours = (await travail(ctx, a)).map((t) => t.jour);
    expect(jours).toEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-11']);
    const d = await datesActivite(ctx, m.activite.id);
    expect(String(d.debut_planifie) <= '2027-01-08').toBe(true);
    expect(String(d.fin_planifiee) >= '2027-01-08').toBe(true);
  });

  it('IFU-8 : plan de charge et coûts (debut=2027-01) : réel de janvier = 1 j, coût au taux du 08/01', async () => {
    const m = await monde(ctx);
    await poserTaux(ctx, m.alice.id, [
      ['2027-01-01', '2027-01-07', 500],
      ['2027-01-08', '2027-01-31', 600],
    ]);
    await imputer(ctx, m.alice, S1, [ligne(m.assignation.id, '2027-01-08', 1)]);
    // Lecture par `GET /api/charge` et `GET /api/charge/couts` (D-361).
    const plan = await planLu(ctx, m.admin, '?debut=2027-01');
    const alice = plan.ressources.find((r) => r.ressource_id === m.alice.id)!;
    expect(alice.mois[0]!.reel).toBe(1);
    const couts = await appel(ctx, m.admin).get('/api/charge/couts?debut=2027-01');
    expect(couts.statusCode, couts.body).toBe(200);
    // SPEC §12.7 point 1 (D-337) : une imputation datée après J (jeudi 07/01, imputation du 08/01) compte en
    // reste, non en réalisé. L'ancienne route `/api/couts` la comptait en réel (réel 600, planifié 0) : D-361 (0).
    const coutJanvier = (
      couts.json() as {
        lignes: {
          projet_id: number;
          mois: string;
          realise: number;
          reste: number;
          cout: number;
          taux_manquant: boolean;
        }[];
      }
    ).lignes.find((x) => x.projet_id === m.projet.id && x.mois === '2027-01')!;
    expect(coutJanvier).toMatchObject({
      mois: '2027-01',
      realise: 0,
      reste: 600,
      cout: 600,
      taux_manquant: false,
    });
  });
});

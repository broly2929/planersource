// Lot imputation-auto-4 (D-423) : TRU-1 à TRU-11, TRU-13 à TRU-15. Valeurs attendues recopiées de SPEC §4
// « Imputation automatique au temps restant (imputation-auto-4, D-423) », points 44 à 54, cas TR-1 à TR-14.
import { beforeEach, describe, expect, it } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel } from './lot1-helpers.js';
import { creerActivite, creerJalon } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { absence, auto, horloge, imputations, j, reel } from './imputation-auto-helpers.js';
import { feuille, jeuTR, totauxParJour, type MondeTR } from './imputation-auto-4-helpers.js';

const MODULE = '../src/planning/imputation-auto.js';

async function refusSansEffet(
  ctx: TestCtx,
  envoyer: () => Promise<LightMyRequestResponse>,
  statut: number,
  code: string,
): Promise<void> {
  const avant = await empreinte(ctx);
  const res = await envoyer();
  expect(res.statusCode, res.body).toBe(statut);
  expect(res.json()).toMatchObject({ code });
  expect(await empreinte(ctx)).toEqual(avant);
}

const cree = (m: MondeTR): void => {
  expect(m.creation.statusCode, m.creation.body).toBe(201);
};
const ligne = (jour: string, charge: string) => ({ jour, charge, automatique: true });
const SEMAINE_11 = [11, 12, 13, 14, 15].map(j);

/** Lignes de Core Team de TR-1. */
const TR1 = [
  ligne(j(5), '0.50'),
  ligne(j(6), '0.80'),
  ligne(j(7), '0.70'),
  ...auto(SEMAINE_11, '1.00'),
];

/** Activité REGUL de Q du 04/01 au 29/01. */
const regulQ = (ctx: TestCtx, m: MondeTR, nom: string) =>
  creerActivite(ctx, m.admin, m.projets.Q, {
    nom,
    mode: 'REGUL',
    debut_valide: j(4),
    fin_valide: j(29),
  });

const posterReste = (ctx: TestCtx, m: MondeTR, activiteId: number) =>
  appel(ctx, m.admin).post(`/api/activites/${activiteId}/assignations`, {
    ressource_id: m.alice.id,
    charge_assignee: 0,
    taux: 100,
    imputation_auto: true,
    imputation_auto_mode: 'reste',
  });

/** Travail planifié d'une assignation (jour → charge texte). */
async function planifie(ctx: TestCtx, id: number): Promise<Record<string, string>> {
  const { rows } = await ctx.pool.query<{ jour: string; charge: string }>(
    `SELECT jour::text AS jour, charge::text AS charge FROM travail_planifie
      WHERE assignation_id = $1 ORDER BY jour`,
    [id],
  );
  return Object.fromEntries(rows.map((r) => [r.jour, r.charge]));
}

async function assignation(ctx: TestCtx, id: number) {
  const { rows } = await ctx.pool.query<{
    charge: string;
    reste: string;
    cdt: boolean;
    mode: string;
  }>(
    `SELECT charge_assignee::text AS charge, reste_a_faire::text AS reste, charge_depuis_taux AS cdt,
            imputation_auto_mode AS mode
       FROM assignation WHERE id = $1`,
    [id],
  );
  return rows[0]!;
}

describe('imputation automatique au temps restant (SPEC §4 D-423, TR-1 à TR-14)', () => {
  const ctx = useTestApp(() => horloge.jour);
  beforeEach(() => {
    horloge.jour = j(15);
  });

  it('TRU-1 : exemple du porteur : 0 ; 0,5 ; 0,8 ; 0,7 ; 0 puis 1 j du 11 au 15/01, réel 7 j, total 1 j par jour (TR-1)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    expect(await imputations(ctx, m.core)).toEqual(TR1);
    expect(await reel(ctx, m.core)).toBe('7.00');
    const totaux = await totauxParJour(ctx, m.alice.id);
    expect(totaux).toEqual(
      Object.fromEntries([4, 5, 6, 7, 11, 12, 13, 14, 15].map((n) => [j(n), '1.00'])),
    );
  });

  it('TRU-2 : saisie tardive de X le 12/01 par la feuille : Core Team 0,6 j sans autre geste, réel 6,6 j (TR-2)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const r = await feuille(ctx, m.alice, j(11), [
      { assignation_id: m.x, imputations: [{ jour: j(12), charge: 0.4 }] },
    ]);
    expect(r.statusCode, r.body).toBe(200);
    expect(await imputations(ctx, m.core)).toEqual(
      TR1.map((l) => (l.jour === j(12) ? ligne(j(12), '0.60') : l)),
    );
    expect(await reel(ctx, m.core)).toBe('6.60');
  });

  it('TRU-3 : semaine du 04/01 validée pour C : figée après changement de X et rattrapage (TR-3)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const { rows } = await ctx.pool.query<{ id: number }>(
      `UPDATE feuille_temps SET statut = 'validee' WHERE ressource_id = $1 AND lundi = $2 RETURNING id`,
      [m.alice.id, j(4)],
    );
    expect(rows).toHaveLength(1);
    await ctx.pool.query(
      `INSERT INTO validation_feuille (feuille_id, projet_id, validateur_id, date) VALUES ($1, $2, $3, $4)`,
      [rows[0]!.id, m.projets.C, m.admin.id, j(15)],
    );
    await ctx.pool.query('DELETE FROM imputation WHERE assignation_id = $1 AND jour = $2', [
      m.x,
      j(4),
    ]);
    await ctx.pool.query(
      'UPDATE imputation SET charge = 1 WHERE assignation_id = $1 AND jour = $2',
      [m.x, j(5)],
    );
    const { rattraper } = (await import(MODULE)) as {
      rattraper: (p: unknown, a: string) => Promise<void>;
    };
    await rattraper(ctx.pool, j(15));
    expect(await imputations(ctx, m.core)).toEqual(TR1);
    expect(await reel(ctx, m.core)).toBe('7.00');
  });

  it('TRU-4 : X 1,2 j le 13/01 : aucune ligne de Core Team ce jour, réel 6 j (TR-4)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const r = await feuille(ctx, m.alice, j(11), [
      { assignation_id: m.x, imputations: [{ jour: j(13), charge: 1.2 }] },
    ]);
    expect(r.statusCode, r.body).toBe(200);
    expect(await imputations(ctx, m.core)).toEqual(TR1.filter((l) => l.jour !== j(13)));
    expect(await reel(ctx, m.core)).toBe('6.00');
  });

  it('TRU-5 : Qualité au taux (30 %) créée après : Qualité 9 × 0,3 j ; Core Team 0,2 ; 0,5 ; 0,4 ; 0,7 j, réel 4,6 j (TR-5)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const q = await regulQ(ctx, m, 'Qualité');
    const r = await appel(ctx, m.admin).post(`/api/activites/${q.id}/assignations`, {
      ressource_id: m.alice.id,
      charge_assignee: 0,
      taux: 30,
      charge_depuis_taux: true,
      imputation_auto: true,
    });
    expect(r.statusCode, r.body).toBe(201);
    const qid = (r.json() as { id: number }).id;
    expect(await imputations(ctx, qid)).toEqual(
      auto([4, 5, 6, 7, 11, 12, 13, 14, 15].map(j), '0.30'),
    );
    expect(await reel(ctx, qid)).toBe('2.70');
    expect(await imputations(ctx, m.core)).toEqual([
      ligne(j(5), '0.20'),
      ligne(j(6), '0.50'),
      ligne(j(7), '0.40'),
      ...auto(SEMAINE_11, '0.70'),
    ]);
    expect(await reel(ctx, m.core)).toBe('4.60');
  });

  it('TRU-6 : taux 50 % : 0,5 j les 05, 06, 07/01 et du 11 au 15/01, réel 4 j (TR-6)', async () => {
    const m = await jeuTR(ctx, { taux: 50 });
    cree(m);
    expect(await imputations(ctx, m.core)).toEqual(
      auto([5, 6, 7, 11, 12, 13, 14, 15].map(j), '0.50'),
    );
    expect(await reel(ctx, m.core)).toBe('4.00');
  });

  it('TRU-7 : matin du 14/01 posé après : 14/01 0,5 j, réel 6,5 j (TR-7)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const r = await absence(ctx, m, j(14), 'matin');
    expect(r.statusCode, r.body).toBe(201);
    expect(await imputations(ctx, m.core)).toEqual(
      TR1.map((l) => (l.jour === j(14) ? ligne(j(14), '0.50') : l)),
    );
    expect(await reel(ctx, m.core)).toBe('6.50');
  });

  it('TRU-8 : affectation à C jusqu’au 13/01 : lignes 05, 06, 07, 11, 12, 13/01, réel 5 j (TR-8)', async () => {
    const m = await jeuTR(ctx, { finAffectationC: j(13) });
    cree(m);
    expect(await imputations(ctx, m.core)).toEqual(
      TR1.filter((l) => l.jour !== j(14) && l.jour !== j(15)),
    );
    expect(await reel(ctx, m.core)).toBe('5.00');
  });

  it('TRU-9 : 422 imputation_auto_impossible (sans imputation_auto en POST et PATCH, ETAL, ASAP), base inchangée (TR-9)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const q = await regulQ(ctx, m, 'Qualité');
    await refusSansEffet(
      ctx,
      () =>
        appel(ctx, m.admin).post(`/api/activites/${q.id}/assignations`, {
          ressource_id: m.alice.id,
          charge_assignee: 0,
          imputation_auto_mode: 'reste',
        }),
      422,
      'imputation_auto_impossible',
    );
    await refusSansEffet(
      ctx,
      () =>
        appel(ctx, m.admin).patch(`/api/assignations/${m.x}`, { imputation_auto_mode: 'reste' }),
      422,
      'imputation_auto_impossible',
    );
    const j1 = await creerJalon(ctx, m.admin, m.projets.Q, {
      nom: 'J1',
      type: 'fixe',
      date_validee: j(8),
    });
    const j2 = await creerJalon(ctx, m.admin, m.projets.Q, {
      nom: 'J2',
      type: 'fixe',
      date_validee: j(22),
    });
    const etal = await creerActivite(ctx, m.admin, m.projets.Q, {
      nom: 'Étalée',
      mode: 'ETAL',
      borne_apres_id: j1.id,
      borne_avant_id: j2.id,
    });
    await refusSansEffet(
      ctx,
      () => posterReste(ctx, m, etal.id),
      422,
      'imputation_auto_impossible',
    );
    const asap = await creerActivite(ctx, m.admin, m.projets.Q, { nom: 'Libre', mode: 'ASAP' });
    await refusSansEffet(
      ctx,
      () => posterReste(ctx, m, asap.id),
      422,
      'imputation_auto_impossible',
    );
  });

  it('TRU-10 : seconde assignation au temps restant : 422 temps_restant_unique (POST, PATCH), base inchangée ; Core Team close : 201 (TR-10)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const q = await regulQ(ctx, m, 'Qualité');
    const erreur = { erreur: 'Temps restant déjà utilisé', code: 'temps_restant_unique' };
    const avant = await empreinte(ctx);
    const post = await posterReste(ctx, m, q.id);
    expect(post.statusCode, post.body).toBe(422);
    expect(post.json()).toEqual(erreur);
    expect(await empreinte(ctx)).toEqual(avant);
    const t = await appel(ctx, m.admin).post(`/api/activites/${q.id}/assignations`, {
      ressource_id: m.alice.id,
      charge_assignee: 0,
      taux: 30,
      charge_depuis_taux: true,
      imputation_auto: true,
    });
    expect(t.statusCode, t.body).toBe(201);
    const tid = (t.json() as { id: number }).id;
    await refusSansEffet(
      ctx,
      () =>
        appel(ctx, m.admin).patch(`/api/assignations/${tid}`, { imputation_auto_mode: 'reste' }),
      422,
      'temps_restant_unique',
    );
    await ctx.pool.query('UPDATE activite SET close = true WHERE id = $1', [m.coreActivite]);
    const q2 = await regulQ(ctx, m, 'Qualité 2');
    const ok = await posterReste(ctx, m, q2.id);
    expect(ok.statusCode, ok.body).toBe(201);
  });

  it('TRU-11 : charge_depuis_taux forcé à faux ; charge_calculee, reste_calcule sans effet ; historique ; retour à taux (TR-11)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const q = await regulQ(ctx, m, 'Qualité');
    // Core Team close : la place au temps restant est libre (point 47)
    await ctx.pool.query('UPDATE activite SET close = true WHERE id = $1', [m.coreActivite]);
    const r = await appel(ctx, m.admin).post(`/api/activites/${q.id}/assignations`, {
      ressource_id: m.alice.id,
      charge_assignee: 0,
      taux: 100,
      charge_depuis_taux: true,
      imputation_auto: true,
      imputation_auto_mode: 'reste',
    });
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json()).toMatchObject({
      charge_depuis_taux: false,
      imputation_auto: true,
      imputation_auto_mode: 'reste',
    });
    const id = (r.json() as { id: number }).id;
    await refusSansEffet(
      ctx,
      () => appel(ctx, m.admin).patch(`/api/assignations/${id}`, { charge_assignee: 5 }),
      422,
      'charge_calculee',
    );
    await refusSansEffet(
      ctx,
      () => appel(ctx, m.admin).patch(`/api/assignations/${id}`, { reste_a_faire: 5 }),
      422,
      'reste_calcule',
    );
    // retour à faux : mode remis à 'taux'
    const off = await appel(ctx, m.admin).patch(`/api/assignations/${id}`, {
      imputation_auto: false,
    });
    expect(off.statusCode, off.body).toBe(200);
    expect(off.json()).toMatchObject({ imputation_auto: false, imputation_auto_mode: 'taux' });
    // assignation 'taux' passée en 'reste' : charge_depuis_taux faux, une entrée par champ modifié
    const q3 = await regulQ(ctx, m, 'Qualité 3');
    const t = await appel(ctx, m.admin).post(`/api/activites/${q3.id}/assignations`, {
      ressource_id: m.alice.id,
      charge_assignee: 0,
      taux: 30,
      charge_depuis_taux: true,
      imputation_auto: true,
    });
    expect(t.statusCode, t.body).toBe(201);
    const tid = (t.json() as { id: number }).id;
    const p = await appel(ctx, m.admin).patch(`/api/assignations/${tid}`, {
      imputation_auto_mode: 'reste',
    });
    expect(p.statusCode, p.body).toBe(200);
    expect(p.json()).toMatchObject({ charge_depuis_taux: false, imputation_auto_mode: 'reste' });
    const { rows } = await ctx.pool.query<{ champ: string }>(
      `SELECT champ FROM historique
        WHERE entite = 'assignation' AND entite_id = $1 AND champ IN ('charge_depuis_taux', 'imputation_auto_mode')
        ORDER BY champ`,
      [tid],
    );
    expect(rows.map((x) => x.champ)).toEqual(['charge_depuis_taux', 'imputation_auto_mode']);
  });

  it('TRU-16 : SEC-136, deux assignations au temps restant ouvertes : seule la plus ancienne est imputée, total 1 j par jour', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const q = await regulQ(ctx, m, 'Qualité');
    // seconde assignation au temps restant, comme après la réouverture d'une activité close (contrôle d'écriture contourné)
    const { rows } = await ctx.pool.query<{ id: number }>(
      `INSERT INTO assignation (activite_id, projet_id, ressource_id, taux, charge_assignee, reste_a_faire,
                                imputation_auto, imputation_auto_mode)
       VALUES ($1, $2, $3, 100, 0, 0, true, 'reste') RETURNING id`,
      [q.id, m.projets.Q, m.alice.id],
    );
    // les deux assignations vides au même rattrapage : chacune verrait toute la capacité libre
    await ctx.pool.query('DELETE FROM imputation WHERE assignation_id = $1', [m.core]);
    const { rattraper } = (await import(MODULE)) as {
      rattraper: (p: unknown, a: string) => Promise<void>;
    };
    await rattraper(ctx.pool, j(15));
    await rattraper(ctx.pool, j(15));
    expect(await imputations(ctx, rows[0]!.id)).toEqual([]);
    expect(await imputations(ctx, m.core)).toEqual(TR1);
    expect(await totauxParJour(ctx, m.alice.id)).toEqual(
      Object.fromEntries([4, 5, 6, 7, 11, 12, 13, 14, 15].map((n) => [j(n), '1.00'])),
    );
  });

  it('TRU-17 : deux assignations au temps restant ouvertes : PATCH de taux de la seconde, déjà en reste : 200', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const q = await regulQ(ctx, m, 'Qualité');
    const { rows } = await ctx.pool.query<{ id: number }>(
      `INSERT INTO assignation (activite_id, projet_id, ressource_id, taux, charge_assignee, reste_a_faire,
                                imputation_auto, imputation_auto_mode)
       VALUES ($1, $2, $3, 100, 0, 0, true, 'reste') RETURNING id`,
      [q.id, m.projets.Q, m.alice.id],
    );
    const r = await appel(ctx, m.admin).patch(`/api/assignations/${rows[0]!.id}`, { taux: 50 });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ taux: 50, imputation_auto_mode: 'reste' });
  });

  it('TRU-13 : calcul global : X planifié dès le 18/01, Core Team sans planifié, reste 0, charge 7 j (TR-13)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    const c = await appel(ctx, m.admin).post('/api/calcul', { d0: j(15) });
    expect(c.statusCode, c.body).toBe(200);
    const x = await planifie(ctx, m.x);
    expect(Object.keys(x)[0]).toBe(j(18));
    expect(x[j(18)]).toBe('1.00');
    expect(await planifie(ctx, m.core)).toEqual({});
    expect(await assignation(ctx, m.core)).toEqual({
      charge: '7.00',
      reste: '0.00',
      cdt: false,
      mode: 'reste',
    });
  });

  it('TRU-14 : X et Y finis : Core Team 1 j du 18 au 29/01, rien le 15/01, reste 10 j, charge 17 j (TR-14)', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    for (const id of [m.x, m.y]) {
      const r = await appel(ctx, m.admin).patch(`/api/assignations/${id}`, { reste_a_faire: 0 });
      expect(r.statusCode, r.body).toBe(200);
    }
    const c = await appel(ctx, m.admin).post('/api/calcul', { d0: j(15) });
    expect(c.statusCode, c.body).toBe(200);
    expect(await planifie(ctx, m.core)).toEqual(
      Object.fromEntries([18, 19, 20, 21, 22, 25, 26, 27, 28, 29].map((n) => [j(n), '1.00'])),
    );
    expect(await assignation(ctx, m.core)).toMatchObject({ charge: '17.00', reste: '10.00' });
  });

  it('TRU-15 : clé imputation_auto_mode dans les assignations et sur les lignes de la feuille', async () => {
    const m = await jeuTR(ctx);
    cree(m);
    expect(m.creation.json()).toMatchObject({ imputation_auto_mode: 'reste' });
    const lus = await appel(ctx, m.admin).get(`/api/projets/${m.projets.C}/assignations`);
    expect((lus.json() as Record<string, unknown>[])[0]).toMatchObject({
      imputation_auto_mode: 'reste',
    });
    const f = await appel(ctx, m.alice).get(`/api/feuilles?semaine=${j(11)}`);
    const lignes = (
      f.json() as { lignes: { assignation_id: number; imputation_auto_mode: string }[] }
    ).lignes;
    expect(lignes.find((l) => l.assignation_id === m.core)!.imputation_auto_mode).toBe('reste');
    expect(lignes.find((l) => l.assignation_id === m.x)!.imputation_auto_mode).toBe('taux');
  });
});

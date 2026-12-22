// Lot imputation-auto (D-418) : IAU-13 à IAU-26, routes, absences, feuille, arrêté, coûts, minuterie.
// Valeurs attendues recopiées de SPEC §4 « Imputation automatique (imputation-auto, D-418) », points 31 à 43, cas
// IA-13 à IA-22.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LightMyRequestResponse } from 'fastify';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel } from './lot1-helpers.js';
import { creerActivite, creerJalon } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { poserTaux } from './couts-helpers.js';
import {
  absence,
  auto,
  cree,
  horloge,
  imputations,
  j,
  jeuIA,
  OUVRES_04_15,
  reel,
  type MondeIA,
} from './imputation-auto-helpers.js';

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

const feuille = (ctx: TestCtx, m: MondeIA, semaine: string, lignes: unknown[]) =>
  ctx.app.inject({
    method: 'PUT',
    url: `/api/feuilles?semaine=${semaine}`,
    headers: { cookie: m.alice.cookie },
    payload: { lignes },
  });

const cinqJours = (charge: number) => [11, 12, 13, 14, 15].map((n) => ({ jour: j(n), charge }));

/** Semaine du 11/01 validée pour le projet P (feuille validée, D-176). */
async function semaineValidee(ctx: TestCtx, m: MondeIA): Promise<void> {
  const { rows } = await ctx.pool.query<{ id: number }>(
    `INSERT INTO feuille_temps (ressource_id, lundi, statut) VALUES ($1, $2, 'validee') RETURNING id`,
    [m.alice.id, j(11)],
  );
  await ctx.pool.query(
    `INSERT INTO validation_feuille (feuille_id, projet_id, validateur_id, date)
     VALUES ($1, $2, $3, $4)`,
    [rows[0]!.id, m.projetId, m.admin.id, j(15)],
  );
}

describe('imputation automatique, API (SPEC §4 D-418, IA-13 à IA-22)', () => {
  const ctx = useTestApp(() => horloge.jour);
  beforeEach(() => {
    horloge.jour = j(15);
  });

  it('IAU-13 : PATCH de taux à J → ligne du jour 0,5 j, passé inchangé, réel 3,2 j (IA-13)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    const r = await appel(ctx, m.admin).patch(`/api/assignations/${m.id}`, { taux: 50 });
    expect(r.statusCode, r.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(
      OUVRES_04_15.map((jour) => ({
        jour,
        charge: jour === j(15) ? '0.50' : '0.30',
        automatique: true,
      })),
    );
    expect(await reel(ctx, m.id)).toBe('3.20');
  });

  it('IAU-14 : congé sur un jour imputé accepté, ligne retirée ; matin recalculé ; suppression : jour rempli (IA-14)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    const conge = await absence(ctx, m, j(12));
    expect(conge.statusCode, conge.body).toBe(201);
    expect((await imputations(ctx, m.id)).map((l) => l.jour)).not.toContain(j(12));
    expect(await reel(ctx, m.id)).toBe('2.70');
    const matin = await absence(ctx, m, j(13), 'matin');
    expect(matin.statusCode, matin.body).toBe(201);
    expect((await imputations(ctx, m.id)).find((l) => l.jour === j(13))).toEqual({
      jour: j(13),
      charge: '0.15',
      automatique: true,
    });
    expect(await reel(ctx, m.id)).toBe('2.55');
    const id = (conge.json() as { id: number }).id;
    const sup = await appel(ctx, m.admin).delete(`/api/absences/${id}`);
    expect(sup.statusCode, sup.body).toBe(204);
    expect((await imputations(ctx, m.id)).find((l) => l.jour === j(12))).toEqual({
      jour: j(12),
      charge: '0.30',
      automatique: true,
    });
    expect(await reel(ctx, m.id)).toBe('2.85');
  });

  it('IAU-15 : semaine validée : congé → 422 jour_impute, base inchangée ; matin → 201, ligne gardée (IA-15)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    await semaineValidee(ctx, m);
    await refusSansEffet(ctx, () => absence(ctx, m, j(12)), 422, 'jour_impute');
    const matin = await absence(ctx, m, j(13), 'matin');
    expect(matin.statusCode, matin.body).toBe(201);
    expect((await imputations(ctx, m.id)).find((l) => l.jour === j(13))).toEqual({
      jour: j(13),
      charge: '0.30',
      automatique: true,
    });
    expect(await reel(ctx, m.id)).toBe('3.00');
  });

  it('IAU-16 : feuille : automatique au GET ; ligne_automatique au PUT, base inchangée ; renvoi à l’identique 200 (IA-16)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    const lue = await appel(ctx, m.alice).get(`/api/feuilles?semaine=${j(11)}`);
    expect(lue.statusCode, lue.body).toBe(200);
    const ligne = (
      lue.json() as {
        lignes: { assignation_id: number; automatique: boolean; imputations: unknown[] }[];
      }
    ).lignes.find((l) => l.assignation_id === m.id)!;
    expect(ligne.automatique).toBe(true);
    expect(ligne.imputations).toEqual(cinqJours(0.3));
    await refusSansEffet(
      ctx,
      () =>
        feuille(ctx, m, j(11), [
          {
            assignation_id: m.id,
            imputations: cinqJours(0.3).map((i) =>
              i.jour === j(11) ? { jour: i.jour, charge: 0.5 } : i,
            ),
          },
        ]),
      422,
      'ligne_automatique',
    );
    const identique = await feuille(ctx, m, j(11), [
      { assignation_id: m.id, imputations: cinqJours(0.3) },
    ]);
    expect(identique.statusCode, identique.body).toBe(200);
  });

  it('IAU-17 : arrêté après une journée non rattrapée : réalisé 3 j en 01/2027 (IA-17)', async () => {
    horloge.jour = j(14);
    const m = await jeuIA(ctx);
    cree(m);
    expect(await reel(ctx, m.id)).toBe('2.70');
    horloge.jour = j(15);
    const a = await appel(ctx, m.admin).post('/api/arretes', {
      nom: 'Mi-janvier',
      date_arrete: j(15),
    });
    expect(a.statusCode, a.body).toBe(201);
    const lu = await appel(ctx, m.admin).get(
      `/api/arretes/${(a.json() as { id: number }).id}?debut=2027-01`,
    );
    expect(lu.statusCode, lu.body).toBe(200);
    const lignes = (
      lu.json() as {
        lignes: { ressource_id: number; element_id: number; mois: string; realise: number }[];
      }
    ).lignes;
    expect(
      lignes.find(
        (l) =>
          l.ressource_id === m.alice.id && l.element_id === m.activiteId && l.mois === '2027-01',
      )?.realise,
    ).toBe(3);
  });

  it('IAU-18 : plan de charge et coûts : 01/2027 réalisé 6 j, coût réalisé 3 000 € ; 02/2027 réalisé 0 (IA-18)', async () => {
    horloge.jour = '2027-02-03';
    const m = await jeuIA(ctx, {
      avant: (b) => poserTaux(ctx, b.alice.id, [['2027-01-01', null, 500]]),
    });
    cree(m);
    const charge = await appel(ctx, m.admin).get('/api/charge?debut=2027-01');
    expect(charge.statusCode, charge.body).toBe(200);
    const lignes = (
      charge.json() as {
        lignes: { ressource_id: number; element_id: number; mois: string; reel: number }[];
      }
    ).lignes.filter((l) => l.ressource_id === m.alice.id && l.element_id === m.activiteId);
    expect(lignes.find((l) => l.mois === '2027-01')?.reel).toBe(6);
    expect(lignes.find((l) => l.mois === '2027-02')?.reel ?? 0).toBe(0);
    const couts = await appel(ctx, m.admin).get('/api/charge/couts?debut=2027-01');
    expect(couts.statusCode, couts.body).toBe(200);
    const lc = (
      couts.json() as {
        lignes: { ressource_id: number; element_id: number; mois: string; realise: number }[];
      }
    ).lignes.find(
      (l) => l.ressource_id === m.alice.id && l.element_id === m.activiteId && l.mois === '2027-01',
    );
    expect(lc?.realise).toBe(3000);
  });

  it('IAU-19 : 422 imputation_auto_impossible, base inchangée ; PATCH des deux champs ensemble : 200 (IA-19)', async () => {
    const m = await jeuIA(ctx, { auto: false });
    cree(m);
    const poster = (activiteId: number, corps: Record<string, unknown>) => () =>
      appel(ctx, m.admin).post(`/api/activites/${activiteId}/assignations`, {
        ressource_id: m.alice.id,
        charge_assignee: 0,
        ...corps,
      });
    // REGUL sans charge depuis le taux (POST et PATCH)
    await refusSansEffet(
      ctx,
      poster(m.activiteId, { imputation_auto: true }),
      422,
      'imputation_auto_impossible',
    );
    await appel(ctx, m.admin).patch(`/api/assignations/${m.id}`, { charge_depuis_taux: false });
    await refusSansEffet(
      ctx,
      () => appel(ctx, m.admin).patch(`/api/assignations/${m.id}`, { imputation_auto: true }),
      422,
      'imputation_auto_impossible',
    );
    // ETAL avec charge depuis le taux
    const j1 = await creerJalon(ctx, m.admin, m.projetId, {
      nom: 'J1',
      type: 'fixe',
      date_validee: j(8),
    });
    const j2 = await creerJalon(ctx, m.admin, m.projetId, {
      nom: 'J2',
      type: 'fixe',
      date_validee: j(22),
    });
    const etal = await creerActivite(ctx, m.admin, m.projetId, {
      nom: 'Étalée',
      mode: 'ETAL',
      borne_apres_id: j1.id,
      borne_avant_id: j2.id,
    });
    await refusSansEffet(
      ctx,
      poster(etal.id, { charge_depuis_taux: true, imputation_auto: true }),
      422,
      'imputation_auto_impossible',
    );
    // ASAP
    const asap = await creerActivite(ctx, m.admin, m.projetId, { nom: 'Ordinaire' });
    await refusSansEffet(
      ctx,
      poster(asap.id, { imputation_auto: true }),
      422,
      'imputation_auto_impossible',
    );
    const ensemble = await appel(ctx, m.admin).patch(`/api/assignations/${m.id}`, {
      charge_depuis_taux: true,
      imputation_auto: true,
    });
    expect(ensemble.statusCode, ensemble.body).toBe(200);
    expect(ensemble.json()).toMatchObject({ charge_depuis_taux: true, imputation_auto: true });
  });

  it('IAU-20-r1 : retour à faux : REGUL → ETAL (historisé, charge depuis le taux gardée) ; décochage de la charge depuis le taux ; lignes gardées (IA-20)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    const j1 = await creerJalon(ctx, m.admin, m.projetId, {
      nom: 'J1',
      type: 'fixe',
      date_validee: j(1),
    });
    const j2 = await creerJalon(ctx, m.admin, m.projetId, {
      nom: 'J2',
      type: 'fixe',
      date_validee: j(29),
    });
    const passage = await appel(ctx, m.admin).patch(`/api/activites/${m.activiteId}`, {
      mode: 'ETAL',
      borne_apres_id: j1.id,
      borne_avant_id: j2.id,
    });
    expect(passage.statusCode, passage.body).toBe(200);
    const { rows } = await ctx.pool.query<{ auto: boolean; taux: boolean }>(
      'SELECT imputation_auto AS auto, charge_depuis_taux AS taux FROM assignation WHERE id = $1',
      [m.id],
    );
    expect(rows[0]).toEqual({ auto: false, taux: true });
    const { rows: h } = await ctx.pool.query(
      `SELECT ancienne_valeur, nouvelle_valeur FROM historique
        WHERE entite = 'assignation' AND entite_id = $1 AND champ = 'imputation_auto'`,
      [m.id],
    );
    expect(h).toEqual([{ ancienne_valeur: true, nouvelle_valeur: false }]);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    // autre assignation : décochage de la charge depuis le taux
    const n = await jeuIAAutre(ctx, m);
    // révision -r1 (D-453) : lignes de la seconde assignation relevées avant et après (IA-20 « lignes écrites gardées »)
    const lignesN = await imputations(ctx, n);
    expect(lignesN.length).toBeGreaterThan(0);
    const off = await appel(ctx, m.admin).patch(`/api/assignations/${n}`, {
      charge_depuis_taux: false,
    });
    expect(off.statusCode, off.body).toBe(200);
    expect(off.json()).toMatchObject({ charge_depuis_taux: false, imputation_auto: false });
    expect(await imputations(ctx, n)).toEqual(lignesN);
  });

  it('IAU-21 : case décochée : plus de ligne nouvelle, lignes gardées automatiques, PUT de la feuille accepté (IA-21)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    const off = await appel(ctx, m.admin).patch(`/api/assignations/${m.id}`, {
      imputation_auto: false,
    });
    expect(off.statusCode, off.body).toBe(200);
    horloge.jour = j(20);
    const taux = await appel(ctx, m.admin).patch(`/api/assignations/${m.id}`, { taux: 40 });
    expect(taux.statusCode, taux.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    const put = await feuille(ctx, m, j(11), [
      {
        assignation_id: m.id,
        imputations: cinqJours(0.3).map((i) =>
          i.jour === j(11) ? { jour: i.jour, charge: 0.5 } : i,
        ),
      },
    ]);
    expect(put.statusCode, put.body).toBe(200);
  });

  it('IAU-22 : copie de projet : imputation_auto faux, charge_depuis_taux vrai (IA-22)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    const copie = await appel(ctx, m.admin).post(`/api/projets/${m.projetId}/copie`, {
      nom: 'Copie',
      code: 'COPIE',
      date_debut: '2027-01-01',
    });
    expect(copie.statusCode, copie.body).toBe(201);
    const id = (copie.json() as { id: number }).id;
    const { rows } = await ctx.pool.query(
      `SELECT imputation_auto, charge_depuis_taux FROM assignation WHERE projet_id = $1`,
      [id],
    );
    expect(rows).toEqual([{ imputation_auto: false, charge_depuis_taux: true }]);
  });

  it('IAU-23 : migration 043 : colonnes booléennes non nulles, faux par défaut', async () => {
    const { rows } = await ctx.pool.query(
      `SELECT table_name, column_name, data_type, is_nullable, column_default
         FROM information_schema.columns
        WHERE (table_name, column_name) IN (('assignation', 'imputation_auto'), ('imputation', 'automatique'))
        ORDER BY table_name`,
    );
    expect(rows).toEqual([
      {
        table_name: 'assignation',
        column_name: 'imputation_auto',
        data_type: 'boolean',
        is_nullable: 'NO',
        column_default: 'false',
      },
      {
        table_name: 'imputation',
        column_name: 'automatique',
        data_type: 'boolean',
        is_nullable: 'NO',
        column_default: 'false',
      },
    ]);
  });

  it('IAU-24 : verrou : deux rattrapages simultanés, aucune erreur, lignes une seule fois', async () => {
    horloge.jour = '2027-01-03';
    const m = await jeuIA(ctx);
    cree(m);
    const { rattraper } = (await import(MODULE)) as {
      rattraper: (pool: unknown, jour: string) => Promise<unknown>;
    };
    await Promise.all([rattraper(ctx.pool, j(15)), rattraper(ctx.pool, j(15))]);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    expect(await reel(ctx, m.id)).toBe('3.00');
  });

  it('IAU-26 : clé imputation_auto dans POST, PATCH et GET ; changement historisé', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    expect(m.creation.json()).toMatchObject({ imputation_auto: true });
    const off = await appel(ctx, m.admin).patch(`/api/assignations/${m.id}`, {
      imputation_auto: false,
    });
    expect(off.json()).toMatchObject({ imputation_auto: false });
    const lus = await appel(ctx, m.admin).get(`/api/projets/${m.projetId}/assignations`);
    expect((lus.json() as Record<string, unknown>[])[0]).toMatchObject({ imputation_auto: false });
    const { rows } = await ctx.pool.query(
      `SELECT ancienne_valeur, nouvelle_valeur FROM historique
        WHERE entite = 'assignation' AND entite_id = $1 AND champ = 'imputation_auto'`,
      [m.id],
    );
    expect(rows).toEqual([{ ancienne_valeur: true, nouvelle_valeur: false }]);
  });
});

/** Deuxième assignation d’Alice, sur une autre REGUL du même projet, case cochée ; renvoie son identifiant. */
async function jeuIAAutre(ctx: TestCtx, m: MondeIA): Promise<number> {
  const regul = await creerActivite(ctx, m.admin, m.projetId, {
    nom: 'Qualité',
    mode: 'REGUL',
    debut_valide: j(4),
    fin_valide: j(29),
  });
  const r = await appel(ctx, m.admin).post(`/api/activites/${regul.id}/assignations`, {
    ressource_id: m.alice.id,
    charge_assignee: 0,
    taux: 30,
    charge_depuis_taux: true,
    imputation_auto: true,
  });
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { id: number }).id;
}

describe('imputation automatique, minuterie (SPEC §4 D-418 point 35)', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('IAU-25 : IMPUTATION_AUTO_MINUTES (défaut 60, 0 sous test, valeur lue) ; démarrage puis un rattrapage par intervalle ; 0 : démarrage seul', async () => {
    const { minutesImputationAuto, demarrerImputationAuto } = (await import(MODULE)) as {
      minutesImputationAuto: (env: Record<string, string | undefined>) => number;
      demarrerImputationAuto: (o: {
        minutes: number;
        rattraper: () => Promise<void>;
      }) => Promise<() => void>;
    };
    expect(minutesImputationAuto({ NODE_ENV: 'production' })).toBe(60);
    expect(minutesImputationAuto({ NODE_ENV: 'development' })).toBe(60);
    expect(minutesImputationAuto({ NODE_ENV: 'test' })).toBe(0);
    expect(minutesImputationAuto({ NODE_ENV: 'test', IMPUTATION_AUTO_MINUTES: '5' })).toBe(5);
    expect(minutesImputationAuto({ IMPUTATION_AUTO_MINUTES: '0' })).toBe(0);
    expect(minutesImputationAuto({ IMPUTATION_AUTO_MINUTES: 'x' })).toBe(60);
    vi.useFakeTimers();
    const appels: number[] = [];
    const arreter = await demarrerImputationAuto({
      minutes: 60,
      rattraper: async () => {
        appels.push(Date.now());
      },
    });
    expect(appels).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60 * 60_000 - 1);
    expect(appels).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(appels).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    expect(appels).toHaveLength(3);
    arreter();
    await vi.advanceTimersByTimeAsync(3 * 60 * 60_000);
    expect(appels).toHaveLength(3);
    const seul: number[] = [];
    const arreter0 = await demarrerImputationAuto({
      minutes: 0,
      rattraper: async () => {
        seul.push(1);
      },
    });
    await vi.advanceTimersByTimeAsync(10 * 60 * 60_000);
    expect(seul).toHaveLength(1);
    arreter0();
  });
});

describe('imputation automatique, corrections @securite (D-418, SEC-124, SEC-125, SEC-127)', () => {
  const ctx = useTestApp(() => horloge.jour);
  beforeEach(() => {
    horloge.jour = j(15);
  });

  it('IAU-27 : absence sur une ligne automatique d’une assignation décochée → 422 jour_impute, base inchangée (SEC-125)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    const off = await appel(ctx, m.admin).patch(`/api/assignations/${m.id}`, {
      imputation_auto: false,
    });
    expect(off.statusCode, off.body).toBe(200);
    await refusSansEffet(ctx, () => absence(ctx, m, j(12)), 422, 'jour_impute');
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
  });

  it('IAU-28 : fenêtre bornée au 01/01/2000 (SEC-124)', async () => {
    horloge.jour = '1999-12-26';
    const m = await jeuIA(ctx);
    cree(m);
    await ctx.pool.query("UPDATE projet SET date_debut = '1999-12-27' WHERE id = $1", [m.projetId]);
    await ctx.pool.query(
      "UPDATE activite SET debut_valide = '1999-12-27', fin_valide = '2000-01-07' WHERE id = $1",
      [m.activiteId],
    );
    const { rattraper } = (await import(MODULE)) as {
      rattraper: (pool: unknown, jour: string) => Promise<unknown>;
    };
    await rattraper(ctx.pool, '2000-01-07');
    expect(await imputations(ctx, m.id)).toEqual(
      auto(['2000-01-03', '2000-01-04', '2000-01-05', '2000-01-06', '2000-01-07'], '0.30'),
    );
  });

  it('IAU-29 : IMPUTATION_AUTO_MINUTES au-delà de 1440 → 60 (SEC-127)', async () => {
    const { minutesImputationAuto } = (await import(MODULE)) as {
      minutesImputationAuto: (env: Record<string, string | undefined>) => number;
    };
    expect(minutesImputationAuto({ IMPUTATION_AUTO_MINUTES: '1440' })).toBe(1440);
    expect(minutesImputationAuto({ IMPUTATION_AUTO_MINUTES: '1441' })).toBe(60);
  });
});

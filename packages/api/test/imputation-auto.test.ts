// Lot imputation-auto (D-418) : IAU-1 à IAU-12, rattrapage des imputations automatiques.
// Valeurs attendues recopiées de SPEC §4 « Imputation automatique (imputation-auto, D-418) », point 43, cas IA-1 à IA-12.
import { beforeEach, describe, expect, it } from 'vitest';
import { resetDb, useTestApp, type TestCtx } from './helpers.js';
import { appel } from './lot1-helpers.js';
import {
  absence,
  auto,
  cree,
  ferie,
  horloge,
  imputations,
  j,
  jeuIA,
  OUVRES_04_15,
  reel,
} from './imputation-auto-helpers.js';

/** Rattrapage complet, appelé directement (module chargé à l'exécution : le test échoue sans lui). */
async function rattraper(ctx: TestCtx): Promise<void> {
  const { rattraper: r } = await import('../src/planning/imputation-auto.js');
  await r(ctx.pool, horloge.jour);
}

describe('imputation automatique, rattrapage (SPEC §4 D-418, IA-1 à IA-12)', () => {
  const ctx = useTestApp(() => horloge.jour);
  beforeEach(() => {
    horloge.jour = j(15);
  });

  it('IAU-1 : jeu IA → 10 lignes automatiques de 0,3 j du 04 au 15/01, rien après J, réel 3 j, aucune feuille (IA-1)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    expect(await reel(ctx, m.id)).toBe('3.00');
    const { rows } = await ctx.pool.query('SELECT 1 FROM feuille_temps');
    expect(rows).toHaveLength(0);
  });

  it('IAU-2 : taux 100 % → 10 lignes de 1 j, réel 10 j (IA-2)', async () => {
    const m = await jeuIA(ctx, { taux: 100 });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '1.00'));
    expect(await reel(ctx, m.id)).toBe('10.00');
  });

  it('IAU-3 : matin d’absence le 06/01 → 0,15 j ce jour, réel 2,85 j (IA-3)', async () => {
    const m = await jeuIA(ctx, {
      avant: async (b) => {
        expect((await absence(ctx, b, j(6), 'matin')).statusCode).toBe(201);
      },
    });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(
      OUVRES_04_15.map((jour) => ({
        jour,
        charge: jour === j(6) ? '0.15' : '0.30',
        automatique: true,
      })),
    );
    expect(await reel(ctx, m.id)).toBe('2.85');
  });

  it('IAU-4 : congé le 07/01 → aucune ligne ce jour, réel 2,7 j (IA-4)', async () => {
    const m = await jeuIA(ctx, {
      avant: async (b) => {
        expect((await absence(ctx, b, j(7))).statusCode).toBe(201);
      },
    });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(
      auto(
        OUVRES_04_15.filter((x) => x !== j(7)),
        '0.30',
      ),
    );
    expect(await reel(ctx, m.id)).toBe('2.70');
  });

  it('IAU-5 : 06/01 férié → aucune ligne ce jour, réel 2,7 j (IA-5)', async () => {
    const m = await jeuIA(ctx, { avant: (b) => ferie(ctx, b.alice.id, j(6)) });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(
      auto(
        OUVRES_04_15.filter((x) => x !== j(6)),
        '0.30',
      ),
    );
    expect(await reel(ctx, m.id)).toBe('2.70');
  });

  it('IAU-6 : idempotence : deux rattrapages de plus, mêmes lignes, réel 3 j (IA-6)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    const avant = await imputations(ctx, m.id);
    await rattraper(ctx);
    await rattraper(ctx);
    expect(await imputations(ctx, m.id)).toEqual(avant);
    expect(avant).toEqual(auto(OUVRES_04_15, '0.30'));
    expect(await reel(ctx, m.id)).toBe('3.00');
  });

  it('IAU-7 : jour déjà imputé (1 j le 05/01) non modifié, 9 lignes automatiques, réel 3,7 j (IA-7)', async () => {
    const m = await jeuIA(ctx, { auto: false });
    cree(m);
    const saisie = await ctx.app.inject({
      method: 'PUT',
      url: `/api/feuilles?semaine=${j(4)}`,
      headers: { cookie: m.alice.cookie },
      payload: { lignes: [{ assignation_id: m.id, imputations: [{ jour: j(5), charge: 1 }] }] },
    });
    expect(saisie.statusCode, saisie.body).toBe(200);
    const coche = await appel(ctx, m.admin).patch(`/api/assignations/${m.id}`, {
      imputation_auto: true,
    });
    expect(coche.statusCode, coche.body).toBe(200);
    expect(await imputations(ctx, m.id)).toEqual(
      OUVRES_04_15.map((jour) =>
        jour === j(5)
          ? { jour, charge: '1.00', automatique: false }
          : { jour, charge: '0.30', automatique: true },
      ),
    );
    expect(await reel(ctx, m.id)).toBe('3.70');
  });

  it('IAU-8 : activité close, projet clos, projet modèle → aucune ligne (IA-8)', async () => {
    for (const fermer of [
      (m: { activiteId: number }) =>
        ctx.pool.query('UPDATE activite SET close = true WHERE id = $1', [m.activiteId]),
      (m: { projetId: number }) =>
        ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.projetId]),
      (m: { projetId: number }) =>
        ctx.pool.query('UPDATE projet SET est_modele = true WHERE id = $1', [m.projetId]),
    ]) {
      await resetDb(ctx.pool);
      // création la veille de la fenêtre (aucun jour à remplir), fermeture, puis J = 15/01
      horloge.jour = '2027-01-03';
      const m = await jeuIA(ctx);
      cree(m);
      await fermer(m);
      horloge.jour = j(15);
      await rattraper(ctx);
      expect(await imputations(ctx, m.id)).toEqual([]);
    }
  });

  it('IAU-9 : début validé 11/01 → 5 lignes du 11 au 15/01, réel 1,5 j (IA-9)', async () => {
    const m = await jeuIA(ctx, { debut: j(11) });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(auto([11, 12, 13, 14, 15].map(j), '0.30'));
    expect(await reel(ctx, m.id)).toBe('1.50');
  });

  it('IAU-10 : fin validée 12/01 → 7 lignes, réel 2,1 j (IA-10)', async () => {
    const m = await jeuIA(ctx, { fin: j(12) });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(auto([4, 5, 6, 7, 8, 11, 12].map(j), '0.30'));
    expect(await reel(ctx, m.id)).toBe('2.10');
  });

  it('IAU-11 : taux 33,33 % → 10 lignes de 0,33 j, réel 3,3 j (IA-11)', async () => {
    const m = await jeuIA(ctx, { taux: 33.33 });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.33'));
    expect(await reel(ctx, m.id)).toBe('3.30');
  });

  it('IAU-12 : capacité 0,8, taux 50 %, matin du 06/01 → 9 × 0,4 j et 0,2 j, réel 3,8 j (IA-12)', async () => {
    const m = await jeuIA(ctx, {
      capacite: 0.8,
      taux: 50,
      avant: async (b) => {
        expect((await absence(ctx, b, j(6), 'matin')).statusCode).toBe(201);
      },
    });
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(
      OUVRES_04_15.map((jour) => ({
        jour,
        charge: jour === j(6) ? '0.20' : '0.40',
        automatique: true,
      })),
    );
    expect(await reel(ctx, m.id)).toBe('3.80');
  });
});

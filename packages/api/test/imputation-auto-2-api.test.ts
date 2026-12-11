// Lot imputation-auto-2 (D-419) : IAU-30 à IAU-33. Dates d'affectation et ressource désactivée (SPEC §4 points 33,
// 34 et 36, amendés par D-419), cas IA-23 à IA-26. Jeu IA de SPEC §4 point 43 ; valeurs : 0,30 j par jour ouvré.
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { empreinte } from './lot2a-helpers.js';
import {
  auto,
  cree,
  horloge,
  imputations,
  j,
  jeuIA,
  OUVRES_04_15,
  type MondeIA,
} from './imputation-auto-helpers.js';

const MODULE = '../src/planning/imputation-auto.js';

async function rattraper(ctx: TestCtx, jour: string): Promise<void> {
  const m = (await import(MODULE)) as { rattraper: (pool: unknown, jour: string) => Promise<void> };
  await m.rattraper(ctx.pool, jour);
}

const dates = (ctx: TestCtx, projetId: number, debut: string | null, fin: string | null) =>
  ctx.pool.query(
    'UPDATE affectation_projet SET date_debut = $2, date_fin = $3 WHERE projet_id = $1',
    [projetId, debut, fin],
  );

const avecDates = (ctx: TestCtx, debut: string | null, fin: string | null) => ({
  avant: async (m: Omit<MondeIA, 'creation' | 'id'>) =>
    void (await dates(ctx, m.projetId, debut, fin)),
});

describe('imputation automatique, affectation et ressource désactivée (SPEC §4 D-419, IA-23 à IA-26)', () => {
  const ctx = useTestApp(() => horloge.jour);
  beforeEach(() => {
    horloge.jour = j(15);
  });

  it('IAU-30 : affectation du 06/01 au 13/01 : lignes du 06 au 13/01 seulement (IA-23)', async () => {
    const m = await jeuIA(ctx, avecDates(ctx, j(6), j(13)));
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(auto([6, 7, 8, 11, 12, 13].map(j), '0.30'));
  });

  it('IAU-31 : affectation sans date : tous les jours ; affectation hors fenêtre : aucune ligne (IA-24)', async () => {
    const libre = await jeuIA(ctx, avecDates(ctx, null, null));
    cree(libre);
    expect(await imputations(ctx, libre.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    await ctx.pool.query('DELETE FROM imputation');
    await dates(ctx, libre.projetId, '2027-02-01', '2027-02-26');
    const avant = await empreinte(ctx);
    await rattraper(ctx, j(15));
    expect(await imputations(ctx, libre.id)).toEqual([]);
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('IAU-32 : affectation finie hier : rien le 15/01 ; lignes déjà écrites gardées, celle d’aujourd’hui aussi (IA-25)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    await dates(ctx, m.projetId, null, j(14));
    await rattraper(ctx, j(15));
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    await ctx.pool.query('DELETE FROM imputation WHERE jour = $1', [j(15)]);
    await rattraper(ctx, j(15));
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15.slice(0, 9), '0.30'));
  });

  it('IAU-33 : ressource désactivée : rien de nouveau, lignes et ligne d’aujourd’hui gardées ; réactivée : jours remplis (IA-26)', async () => {
    const m = await jeuIA(ctx);
    cree(m);
    await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [m.alice.id]);
    await ctx.pool.query('UPDATE assignation SET taux = 50 WHERE id = $1', [m.id]);
    const avant = await empreinte(ctx);
    await rattraper(ctx, j(15));
    await rattraper(ctx, j(20));
    expect(await imputations(ctx, m.id)).toEqual(auto(OUVRES_04_15, '0.30'));
    expect(await empreinte(ctx)).toEqual(avant);
    await ctx.pool.query('UPDATE utilisateur SET actif = true WHERE id = $1', [m.alice.id]);
    await rattraper(ctx, j(20));
    expect(await imputations(ctx, m.id)).toEqual([
      ...auto(OUVRES_04_15, '0.30'),
      ...auto([18, 19, 20].map(j), '0.50'),
    ]);
  });
});

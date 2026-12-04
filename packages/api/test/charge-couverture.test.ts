import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel, creerCalendrier, type Acteur } from './lot1-helpers.js';
import {
  activite,
  admin,
  imputer,
  planifier,
  projet,
  sansEffet,
  utilisateur,
} from './vues-charge-helpers.js';

/*
 * Voie rapide D-346 : couverture de `GET /api/charge` (D-345 (viii)), tests de non-régression RCH-1 à RCH-5.
 * Valeurs recopiées de PDC-2, PDC-4, PDC-5, PDC-8 et PDC-9 (retirés avec `GET /api/plan-de-charge`,
 * `git show 9dbdd1e^:packages/api/test/lot6d-plan.test.ts`).
 */

interface Fines {
  mois: string[];
  ressources: { ressource_id: number; nom: string; actif: boolean }[];
  disponibles: { ressource_id: number; mois: string; disponible: number }[];
  lignes: { ressource_id: number; mois: string; planifie: number; reel: number }[];
}

async function lire(ctx: TestCtx, qui: Acteur, requete = '?debut=2027-01'): Promise<Fines> {
  const r = await appel(ctx, qui).get(`/api/charge${requete}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Fines;
}

const disponibles = (f: Fines, id: number) =>
  f.disponibles.filter((d) => d.ressource_id === id).map((d) => d.disponible);

describe('Couverture de GET /api/charge (D-346)', () => {
  const ctx = useTestApp();

  it('RCH-1 : bornes de debut 2000-01 et 2099-12 acceptées ; formats et equipe invalides refusés, base inchangée', async () => {
    const a = await admin(ctx);
    for (const requete of [
      '?debut=2027-00',
      '?debut=2027',
      '?debut=abcd-ef',
      '?debut=2027-01-01',
      '?debut=2027-01&equipe=abc',
      '?debut=2027-01&equipe=1.5',
      '?debut=2027-01&equipe=1e2',
    ]) {
      await sansEffet(ctx, 400, () => appel(ctx, a).get(`/api/charge${requete}`), requete);
    }
    for (const debut of ['2000-01', '2099-12']) {
      const f = await lire(ctx, a, `?debut=${debut}`);
      expect(f.mois[0], debut).toBe(debut);
      expect(f.mois, debut).toHaveLength(12);
    }
  });

  it('RCH-2 : disponible des capacités 0,5 et 2, calendrier par défaut', async () => {
    const a = await admin(ctx);
    const demi = await utilisateur(ctx, 'Cap05');
    const double = await utilisateur(ctx, 'Cap2');
    await ctx.pool.query('UPDATE utilisateur SET capacite = 0.5 WHERE id = $1', [demi.id]);
    await ctx.pool.query('UPDATE utilisateur SET capacite = 2 WHERE id = $1', [double.id]);
    const f = await lire(ctx, a);
    expect(disponibles(f, demi.id)).toEqual([
      10.5, 10, 11.5, 11, 10.5, 11, 11, 11, 11, 10.5, 11, 11.5,
    ]);
    expect(disponibles(f, double.id)).toEqual([42, 40, 46, 44, 42, 44, 44, 44, 44, 42, 44, 46]);
  });

  it('RCH-3 : calendrier lundi-mardi-mercredi, jours fériés, férié d’un autre calendrier sans effet', async () => {
    const a = await admin(ctx);
    const lmm = await creerCalendrier(ctx, a, { jours_travailles: [1, 2, 3] });
    const autre = await creerCalendrier(ctx, a, { jours_travailles: [1, 2, 3, 4, 5] });
    const { rows } = await ctx.pool.query<{ id: number }>(
      'SELECT id FROM calendrier WHERE est_defaut',
    );
    const ferie = (calendrier: number, jour: string) =>
      ctx.pool.query('INSERT INTO calendrier_ferie (calendrier_id, jour) VALUES ($1, $2)', [
        calendrier,
        jour,
      ]);
    for (const jour of ['2027-01-05', '2027-01-07', '2027-01-02']) await ferie(lmm.id, jour);
    await ferie(rows[0]!.id, '2027-01-01');
    await ferie(autre.id, '2027-01-20');
    const standard = await utilisateur(ctx, 'Standard');
    const complet = await utilisateur(ctx, 'LunMarMer');
    const demi = await utilisateur(ctx, 'LunMarMerDemi');
    await ctx.pool.query('UPDATE utilisateur SET capacite = 0.5 WHERE id = $1', [demi.id]);
    for (const u of [complet, demi]) {
      await ctx.pool.query('UPDATE utilisateur SET calendrier_id = $2 WHERE id = $1', [
        u.id,
        lmm.id,
      ]);
    }
    const f = await lire(ctx, a);
    expect(disponibles(f, standard.id).slice(0, 3)).toEqual([20, 20, 23]);
    expect(disponibles(f, complet.id).slice(0, 2)).toEqual([11, 12]);
    expect(disponibles(f, demi.id).slice(0, 2)).toEqual([5.5, 6]);
  });

  it('RCH-4 : inactive à charge présente, inactive à charge hors période absente, ancien est_ressource présent', async () => {
    const a = await admin(ctx);
    const p = await projet(ctx, a, 'P8', 'Projet huit');
    const actif = await utilisateur(ctx, 'Actif');
    const inactifCharge = await utilisateur(ctx, 'InactifCharge');
    const inactifHors = await utilisateur(ctx, 'InactifHors');
    const ancien = await utilisateur(ctx, 'Ancien');
    const charge = await activite(ctx, a, p.id, inactifCharge, 'Tâche en mars');
    await planifier(ctx, charge.assignation, '2027-03-10', 1);
    const hors = await activite(ctx, a, p.id, inactifHors, 'Tâche hors période');
    await imputer(ctx, inactifHors, hors.assignation, '2026-12-28', '2026-12-31', 1);
    await imputer(ctx, inactifHors, hors.assignation, '2028-01-31', '2028-02-01', 1);
    const av = await activite(ctx, a, p.id, ancien, 'Tâche de l’ancien');
    await planifier(ctx, av.assignation, '2027-02-03', 2);
    await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = ANY($1)', [
      [inactifCharge.id, inactifHors.id],
    ]);
    await ctx.pool.query('UPDATE utilisateur SET est_ressource = false WHERE id = $1', [ancien.id]);

    const f = await lire(ctx, a);
    expect(f.ressources.map((r) => [r.nom, r.actif])).toEqual([
      ['Actif', true],
      ['Ancien', true],
      ['InactifCharge', false],
    ]);
    expect(actif.id).toBeGreaterThan(0);
    expect(
      f.lignes.filter((l) => l.ressource_id === inactifCharge.id).map((l) => [l.mois, l.planifie]),
    ).toEqual([['2027-03', 1]]);
    expect(
      f.lignes.filter((l) => l.ressource_id === ancien.id).map((l) => [l.mois, l.planifie]),
    ).toEqual([['2027-02', 2]]);
  });

  it('RCH-5 : tri par nom sans tenir compte de la casse, puis par id', async () => {
    const a = await admin(ctx);
    await utilisateur(ctx, 'Charles');
    await utilisateur(ctx, 'bruno');
    const premier = await utilisateur(ctx, 'Alice');
    const second = await utilisateur(ctx, 'alice');
    const f = await lire(ctx, a);
    expect(f.ressources.map((r) => r.nom)).toEqual(['Alice', 'alice', 'bruno', 'Charles']);
    expect(f.ressources.slice(0, 2).map((r) => r.ressource_id)).toEqual([premier.id, second.id]);
  });
});

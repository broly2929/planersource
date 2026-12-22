import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { calculer, tache, travail } from './lot2a-helpers.js';
import { affecter, appel, creerProjet } from './lot1-helpers.js';
import { admin, utilisateur } from './vues-charge-helpers.js';

/*
 * Lot conges-moteur (D-455), SPEC §4 « Congés prévisionnels dans le calcul (conges-moteur, D-455) ».
 * Valeurs attendues recopiées des cas CPC-1 à CPC-6 (point 9), jamais recalculées.
 */

interface Fines {
  disponibles: { ressource_id: number; mois: string; disponible: number }[];
  lignes: { ressource_id: number; mois: string; planifie: number }[];
}

interface Jeu {
  forfait: number;
  bascule: string | null;
  conge?: [string, string];
  charge: number;
  d0: string;
}

/** Forfait réglé et congé posé par l'API, une activité ASAP d'Alice, calcul global à `d0`. */
async function jouer(ctx: TestCtx, jeu: Jeu) {
  const a = await admin(ctx);
  const alice = await utilisateur(ctx, 'Alice', 'ressource');
  const api = appel(ctx, a);
  const { rows } = await ctx.pool.query<{ id: number }>(
    'SELECT id FROM calendrier WHERE est_defaut',
  );
  const r = await api.patch(`/api/calendriers/${rows[0]!.id}`, {
    conges_annuels: jeu.forfait,
    conges_connus_jusqu_au: jeu.bascule,
  });
  expect(r.statusCode, r.body).toBe(200);
  if (jeu.conge) {
    const [debut, fin] = jeu.conge;
    const c = await api.post('/api/absences', {
      ressource_id: alice.id,
      debut,
      fin,
      portion: 'journee',
      motif: 'conge',
    });
    expect(c.statusCode, c.body).toBe(201);
  }
  const p = await creerProjet(ctx, a, { chef_id: a.id, date_debut: '2027-01-04' });
  await affecter(ctx, p.id, alice.id);
  const { assignation } = await tache(ctx, a, p.id, alice.id, jeu.charge);
  const calcul = await calculer(ctx, a, { d0: jeu.d0 });
  expect(calcul.statusCode, calcul.body).toBe(200);
  const f = (await api.get(`/api/charge?debut=${jeu.d0.slice(0, 7)}`)).json() as Fines;
  const mois = f.disponibles.filter((d) => d.ressource_id === alice.id);
  const planifie = mois.map(
    (d) => f.lignes.find((l) => l.ressource_id === alice.id && l.mois === d.mois)?.planifie ?? 0,
  );
  const disponible = mois.map((d) => d.disponible);
  planifie.forEach((v, i) => expect(v, mois[i]!.mois).toBeLessThanOrEqual(disponible[i]!));
  return { planifie, disponible, jours: await travail(ctx, assignation.id) };
}

/** Charges distinctes posées un mois, hors dernier jour du travail (reliquat). */
const parJour = (jours: { jour: string; charge: number }[], mois: string) => [
  ...new Set(
    jours
      .slice(0, -1)
      .filter((x) => x.jour.startsWith(mois))
      .map((x) => x.charge),
  ),
];

describe('Congés prévisionnels dans le calcul (D-455)', () => {
  const ctx = useTestApp();
  const ETE: [string, string] = ['2027-07-05', '2027-07-23'];

  it('CPC-1 : forfait sans bascule, 40 j : 0,9 j par jour, jamais plus que le disponible', async () => {
    const r = await jouer(ctx, { forfait: 26.1, bascule: null, charge: 40, d0: '2027-01-04' });
    expect(r.planifie.slice(0, 4)).toEqual([18, 18, 4, 0]);
    expect(r.disponible.slice(0, 3)).toEqual([18.9, 18, 20.7]);
    expect(parJour(r.jours, '2027')).toEqual([0.9]);
  });

  it('CPC-2 : congé posé après la bascule : le mois du congé reste sous son disponible', async () => {
    const r = await jouer(ctx, {
      forfait: 26.1,
      bascule: '2027-06-30',
      conge: ETE,
      charge: 60,
      d0: '2027-07-01',
    });
    expect(r.planifie.slice(0, 5)).toEqual([5.11, 20.02, 20.02, 14.85, 0]);
    expect(r.disponible.slice(0, 4)).toEqual([5.15, 20.15, 20.15, 19.24]);
    expect(parJour(r.jours, '2027-07')).toEqual([0.73]);
    expect(parJour(r.jours, '2027-08')).toEqual([0.91]);
    expect(parJour(r.jours, '2027-09')).toEqual([0.91]);
  });

  it('CPC-3 : congé posé avant D0 compté dans l’année', async () => {
    const r = await jouer(ctx, {
      forfait: 26.1,
      bascule: '2027-06-30',
      conge: ['2027-05-03', '2027-05-07'],
      charge: 18.48,
      d0: '2027-07-01',
    });
    expect(r.planifie.slice(0, 2)).toEqual([18.48, 0]);
    expect(r.disponible[0]).toBe(18.49);
    expect(parJour(r.jours, '2027-07')).toEqual([0.84]);
  });

  it('CPC-4 : pleine capacité jusqu’à la bascule', async () => {
    const r = await jouer(ctx, {
      forfait: 26.1,
      bascule: '2027-06-30',
      charge: 30,
      d0: '2027-06-01',
    });
    expect(r.planifie.slice(0, 3)).toEqual([22, 8, 0]);
    expect(parJour(r.jours, '2027-06')).toEqual([1]);
    expect(parJour(r.jours, '2027-07')).toEqual([0.8]);
  });

  it('CPC-5 : D0 en cours de mois : le congé passé du mois compte', async () => {
    const r = await jouer(ctx, {
      forfait: 26.1,
      bascule: '2027-06-30',
      conge: ETE,
      charge: 3,
      d0: '2027-07-26',
    });
    expect(r.jours.map((x) => [x.jour, x.charge])).toEqual([
      ['2027-07-26', 0.73],
      ['2027-07-27', 0.73],
      ['2027-07-28', 0.73],
      ['2027-07-29', 0.73],
      ['2027-07-30', 0.08],
    ]);
  });

  it('CPC-6 : forfait 0 : calcul inchangé', async () => {
    const r = await jouer(ctx, {
      forfait: 0,
      bascule: '2027-06-30',
      conge: ETE,
      charge: 30,
      d0: '2027-06-01',
    });
    expect(r.planifie.slice(0, 4)).toEqual([22, 7, 1, 0]);
    expect(parJour(r.jours, '2027')).toEqual([1]);
  });
});

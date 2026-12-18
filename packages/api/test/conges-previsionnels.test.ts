import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { corps, liste } from './lot1-helpers.js';
import { admin, appel, sansEffet, utilisateur } from './vues-charge-helpers.js';
import type { Acteur } from './lot1-helpers.js';

/*
 * Lot conges-previsionnels (D-441), SPEC §4 « Congés prévisionnels (conges-previsionnels, D-441) ».
 * Valeurs attendues recopiées des cas CPV-1 à CPV-11 (point 6), jamais recalculées.
 */

interface Fines {
  disponibles: { ressource_id: number; mois: string; disponible: number }[];
}

const B = '2027-06-30';

async function calendrierDefaut(ctx: TestCtx): Promise<number> {
  const { rows } = await ctx.pool.query<{ id: number }>(
    'SELECT id FROM calendrier WHERE est_defaut',
  );
  return rows[0]!.id;
}

/** Monde CPV : administrateur et Alice (capacité 1, calendrier par défaut lundi à vendredi sans férié). */
async function monde(ctx: TestCtx) {
  const a = await admin(ctx);
  const alice = await utilisateur(ctx, 'Alice', 'ressource');
  const cal = await calendrierDefaut(ctx);
  return { admin: a, alice, cal };
}

async function regler(
  ctx: TestCtx,
  par: Acteur,
  cal: number,
  conges_annuels: number,
  conges_connus_jusqu_au: string | null,
) {
  const r = await appel(ctx, par).patch(`/api/calendriers/${cal}`, {
    conges_annuels,
    conges_connus_jusqu_au,
  });
  expect(r.statusCode, r.body).toBe(200);
}

async function poser(
  ctx: TestCtx,
  par: Acteur,
  ressource: number,
  debut: string,
  fin: string,
  motif = 'conge',
  portion = 'journee',
) {
  const r = await appel(ctx, par).post('/api/absences', {
    ressource_id: ressource,
    debut,
    fin,
    portion,
    motif,
  });
  expect(r.statusCode, r.body).toBe(201);
}

async function disponibles(ctx: TestCtx, par: Acteur, id: number, debut = '2027-01') {
  const r = await appel(ctx, par).get(`/api/charge?debut=${debut}`);
  expect(r.statusCode, r.body).toBe(200);
  return (r.json() as Fines).disponibles
    .filter((d) => d.ressource_id === id)
    .map((d) => d.disponible);
}

describe('Congés prévisionnels (D-441)', () => {
  const ctx = useTestApp();

  it('CPA-1 : migration 047, valeurs par défaut et bornes en base', async () => {
    const cal = await calendrierDefaut(ctx);
    const { rows } = await ctx.pool.query<{ c: string; d: string | null }>(
      'SELECT conges_annuels::text AS c, conges_connus_jusqu_au::text AS d FROM calendrier WHERE id = $1',
      [cal],
    );
    expect(Number(rows[0]!.c)).toBe(0);
    expect(rows[0]!.d).toBeNull();
    for (const v of ['-1', '366.01']) {
      await expect(
        ctx.pool.query('UPDATE calendrier SET conges_annuels = $2::numeric WHERE id = $1', [
          cal,
          v,
        ]),
        v,
      ).rejects.toThrow();
    }
  });

  it('CPA-2 : création, lecture, modification partielle et historique', async () => {
    const a = await admin(ctx);
    const api = appel(ctx, a);
    const sans = corps(await api.post('/api/calendriers', { nom: 'Sans forfait' }));
    expect(sans.conges_annuels).toBe(0);
    expect(sans.conges_connus_jusqu_au).toBeNull();
    const r = await api.post('/api/calendriers', {
      nom: 'Avec forfait',
      conges_annuels: 26.1,
      conges_connus_jusqu_au: B,
    });
    expect(r.statusCode, r.body).toBe(201);
    const avec = corps(r);
    expect(avec.conges_annuels).toBe(26.1);
    expect(avec.conges_connus_jusqu_au).toBe(B);
    const lu = corps(await api.get(`/api/calendriers/${avec.id}`));
    expect([lu.conges_annuels, lu.conges_connus_jusqu_au]).toEqual([26.1, B]);
    const tous = liste(await api.get('/api/calendriers'));
    expect(tous.find((c) => c.id === avec.id)?.conges_annuels).toBe(26.1);

    const p = await api.patch(`/api/calendriers/${avec.id}`, { conges_annuels: 25 });
    expect(p.statusCode, p.body).toBe(200);
    expect([corps(p).conges_annuels, corps(p).conges_connus_jusqu_au]).toEqual([25, B]);
    const q = await api.patch(`/api/calendriers/${avec.id}`, { conges_connus_jusqu_au: null });
    expect([corps(q).conges_annuels, corps(q).conges_connus_jusqu_au]).toEqual([25, null]);

    const entrees = liste(await api.get('/api/historique?entite=calendrier')).filter(
      (e) => e.entite_id === avec.id && e.operation === 'modification',
    );
    expect(entrees.map((e) => e.champ).sort()).toEqual([
      'conges_annuels',
      'conges_connus_jusqu_au',
    ]);
  });

  it('CPA-3 : refus 400 et 403, base inchangée', async () => {
    const a = await admin(ctx);
    const chef = await utilisateur(ctx, 'Chef', 'chef_de_projet');
    const cal = await calendrierDefaut(ctx);
    const api = appel(ctx, a);
    const mauvais: Record<string, unknown>[] = [
      { conges_annuels: 366.01 },
      { conges_annuels: -0.5 },
      { conges_annuels: 1.234 },
      { conges_annuels: '10' },
      { conges_connus_jusqu_au: '2027-13-01' },
      { conges_connus_jusqu_au: '30/06/2027' },
    ];
    for (const m of mauvais) {
      const libelle = JSON.stringify(m);
      const r = await sansEffet(ctx, 400, () =>
        api.post('/api/calendriers', { nom: 'Refusé', ...m }),
      );
      expect(r.json(), libelle).toEqual({ erreur: 'Données invalides' });
      await sansEffet(ctx, 400, () => api.patch(`/api/calendriers/${cal}`, m), libelle);
    }
    await sansEffet(ctx, 403, () =>
      appel(ctx, chef).patch(`/api/calendriers/${cal}`, { conges_annuels: 10 }),
    );
  });

  it('CPA-4 : disponibles CPV-1 à CPV-7, CPV-9 à CPV-11', async () => {
    const m = await monde(ctx);
    const vider = () => ctx.pool.query('DELETE FROM absence');
    const capacite = (c: number) =>
      ctx.pool.query('UPDATE utilisateur SET capacite = $2 WHERE id = $1', [m.alice.id, c]);
    const lire = () => disponibles(ctx, m.admin, m.alice.id);

    await regler(ctx, m.admin, m.cal, 26.1, null);
    expect(await lire(), 'CPV-1').toEqual([
      18.9, 18, 20.7, 19.8, 18.9, 19.8, 19.8, 19.8, 19.8, 18.9, 19.8, 20.7,
    ]);

    await regler(ctx, m.admin, m.cal, 26.1, B);
    expect(await lire(), 'CPV-2').toEqual([
      21, 20, 23, 22, 21, 22, 17.65, 17.65, 17.65, 16.85, 17.65, 18.46,
    ]);

    await poser(ctx, m.admin, m.alice.id, '2027-07-05', '2027-07-23');
    expect(await lire(), 'CPV-3').toEqual([
      21, 20, 23, 22, 21, 22, 5.15, 20.15, 20.15, 19.24, 20.15, 21.07,
    ]);
    await vider();

    await poser(ctx, m.admin, m.alice.id, '2027-05-03', '2027-05-07');
    expect(await lire(), 'CPV-4').toEqual([
      21, 20, 23, 22, 16, 22, 18.49, 18.49, 18.49, 17.65, 18.49, 19.33,
    ]);
    await vider();

    await poser(ctx, m.admin, m.alice.id, '2027-05-03', '2027-05-07', 'formation');
    expect(await lire(), 'CPV-5').toEqual([
      21, 20, 23, 22, 16, 22, 17.65, 17.65, 17.65, 16.85, 17.65, 18.46,
    ]);
    await vider();

    await regler(ctx, m.admin, m.cal, 10, null);
    await poser(ctx, m.admin, m.alice.id, '2027-07-05', '2027-07-23');
    expect(await lire(), 'CPV-6').toEqual([21, 20, 23, 22, 21, 22, 7, 22, 22, 21, 22, 23]);
    await vider();

    await regler(ctx, m.admin, m.cal, 26.1, null);
    await capacite(0.5);
    expect(await lire(), 'CPV-7').toEqual([
      9.45, 9, 10.35, 9.9, 9.45, 9.9, 9.9, 9.9, 9.9, 9.45, 9.9, 10.35,
    ]);
    await capacite(1);

    await poser(ctx, m.admin, m.alice.id, '2027-01-05', '2027-01-05', 'conge', 'matin');
    expect((await lire())[0], 'CPV-9').toBe(18.45);
    await vider();

    await regler(ctx, m.admin, m.cal, 366, null);
    expect(await lire(), 'CPV-10').toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

    await regler(ctx, m.admin, m.cal, 0, B);
    await poser(ctx, m.admin, m.alice.id, '2027-07-05', '2027-07-23');
    expect(await lire(), 'CPV-11').toEqual([21, 20, 23, 22, 21, 22, 7, 22, 22, 21, 22, 23]);
  });

  it('CPA-5 : disponibles sur deux années civiles (CPV-8)', async () => {
    const m = await monde(ctx);
    await regler(ctx, m.admin, m.cal, 26.1, B);
    expect(await disponibles(ctx, m.admin, m.alice.id, '2027-07'), 'CPV-8').toEqual([
      17.65, 17.65, 17.65, 16.85, 17.65, 18.46, 18.9, 18.9, 20.7, 18, 20.7, 19.8,
    ]);
  });
});

describe('Congés prévisionnels (D-441), bornes', () => {
  const ctx = useTestApp();

  it('CPA-6 : dates hors 2000 à 2099, types faux, 403 en création : base inchangée', async () => {
    const a = await admin(ctx);
    const chef = await utilisateur(ctx, 'Chef', 'chef_de_projet');
    const cal = await calendrierDefaut(ctx);
    const api = appel(ctx, a);
    const mauvais: Record<string, unknown>[] = [
      { conges_connus_jusqu_au: '0000-01-01' },
      { conges_connus_jusqu_au: '1999-12-31' },
      { conges_connus_jusqu_au: '2100-01-01' },
      { conges_connus_jusqu_au: 20270630 },
      { conges_annuels: null },
    ];
    for (const m of mauvais) {
      const libelle = JSON.stringify(m);
      const r = await sansEffet(
        ctx,
        400,
        () => api.post('/api/calendriers', { nom: 'Refusé', ...m }),
        libelle,
      );
      expect(r.json(), libelle).toEqual({ erreur: 'Données invalides' });
      await sansEffet(ctx, 400, () => api.patch(`/api/calendriers/${cal}`, m), libelle);
    }
    await sansEffet(ctx, 403, () =>
      appel(ctx, chef).post('/api/calendriers', { nom: 'Refusé', conges_annuels: 10 }),
    );
  });
});

import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import type { Acteur, Corps } from './lot1-helpers.js';
import { admin, appel, LEADER, sansEffet, utilisateur } from './vues-charge-helpers.js';

/*
 * Lot feries-pays (D-444), SPEC §4 « Jours fériés pré-remplis par pays (feries-pays, D-444) ».
 * Valeurs attendues recopiées des cas FPV-1 à FPV-11 et des tables IN-KA-2027 et TH-2027, jamais recalculées.
 */

/** JJ/MM d'une année → AAAA-MM-JJ. */
const dates = (annee: number, jjmm: string[]) =>
  jjmm.map((d) => `${annee}-${d.slice(3, 5)}-${d.slice(0, 2)}`);

const IN_KA_2027: [string, string][] = [
  ['15/01', 'Makara Sankranti'],
  ['26/01', 'Republic Day'],
  ['06/03', 'Maha Shivaratri'],
  ['10/03', 'Khutub-e-Ramzan'],
  ['26/03', 'Good Friday'],
  ['07/04', 'Ugadi'],
  ['14/04', 'Ambedkar Jayanti'],
  ['18/04', 'Mahaveera Jayanti'],
  ['01/05', 'May Day'],
  ['09/05', 'Basava Jayanti'],
  ['17/05', 'Bakrid'],
  ['16/06', 'Last day of Moharram'],
  ['15/08', 'Independence Day, Eid-Milad'],
  ['04/09', 'Varasiddhi Vinayaka Vrata'],
  ['29/09', 'Mahalaya Amavasya'],
  ['02/10', 'Gandhi Jayanti'],
  ['09/10', 'Mahanavami, Ayudha Pooja'],
  ['10/10', 'Vijayadashami'],
  ['15/10', 'Valmiki Jayanti'],
  ['28/10', 'Naraka Chaturdashi'],
  ['30/10', 'Deepavali'],
  ['01/11', 'Kannada Rajyotsava'],
  ['16/11', 'Kanakadasa Jayanti'],
  ['25/12', 'Christmas'],
];

const TH_2027: [string, string][] = [
  ['01/01', "Jour de l'an"],
  ['21/02', 'Makha Bucha'],
  ['22/02', 'Makha Bucha (remplacement)'],
  ['06/04', 'Jour de Chakri'],
  ['13/04', 'Songkran'],
  ['14/04', 'Songkran'],
  ['15/04', 'Songkran'],
  ['01/05', 'Fête du Travail'],
  ['03/05', 'Fête du Travail (remplacement)'],
  ['04/05', 'Couronnement'],
  ['20/05', 'Visakha Bucha'],
  ['03/06', 'Anniversaire de la reine'],
  ['18/07', 'Asanha Bucha'],
  ['19/07', 'Khao Phansa'],
  ['28/07', 'Anniversaire du roi'],
  ['12/08', 'Fête des mères'],
  ['13/10', 'Mémorial du roi Bhumibol'],
  ['23/10', 'Jour de Chulalongkorn'],
  ['25/10', 'Jour de Chulalongkorn (remplacement)'],
  ['05/12', 'Fête des pères'],
  ['06/12', 'Fête des pères (remplacement)'],
  ['10/12', 'Jour de la Constitution'],
  ['31/12', 'Saint-Sylvestre'],
];

const avecAnnee = (annee: number, t: [string, string][]) =>
  t.map(([d, libelle]) => ({ jour: dates(annee, [d])[0]!, libelle }));

async function calendrier(ctx: TestCtx, par: Acteur, nom: string): Promise<number> {
  const r = await appel(ctx, par).post('/api/calendriers', { nom });
  expect(r.statusCode, r.body).toBe(201);
  return (r.json() as { id: number }).id;
}

async function preRemplir(
  ctx: TestCtx,
  par: Acteur,
  cal: number,
  pays: string,
  de: number,
  a: number,
): Promise<Corps> {
  const r = await appel(ctx, par).post(`/api/calendriers/${cal}/feries/pre-remplir`, {
    pays,
    de,
    a,
  });
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Corps;
}

/** Jours fériés relus en base, croissants. */
async function feries(ctx: TestCtx, cal: number) {
  const { rows } = await ctx.pool.query<{ jour: string; libelle: string }>(
    'SELECT jour::text AS jour, libelle FROM calendrier_ferie WHERE calendrier_id = $1 ORDER BY jour',
    [cal],
  );
  return rows;
}
const jours = async (ctx: TestCtx, cal: number) => (await feries(ctx, cal)).map((f) => f.jour);

describe('Jours fériés pré-remplis par pays (D-444)', () => {
  it('FPU-1 : Pâques (FPV-1)', async () => {
    const { paques } = await import('../src/planning/feries-pays.js');
    expect([2000, 2024, 2025, 2026, 2027, 2028, 2038].map(paques)).toEqual([
      '2000-04-23',
      '2024-03-31',
      '2025-04-20',
      '2026-04-05',
      '2027-03-28',
      '2028-04-16',
      '2038-04-25',
    ]);
  });

  it('FPU-2 : deux fériés le même jour, une seule date (France 2008)', async () => {
    const { feriesDuPays } = await import('../src/planning/feries-pays.js');
    const { feries } = feriesDuPays('FR', 2008);
    expect(feries).toHaveLength(9);
    expect(feries.find((f) => f.jour === '2008-05-01')?.libelle).toBe('Fête du Travail, Ascension');
  });

  const ctx = useTestApp();

  it('FPA-1 : France 2027 (FPV-2)', async () => {
    const a = await admin(ctx);
    const cal = await calendrier(ctx, a, 'Paris');
    expect(await preRemplir(ctx, a, cal, 'FR', 2027, 2027)).toEqual({
      ajoutes: 10,
      deja_presents: 0,
      annees_incompletes: [],
    });
    expect(await jours(ctx, cal)).toEqual(
      dates(2027, [
        '01/01',
        '29/03',
        '01/05',
        '06/05',
        '08/05',
        '14/07',
        '15/08',
        '01/11',
        '11/11',
        '25/12',
      ]),
    );
    expect((await feries(ctx, cal)).find((f) => f.jour === '2027-03-29')?.libelle).toBe(
      'Lundi de Pâques',
    );
  });

  it('FPA-2 : France 2028 (FPV-3)', async () => {
    const a = await admin(ctx);
    const cal = await calendrier(ctx, a, 'Paris');
    await preRemplir(ctx, a, cal, 'FR', 2028, 2028);
    expect(await jours(ctx, cal)).toEqual(
      dates(2028, [
        '01/01',
        '17/04',
        '01/05',
        '08/05',
        '25/05',
        '14/07',
        '15/08',
        '01/11',
        '11/11',
        '25/12',
      ]),
    );
  });

  it('FPA-3 : Suède 2027 et 2028 (FPV-4, FPV-5)', async () => {
    const a = await admin(ctx);
    const c27 = await calendrier(ctx, a, 'Stockholm 2027');
    const c28 = await calendrier(ctx, a, 'Stockholm 2028');
    await preRemplir(ctx, a, c27, 'SE', 2027, 2027);
    await preRemplir(ctx, a, c28, 'SE', 2028, 2028);
    expect(await jours(ctx, c27)).toEqual(
      dates(2027, [
        '01/01',
        '06/01',
        '26/03',
        '28/03',
        '29/03',
        '01/05',
        '06/05',
        '16/05',
        '06/06',
        '25/06',
        '26/06',
        '06/11',
        '24/12',
        '25/12',
        '26/12',
        '31/12',
      ]),
    );
    expect((await feries(ctx, c27)).find((f) => f.jour === '2027-06-25')?.libelle).toBe(
      'Veille de la Saint-Jean',
    );
    expect(await jours(ctx, c28)).toEqual(
      dates(2028, [
        '01/01',
        '06/01',
        '14/04',
        '16/04',
        '17/04',
        '01/05',
        '25/05',
        '04/06',
        '06/06',
        '23/06',
        '24/06',
        '04/11',
        '24/12',
        '25/12',
        '26/12',
        '31/12',
      ]),
    );
  });

  it('FPA-4 : Inde (Karnataka) 2027, table IN-KA-2027 (FPV-6)', async () => {
    const a = await admin(ctx);
    const cal = await calendrier(ctx, a, 'Bangalore');
    expect(await preRemplir(ctx, a, cal, 'IN-KA', 2027, 2027)).toEqual({
      ajoutes: 24,
      deja_presents: 0,
      annees_incompletes: [],
    });
    expect(await feries(ctx, cal)).toEqual(avecAnnee(2027, IN_KA_2027));
  });

  it('FPA-5 : Thaïlande 2027, table TH-2027 (FPV-7)', async () => {
    const a = await admin(ctx);
    const cal = await calendrier(ctx, a, 'Bangkok');
    expect(await preRemplir(ctx, a, cal, 'TH', 2027, 2027)).toEqual({
      ajoutes: 23,
      deja_presents: 0,
      annees_incompletes: [],
    });
    expect(await feries(ctx, cal)).toEqual(avecAnnee(2027, TH_2027));
  });

  it('FPA-6 : années partielles signalées (FPV-8, FPV-9)', async () => {
    const a = await admin(ctx);
    const blr = await calendrier(ctx, a, 'Bangalore');
    expect(await preRemplir(ctx, a, blr, 'IN-KA', 2027, 2028)).toEqual({
      ajoutes: 31,
      deja_presents: 0,
      annees_incompletes: [2028],
    });
    expect((await jours(ctx, blr)).filter((j) => j.startsWith('2028'))).toEqual(
      dates(2028, ['26/01', '14/04', '01/05', '15/08', '02/10', '01/11', '25/12']),
    );
    const bkk = await calendrier(ctx, a, 'Bangkok');
    expect(await preRemplir(ctx, a, bkk, 'TH', 2026, 2026)).toEqual({
      ajoutes: 15,
      deja_presents: 0,
      annees_incompletes: [2026],
    });
    expect(await jours(ctx, bkk)).toEqual(
      dates(2026, [
        '01/01',
        '06/04',
        '13/04',
        '14/04',
        '15/04',
        '01/05',
        '04/05',
        '03/06',
        '28/07',
        '12/08',
        '13/10',
        '23/10',
        '05/12',
        '10/12',
        '31/12',
      ]),
    );
  });

  it('FPA-7 : date déjà présente gardée, demande rejouée sans effet (FPV-10)', async () => {
    const a = await admin(ctx);
    const cal = await calendrier(ctx, a, 'Paris');
    const r = await appel(ctx, a).post(`/api/calendriers/${cal}/feries`, {
      jour: '2027-12-25',
      libelle: 'Fermeture',
    });
    expect(r.statusCode, r.body).toBe(201);
    expect(await preRemplir(ctx, a, cal, 'FR', 2027, 2027)).toEqual({
      ajoutes: 9,
      deja_presents: 1,
      annees_incompletes: [],
    });
    expect((await feries(ctx, cal)).find((f) => f.jour === '2027-12-25')?.libelle).toBe(
      'Fermeture',
    );
    const avant = await feries(ctx, cal);
    expect(await preRemplir(ctx, a, cal, 'FR', 2027, 2027)).toEqual({
      ajoutes: 0,
      deja_presents: 10,
      annees_incompletes: [],
    });
    expect(await feries(ctx, cal)).toEqual(avant);
  });

  it('FPA-8 : refus, base inchangée (FPV-11)', async () => {
    const a = await admin(ctx);
    const chef = await utilisateur(ctx, 'Chef', 'chef_de_projet');
    const leader = await utilisateur(ctx, 'Leader', LEADER);
    const cal = await calendrier(ctx, a, 'Paris');
    const url = `/api/calendriers/${cal}/feries/pre-remplir`;
    const ok = { pays: 'FR', de: 2027, a: 2027 };

    await sansEffet(ctx, 401, () => appel(ctx).post(url, ok), 'sans session');
    await sansEffet(ctx, 403, () => appel(ctx, chef).post(url, ok), 'chef');
    await sansEffet(ctx, 403, () => appel(ctx, leader).post(url, ok), 'leader');
    await sansEffet(
      ctx,
      404,
      () => appel(ctx, a).post('/api/calendriers/abc/feries/pre-remplir', ok),
      'abc',
    );
    const inconnu = await sansEffet(
      ctx,
      404,
      () => appel(ctx, a).post('/api/calendriers/999999/feries/pre-remplir', ok),
      '999999',
    );
    expect(inconnu.json()).toEqual({ erreur: 'Calendrier introuvable' });

    const invalides: [string, Corps][] = [
      ['2027 à 2038', { pays: 'FR', de: 2027, a: 2038 }],
      ['pays DE', { pays: 'DE', de: 2027, a: 2027 }],
      ['de > a', { pays: 'FR', de: 2028, a: 2027 }],
      ['1999', { pays: 'FR', de: 1999, a: 1999 }],
      ['2100', { pays: 'FR', de: 2100, a: 2100 }],
      ['texte', { pays: 'FR', de: '2027', a: 2027 }],
      ['2027,5', { pays: 'FR', de: 2027.5, a: 2028 }],
      ['champ en trop', { pays: 'FR', de: 2027, a: 2027, x: 1 }],
      ['pays absent', { de: 2027, a: 2027 }],
    ];
    for (const [libelle, corpsInvalide] of invalides) {
      const r = await sansEffet(ctx, 400, () => appel(ctx, a).post(url, corpsInvalide), libelle);
      expect(r.json()).toEqual({ erreur: 'Données invalides' });
    }

    const large = await preRemplir(ctx, a, cal, 'FR', 2027, 2037);
    expect(large.ajoutes).toBe(110);
    expect(await jours(ctx, cal)).toHaveLength(110);
  });

  it('FPA-9 : jour pré-rempli lu comme férié par la grille, retiré comme une saisie manuelle', async () => {
    const a = await admin(ctx);
    const alice = await utilisateur(ctx, 'Alice', 'ressource');
    const { rows } = await ctx.pool.query<{ id: number }>(
      'SELECT id FROM calendrier WHERE est_defaut',
    );
    const cal = rows[0]!.id;
    await preRemplir(ctx, a, cal, 'FR', 2027, 2027);
    const lire = async () => {
      const r = await appel(ctx, a).get('/api/absences/grille?mois=2027-03');
      expect(r.statusCode, r.body).toBe(200);
      return (r.json() as { id: number; jours_non_ouvres: string[] }[]).find(
        (l) => l.id === alice.id,
      )!.jours_non_ouvres;
    };
    expect(await lire()).toContain('2027-03-29');
    const del = await appel(ctx, a).delete(`/api/calendriers/${cal}/feries/2027-03-29`);
    expect(del.statusCode, del.body).toBe(204);
    expect(await lire()).not.toContain('2027-03-29');
    expect(await jours(ctx, cal)).toHaveLength(9);
  });
});

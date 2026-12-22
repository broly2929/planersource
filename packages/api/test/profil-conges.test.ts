// Lot profil-conges (D-496) : périodes de congés récurrentes d'un calendrier. CPP-1 à CPP-8, CPQ-1 à CPQ-3, PCG-1, PCG-2.
// Valeurs attendues recopiées de SPEC §4 « Profil de congés (profil-conges, D-496) », jamais recalculées.
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { affecter, appel, corps, creerProjet, type Acteur, type Corps } from './lot1-helpers.js';
import { calculer, tache, travail } from './lot2a-helpers.js';
import { refus } from './taux-helpers.js';
import { admin, utilisateur } from './vues-charge-helpers.js';

const FEVRIER = { du: '02-15', au: '02-21', jours: 5 };
const AOUT = { du: '08-01', au: '08-21', jours: 15 };
const NOEL = { du: '12-24', au: '12-31', jours: 5 };
const Q = [FEVRIER, AOUT, NOEL];

interface Reglage {
  forfait: number;
  profil: Corps[];
  bascule?: string;
  conges?: [string, string][];
}
interface Fines {
  disponibles: { ressource_id: number; mois: string; disponible: number }[];
  lignes: { ressource_id: number; mois: string; planifie: number }[];
}

async function calendrierDefaut(ctx: TestCtx): Promise<number> {
  const { rows } = await ctx.pool.query<{ id: number }>(
    'SELECT id FROM calendrier WHERE est_defaut',
  );
  return rows[0]!.id;
}

/** Administrateur, Alice (capacité 1, calendrier par défaut) ; forfait, profil et congés posés par l'API. */
async function monde(ctx: TestCtx, r: Reglage) {
  const a = await admin(ctx);
  const alice = await utilisateur(ctx, 'Alice', 'ressource');
  const api = appel(ctx, a);
  const p = await api.patch(`/api/calendriers/${await calendrierDefaut(ctx)}`, {
    conges_annuels: r.forfait,
    conges_connus_jusqu_au: r.bascule ?? null,
    profil_conges: r.profil,
  });
  expect(p.statusCode, p.body).toBe(200);
  for (const [debut, fin] of r.conges ?? []) {
    const c = await api.post('/api/absences', {
      ressource_id: alice.id,
      debut,
      fin,
      portion: 'journee',
      motif: 'conge',
    });
    expect(c.statusCode, c.body).toBe(201);
  }
  return { a, alice };
}

async function fines(ctx: TestCtx, a: Acteur, id: number, debut: string) {
  const f = (await appel(ctx, a).get(`/api/charge?debut=${debut}`)).json() as Fines;
  const mois = f.disponibles.filter((d) => d.ressource_id === id);
  return {
    disponible: mois.map((d) => d.disponible),
    planifie: mois.map(
      (d) => f.lignes.find((l) => l.ressource_id === id && l.mois === d.mois)?.planifie ?? 0,
    ),
  };
}

describe('Profil de congés : disponible (D-496, CPP-n)', () => {
  const ctx = useTestApp();
  const FEV: [string, string] = ['2027-02-15', '2027-02-19'];
  const PLEIN = [21, 15, 23, 22, 21, 22, 22, 7, 22, 21, 22, 18];
  const cas: [string, Reglage, number[]][] = [
    ['CPP-1 : profil entier, sans bascule', { forfait: 25, profil: Q }, PLEIN],
    [
      'CPP-2 : 5 jours hors profil, lissés',
      { forfait: 30, profil: Q },
      [20.6, 14.62, 22.56, 21.58, 20.6, 21.58, 21.58, 6.58, 21.58, 20.6, 21.58, 17.56],
    ],
    [
      'CPP-3 : bascule au 30/06, rien de posé : report sur août et Noël',
      { forfait: 25, profil: Q, bascule: '2027-06-30' },
      [21, 20, 23, 22, 21, 22, 22, 3.25, 22, 21, 22, 16.75],
    ],
    [
      'CPP-4 : congé posé avant la bascule, hors période',
      {
        forfait: 25,
        profil: Q,
        bascule: '2027-06-30',
        conges: [['2027-05-03', '2027-05-07']],
      },
      [21, 20, 23, 22, 16, 22, 22, 7, 22, 21, 22, 18],
    ],
    [
      'CPP-5 : août déjà posé, pas compté deux fois',
      {
        forfait: 25,
        profil: Q,
        bascule: '2027-06-30',
        conges: [FEV, ['2027-08-02', '2027-08-20']],
      },
      PLEIN,
    ],
    [
      'CPP-6 : bascule au milieu d’une période',
      {
        forfait: 25,
        profil: Q,
        bascule: '2027-08-15',
        conges: [FEV, ['2027-08-02', '2027-08-13']],
      },
      PLEIN,
    ],
    [
      'CPP-7 : plus de période après la bascule : réparti sur les jours restants',
      { forfait: 5, profil: [FEVRIER], bascule: '2027-06-30' },
      [21, 20, 23, 22, 21, 22, 21.17, 21.17, 21.17, 20.21, 21.17, 22.13],
    ],
  ];
  for (const [nom, reglage, attendu] of cas) {
    it(nom, async () => {
      const { a, alice } = await monde(ctx, reglage);
      expect((await fines(ctx, a, alice.id, '2027-01')).disponible).toEqual(attendu);
    });
  }

  it('CPP-8 : capacité 0,5', async () => {
    const { a, alice } = await monde(ctx, { forfait: 25, profil: Q });
    await ctx.pool.query('UPDATE utilisateur SET capacite = 0.5 WHERE id = $1', [alice.id]);
    expect((await fines(ctx, a, alice.id, '2027-01')).disponible).toEqual([
      10.5, 7.5, 11.5, 11, 10.5, 11, 11, 3.5, 11, 10.5, 11, 9,
    ]);
  });
});

describe('Profil de congés : calcul du planning (D-496, CPQ-n)', () => {
  const ctx = useTestApp();

  async function jouer(reglage: Reglage, charge: number, d0: string) {
    const { a, alice } = await monde(ctx, reglage);
    const p = await creerProjet(ctx, a, { chef_id: a.id, date_debut: '2027-01-04' });
    await affecter(ctx, p.id, alice.id);
    const { assignation } = await tache(ctx, a, p.id, alice.id, charge);
    const calcul = await calculer(ctx, a, { d0 });
    expect(calcul.statusCode, calcul.body).toBe(200);
    const f = await fines(ctx, a, alice.id, d0.slice(0, 7));
    f.planifie.forEach((v, i) => expect(v, `mois ${i}`).toBeLessThanOrEqual(f.disponible[i]!));
    const jours = (await travail(ctx, assignation.id)).map(({ jour, charge }) => ({
      jour,
      charge,
    }));
    return { planifie: f.planifie, jours };
  }
  const poses = (liste: string[], charge: number) => liste.map((jour) => ({ jour, charge }));

  it('CPQ-1 : rien pendant les trois semaines d’août', async () => {
    const r = await jouer({ forfait: 25, profil: Q }, 10, '2027-07-26');
    const attendus = ['07-26', '07-27', '07-28', '07-29', '07-30'];
    attendus.push('08-23', '08-24', '08-25', '08-26', '08-27');
    expect(r.jours).toEqual(
      poses(
        attendus.map((j) => `2027-${j}`),
        1,
      ),
    );
    expect(r.planifie.slice(0, 3)).toEqual([5, 5, 0]);
  });

  it('CPQ-2 : semaine de Noël de 6 jours ouvrés pour 5 jours de congés', async () => {
    const r = await jouer({ forfait: 25, profil: Q }, 10, '2027-12-20');
    expect(r.jours).toEqual([
      ...poses(['2027-12-20', '2027-12-21', '2027-12-22', '2027-12-23'], 1),
      ...poses(
        ['2027-12-24', '2027-12-27', '2027-12-28', '2027-12-29', '2027-12-30', '2027-12-31'],
        0.16,
      ),
      ...poses(['2028-01-03', '2028-01-04', '2028-01-05', '2028-01-06', '2028-01-07'], 1),
      ...poses(['2028-01-10'], 0.04),
    ]);
  });

  it('CPQ-3 : report plus grand que la période : le surplus réduit le reste du mois', async () => {
    const r = await jouer({ forfait: 25, profil: Q, bascule: '2027-06-30' }, 5, '2027-08-02');
    expect(r.jours).toEqual([
      ...poses(
        ['23', '24', '25', '26', '27', '30', '31'].map((j) => `2027-08-${j}`),
        0.46,
      ),
      ...poses(['2027-09-01'], 1),
      ...poses(['2027-09-02'], 0.78),
    ]);
  });
});

describe('Profil de congés : API des calendriers (D-496, PCG-n)', () => {
  const ctx = useTestApp();

  it('PCG-1 : création, lecture triée, modification partielle, historique', async () => {
    const api = appel(ctx, await admin(ctx));
    expect(corps(await api.post('/api/calendriers', { nom: 'Sans' })).profil_conges).toEqual([]);
    const r = await api.post('/api/calendriers', {
      nom: 'Avec',
      conges_annuels: 25,
      profil_conges: [NOEL, FEVRIER],
    });
    expect(r.statusCode, r.body).toBe(201);
    const c = corps(r) as Corps & { id: number };
    expect(c.profil_conges).toEqual([FEVRIER, NOEL]);
    const nom = await api.patch(`/api/calendriers/${c.id}`, { nom: 'Autre' });
    expect(corps(nom).profil_conges).toEqual([FEVRIER, NOEL]);
    const p = await api.patch(`/api/calendriers/${c.id}`, { profil_conges: [AOUT] });
    expect(p.statusCode, p.body).toBe(200);
    expect(corps(await api.get(`/api/calendriers/${c.id}`)).profil_conges).toEqual([AOUT]);
    const { rows } = await ctx.pool.query(
      `SELECT ancienne_valeur, nouvelle_valeur FROM historique
        WHERE entite = 'calendrier' AND entite_id = $1 AND champ = 'profil_conges'
          AND operation = 'modification'`,
      [c.id],
    );
    expect(rows).toEqual([{ ancienne_valeur: [FEVRIER, NOEL], nouvelle_valeur: [AOUT] }]);
  });

  it('PCG-2 : refus 400 et 422 ; base inchangée', async () => {
    const a = await admin(ctx);
    const api = appel(ctx, a);
    const id = await calendrierDefaut(ctx);
    const url = `/api/calendriers/${id}`;
    expect((await api.patch(url, { conges_annuels: 25, profil_conges: Q })).statusCode).toBe(200);
    const invalides: unknown[] = [
      'x',
      [{ du: '02-30', au: '03-01', jours: 1 }],
      [{ du: '2-1', au: '02-02', jours: 1 }],
      [{ du: '02-01', au: '02-02', jours: 0 }],
      [{ du: '02-01', au: '02-02', jours: 1.001 }],
      [{ du: '02-01', au: '02-02', jours: 1, nom: 'x' }],
      Array.from({ length: 13 }, (_, i) => ({ du: `01-${10 + i}`, au: `01-${10 + i}`, jours: 1 })),
    ];
    for (const profil_conges of invalides) {
      await refus(
        ctx,
        () => api.patch(url, { profil_conges }),
        400,
        { erreur: 'Données invalides' },
        JSON.stringify(profil_conges),
      );
    }
    const impossible = (code: string) => ({ erreur: 'Profil de congés impossible', code });
    const cas: [Corps, string][] = [
      [{ profil_conges: [{ du: '12-24', au: '01-02', jours: 5 }] }, 'profil_dates'],
      [{ profil_conges: [AOUT, { du: '08-21', au: '08-31', jours: 2 }] }, 'profil_chevauchement'],
      [{ profil_conges: [{ ...AOUT, jours: 25.01 }] }, 'profil_depasse_forfait'],
      [{ conges_annuels: 24.99 }, 'profil_depasse_forfait'],
    ];
    for (const [c, code] of cas) {
      await refus(ctx, () => api.patch(url, c), 422, impossible(code), code);
    }
    await refus(
      ctx,
      () => api.post('/api/calendriers', { nom: 'Trop', profil_conges: [AOUT] }),
      422,
      impossible('profil_depasse_forfait'),
      'création',
    );
  });
});

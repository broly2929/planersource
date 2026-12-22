// Lot affectation-masse (D-450) : affecter plusieurs ressources, ou une équipe, à un projet. AFM-1 à AFM-6 ;
// AFM-7 (D-460).
// Valeurs attendues recopiées de SPEC §3 « Affectation en masse (affectation-masse, D-450) ».
// Révision -r1 (SEC-158) : `ignorees` est un nombre (SPEC point 6).
import { describe, expect, it } from 'vitest';
import { refusSansEffet, useTestApp, type TestCtx } from './helpers.js';
import { affecter, appel, corps, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';

const TABLES = ['affectation_projet', 'historique'];
const INACTIVE = { erreur: 'L’utilisateur n’est pas une ressource active' };

interface Monde {
  admin: Acteur;
  chef: Acteur;
  autreChef: Acteur;
  alice: Acteur;
  bob: Acteur;
  carla: Acteur;
  dan: Acteur;
  eve: Acteur;
  fred: Acteur;
  p: { id: number };
  dev: number;
}

/**
 * Jeu de la SPEC : administrateur, chef C de P, ressources actives Alice, Bob, Carla, Dan ; équipe « Dév » : Alice, Bob,
 * Eve (ressource désactivée) et Fred (non ressource) ; Alice déjà affectée à P (taux 50).
 */
async function monde(ctx: TestCtx): Promise<Monde> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
  const autreChef = await creerActeur(ctx, 'autre@example.test', 'chef_de_projet');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
  const carla = await creerActeur(ctx, 'carla@example.test', 'ressource', true);
  const dan = await creerActeur(ctx, 'dan@example.test', 'ressource', true);
  const eve = await creerActeur(ctx, 'eve@example.test', 'ressource', true);
  const fred = await creerActeur(ctx, 'fred@example.test', 'ressource');
  const p = await creerProjet(ctx, admin, { chef_id: chef.id });
  await creerProjet(ctx, admin, { chef_id: autreChef.id });
  const r = await appel(ctx, admin).post('/api/equipes', { nom: 'Dév' });
  expect(r.statusCode).toBe(201);
  const dev = (corps(r) as { id: number }).id;
  await ctx.pool.query('UPDATE utilisateur SET equipe_id = $1 WHERE id = ANY($2)', [
    dev,
    [alice.id, bob.id, eve.id, fred.id],
  ]);
  await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [eve.id]);
  await affecter(ctx, p.id, alice.id, 50);
  return { admin, chef, autreChef, alice, bob, carla, dan, eve, fred, p, dev };
}

const url = (m: Monde) => `/api/projets/${m.p.id}/affectations/lot`;

async function affectations(ctx: TestCtx, projetId: number) {
  const { rows } = await ctx.pool.query<{
    ressource_id: number;
    taux: string;
    date_debut: string | null;
    date_fin: string | null;
  }>(
    `SELECT ressource_id, taux::text, to_char(date_debut, 'YYYY-MM-DD') AS date_debut,
            to_char(date_fin, 'YYYY-MM-DD') AS date_fin
       FROM affectation_projet WHERE projet_id = $1 ORDER BY ressource_id`,
    [projetId],
  );
  return rows.map((x) => ({ ...x, taux: Number(x.taux) }));
}

const creees = (res: { json: () => unknown }) =>
  (res.json() as { creees: { ressource_id: number }[] }).creees.map((a) => a.ressource_id);

describe('affectation en masse (SPEC §3, D-450, AFM-n)', () => {
  const ctx = useTestApp();

  it('AFM-1 : C, ressource_ids [Carla, Dan], taux 80, du 2027-01-04 au 2027-06-30 : 201, deux créées, deux entrées d’historique', async () => {
    const m = await monde(ctx);
    const avant = await ctx.pool.query(
      "SELECT count(*)::int AS n FROM historique WHERE entite = 'affectation'",
    );
    const res = await appel(ctx, m.chef).post(url(m), {
      ressource_ids: [m.dan.id, m.carla.id],
      taux: 80,
      date_debut: '2027-01-04',
      date_fin: '2027-06-30',
    });
    expect(res.statusCode, res.body).toBe(201);
    const b = res.json() as {
      creees: Record<string, unknown>[];
      deja_affectees: number[];
      ignorees: number;
    };
    expect(b.creees).toEqual([
      expect.objectContaining({
        ressource_id: m.carla.id,
        projet_id: m.p.id,
        taux: 80,
        date_debut: '2027-01-04',
        date_fin: '2027-06-30',
      }),
      expect.objectContaining({
        ressource_id: m.dan.id,
        taux: 80,
        date_debut: '2027-01-04',
        date_fin: '2027-06-30',
      }),
    ]);
    expect(b.deja_affectees).toEqual([]);
    expect(b.ignorees).toBe(0);
    const apres = await ctx.pool.query(
      "SELECT count(*)::int AS n FROM historique WHERE entite = 'affectation'",
    );
    expect(apres.rows[0].n - avant.rows[0].n).toBe(2);
    expect((await affectations(ctx, m.p.id)).map((a) => a.ressource_id)).toEqual([
      m.alice.id,
      m.carla.id,
      m.dan.id,
    ]);
  });

  it('AFM-2 : C, equipe_id Dév : Bob créé (100, sans dates), Alice déjà affectée (taux 50 gardé), Eve et Fred ignorés', async () => {
    const m = await monde(ctx);
    const res = await appel(ctx, m.chef).post(url(m), { equipe_id: m.dev });
    expect(res.statusCode, res.body).toBe(201);
    const b = res.json() as {
      creees: Record<string, unknown>[];
      deja_affectees: number[];
      ignorees: number;
    };
    expect(b.creees).toEqual([
      expect.objectContaining({
        ressource_id: m.bob.id,
        taux: 100,
        date_debut: null,
        date_fin: null,
      }),
    ]);
    expect(b.deja_affectees).toEqual([m.alice.id]);
    expect(b.ignorees).toBe(2);
    const lues = await affectations(ctx, m.p.id);
    expect(lues.find((a) => a.ressource_id === m.alice.id)?.taux).toBe(50);
  });

  it('AFM-3 : C, ressource_ids [Dan] et equipe_id Dév : Bob et Dan créés, Alice déjà affectée, Eve et Fred ignorés', async () => {
    const m = await monde(ctx);
    const res = await appel(ctx, m.chef).post(url(m), {
      ressource_ids: [m.dan.id],
      equipe_id: m.dev,
    });
    expect(res.statusCode, res.body).toBe(201);
    expect(creees(res)).toEqual([m.bob.id, m.dan.id]);
    const b = res.json() as { deja_affectees: number[]; ignorees: number };
    expect(b.deja_affectees).toEqual([m.alice.id]);
    expect(b.ignorees).toBe(2);
  });

  it('AFM-4 : corps vide, [] seul, doublon, 501 identifiants, clé inconnue, taux 0 : 400, base inchangée', async () => {
    const m = await monde(ctx);
    const corpsRefuses: Record<string, unknown>[] = [
      {},
      { ressource_ids: [] },
      { ressource_ids: [m.dan.id, m.dan.id] },
      { ressource_ids: Array.from({ length: 501 }, (_, i) => i + 1) },
      { ressource_ids: [m.dan.id], inconnue: 1 },
      { ressource_ids: [m.dan.id], taux: 0 },
    ];
    for (const c of corpsRefuses) {
      await refusSansEffet(
        ctx,
        TABLES,
        400,
        () => appel(ctx, m.chef).post(url(m), c),
        JSON.stringify(c).slice(0, 60),
      );
    }
    const r = await appel(ctx, m.chef).post(url(m), {});
    expect(r.json()).toEqual({ erreur: 'Données invalides' });
  });

  it('AFM-5 : équipe inexistante, [Eve], [Fred], fin avant début : 422 et message, base inchangée', async () => {
    const m = await monde(ctx);
    const cas: [Record<string, unknown>, Record<string, string>][] = [
      [{ equipe_id: m.dev + 1000 }, { erreur: 'Équipe inconnue' }],
      [{ ressource_ids: [m.eve.id] }, INACTIVE],
      [{ ressource_ids: [m.fred.id] }, INACTIVE],
      [
        { ressource_ids: [m.dan.id], date_debut: '2027-06-30', date_fin: '2027-01-04' },
        { erreur: 'La date de fin précède la date de début' },
      ],
    ];
    for (const [c, attendu] of cas) {
      await refusSansEffet(
        ctx,
        TABLES,
        422,
        () => appel(ctx, m.chef).post(url(m), c),
        JSON.stringify(c),
      );
      expect((await appel(ctx, m.chef).post(url(m), c)).json()).toEqual(attendu);
    }
  });

  it('AFM-6 : chef d’un autre projet 403, sans session 401, projet inexistant 404 ; base inchangée', async () => {
    const m = await monde(ctx);
    const c = { ressource_ids: [m.dan.id] };
    await refusSansEffet(ctx, TABLES, 403, () => appel(ctx, m.autreChef).post(url(m), c));
    await refusSansEffet(ctx, TABLES, 401, () => appel(ctx).post(url(m), c));
    await refusSansEffet(ctx, TABLES, 404, () =>
      appel(ctx, m.chef).post(`/api/projets/${m.p.id + 1000}/affectations/lot`, c),
    );
  });

  it('AFM-7 : plus de 500 ressources à affecter : 422, base inchangée ; 500 : 201', async () => {
    const m = await monde(ctx);
    const creerEquipe = async (nom: string, n: number) => {
      const r = await appel(ctx, m.admin).post('/api/equipes', { nom });
      expect(r.statusCode).toBe(201);
      const id = (corps(r) as { id: number }).id;
      // membres copiés de Dan (ressource active) en une requête
      const { rows: cols } = await ctx.pool.query<{ c: string }>(
        `SELECT quote_ident(column_name) AS c FROM information_schema.columns
          WHERE table_schema = 'public' AND table_name = 'utilisateur'
            AND column_name NOT IN ('id', 'login', 'email', 'equipe_id') AND is_generated = 'NEVER'`,
      );
      const liste = cols.map((x) => x.c).join(', ');
      const { rows } = await ctx.pool.query<{ id: number }>(
        `INSERT INTO utilisateur (login, equipe_id, ${liste})
         SELECT $1 || g, $2, ${liste} FROM utilisateur, generate_series(1, $3::int) g
          WHERE id = $4 RETURNING id`,
        [`${nom.toLowerCase()}-`, id, n, m.dan.id],
      );
      return { id, membres: rows.map((x) => x.id) };
    };
    const grande = await creerEquipe('Grande', 501);
    const pleine = await creerEquipe('Pleine', 500);
    for (const c of [
      { equipe_id: grande.id },
      { equipe_id: pleine.id, ressource_ids: [m.dan.id] },
    ]) {
      await refusSansEffet(ctx, TABLES, 422, () => appel(ctx, m.chef).post(url(m), c));
      expect((await appel(ctx, m.chef).post(url(m), c)).json()).toEqual({
        erreur: 'Affectation limitée à 500 ressources à la fois',
      });
    }
    const res = await appel(ctx, m.chef).post(url(m), {
      equipe_id: pleine.id,
      ressource_ids: [pleine.membres[0]],
    });
    expect(res.statusCode, res.body.slice(0, 200)).toBe(201);
    expect(creees(res)).toHaveLength(500);
  });
});

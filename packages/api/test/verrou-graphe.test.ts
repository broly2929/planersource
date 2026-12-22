// Lot rapidite-1 (D-412 (0), (4), SEC-41) : VGR-1 à VGR-3. Le verrou global `planning_graphe` s'attend au plus
// 5 secondes ; au-delà : 503 « Calcul en cours, réessayez », base inchangée, connexion rendue au pool.
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { login, refusSansEffet, seedUser, testDbUrl, useTestApp, type TestCtx } from './helpers.js';

const CALCUL_EN_COURS = { erreur: 'Calcul en cours, réessayez' };
const TABLES = ['element', 'activite', 'dependance', 'historique', 'assignation'];
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function monde(ctx: TestCtx) {
  const adminId = await seedUser(ctx.pool, { email: 'admin@example.test', role: 'administrateur' });
  const { rows } = await ctx.pool.query<{ id: number }>(
    `INSERT INTO projet (code, nom, chef_id, date_debut) VALUES ('P', 'Projet', $1, '2027-01-04') RETURNING id`,
    [adminId],
  );
  const p = rows[0]!.id;
  const element = async (nom: string, parent: number | null, rang: number) =>
    (
      await ctx.pool.query<{ id: number }>(
        `WITH e AS (INSERT INTO element (projet_id, type, parent_id, rang, nom)
                    VALUES ($1, 'activite', $2, $3, $4) RETURNING id)
         INSERT INTO activite (id) SELECT id FROM e RETURNING id`,
        [p, parent, rang, nom],
      )
    ).rows[0]!.id;
  const a = await element('A', null, 1);
  const x = await element('X', a, 1);
  const y = await element('Y', null, 2);
  const cookie = (await login(ctx.app, 'admin@example.test')).cookie!;
  return { p, a, x, y, cookie };
}

/** Une autre connexion tient le verrou du graphe dans une transaction ouverte. */
async function tenirVerrou(): Promise<{ rendre: () => Promise<void> }> {
  const client = new pg.Client({ connectionString: testDbUrl() });
  await client.connect();
  await client.query('BEGIN');
  await client.query("SELECT pg_advisory_xact_lock(hashtext('planning_graphe'))");
  let rendu = false;
  return {
    rendre: async () => {
      if (rendu) return;
      rendu = true;
      await client.query('ROLLBACK');
      await client.end();
    },
  };
}

/** Requête sous verrou tenu : réponse, ou « attente » si elle attend plus de 9 s (pas de délai). */
async function sousVerrou(
  ctx: TestCtx,
  requete: () => Promise<{
    statusCode: number;
    body: string;
    json: () => unknown;
    headers: Record<string, unknown>;
  }>,
) {
  const verrou = await tenirVerrou();
  const debut = Date.now();
  const enCours = requete();
  try {
    const r = await Promise.race([enCours, attendre(9000).then(() => 'attente' as const)]);
    expect(r, 'la requête attend le verrou sans délai').not.toBe('attente');
    return { r: r as Exclude<typeof r, 'attente'>, duree: Date.now() - debut };
  } finally {
    await verrou.rendre();
    await enCours.catch(() => undefined);
    void ctx;
  }
}

function poolRendu(ctx: TestCtx) {
  expect(ctx.pool.waitingCount).toBe(0);
  expect(ctx.pool.idleCount).toBe(ctx.pool.totalCount);
}

describe('Lot rapidite-1 : délai du verrou de planification (D-412 (4), SEC-41)', () => {
  const ctx = useTestApp(() => '2027-01-06');

  it('VGR-1-r1 : dépendance sous verrou tenu plus de 5 s : 503 après 5 s, base inchangée, pool rendu', async () => {
    const m = await monde(ctx);
    await refusSansEffet(ctx, TABLES, 503, async () => {
      const { r, duree } = await sousVerrou(ctx, () =>
        ctx.app.inject({
          method: 'POST',
          url: `/api/projets/${m.p}/dependances`,
          headers: { cookie: m.cookie },
          payload: { predecesseur_id: m.x, successeur_id: m.y },
        }),
      );
      expect(r.json()).toEqual(CALCUL_EN_COURS);
      expect(r.headers['retry-after']).toBe('5'); // révision -r1 (D-453), SPEC §8 rapidite-1 point 2
      expect(duree).toBeGreaterThanOrEqual(4500);
      expect(duree).toBeLessThan(8000);
      return r as never;
    });
    poolRendu(ctx);
  }, 30000);

  it('VGR-2-r1 : déplacement et création sous un parent sous verrou tenu : 503, base inchangée', async () => {
    const m = await monde(ctx);
    await refusSansEffet(ctx, TABLES, 503, async () => {
      const { r } = await sousVerrou(ctx, () =>
        ctx.app.inject({
          method: 'POST',
          url: `/api/elements/${m.y}/deplacer`,
          headers: { cookie: m.cookie },
          payload: { parent_id: m.a },
        }),
      );
      expect(r.json()).toEqual(CALCUL_EN_COURS);
      expect(r.headers['retry-after']).toBe('5'); // révision -r1 (D-453), SPEC §8 rapidite-1 point 2
      return r as never;
    });
    await refusSansEffet(ctx, TABLES, 503, async () => {
      const { r } = await sousVerrou(ctx, () =>
        ctx.app.inject({
          method: 'POST',
          url: `/api/projets/${m.p}/activites`,
          headers: { cookie: m.cookie },
          payload: { nom: 'Nouvelle', parent_id: m.a },
        }),
      );
      expect(r.json()).toEqual(CALCUL_EN_COURS);
      expect(r.headers['retry-after']).toBe('5'); // révision -r1 (D-453), SPEC §8 rapidite-1 point 2
      return r as never;
    });
    poolRendu(ctx);
  }, 40000);

  it('VGR-3 : verrou rendu au bout d’1 s : la dépendance est créée (201)', async () => {
    const m = await monde(ctx);
    const verrou = await tenirVerrou();
    const enCours = ctx.app.inject({
      method: 'POST',
      url: `/api/projets/${m.p}/dependances`,
      headers: { cookie: m.cookie },
      payload: { predecesseur_id: m.x, successeur_id: m.y },
    });
    await attendre(1000);
    await verrou.rendre();
    const r = await enCours;
    expect(r.statusCode, r.body).toBe(201);
    poolRendu(ctx);
  }, 20000);
});

// Lot rapidite-1 (D-412 (3), SEC-42) : PRV-1 à PRV-3. `GET /api/priorites` lit un seul instantané (REPEATABLE READ,
// lecture seule) : une activité supprimée ou déplacée pendant la lecture ne donne plus de 500 ; plafond documenté.
// Lot dette-tests (D-453) : PRV-4, plafond quand la ligne-limite partage priorité et projet avec des lignes au-delà.
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { lirePriorites } from '../src/planning/priorites.js';
import { login, refusSansEffet, seedUser, testConfig, testDbUrl, useTestApp } from './helpers.js';
import { lirePrioritesAncien } from './reference-rapidite.js';

const JOUR = '2027-01-06';
const MARQUE = 'priorite <> 500';

interface Ligne {
  projet: { id: number };
  activite: { id: number; wbs: string; nom: string };
  priorite: number;
}

interface Reponse {
  lignes: Ligne[];
  tronque?: { total: number; affichees: number };
}

/**
 * Pool dont les connexions exécutent `action` (par une autre connexion) juste après la première requête qui lit les
 * lignes des priorités, avant les lectures suivantes de la même réponse.
 */
function poolAvecAction(action: () => Promise<void>): pg.Pool {
  const pool = new pg.Pool({ connectionString: testDbUrl() });
  let fait = false;
  pool.on('connect', (client) => {
    const origine = client.query.bind(client) as (...a: unknown[]) => unknown;
    (client as unknown as { query: (...a: unknown[]) => unknown }).query = (...a: unknown[]) => {
      const texte = typeof a[0] === 'string' ? a[0] : ((a[0] as { text?: string })?.text ?? '');
      const declencher = !fait && texte.includes(MARQUE);
      const dernier = a[a.length - 1];
      if (typeof dernier === 'function') {
        if (!declencher) return origine(...a);
        a[a.length - 1] = (err: unknown, res: unknown) => {
          fait = true;
          void action().then(() => (dernier as (e: unknown, r: unknown) => void)(err, res));
        };
        return origine(...a);
      }
      const p = origine(...a) as Promise<unknown>;
      if (!declencher) return p;
      return p.then(async (res) => {
        fait = true;
        await action();
        return res;
      });
    };
  });
  return pool;
}

describe('Lot rapidite-1 : Priorités en un seul instantané (D-412 (3), SEC-42)', () => {
  const ctx = useTestApp(() => JOUR);
  const ouverts: { app: FastifyInstance; pool: pg.Pool }[] = [];
  afterEach(async () => {
    for (const o of ouverts.splice(0)) {
      await o.app.close();
      await o.pool.end();
    }
  });

  async function monde() {
    const adminId = await seedUser(ctx.pool, {
      email: 'admin@example.test',
      role: 'administrateur',
    });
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
           INSERT INTO activite (id, priorite) SELECT id, 300 FROM e RETURNING id`,
          [p, parent, rang, nom],
        )
      ).rows[0]!.id;
    const a = await element('A', null, 1);
    const a1 = await element('A1', a, 1);
    const a2 = await element('A2', a, 2);
    const b = await element('B', null, 2);
    await ctx.pool.query('UPDATE activite SET priorite = 500 WHERE id IN ($1, $2)', [a, b]);
    const cookie = (await login(ctx.app, 'admin@example.test')).cookie!;
    return { p, a, a1, a2, b, cookie, adminId };
  }

  async function appli(action: () => Promise<void>) {
    const pool = poolAvecAction(action);
    const app = buildApp({ pool, config: testConfig(), aujourdhui: () => JOUR });
    await app.ready();
    ouverts.push({ app, pool });
    return app;
  }

  const lire = async (app: FastifyInstance, cookie: string) =>
    app.inject({ method: 'GET', url: '/api/priorites', headers: { cookie } });

  it('PRV-1 : activité supprimée pendant la lecture : 200, réponse de l’instantané', async () => {
    const m = await monde();
    const avant = await lire(ctx.app, m.cookie);
    expect(avant.statusCode).toBe(200);
    expect((avant.json() as Reponse).lignes.map((l) => l.activite.wbs)).toEqual(['1.1', '1.2']);
    const app = await appli(async () => {
      await ctx.pool.query('DELETE FROM element WHERE id = $1', [m.a1]);
    });
    const pendant = await lire(app, m.cookie);
    expect(pendant.statusCode, pendant.body).toBe(200);
    expect(pendant.body).toBe(avant.body);
    const apres = await lire(ctx.app, m.cookie);
    expect((apres.json() as Reponse).lignes.map((l) => l.activite.id)).toEqual([m.a2]);
  });

  it('PRV-2 : activité déplacée pendant la lecture : 200, WBS de l’instantané', async () => {
    const m = await monde();
    const avant = await lire(ctx.app, m.cookie);
    const app = await appli(async () => {
      // A1 passe sous B (rang 1) : son WBS deviendrait 2.1 et celui de A2 1.1
      await ctx.pool.query('UPDATE element SET parent_id = $2, rang = 1 WHERE id = $1', [
        m.a1,
        m.b,
      ]);
    });
    const pendant = await lire(app, m.cookie);
    expect(pendant.statusCode, pendant.body).toBe(200);
    expect(pendant.body).toBe(avant.body);
    const apres = (await lire(ctx.app, m.cookie)).json() as Reponse;
    expect(apres.lignes.map((l) => [l.activite.id, l.activite.wbs])).toEqual([
      [m.a2, '1.1'],
      [m.a1, '2.1'],
    ]);
  });

  it('PRV-3 : plafond de 1 000 lignes, `tronque` ; 1 000 lignes : aucune clé ; base inchangée', async () => {
    const m = await monde();
    // 998 feuilles de plus sous B : 1 000 lignes avec A1 et A2 (à 300) ; priorités 1 à 1000 sauf 300 et 500
    await ctx.pool.query(
      `WITH e AS (INSERT INTO element (projet_id, type, parent_id, rang, nom)
                  SELECT $1, 'activite', $2, g, 'F' || g FROM generate_series(1, 998) g RETURNING id, rang)
       INSERT INTO activite (id, priorite)
       SELECT id, CASE WHEN rang < 300 THEN rang WHEN rang < 499 THEN rang + 1 ELSE rang + 2 END FROM e`,
      [m.p, m.b],
    );
    const mille = (await lire(ctx.app, m.cookie)).json() as Reponse;
    expect(mille.lignes.length).toBe(1000);
    expect('tronque' in mille).toBe(false);
    // une 1 001e : priorité 1000, dernière dans l'ordre
    await ctx.pool.query(
      `WITH e AS (INSERT INTO element (projet_id, type, parent_id, rang, nom)
                  VALUES ($1, 'activite', $2, 999, 'Dernière') RETURNING id)
       INSERT INTO activite (id, priorite) SELECT id, 1000 FROM e`,
      [m.p, m.b],
    );
    let corps: Reponse | undefined;
    await refusSansEffet(ctx, ['element', 'activite', 'historique'], 200, async () => {
      const r = await lire(ctx.app, m.cookie);
      corps = r.json() as Reponse;
      return r;
    });
    expect(corps!.lignes.length).toBe(1000);
    expect(corps!.tronque).toEqual({ total: 1001, affichees: 1000 });
    expect(JSON.stringify(corps!.lignes)).toBe(JSON.stringify(mille.lignes));
  });

  it('PRV-4 : plafond 7 sur 11 lignes de même priorité et même projet : les 7 premières de l’ancien calcul, ordre WBS', async () => {
    const m = await monde();
    // 9 feuilles sous B à la priorité 300, créées du rang 9 au rang 1 : l'ordre des identifiants n'est pas celui du WBS.
    for (let rang = 9; rang >= 1; rang -= 1) {
      await ctx.pool.query(
        `WITH e AS (INSERT INTO element (projet_id, type, parent_id, rang, nom)
                    VALUES ($1, 'activite', $2, $3, $4) RETURNING id)
         INSERT INTO activite (id, priorite) SELECT id, 300 FROM e`,
        [m.p, m.b, rang, `B${rang}`],
      );
    }
    const admin = { id: m.adminId, role: 'administrateur' as const };
    const nouveau = await lirePriorites(ctx.pool, admin, 7);
    const ancien = await lirePrioritesAncien(ctx.pool, admin);
    expect(ancien).toHaveLength(11);
    expect(nouveau.tronque).toEqual({ total: 11, affichees: 7 });
    expect(nouveau.lignes.map((l) => l.activite.wbs)).toEqual([
      '1.1',
      '1.2',
      '2.1',
      '2.2',
      '2.3',
      '2.4',
      '2.5',
    ]);
    const anciennesCles = nouveau.lignes.map(({ ressources: _r, ...ligne }) => ({
      ...ligne,
      activite: { id: ligne.activite.id, wbs: ligne.activite.wbs, nom: ligne.activite.nom },
    }));
    expect(JSON.stringify(anciennesCles)).toBe(JSON.stringify(ancien.slice(0, 7)));
  });
});

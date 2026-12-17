// Lot droits-liste-blanche (D-432) : RLB-1, RLB-3 à RLB-10 (docs/tests.md, section « Lot droits-liste-blanche »).
// Règle recopiée de SPEC §2 « Rôles en liste blanche (droits-liste-blanche, D-432) » : chaque contrôle de rôle nomme
// les rôles permis ; un rôle qu'aucun contrôle ne nomme a au plus les droits du rôle ressource.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import pg from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import {
  login,
  refusSansEffet,
  resetDb,
  seedUser,
  testConfig,
  testDbUrl,
  type TestCtx,
} from './helpers.js';
import { affecter, type Acteur } from './lot1-helpers.js';
import { creerActivite, creerAssignation } from './lot1-t2-helpers.js';

const SRC = join(import.meta.dirname, '../src');
/** Rôle absent de toute liste (SPEC D-432 point 4). */
const INCONNU = 'inconnu';
// Révision -r1 (SEC-141, D-432) : fichier entier, espaces et sauts de ligne réduits, deux sortes de guillemets,
// `==`, `!=`, `<>` (SQL), `case` et `includes`.
const COMPARAISON =
  /\brole\s*(?:[!=]==?|<>)\s*["']ressource["']|["']ressource["']\s*(?:[!=]==?|<>)\s*[\w.?!]*role\b|\bcase\s*["']ressource["']\s*:|["']ressource["']\s*\]\s*\.includes\s*\(/;

function fichiers(dossier: string): string[] {
  return readdirSync(dossier).flatMap((n) => {
    const p = join(dossier, n);
    return statSync(p).isDirectory() ? fichiers(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('RLB-1 garde-fou : aucune comparaison du rôle à « ressource » hors droits/roles.ts', () => {
  it('RLB-1', () => {
    const fautes = fichiers(SRC)
      .map((f) => relative(SRC, f).split('\\').join('/'))
      .filter((r) => r !== 'droits/roles.ts')
      .flatMap((r) => {
        const texte = readFileSync(join(SRC, r), 'utf8');
        const plat = texte.replace(/\s+/g, ' ');
        return [
          ...[...plat.matchAll(new RegExp(COMPARAISON.source, 'g'))].map((m) => `${r}: ${m[0]}`),
        ];
      });
    expect(fautes).toEqual([]);
  });
});

describe('RLB-3 litProjets (API)', () => {
  it('RLB-3', async () => {
    const { litProjets } = (await import('../src/droits/roles.js')) as {
      litProjets: (role: string) => boolean;
    };
    expect(litProjets('administrateur')).toBe(true);
    expect(litProjets('chef_de_projet')).toBe(true);
    expect(litProjets('leader_metier')).toBe(true);
    expect(litProjets('ressource')).toBe(false);
    expect(litProjets(INCONNU)).toBe(false);
  });
});

describe('Rôle injecté « inconnu » sur la session du chef C (RLB-4 à RLB-10)', () => {
  const ctx = {} as TestCtx;
  let c: Acteur;
  let admin: Acteur;
  let r: number;
  let p: number;
  let absenceC: number;

  beforeAll(() => {
    ctx.pool = new pg.Pool({ connectionString: testDbUrl() });
  });
  afterAll(async () => {
    await ctx.pool.end();
  });
  afterEach(async () => {
    await ctx.app.close();
  });

  beforeEach(async () => {
    await resetDb(ctx.pool);
    const app: FastifyInstance = buildApp({ pool: ctx.pool, config: testConfig() });
    // D-432 (2) : après le crochet de session de l'application, la session réelle de C est lue avec le rôle
    // `inconnu` ; la contrainte CHECK de `utilisateur.role` n'est pas touchée.
    app.addHook('preHandler', async (request) => {
      if (request.user && request.user.id === c?.id) {
        (request.user as { role: string }).role = INCONNU;
      }
    });
    await app.ready();
    ctx.app = app;
    const idAdmin = await seedUser(ctx.pool, { email: 'a@rlb.test', role: 'administrateur' });
    admin = { id: idAdmin, email: 'a@rlb.test', cookie: (await login(app, 'a@rlb.test')).cookie! };
    const idC = await seedUser(ctx.pool, { email: 'c@rlb.test', role: 'chef_de_projet', nom: 'C' });
    r = await seedUser(ctx.pool, { email: 'r@rlb.test', role: 'ressource', nom: 'R' });
    await ctx.pool.query('UPDATE utilisateur SET est_ressource = true WHERE id = ANY($1)', [
      [idC, r],
    ]);
    const res = await app.inject({
      method: 'POST',
      url: '/api/projets',
      headers: { cookie: admin.cookie },
      payload: { code: 'PRLB', nom: 'Projet RLB', date_debut: '2027-01-04', chef_id: idC },
    });
    expect(res.statusCode).toBe(201);
    p = (res.json() as { id: number }).id;
    await affecter(ctx, p, idC);
    const act = await creerActivite(ctx, admin, p, { nom: 'Tâche RLB' });
    await creerAssignation(ctx, admin, act.id as number, idC);
    const abs = await ctx.pool.query<{ id: number }>(
      `INSERT INTO absence (ressource_id, debut, fin, portion, motif)
       VALUES ($1, '2027-01-11', '2027-01-11', 'journee', 'conge'), ($2, '2027-01-12', '2027-01-12', 'journee', 'conge')
       RETURNING id`,
      [idC, r],
    );
    absenceC = abs.rows[0]!.id;
    c = { id: idC, email: 'c@rlb.test', cookie: (await login(app, 'c@rlb.test')).cookie! };
  });

  const req = (method: 'GET' | 'POST' | 'PATCH' | 'PUT', url: string, payload?: object) => () =>
    ctx.app.inject({
      method,
      url,
      headers: { cookie: c.cookie },
      ...(payload ? { payload } : {}),
    }) as Promise<LightMyRequestResponse>;
  const TABLES = [
    'projet',
    'element',
    'activite',
    'assignation',
    'travail_planifie',
    'dernier_calcul',
    'modele_vue',
    'absence',
  ];

  it('RLB-4 projets, modèles, création : 403, base inchangée', async () => {
    await refusSansEffet(ctx, TABLES, 403, req('GET', '/api/projets'), 'GET /api/projets');
    await refusSansEffet(ctx, TABLES, 403, req('GET', '/api/modeles'), 'GET /api/modeles');
    await refusSansEffet(
      ctx,
      TABLES,
      403,
      req('POST', '/api/projets', { code: 'X1', nom: 'X', date_debut: '2027-01-04' }),
      'POST /api/projets',
    );
  });

  it('RLB-5 projet dont C est chef : 404, base inchangée', async () => {
    await refusSansEffet(ctx, TABLES, 404, req('GET', `/api/projets/${p}`), 'GET projet');
    await refusSansEffet(ctx, TABLES, 404, req('GET', `/api/projets/${p}/gantt`), 'GET gantt');
    await refusSansEffet(
      ctx,
      TABLES,
      404,
      req('PATCH', `/api/projets/${p}`, { nom: 'Changé' }),
      'PATCH',
    );
    await refusSansEffet(
      ctx,
      TABLES,
      404,
      req('POST', `/api/projets/${p}/activites`, { nom: 'Nouvelle' }),
      'POST activité',
    );
  });

  it('RLB-6 calcul : 403, base inchangée (SEC-48)', async () => {
    await refusSansEffet(ctx, TABLES, 403, req('POST', '/api/calcul', {}), 'POST /api/calcul');
    await refusSansEffet(ctx, TABLES, 403, req('GET', '/api/calcul/dernier'), 'GET dernier');
  });

  // Révision RLB-7-r1 (D-432, D-271, @reviewer) : base inchangée vérifiée (avant : code HTTP seul).
  it('RLB-7 vues de charge : 403, base inchangée (SEC-45)', async () => {
    await refusSansEffet(ctx, TABLES, 403, req('GET', '/api/charge?debut=2027-01'), 'charge');
    await refusSansEffet(
      ctx,
      TABLES,
      403,
      req('GET', '/api/pilotage/export?debut=2027-01'),
      'export Pilotage',
    );
  });

  it('RLB-8 planning, export, priorités, modèles de vue : 403, base inchangée', async () => {
    await refusSansEffet(ctx, TABLES, 403, req('GET', `/api/ressources/${r}/planning`), 'planning');
    await refusSansEffet(
      ctx,
      TABLES,
      403,
      req('GET', '/api/imputations/export?du=2027-01-04&au=2027-01-31'),
      'export imputations',
    );
    await refusSansEffet(ctx, TABLES, 403, req('GET', '/api/priorites'), 'priorités');
    await refusSansEffet(ctx, TABLES, 403, req('GET', '/api/modeles-vue'), 'GET modèles de vue');
    await refusSansEffet(
      ctx,
      TABLES,
      403,
      req('POST', '/api/modeles-vue', { nom: 'Vue RLB' }),
      'POST modèles de vue',
    );
  });

  it('RLB-9 absences : les siennes seules ; celles de R : 403 ; grille : sa seule ligne', async () => {
    const siennes = await req('GET', '/api/absences?du=2027-01-01&au=2027-01-31')();
    expect(siennes.statusCode).toBe(200);
    expect((siennes.json() as { id: number }[]).map((a) => a.id)).toEqual([absenceC]);
    // Révision RLB-9-r1 (D-432, D-271, @reviewer) : base inchangée vérifiée (avant : code HTTP seul).
    await refusSansEffet(
      ctx,
      TABLES,
      403,
      req('GET', `/api/absences?du=2027-01-01&au=2027-01-31&ressource_id=${r}`),
      'absences de R',
    );
    const grille = await req('GET', '/api/absences/grille?mois=2027-01')();
    expect(grille.statusCode).toBe(200);
    expect((grille.json() as { id: number }[]).map((l) => l.id)).toEqual([c.id]);
  });

  it('RLB-12 portée des taux : vide pour un rôle non nommé, même chef de P (SEC-143)', async () => {
    const { ressourcesEnPortee } = await import('../src/planning/taux.js');
    const inconnu = { id: c.id, role: INCONNU } as unknown as Parameters<
      typeof ressourcesEnPortee
    >[1];
    const chef = { id: c.id, role: 'chef_de_projet' } as unknown as Parameters<
      typeof ressourcesEnPortee
    >[1];
    expect([...(await ressourcesEnPortee(ctx.pool, chef, [c.id]))]).toEqual([c.id]);
    expect([...(await ressourcesEnPortee(ctx.pool, inconnu, [c.id]))]).toEqual([]);
  });

  it('RLB-10 Mes tâches : 200, son assignation listée', async () => {
    const res = await req('GET', '/api/mes-taches')();
    expect(res.statusCode).toBe(200);
    expect(JSON.stringify(res.json())).toContain('Tâche RLB');
  });
});

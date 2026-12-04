// Lot dep-robustesse (D-311) : DRA-1 à DRA-3.
// Valeurs attendues recopiées de SPEC §3 « Activité étalée » et Cycles, et de §6 « Accueil : planning d'une ressource »
// points 3 et 5 (modifiés par D-311).
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { lirePlanningRessource } from '../src/planning/planning-ressource.js';
import { releve, testDbUrl, useTestApp, type TestCtx } from './helpers.js';
import { affecter, appel, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import {
  creerActivite,
  creerAssignation,
  creerDependance,
  creerJalon,
  url,
} from './lot1-t2-helpers.js';

const REGLE = { erreur: 'Règle de planning non respectée' };

/** Client sur la base du worker (celle du pool de ctx), hors du pool. */
async function clientDuWorker(ctx: TestCtx): Promise<pg.Client> {
  const base = (await ctx.pool.query<{ d: string }>('SELECT current_database() AS d')).rows[0]!.d;
  const adresse = new URL(testDbUrl());
  adresse.pathname = `/${base}`;
  const client = new pg.Client({ connectionString: adresse.toString() });
  await client.connect();
  return client;
}

/** Attend qu'une connexion de la base attende un verrou (5 s au plus). */
async function attendreUneAttente(ctx: TestCtx): Promise<void> {
  for (let i = 0; i < 100; i += 1) {
    const { rows } = await ctx.pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`,
    );
    if (rows[0]!.n > 0) return;
    await new Promise((r) => setTimeout(r, 50));
  }
}

describe('verrou du déplacement (D-298, D-311 (1))', () => {
  const ctx = useTestApp();

  it('DRA-1 : course déplacement / pose de borne entre projets reliés : le déplacement attend le verrou `planning_graphe`, voit la borne et répond 422 ; parent, rang et historique inchangés', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const P = await creerProjet(ctx, admin, { code: 'PDR', nom: 'Projet P' });
    const Q = await creerProjet(ctx, admin, { code: 'QDR', nom: 'Projet Q' });
    const a1 = await creerActivite(ctx, admin, P.id, { nom: 'A1' });
    const a2 = await creerActivite(ctx, admin, P.id, { nom: 'A2' });
    const bq = await creerActivite(ctx, admin, Q.id, { nom: 'Bq' });
    const e = await creerActivite(ctx, admin, Q.id, { nom: 'E' });
    const jw = await creerJalon(ctx, admin, Q.id, { nom: 'Jw' });
    // A1 (P) → Bq (Q) et E (Q) → A2 (P) : P et Q sont reliés (§3 Cycles).
    await creerDependance(ctx, admin, Q.id, a1.id, bq.id);
    await creerDependance(ctx, admin, P.id, e.id, a2.id);
    // Sans la borne Bq → E, A2 sous A1 ne fait pas de cycle ; avec elle : A1 → Bq → E → A2 → A1.
    const elementsAvant = await releve(ctx, 'element');
    const historiqueAvant = await releve(ctx, 'historique');
    const client = await clientDuWorker(ctx);
    try {
      await client.query('BEGIN');
      // pose de borne concurrente (comme `controlerCycle`) : verrou pris, borne écrite, non validée
      await client.query("SELECT pg_advisory_xact_lock(hashtext('planning_graphe'))");
      await client.query(
        `UPDATE activite SET mode = 'ETAL', borne_apres_id = $2, borne_avant_id = $3 WHERE id = $1`,
        [e.id, bq.id, jw.id],
      );
      const enCours = appel(ctx, admin).post(url.deplacer(a2.id), { parent_id: a1.id });
      await attendreUneAttente(ctx);
      await client.query('COMMIT');
      const res = await enCours;
      expect(res.statusCode, res.body).toBe(422);
      expect(res.json()).toEqual(REGLE);
    } finally {
      await client.end();
    }
    expect(await releve(ctx, 'element'), 'parent et rang inchangés').toEqual(elementsAvant);
    expect(await releve(ctx, 'historique'), 'historique inchangé').toEqual(historiqueAvant);
  });
});

describe('verrou du déplacement à la racine (D-311 (1))', () => {
  const ctx = useTestApp();

  it('DRA-4 : déplacement à la racine pendant que le verrou `planning_graphe` est tenu : attend (élément inchangé), puis 200 après la libération', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const P = await creerProjet(ctx, admin, { code: 'PDR', nom: 'Projet P' });
    const pa = await creerActivite(ctx, admin, P.id, { nom: 'Parent' });
    const f = await creerActivite(ctx, admin, P.id, { nom: 'Feuille', parent_id: pa.id });
    const client = await clientDuWorker(ctx);
    try {
      await client.query('BEGIN');
      await client.query("SELECT pg_advisory_xact_lock(hashtext('planning_graphe'))");
      const elementsAvant = await releve(ctx, 'element');
      let termine = false;
      const enCours = appel(ctx, admin)
        .post(url.deplacer(f.id), { parent_id: null })
        .finally(() => {
          termine = true;
        });
      await new Promise((r) => setTimeout(r, 500));
      expect(termine, 'le déplacement attend le verrou du graphe').toBe(false);
      expect(await releve(ctx, 'element')).toEqual(elementsAvant);
      await client.query('COMMIT');
      const res = await enCours;
      expect(res.statusCode, res.body).toBe(200);
    } finally {
      await client.end();
    }
    const { rows } = await ctx.pool.query<{ p: number | null }>(
      'SELECT parent_id AS p FROM element WHERE id = $1',
      [f.id],
    );
    expect(rows[0]!.p).toBeNull();
  });
});

interface Activite {
  id: number;
  nom: string;
  wbs: string;
  mode?: string;
  bornes?: unknown;
}
interface Ligne {
  assignation_id: number;
  projet: unknown;
  activite: Activite | null;
}

describe('planning d’une ressource : mode et bornes (D-311 (1))', () => {
  const ctx = useTestApp();

  async function monde() {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
    const p = await creerProjet(ctx, admin, {
      code: 'PRB',
      nom: 'Projet bornes',
      chef_id: chef.id,
    });
    await affecter(ctx, p.id, alice.id);
    const j1 = await creerJalon(ctx, admin, p.id, {
      nom: 'Jalon après',
      type: 'fixe',
      date_validee: '2027-01-08',
    });
    const j2 = await creerJalon(ctx, admin, p.id, {
      nom: 'Jalon avant',
      type: 'fixe',
      date_validee: '2027-01-22',
    });
    const x = await creerActivite(ctx, admin, p.id, {
      nom: 'Étalée',
      mode: 'ETAL',
      borne_apres_id: j1.id,
      borne_avant_id: j2.id,
    });
    const y = await creerActivite(ctx, admin, p.id, { nom: 'Ordinaire' });
    await creerAssignation(ctx, admin, x.id, alice.id);
    await creerAssignation(ctx, admin, y.id, alice.id);
    return { admin, chef, alice, bob, p, j1, j2, x, y };
  }

  const lire = async (qui: Acteur, ressource: Acteur) => {
    const res = await appel(ctx, qui).get(`/api/ressources/${ressource.id}/planning`);
    expect(res.statusCode, res.body).toBe(200);
    return (res.json() as { lignes: Ligne[] }).lignes;
  };

  // Révision DRA-2-r1 (D-343, tag `tests-dep-robustesse-r6`) : `activite` porte aussi `parents` ([] sans parent).
  it('DRA-2-r1 : ligne d’une feuille ETAL : mode « ETAL » et bornes { apres: { id, nom }, avant: { id, nom } } ; ligne ASAP : mode « ASAP », bornes null ; administrateur et chef', async () => {
    const m = await monde();
    for (const qui of [m.admin, m.chef]) {
      const lignes = await lire(qui, m.alice);
      const lx = lignes.find((l) => l.activite?.id === m.x.id)!;
      const ly = lignes.find((l) => l.activite?.id === m.y.id)!;
      expect(lx.activite).toEqual({
        id: m.x.id,
        nom: 'Étalée',
        wbs: lx.activite!.wbs,
        mode: 'ETAL',
        bornes: {
          apres: { id: m.j1.id, nom: 'Jalon après' },
          avant: { id: m.j2.id, nom: 'Jalon avant' },
        },
        parents: [],
      });
      expect(ly.activite).toEqual({
        id: m.y.id,
        nom: 'Ordinaire',
        wbs: ly.activite!.wbs,
        mode: 'ASAP',
        bornes: null,
        parents: [],
      });
    }
  });

  it('DRA-3 : ligne masquée (acteur qui ne lit pas le projet) : activite null, ni mode ni nom de borne dans la réponse', async () => {
    const m = await monde();
    const plan = await lirePlanningRessource(
      ctx.pool,
      { id: m.bob.id, role: 'ressource' },
      m.alice.id,
    );
    expect(plan!.lignes).toHaveLength(2);
    for (const l of plan!.lignes) {
      expect(l.activite).toBeNull();
      expect(l.projet).toBeNull();
    }
    const texte = JSON.stringify(plan);
    for (const interdit of ['ETAL', 'ASAP', 'Jalon après', 'Jalon avant', 'bornes', 'mode']) {
      expect(texte, interdit).not.toContain(interdit);
    }
  });
});

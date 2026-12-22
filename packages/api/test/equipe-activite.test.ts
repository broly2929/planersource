// Lot equipe-activite (D-494) : assigner tous les membres d'une équipe à une activité. AEQ-1 à AEQ-6.
// Valeurs attendues recopiées de SPEC §3 « Assigner une équipe à une activité (equipe-activite, D-494) ».
import { describe, expect, it } from 'vitest';
import { refusSansEffet, useTestApp, type Role, type TestCtx } from './helpers.js';
import { affecter, appel, corps, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';

const TABLES = ['affectation_projet', 'assignation', 'historique'];
const REGLE = { erreur: 'Règle de planning non respectée' };

interface Resultat {
  creees: { ressource_id: number; charge_assignee: number; taux: number }[];
  affectees: number;
  deja_assignees: number;
  non_affectees: number;
  ignorees: number;
}

/**
 * Jeu de la SPEC : P du chef C, activité A ; équipe « Dév » : Alice et Bob affectés, Carla non affectée, Eve désactivée,
 * Fred non ressource ; Alice déjà assignée à A (3 j, 50 %).
 */
async function monde(ctx: TestCtx) {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
  const autreChef = await creerActeur(ctx, 'autre@example.test', 'chef_de_projet');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
  const carla = await creerActeur(ctx, 'carla@example.test', 'ressource', true);
  const eve = await creerActeur(ctx, 'eve@example.test', 'ressource', true);
  const fred = await creerActeur(ctx, 'fred@example.test', 'ressource');
  const p = await creerProjet(ctx, admin, { chef_id: chef.id });
  await creerProjet(ctx, admin, { chef_id: autreChef.id });
  const dev = await creer(ctx, admin, '/api/equipes', { nom: 'Dév' });
  await ctx.pool.query('UPDATE utilisateur SET equipe_id = $1 WHERE id = ANY($2)', [
    dev,
    [alice.id, bob.id, carla.id, eve.id, fred.id],
  ]);
  await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [eve.id]);
  await affecter(ctx, p.id, alice.id);
  await affecter(ctx, p.id, bob.id);
  const a = await creer(ctx, chef, `/api/projets/${p.id}/activites`, { nom: 'A' });
  await creer(ctx, chef, `/api/activites/${a}/assignations`, {
    ressource_id: alice.id,
    charge_assignee: 3,
    taux: 50,
  });
  return { admin, chef, autreChef, alice, bob, carla, p, dev, a };
}

async function creer(ctx: TestCtx, par: Acteur, url: string, c: Record<string, unknown>) {
  const r = await appel(ctx, par).post(url, c);
  expect(r.statusCode, r.body).toBe(201);
  return (corps(r) as { id: number }).id;
}

const url = (id: number) => `/api/activites/${id}/assignations/lot`;

const compter = async (ctx: TestCtx, entite: string) =>
  (await ctx.pool.query('SELECT count(*)::int AS n FROM historique WHERE entite = $1', [entite]))
    .rows[0].n as number;

describe('assigner une équipe à une activité (SPEC §3, D-494, AEQ-n)', () => {
  const ctx = useTestApp();

  it('AEQ-1 : Dév, 5 j, taux 80 : Bob seul créé ; Alice gardée, Carla ni affectée ni assignée', async () => {
    const m = await monde(ctx);
    const res = await appel(ctx, m.chef).post(url(m.a), {
      equipe_id: m.dev,
      charge_assignee: 5,
      taux: 80,
    });
    expect(res.statusCode, res.body).toBe(201);
    const b = res.json() as Resultat;
    expect(b).toEqual({
      creees: [expect.objectContaining({ ressource_id: m.bob.id, charge_assignee: 5, taux: 80 })],
      affectees: 0,
      deja_assignees: 1,
      non_affectees: 1,
      ignorees: 2,
    });
    const { rows } = await ctx.pool.query(
      `SELECT ressource_id, charge_assignee::float8 AS charge, taux::float8 AS taux
         FROM assignation WHERE activite_id = $1 ORDER BY ressource_id`,
      [m.a],
    );
    expect(rows).toEqual([
      { ressource_id: m.alice.id, charge: 3, taux: 50 },
      { ressource_id: m.bob.id, charge: 5, taux: 80 },
    ]);
    const aff = await ctx.pool.query('SELECT 1 FROM affectation_projet WHERE ressource_id = $1', [
      m.carla.id,
    ]);
    expect(aff.rowCount).toBe(0);
  });

  it('AEQ-2 : Dév, 5 j, affecter : Bob et Carla créés, Carla affectée à 100 % sans dates, historique', async () => {
    const m = await monde(ctx);
    const avant = [await compter(ctx, 'assignation'), await compter(ctx, 'affectation')];
    const res = await appel(ctx, m.chef).post(url(m.a), {
      equipe_id: m.dev,
      charge_assignee: 5,
      affecter: true,
    });
    expect(res.statusCode, res.body).toBe(201);
    const b = res.json() as Resultat;
    expect(b.creees).toEqual([
      expect.objectContaining({ ressource_id: m.bob.id, charge_assignee: 5, taux: 100 }),
      expect.objectContaining({ ressource_id: m.carla.id, charge_assignee: 5, taux: 100 }),
    ]);
    expect(b).toMatchObject({ affectees: 1, deja_assignees: 1, non_affectees: 0, ignorees: 2 });
    const { rows } = await ctx.pool.query(
      `SELECT projet_id, taux::float8 AS taux, date_debut, date_fin
         FROM affectation_projet WHERE ressource_id = $1`,
      [m.carla.id],
    );
    expect(rows).toEqual([{ projet_id: m.p.id, taux: 100, date_debut: null, date_fin: null }]);
    expect((await compter(ctx, 'assignation')) - avant[0]!).toBe(2);
    expect((await compter(ctx, 'affectation')) - avant[1]!).toBe(1);
  });

  it('AEQ-3 : corps invalides : 400, base inchangée', async () => {
    const m = await monde(ctx);
    const refuses: Record<string, unknown>[] = [
      { charge_assignee: 5 },
      { equipe_id: m.dev },
      { equipe_id: m.dev, charge_assignee: 5, taux: 0 },
      { equipe_id: m.dev, charge_assignee: 5, inconnue: 1 },
      { equipe_id: m.dev, charge_assignee: 5, imputation_auto: true },
    ];
    for (const c of refuses) {
      const libelle = JSON.stringify(c);
      await refusSansEffet(ctx, TABLES, 400, () => appel(ctx, m.chef).post(url(m.a), c), libelle);
    }
  });

  it('AEQ-4 : équipe inconnue, jalon, charge depuis le taux hors mode, activité parente : 422, base inchangée', async () => {
    const m = await monde(ctx);
    const jalon = await creer(ctx, m.chef, `/api/projets/${m.p.id}/jalons`, { nom: 'J' });
    const a2 = await creer(ctx, m.chef, `/api/projets/${m.p.id}/activites`, { nom: 'A2' });
    await creer(ctx, m.chef, `/api/projets/${m.p.id}/activites`, { nom: 'A2.1', parent_id: a2 });
    const base = { equipe_id: m.dev, charge_assignee: 5, affecter: true };
    const cas: [number, Record<string, unknown>, Record<string, string>][] = [
      [m.a, { ...base, equipe_id: m.dev + 1000 }, { erreur: 'Équipe inconnue' }],
      [jalon, base, REGLE],
      [
        m.a,
        { ...base, charge_depuis_taux: true },
        { erreur: 'Mode incompatible', code: 'mode_incompatible' },
      ],
      [a2, base, REGLE],
    ];
    for (const [id, c, attendu] of cas) {
      let recu: unknown;
      await refusSansEffet(
        ctx,
        TABLES,
        422,
        async () => {
          const r = await appel(ctx, m.chef).post(url(id), c);
          recu = r.json();
          return r;
        },
        JSON.stringify([id, c]),
      );
      expect(recu).toEqual(attendu);
    }
  });

  it('AEQ-5 : autre chef 403, sans session 401, activité inexistante 404 ; base inchangée', async () => {
    const m = await monde(ctx);
    const c = { equipe_id: m.dev, charge_assignee: 5, affecter: true };
    await refusSansEffet(ctx, TABLES, 403, () => appel(ctx, m.autreChef).post(url(m.a), c));
    await refusSansEffet(ctx, TABLES, 401, () => appel(ctx).post(url(m.a), c));
    await refusSansEffet(ctx, TABLES, 404, () => appel(ctx, m.chef).post(url(m.a + 1000), c));
  });

  it('AEQ-6 : équipe de 501 ressources actives : 422, base inchangée', async () => {
    const m = await monde(ctx);
    const grande = await creer(ctx, m.admin, '/api/equipes', { nom: 'Grande' });
    await ctx.pool.query(
      `INSERT INTO utilisateur (nom, login, mot_de_passe_hash, role, est_ressource, equipe_id)
       SELECT 'G' || g, 'g' || g, 'x', 'ressource', true, $1 FROM generate_series(1, 501) g`,
      [grande],
    );
    let recu: unknown;
    await refusSansEffet(ctx, TABLES, 422, async () => {
      const r = await appel(ctx, m.chef).post(url(m.a), {
        equipe_id: grande,
        charge_assignee: 1,
        affecter: true,
      });
      recu = r.json();
      return r;
    });
    expect(recu).toEqual({ erreur: 'Affectation limitée à 500 ressources à la fois' });
  });

  it('AEQ-7-r1 : contrôleur de gestion et ressource refusés, leader métier admis ; base inchangée par les refus', async () => {
    const m = await monde(ctx);
    const c = { equipe_id: m.dev, charge_assignee: 5, affecter: true };
    const controleur = await creerActeur(ctx, 'cdg@example.test', 'controleur_gestion' as Role);
    const leader = await creerActeur(ctx, 'leader@example.test', 'leader_metier' as Role);
    await refusSansEffet(ctx, TABLES, 403, () => appel(ctx, controleur).post(url(m.a), c));
    await refusSansEffet(ctx, TABLES, 404, () => appel(ctx, m.alice).post(url(m.a), c));
    expect((await appel(ctx, leader).post(url(m.a), c)).statusCode).toBe(201);
  });
});

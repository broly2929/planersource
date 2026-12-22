// Lot efficacite-personne (D-451, SEC-156) : la personne lit ses propres efficacités. EFP-1 à EFP-4.
// Lot dette-tests (D-453, SEC-161) : EFP-5, cas limites (identifiant non numérique ou nul, contrôleur, non-ressource).
// Valeurs attendues recopiées de SPEC §5.6 « Efficacité lue par la personne (efficacite-personne, D-451) ».
import { describe, expect, it } from 'vitest';
import { refusSansEffet, useTestApp, type TestCtx } from './helpers.js';
import { appel, creerActeur, type Acteur } from './lot1-helpers.js';

const TABLES = ['efficacite', 'historique'];
const INTERDIT = { erreur: 'Interdit' };

interface Monde {
  admin: Acteur;
  chef: Acteur;
  alice: Acteur;
  bob: Acteur;
  lena: Acteur;
}

/** Jeu de la SPEC : efficacités posées par l'administrateur. */
async function monde(ctx: TestCtx): Promise<Monde> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet', true);
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
  // révision -r1 : `Role` des aides de test ne connaît pas le leader ; rôle posé en base (typecheck)
  const lena = await creerActeur(ctx, 'lena@example.test', 'ressource', true);
  await ctx.pool.query("UPDATE utilisateur SET role = 'leader_metier' WHERE id = $1", [lena.id]);
  const poser = async (id: number, corps: Record<string, unknown>) => {
    const r = await appel(ctx, admin).post(`/api/utilisateurs/${id}/efficacites`, corps);
    expect(r.statusCode, r.body).toBe(201);
  };
  await poser(alice.id, { debut: '2027-01-01', valeur: 0.8 });
  await poser(bob.id, { debut: '2027-01-01', fin: '2027-06-30', valeur: 0.5 });
  await poser(chef.id, { debut: '2027-01-01', valeur: 0.9 });
  await poser(lena.id, { debut: '2027-01-01', valeur: 1.2 });
  return { admin, chef, alice, bob, lena };
}

const lire = (ctx: TestCtx, par: Acteur, id: number) =>
  appel(ctx, par).get(`/api/utilisateurs/${id}/efficacites`);

describe('efficacité lue par la personne (SPEC §5.6, D-451, EFP-n)', () => {
  const ctx = useTestApp();

  it('EFP-1 : Alice lit ses efficacités : 200, une période 2027-01-01, sans fin, 0,8', async () => {
    const m = await monde(ctx);
    const r = await lire(ctx, m.alice, m.alice.id);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual([
      expect.objectContaining({ debut: '2027-01-01', fin: null, valeur: 0.8 }),
    ]);
  });

  it('EFP-2 : Alice lit Bob, écrit, modifie ou supprime la sienne : 403, base inchangée', async () => {
    const m = await monde(ctx);
    const sienne = (
      await ctx.pool.query<{ id: number }>('SELECT id FROM efficacite WHERE utilisateur_id = $1', [
        m.alice.id,
      ])
    ).rows[0]!.id;
    const a = appel(ctx, m.alice);
    const requetes = [
      () => lire(ctx, m.alice, m.bob.id),
      () =>
        a.post(`/api/utilisateurs/${m.alice.id}/efficacites`, { debut: '2028-01-01', valeur: 2 }),
      () => a.patch(`/api/efficacites/${sienne}`, { valeur: 2 }),
      () => a.delete(`/api/efficacites/${sienne}`),
    ];
    for (const [i, q] of requetes.entries()) {
      await refusSansEffet(ctx, TABLES, 403, q, `requête ${i}`);
      expect((await q()).json()).toEqual(INTERDIT);
    }
  });

  it('EFP-3 : Lena (leader) et C (chef) lisent les leurs : 1,2 et 0,9', async () => {
    const m = await monde(ctx);
    const l = await lire(ctx, m.lena, m.lena.id);
    expect(l.statusCode, l.body).toBe(200);
    expect(l.json()).toEqual([expect.objectContaining({ valeur: 1.2 })]);
    const c = await lire(ctx, m.chef, m.chef.id);
    expect(c.statusCode, c.body).toBe(200);
    expect(c.json()).toEqual([expect.objectContaining({ valeur: 0.9 })]);
  });

  it('EFP-4 : Alice supprimée : l’administrateur reçoit 404, la période 0,8 reste en base', async () => {
    const m = await monde(ctx);
    const d = await appel(ctx, m.admin).delete(`/api/utilisateurs/${m.alice.id}`);
    expect(d.statusCode, d.body).toBe(204);
    const r = await lire(ctx, m.admin, m.alice.id);
    expect(r.statusCode, r.body).toBe(404);
    expect(r.json()).toEqual({ erreur: 'Utilisateur introuvable' });
    const { rows } = await ctx.pool.query<{ valeur: string }>(
      'SELECT valeur::text FROM efficacite WHERE utilisateur_id = $1',
      [m.alice.id],
    );
    expect(rows.map((x) => Number(x.valeur))).toEqual([0.8]);
  });

  it('EFP-5 : Alice lit abc et 0 : 403, base inchangée ; K (contrôleur) lit 1,1 ; Nora (non ressource) lit []', async () => {
    const m = await monde(ctx);
    const k = await creerActeur(ctx, 'k@example.test', 'ressource', true);
    await ctx.pool.query("UPDATE utilisateur SET role = 'controleur_gestion' WHERE id = $1", [
      k.id,
    ]);
    const pose = await appel(ctx, m.admin).post(`/api/utilisateurs/${k.id}/efficacites`, {
      debut: '2027-01-01',
      valeur: 1.1,
    });
    expect(pose.statusCode, pose.body).toBe(201);
    const nora = await creerActeur(ctx, 'nora@example.test', 'ressource', false);
    await ctx.pool.query("UPDATE utilisateur SET role = 'leader_metier' WHERE id = $1", [nora.id]);
    for (const id of ['abc', '0']) {
      const q = () => appel(ctx, m.alice).get(`/api/utilisateurs/${id}/efficacites`);
      await refusSansEffet(ctx, TABLES, 403, q, `identifiant ${id}`);
      expect((await q()).json()).toEqual(INTERDIT);
    }
    const lk = await lire(ctx, k, k.id);
    expect(lk.statusCode, lk.body).toBe(200);
    expect(lk.json()).toEqual([expect.objectContaining({ valeur: 1.1 })]);
    const ln = await lire(ctx, nora, nora.id);
    expect(ln.statusCode, ln.body).toBe(200);
    expect(ln.json()).toEqual([]);
  });
});

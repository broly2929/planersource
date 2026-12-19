// Lot charge-equipe-2 (D-446) : mode EQUIPE par l'API. CEA-1 à CEA-9.
// Valeurs attendues recopiées de SPEC §5.6 « EQUIPE, API et stockage (charge-equipe-2, D-446) ».
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import {
  affecter,
  appel,
  corps,
  creerActeur,
  creerProjet,
  type Acteur,
  type Corps,
} from './lot1-helpers.js';
import { creerActivite, creerAssignation } from './lot1-t2-helpers.js';
import { calculer, empreinte, travail } from './lot2a-helpers.js';

const JOUR = '2027-01-04';
const j = (n: number): string => `2027-01-${String(n).padStart(2, '0')}`;
const INVALIDE = { erreur: 'Données invalides' };

interface Monde {
  admin: Acteur;
  alice: Acteur;
  bob: Acteur;
  p: Corps & { id: number };
}

async function monde(ctx: TestCtx): Promise<Monde> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
  const p = await creerProjet(ctx, admin);
  await affecter(ctx, p.id, alice.id);
  await affecter(ctx, p.id, bob.id);
  return { admin, alice, bob, p };
}

/** X : activité EQUIPE de P, charge commune 6, assignations d'Alice et de Bob (charge assignée 0). */
async function equipeX(ctx: TestCtx, m: Monde) {
  const x = await creerActivite(ctx, m.admin, m.p.id, {
    nom: 'X',
    mode: 'EQUIPE',
    charge_commune: 6,
  });
  const a = await creerAssignation(ctx, m.admin, x.id, m.alice.id, { charge_assignee: 0 });
  const b = await creerAssignation(ctx, m.admin, x.id, m.bob.id, { charge_assignee: 0 });
  return { x, a, b };
}

const jours = (lignes: { jour: string; charge: number }[]) =>
  Object.fromEntries(lignes.map((l) => [l.jour, Number(l.charge)]));

async function assignationEnBase(ctx: TestCtx, id: number) {
  const { rows } = await ctx.pool.query<{ charge: string; reste: string }>(
    'SELECT charge_assignee::text AS charge, reste_a_faire::text AS reste FROM assignation WHERE id = $1',
    [id],
  );
  return { charge: Number(rows[0]!.charge), reste: Number(rows[0]!.reste) };
}

async function historiqueCharge(ctx: TestCtx, id: number) {
  const { rows } = await ctx.pool.query<{
    operation: string;
    champ: string | null;
    ancienne_valeur: unknown;
    nouvelle_valeur: unknown;
  }>(
    `SELECT operation, champ, ancienne_valeur, nouvelle_valeur FROM historique
      WHERE entite = 'activite' AND entite_id = $1 ORDER BY id`,
    [id],
  );
  return rows;
}

describe('mode EQUIPE par l’API (SPEC §5.6, D-446, CEA-n)', () => {
  const ctx = useTestApp(() => JOUR);

  it('CEA-1 : création EQUIPE, charge_commune 6 ; historique de création', async () => {
    const m = await monde(ctx);
    const res = await appel(ctx, m.admin).post(`/api/projets/${m.p.id}/activites`, {
      nom: 'X',
      mode: 'EQUIPE',
      charge_commune: 6,
    });
    expect(res.statusCode, res.body).toBe(201);
    const x = corps(res) as Corps & { id: number };
    expect(x).toMatchObject({ mode: 'EQUIPE', charge_commune: 6 });
    const h = await historiqueCharge(ctx, x.id);
    expect(h[0]!.operation).toBe('creation');
    expect((h[0]!.nouvelle_valeur as Corps).charge_commune).toBe(6);
  });

  it('CEA-2 : PATCH charge_commune 7,5 puis null ; historique', async () => {
    const m = await monde(ctx);
    const { x } = await equipeX(ctx, m);
    const r1 = await appel(ctx, m.admin).patch(`/api/activites/${x.id}`, { charge_commune: 7.5 });
    expect(r1.statusCode, r1.body).toBe(200);
    expect((corps(r1) as Corps).charge_commune).toBe(7.5);
    const r2 = await appel(ctx, m.admin).patch(`/api/activites/${x.id}`, { charge_commune: null });
    expect(r2.statusCode, r2.body).toBe(200);
    expect((corps(r2) as Corps).charge_commune).toBeNull();
    const modifs = (await historiqueCharge(ctx, x.id))
      .filter((l) => l.champ === 'charge_commune')
      .map((l) => [l.ancienne_valeur, l.nouvelle_valeur]);
    expect(modifs).toEqual([
      [6, 7.5],
      [7.5, null],
    ]);
  });

  it('CEA-3 : charge_commune −1, 1000000, 1,234 ou « 6 » : 400, base inchangée', async () => {
    const m = await monde(ctx);
    const { x } = await equipeX(ctx, m);
    for (const v of [-1, 1000000, 1.234, '6']) {
      const avant = await empreinte(ctx);
      const c = await appel(ctx, m.admin).post(`/api/projets/${m.p.id}/activites`, {
        nom: 'Y',
        mode: 'EQUIPE',
        charge_commune: v,
      });
      expect(c.statusCode, `création ${String(v)}`).toBe(400);
      expect(c.json()).toEqual(INVALIDE);
      const p = await appel(ctx, m.admin).patch(`/api/activites/${x.id}`, { charge_commune: v });
      expect(p.statusCode, `PATCH ${String(v)}`).toBe(400);
      expect(p.json()).toEqual(INVALIDE);
      expect(await empreinte(ctx)).toEqual(avant);
    }
  });

  it('CEA-4 : calcul : Alice et Bob 1 j les 04, 05, 06/01 ; charge 3, reste 3 chacune', async () => {
    const m = await monde(ctx);
    const { a, b } = await equipeX(ctx, m);
    const r = await calculer(ctx, m.admin, { d0: j(4) });
    expect(r.statusCode, r.body).toBe(200);
    expect(jours(await travail(ctx, a.id))).toEqual({ [j(4)]: 1, [j(5)]: 1, [j(6)]: 1 });
    expect(jours(await travail(ctx, b.id))).toEqual({ [j(4)]: 1, [j(5)]: 1, [j(6)]: 1 });
    expect(await assignationEnBase(ctx, a.id)).toEqual({ charge: 3, reste: 3 });
    expect(await assignationEnBase(ctx, b.id)).toEqual({ charge: 3, reste: 3 });
  });

  it('CEA-5 : efficacité de Bob 0,5 : 1 j/jour du 04 au 07/01 chacun ; charge 4 chacune', async () => {
    const m = await monde(ctx);
    const { a, b } = await equipeX(ctx, m);
    const e = await appel(ctx, m.admin).post(`/api/utilisateurs/${m.bob.id}/efficacites`, {
      debut: '2027-01-01',
      valeur: 0.5,
    });
    expect(e.statusCode, e.body).toBe(201);
    expect((await calculer(ctx, m.admin, { d0: j(4) })).statusCode).toBe(200);
    const quatre = { [j(4)]: 1, [j(5)]: 1, [j(6)]: 1, [j(7)]: 1 };
    expect(jours(await travail(ctx, a.id))).toEqual(quatre);
    expect(jours(await travail(ctx, b.id))).toEqual(quatre);
    expect((await assignationEnBase(ctx, a.id)).charge).toBe(4);
    expect((await assignationEnBase(ctx, b.id)).charge).toBe(4);
  });

  it('CEA-6 : Bob a imputé 1 j le 04/01, D0 05/01 : reste commun 5,5 ; Alice 05 à 08/01, Bob 05 à 07/01', async () => {
    const m = await monde(ctx);
    const { a, b } = await equipeX(ctx, m);
    const e = await appel(ctx, m.admin).post(`/api/utilisateurs/${m.bob.id}/efficacites`, {
      debut: '2027-01-01',
      valeur: 0.5,
    });
    expect(e.statusCode, e.body).toBe(201);
    await ctx.pool.query(
      'INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, $2, 1)',
      [b.id, j(4)],
    );
    await ctx.pool.query('UPDATE assignation SET charge_reelle = 1 WHERE id = $1', [b.id]);
    expect((await calculer(ctx, m.admin, { d0: j(5) })).statusCode).toBe(200);
    expect(jours(await travail(ctx, a.id))).toEqual({
      [j(5)]: 1,
      [j(6)]: 1,
      [j(7)]: 1,
      [j(8)]: 1,
    });
    expect(jours(await travail(ctx, b.id))).toEqual({ [j(5)]: 1, [j(6)]: 1, [j(7)]: 1 });
    expect(await assignationEnBase(ctx, b.id)).toEqual({ charge: 4, reste: 3 });
  });

  it('CEA-7 : copie de P : mode EQUIPE et charge_commune 6 gardés', async () => {
    const m = await monde(ctx);
    await equipeX(ctx, m);
    const r = await appel(ctx, m.admin).post(`/api/projets/${m.p.id}/copie`, {
      nom: 'Copie',
      code: 'CPY',
      date_debut: '2027-02-01',
    });
    expect(r.statusCode, r.body).toBe(201);
    const id = (corps(r) as { id: number }).id;
    const acts = (await appel(ctx, m.admin).get(`/api/projets/${id}/activites`)).json() as Corps[];
    expect(acts.map((x) => [x.nom, x.mode, x.charge_commune])).toEqual([['X', 'EQUIPE', 6]]);
  });

  it('CEA-8 : « Charge depuis le taux » sur une activité EQUIPE : 422 mode_incompatible, base inchangée', async () => {
    const m = await monde(ctx);
    const x = await creerActivite(ctx, m.admin, m.p.id, { nom: 'X', mode: 'EQUIPE' });
    const avant = await empreinte(ctx);
    const r = await appel(ctx, m.admin).post(`/api/activites/${x.id}/assignations`, {
      ressource_id: m.alice.id,
      charge_assignee: 1,
      charge_depuis_taux: true,
    });
    expect(r.statusCode, r.body).toBe(422);
    expect(r.json()).toMatchObject({ code: 'mode_incompatible' });
    expect(await empreinte(ctx)).toEqual(avant);
  });
  it('CEA-9 : période invalide d’une ressource hors EQUIPE : calcul 200, X les 04 et 05/01 (SEC-157)', async () => {
    const m = await monde(ctx);
    const x = await creerActivite(ctx, m.admin, m.p.id, {
      nom: 'X',
      mode: 'EQUIPE',
      charge_commune: 2,
    });
    const a = await creerAssignation(ctx, m.admin, x.id, m.alice.id, { charge_assignee: 0 });
    await ctx.pool.query(
      `INSERT INTO efficacite (utilisateur_id, debut, fin, valeur)
       VALUES ($1, '2027-01-01', NULL, 1), ($1, '2027-02-01', NULL, 2)`,
      [m.bob.id],
    );
    const r = await calculer(ctx, m.admin, { d0: j(4) });
    expect(r.statusCode, r.body).toBe(200);
    expect(jours(await travail(ctx, a.id))).toEqual({ [j(4)]: 1, [j(5)]: 1 });
  });
});

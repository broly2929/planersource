// Lot imbrication-2 (D-517) : enveloppe (activité parente « Charge d'équipe ») par l'API. IMA-1 à IMA-12.
// Valeurs attendues recopiées de SPEC §5.6 « Enveloppe, API et stockage (imbrication-2, D-517) ».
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
import { creerActivite, creerAssignation, url, type Objet } from './lot1-t2-helpers.js';
import { calculer, empreinte, travail } from './lot2a-helpers.js';
import { imputer, lireFeuille, type LigneFeuille } from './lot4a-helpers.js';

const JOUR = '2027-01-04';
const j = (n: number): string => `2027-01-${String(n).padStart(2, '0')}`;

interface Monde {
  admin: Acteur;
  alice: Acteur;
  bob: Acteur;
  p: Objet;
}
interface Element extends Corps {
  id: number;
  nom: string;
  parent_id: number | null;
  enveloppe?: Corps;
  assignations?: { nom: string; ressource_id: number }[];
}
interface Gantt {
  projet: Corps & { totaux: Corps };
  elements: Element[];
}

async function monde(ctx: TestCtx): Promise<Monde> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
  const p = (await creerProjet(ctx, admin)) as Objet;
  await affecter(ctx, p.id, alice.id);
  await affecter(ctx, p.id, bob.id);
  return { admin, alice, bob, p };
}

/** X, EQUIPE, assignée à Alice et Bob, puis A créée sous X et assignée à Alice (2 j). */
async function enveloppeX(ctx: TestCtx, m: Monde, chargeCommune: number | null = 6) {
  const x = await creerActivite(ctx, m.admin, m.p.id, {
    nom: 'X',
    mode: 'EQUIPE',
    charge_commune: chargeCommune,
  });
  const xa = await creerAssignation(ctx, m.admin, x.id, m.alice.id, { charge_assignee: 0 });
  const xb = await creerAssignation(ctx, m.admin, x.id, m.bob.id, { charge_assignee: 0 });
  const a = await creerActivite(ctx, m.admin, m.p.id, { nom: 'A', parent_id: x.id });
  const aa = await creerAssignation(ctx, m.admin, a.id, m.alice.id, { charge_assignee: 2 });
  return { x, xa, xb, a, aa };
}

const calcul = async (ctx: TestCtx, m: Monde, d0 = j(4)): Promise<void> => {
  const r = await calculer(ctx, m.admin, { d0 });
  expect(r.statusCode, r.body).toBe(200);
};
const jours = async (ctx: TestCtx, id: number): Promise<Record<string, number>> =>
  Object.fromEntries((await travail(ctx, id)).map((l) => [l.jour, Number(l.charge)]));

async function gantt(ctx: TestCtx, qui: Acteur, projetId: number): Promise<Gantt> {
  const r = await appel(ctx, qui).get(`/api/projets/${projetId}/gantt`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Gantt;
}
const element = (g: Gantt, nom: string): Element => g.elements.find((e) => e.nom === nom)!;

/** Refus attendu : 422, code donné, base inchangée. */
async function refuse(
  ctx: TestCtx,
  envoyer: () => Promise<{ statusCode: number; body: string; json: () => unknown }>,
  code?: string,
): Promise<void> {
  const avant = await empreinte(ctx);
  const r = await envoyer();
  expect(r.statusCode, r.body).toBe(422);
  expect(r.json()).toEqual({
    erreur: 'Règle de planning non respectée',
    ...(code ? { code } : {}),
  });
  expect(await empreinte(ctx)).toEqual(avant);
}

describe('enveloppe par l’API (SPEC §5.6, D-517, IMA-n)', () => {
  const ctx = useTestApp(() => JOUR);

  it('IMA-1 : enveloppe créée et calculée', async () => {
    const m = await monde(ctx);
    const e = await enveloppeX(ctx, m);
    await calcul(ctx, m);
    expect(await jours(ctx, e.aa.id)).toEqual({ [j(4)]: 1, [j(5)]: 1 });
    expect(await jours(ctx, e.xa.id)).toEqual({ [j(6)]: 1 });
    expect(await jours(ctx, e.xb.id)).toEqual({ [j(4)]: 1, [j(5)]: 1, [j(6)]: 1 });
    const x = element(await gantt(ctx, m.admin, m.p.id), 'X');
    expect(x).toMatchObject({ debut_planifie: j(4), fin_planifiee: j(6), drapeaux: [] });
    const r = await appel(ctx, m.admin).get(url.assignationsProjet(m.p.id));
    const charges = (r.json() as Corps[])
      .filter((s) => s.activite_id === e.x.id)
      .map((s) => [s.ressource_id, s.charge_assignee, s.reste_a_faire]);
    expect(charges).toEqual([
      [m.alice.id, 1, 1],
      [m.bob.id, 3, 3],
    ]);
  });

  it('IMA-2 : clé `enveloppe` du Gantt et de la liste, totaux', async () => {
    const m = await monde(ctx);
    await enveloppeX(ctx, m);
    await calcul(ctx, m);
    const attendu = {
      charge_commune: 6,
      charge_detail: 2,
      charge_propre: 4,
      charge_reelle: 0,
      reste_a_faire: 4,
      debut: j(4),
      fin: j(6),
      reste_a_detailler: 4,
      depassement: 0,
    };
    const g = await gantt(ctx, m.admin, m.p.id);
    const x = element(g, 'X');
    expect(x.enveloppe).toEqual(attendu);
    expect(x).toMatchObject({ charge_assignee: 6, reste_a_faire: 6, est_parent: true });
    expect(x.assignations!.map((s) => s.ressource_id).sort()).toEqual(
      [m.alice.id, m.bob.id].sort(),
    );
    expect(element(g, 'A')).not.toHaveProperty('enveloppe');
    expect(g.projet.totaux.charge_assignee).toBe(6);
    const liste = (await appel(ctx, m.admin).get(url.activites(m.p.id))).json() as Element[];
    expect(liste.find((a) => a.nom === 'X')).toMatchObject({
      charge_assignee: 6,
      enveloppe: attendu,
    });
    expect(liste.find((a) => a.nom === 'A')).not.toHaveProperty('enveloppe');
  });

  it('IMA-3 : dépassement signalé, jamais bloqué', async () => {
    const m = await monde(ctx);
    const e = await enveloppeX(ctx, m, 1);
    await calcul(ctx, m);
    expect(await travail(ctx, e.xa.id)).toEqual([]);
    expect(await travail(ctx, e.xb.id)).toEqual([]);
    const g = await gantt(ctx, m.admin, m.p.id);
    expect(element(g, 'X').drapeaux).toEqual(['depassement_enveloppe']);
    expect(element(g, 'X').enveloppe).toMatchObject({ reste_a_detailler: 0, depassement: 1 });
    expect(g.projet.totaux.charge_assignee).toBe(2);
  });

  it('IMA-4 : autres modes et sortie du mode refusés, base inchangée', async () => {
    const m = await monde(ctx);
    const { x } = await enveloppeX(ctx, m);
    const s = await creerActivite(ctx, m.admin, m.p.id, { nom: 'S' });
    await creerActivite(ctx, m.admin, m.p.id, { nom: 'S1', parent_id: s.id });
    const f = await creerActivite(ctx, m.admin, m.p.id, { nom: 'F' });
    await creerAssignation(ctx, m.admin, f.id, m.alice.id, { charge_assignee: 1 });
    const admin = appel(ctx, m.admin);
    await refuse(ctx, () =>
      admin.post(url.assignationsActivite(s.id), { ressource_id: m.alice.id, charge_assignee: 1 }),
    );
    await refuse(
      ctx,
      () => admin.post(url.activites(m.p.id), { nom: 'F1', parent_id: f.id }),
      'parent_assigne',
    );
    await refuse(ctx, () => admin.patch(url.activite(x.id), { mode: 'ASAP' }), 'enveloppe_mode');
  });

  it('IMA-5 : une seule enveloppe par branche, base inchangée', async () => {
    const m = await monde(ctx);
    const { x } = await enveloppeX(ctx, m);
    const admin = appel(ctx, m.admin);
    const g = await creerActivite(ctx, m.admin, m.p.id, {
      nom: 'G',
      mode: 'EQUIPE',
      parent_id: x.id,
    });
    await creerActivite(ctx, m.admin, m.p.id, { nom: 'G1', parent_id: g.id });
    await refuse(
      ctx,
      () =>
        admin.post(url.assignationsActivite(g.id), {
          ressource_id: m.alice.id,
          charge_assignee: 0,
        }),
      'enveloppe_imbriquee',
    );
    const dev = await admin.post('/api/equipes', { nom: 'Dév' });
    expect(dev.statusCode, dev.body).toBe(201);
    const equipe = (corps(dev) as Objet).id;
    await ctx.pool.query('UPDATE utilisateur SET equipe_id = $1 WHERE id = $2', [equipe, m.bob.id]);
    await refuse(
      ctx,
      () =>
        admin.post(`${url.assignationsActivite(g.id)}/lot`, {
          equipe_id: equipe,
          charge_assignee: 0,
        }),
      'enveloppe_imbriquee',
    );
    const y = await creerActivite(ctx, m.admin, m.p.id, {
      nom: 'Y',
      mode: 'EQUIPE',
      charge_commune: 3,
    });
    await refuse(
      ctx,
      () => admin.post(url.deplacer(x.id), { parent_id: y.id }),
      'enveloppe_imbriquee',
    );
    const z = await creerActivite(ctx, m.admin, m.p.id, { nom: 'Z', mode: 'EQUIPE' });
    const d = await admin.post(url.deplacer(x.id), { parent_id: z.id });
    expect(d.statusCode, d.body).toBeLessThan(300);
    await refuse(
      ctx,
      () => admin.patch(url.activite(z.id), { charge_commune: 3 }),
      'enveloppe_imbriquee',
    );
  });

  it('IMA-6 : imputation sur l’enveloppe, efficacité de Bob 0,5', async () => {
    const m = await monde(ctx);
    const e = await enveloppeX(ctx, m);
    const eff = await appel(ctx, m.admin).post(`/api/utilisateurs/${m.bob.id}/efficacites`, {
      debut: '2027-01-01',
      valeur: 0.5,
    });
    expect(eff.statusCode, eff.body).toBe(201);
    await imputer(ctx, m.bob, j(4), [
      { assignation_id: e.xb.id, imputations: [{ jour: j(4), charge: 1 }] },
    ]);
    const ligne = (await lireFeuille(ctx, m.bob, j(4))).lignes;
    expect(ligne).toHaveLength(1);
    expect(ligne[0]).toMatchObject({ activite_nom: 'X', part_non_detaillee: true });
    const deAlice = (await lireFeuille(ctx, m.alice, j(4))).lignes as (LigneFeuille & Corps)[];
    expect(deAlice.map((l) => [l.activite_nom, l.part_non_detaillee])).toEqual([
      ['X', true],
      ['A', undefined],
    ]);
    await calcul(ctx, m, j(5));
    expect(await jours(ctx, e.aa.id)).toEqual({ [j(5)]: 1, [j(6)]: 1 });
    expect(await jours(ctx, e.xb.id)).toEqual({ [j(5)]: 1, [j(6)]: 1, [j(7)]: 1 });
    expect(await jours(ctx, e.xa.id)).toEqual({ [j(7)]: 1, [j(8)]: 1 });
    expect(element(await gantt(ctx, m.admin, m.p.id), 'X').enveloppe).toMatchObject({
      reste_a_detailler: 3.5,
      charge_reelle: 1,
      reste_a_faire: 5,
      debut: j(4),
      fin: j(8),
    });
  });

  it('IMA-7 : sans suivi, ni reste à détailler ni dépassement chiffré', async () => {
    const m = await monde(ctx);
    await enveloppeX(ctx, m);
    await calcul(ctx, m);
    const chloe = await creerActeur(ctx, 'chloe@example.test', 'chef_de_projet');
    const env = element(await gantt(ctx, chloe, m.p.id), 'X').enveloppe!;
    expect(env).toMatchObject({ charge_commune: 6, charge_detail: 2, charge_propre: 4 });
    expect(env).not.toHaveProperty('reste_a_detailler');
    expect(env).not.toHaveProperty('depassement');
    const liste = (await appel(ctx, chloe).get(url.activites(m.p.id))).json() as Element[];
    const deListe = liste.find((a) => a.nom === 'X')!.enveloppe!;
    expect(deListe).toEqual(env);
  });

  it('IMA-8 : Pilotage de janvier 2027 : X 4 j, A 2 j', async () => {
    const m = await monde(ctx);
    const e = await enveloppeX(ctx, m);
    await calcul(ctx, m);
    const r = await appel(ctx, m.admin).get('/api/charge?debut=2027-01&fin=2027-01');
    expect(r.statusCode, r.body).toBe(200);
    const lignes = (corps(r) as { lignes: Corps[] }).lignes.map((l) => [
      l.element_id,
      l.ressource_id,
      l.planifie,
    ]);
    expect(lignes).toHaveLength(3);
    expect(lignes).toEqual(
      expect.arrayContaining([
        [e.x.id, m.alice.id, 1],
        [e.x.id, m.bob.id, 3],
        [e.a.id, m.alice.id, 2],
      ]),
    );
  });

  it('IMA-9 : écarts à une version de référence : X 6 → 6, A 2 → 3, projet 6 → 6', async () => {
    const m = await monde(ctx);
    const e = await enveloppeX(ctx, m);
    await calcul(ctx, m);
    const v = await appel(ctx, m.admin).post(`/api/projets/${m.p.id}/references`, { nom: 'V1' });
    expect(v.statusCode, v.body).toBe(201);
    const c = await appel(ctx, m.admin).patch(url.assignation(e.aa.id), { charge_assignee: 3 });
    expect(c.statusCode, c.body).toBe(200);
    await calcul(ctx, m);
    const r = await appel(ctx, m.admin).get(
      `/api/ecarts?projet=${m.p.id}&reference=${(corps(v) as Objet).id}`,
    );
    expect(r.statusCode, r.body).toBe(200);
    const projet = (corps(r) as { projets: (Corps & { elements: Corps[] })[] }).projets[0]!;
    expect([projet.charge_reference, projet.charge_actuelle]).toEqual([6, 6]);
    expect(projet.elements.map((l) => [l.nom, l.charge_reference, l.charge_actuelle])).toEqual([
      ['X', 6, 6],
      ['A', 2, 3],
    ]);
  });

  it('IMA-10 : projet clos : le réel de l’enveloppe entre dans ses dates et celles du projet', async () => {
    const m = await monde(ctx);
    const e = await enveloppeX(ctx, m);
    for (const [id, jour] of [
      [e.xb.id, j(4)],
      [e.aa.id, j(5)],
    ] as const) {
      await ctx.pool.query(
        'INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, $2, 1)',
        [id, jour],
      );
      await ctx.pool.query('UPDATE assignation SET charge_reelle = 1 WHERE id = $1', [id]);
    }
    for (const id of [e.a.id, e.x.id]) {
      const r = await appel(ctx, m.admin).patch(url.activite(id), { close: true });
      expect(r.statusCode, r.body).toBe(200);
    }
    const c = await appel(ctx, m.admin).patch(`/api/projets/${m.p.id}`, { clos: true });
    expect(c.statusCode, c.body).toBe(200);
    await ctx.pool.query('UPDATE activite SET debut_planifie = NULL, fin_planifiee = NULL');
    await calcul(ctx, m);
    const g = await gantt(ctx, m.admin, m.p.id);
    const dates = (x: Corps) => [x.debut_planifie, x.fin_planifiee];
    expect(dates(element(g, 'A'))).toEqual([j(5), j(5)]);
    expect(dates(element(g, 'X'))).toEqual([j(4), j(5)]);
    expect(dates(g.projet)).toEqual([j(4), j(5)]);
    // seule l'enveloppe est à corriger : corrigée aussi
    await ctx.pool.query(
      'UPDATE activite SET debut_planifie = NULL, fin_planifiee = NULL WHERE id = $1',
      [e.x.id],
    );
    await calcul(ctx, m);
    expect(dates(element(await gantt(ctx, m.admin, m.p.id), 'X'))).toEqual([j(4), j(5)]);
  });

  it('IMA-11 : copie, puis déplacement vers Q : enveloppe, assignations et détail gardés', async () => {
    const m = await monde(ctx);
    const e = await enveloppeX(ctx, m);
    const c = await appel(ctx, m.admin).post(`/api/projets/${m.p.id}/copie`, {
      nom: 'Copie',
      code: 'CPY',
      date_debut: '2027-02-01',
      affectations: true,
    });
    expect(c.statusCode, c.body).toBe(201);
    const forme = async (projetId: number) => {
      const g = await gantt(ctx, m.admin, projetId);
      return g.elements.map((x) => [
        x.nom,
        g.elements.find((y) => y.id === x.parent_id)?.nom ?? null,
        x.assignations?.map((s) => s.ressource_id).sort(),
        x.enveloppe?.charge_commune,
      ]);
    };
    const attendu = [
      ['X', null, [m.alice.id, m.bob.id].sort(), 6],
      ['A', 'X', [m.alice.id], undefined],
    ];
    expect(await forme((corps(c) as Objet).id)).toEqual(attendu);
    const q = await creerProjet(ctx, m.admin);
    const d = await appel(ctx, m.admin).post(url.deplacer(e.x.id), { projet_id: q.id });
    expect(d.statusCode, d.body).toBeLessThan(300);
    expect(await forme(q.id as number)).toEqual(attendu);
    expect((await gantt(ctx, m.admin, m.p.id)).elements).toEqual([]);
  });

  it('IMA-12 : parente EQUIPE sans charge commune ni assignation : ordinaire', async () => {
    const m = await monde(ctx);
    const x = await creerActivite(ctx, m.admin, m.p.id, { nom: 'X', mode: 'EQUIPE' });
    const a = await creerActivite(ctx, m.admin, m.p.id, { nom: 'A', parent_id: x.id });
    await creerAssignation(ctx, m.admin, a.id, m.alice.id, { charge_assignee: 2 });
    await calcul(ctx, m);
    const e = element(await gantt(ctx, m.admin, m.p.id), 'X');
    expect(e).toMatchObject({ drapeaux: [], charge_assignee: 2, fin_planifiee: j(5) });
    expect(e).not.toHaveProperty('enveloppe');
  });

  it('IMA-13 : deux assignations simultanées sur une branche : la seconde attend, puis est refusée (SEC-197)', async () => {
    const m = await monde(ctx);
    const admin = appel(ctx, m.admin);
    const x = await creerActivite(ctx, m.admin, m.p.id, { nom: 'X', mode: 'EQUIPE' });
    const g = await creerActivite(ctx, m.admin, m.p.id, {
      nom: 'G',
      mode: 'EQUIPE',
      parent_id: x.id,
    });
    await creerActivite(ctx, m.admin, m.p.id, { nom: 'G1', parent_id: g.id });
    // l'autre écriture, comme une route : racine du projet tenue, assignation de X écrite, pas encore validée
    const autre = await ctx.pool.connect();
    try {
      await autre.query('BEGIN');
      await autre.query('SELECT id FROM projet WHERE id = $1 FOR UPDATE', [m.p.id]);
      await autre.query(
        'INSERT INTO assignation (activite_id, projet_id, ressource_id, charge_assignee, reste_a_faire) VALUES ($1, $2, $3, 0, 0)',
        [x.id, m.p.id, m.alice.id],
      );
      const reponse = admin.post(url.assignationsActivite(g.id), {
        ressource_id: m.bob.id,
        charge_assignee: 0,
      });
      const regle = await Promise.race([
        reponse.then(() => true),
        new Promise<boolean>((r) => setTimeout(() => r(false), 300)),
      ]);
      expect(regle).toBe(false);
      await autre.query('COMMIT');
      const r = await reponse;
      expect(r.statusCode, r.body).toBe(422);
      expect(corps(r)).toMatchObject({ code: 'enveloppe_imbriquee' });
    } finally {
      await autre.query('ROLLBACK');
      autre.release();
    }
    const { rows } = await ctx.pool.query('SELECT activite_id FROM assignation');
    expect(rows).toEqual([{ activite_id: x.id }]);
  });

  it('IMA-14 : une seule enveloppe par branche, à la création d’un élément et au changement de mode', async () => {
    const m = await monde(ctx);
    const admin = appel(ctx, m.admin);
    const w = await creerActivite(ctx, m.admin, m.p.id, { nom: 'W' });
    const { x } = await enveloppeX(ctx, m);
    const d = await admin.post(url.deplacer(x.id), { parent_id: w.id });
    expect(d.statusCode, d.body).toBeLessThan(300);
    const f = await creerActivite(ctx, m.admin, m.p.id, {
      nom: 'F',
      mode: 'EQUIPE',
      parent_id: x.id,
    });
    await creerAssignation(ctx, m.admin, f.id, m.bob.id, { charge_assignee: 0 });
    await refuse(
      ctx,
      () => admin.post(url.activites(m.p.id), { nom: 'F1', parent_id: f.id }),
      'enveloppe_imbriquee',
    );
    await refuse(
      ctx,
      () => admin.patch(url.activite(w.id), { mode: 'EQUIPE', charge_commune: 3 }),
      'enveloppe_imbriquee',
    );
  });

  it('IMA-15 : export des coûts, le total compte la part non détaillée', async () => {
    const m = await monde(ctx);
    await enveloppeX(ctx, m);
    await calcul(ctx, m);
    const r = await appel(ctx, m.admin).get(`/api/projets/${m.p.id}/couts/export`);
    expect(r.statusCode, r.body).toBe(200);
    const lignes = r.body
      .trimEnd()
      .split('\r\n')
      .slice(1)
      .map((l) => l.split(';'));
    // activité, charge assignée, charge réelle, reste
    expect(lignes.map((l) => [l[1] || l[0], l[3], l[4], l[5]])).toEqual([
      ['X', '6', '0', '6'],
      ['A', '2', '0', '2'],
      ['Total', '6', '0', '6'],
    ]);
  });
});

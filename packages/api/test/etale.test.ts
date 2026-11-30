// Lot etale-2 (D-297) : ETA-1 à ETA-14.
// Valeurs attendues recopiées de SPEC §3 « Activité étalée », §4 points 11 à 13, §5.1, §5.6 « ETAL »
// (ETAL-1, ETAL-8), §11.2 et de D-296.
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import {
  affecter,
  appel,
  corps,
  creerActeur,
  creerProjet,
  liste,
  type Corps,
} from './lot1-helpers.js';
import { creerActivite, creerAssignation, creerDependance, creerJalon } from './lot1-t2-helpers.js';
import { calculer, empreinte, travail } from './lot2a-helpers.js';

const JOUR = '2027-01-04';
const j = (n: number): string => `2027-01-${String(n).padStart(2, '0')}`;
type Reponse = Awaited<ReturnType<ReturnType<typeof appel>['get']>>;

async function monde(ctx: TestCtx) {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
  const p = await creerProjet(ctx, admin);
  await affecter(ctx, p.id, alice.id);
  await affecter(ctx, p.id, bob.id);
  const j1 = await creerJalon(ctx, admin, p.id, { nom: 'J1', type: 'fixe', date_validee: j(8) });
  const j2 = await creerJalon(ctx, admin, p.id, { nom: 'J2', type: 'fixe', date_validee: j(22) });
  const pa = await creerActivite(ctx, admin, p.id, { nom: 'Parent' });
  const f = await creerActivite(ctx, admin, p.id, { nom: 'Feuille', parent_id: pa.id });
  const asap = await creerActivite(ctx, admin, p.id, { nom: 'Ordinaire' });
  return { admin, alice, bob, p, j1, j2, pa, f, asap };
}
type Monde = Awaited<ReturnType<typeof monde>>;

const etal = (ctx: TestCtx, m: Monde, apres: number, avant: number, champs: Corps = {}) =>
  creerActivite(ctx, m.admin, m.p.id, {
    nom: 'Étalée',
    mode: 'ETAL',
    borne_apres_id: apres,
    borne_avant_id: avant,
    ...champs,
  });

const poster = (ctx: TestCtx, m: Monde, champs: Corps) =>
  appel(ctx, m.admin).post(`/api/projets/${m.p.id}/activites`, { nom: 'X', ...champs });
const patcher = (ctx: TestCtx, m: Monde, id: number, champs: Corps) =>
  appel(ctx, m.admin).patch(`/api/activites/${id}`, champs);

/** Refus : statut, corps attendu (toMatchObject ou toEqual), base inchangée, historique compris. */
async function refus(
  ctx: TestCtx,
  statut: number,
  envoyer: () => Promise<Reponse>,
  attendu: Corps,
  exact = false,
) {
  const avant = await empreinte(ctx);
  const res = await envoyer();
  expect(res.statusCode, res.body).toBe(statut);
  if (exact) expect(res.json()).toEqual(attendu);
  else expect(res.json()).toMatchObject(attendu);
  expect(await empreinte(ctx)).toEqual(avant);
}

const BORNES_REQUISES = { erreur: 'Bornes requises', code: 'bornes_requises' };
const MODE_INCOMPATIBLE = { erreur: 'Mode incompatible', code: 'mode_incompatible' };
const BORNE_INVALIDE = { erreur: 'Borne invalide', code: 'borne_invalide' };
const CYCLE = { erreur: 'Règle de planning non respectée' };
const borneEtalee = (nom: string) => ({
  erreur: `Borne de l'activité étalée « ${nom} »`,
  code: 'borne_etalee',
});

async function enBase(ctx: TestCtx, id: number) {
  const { rows } = await ctx.pool.query<{ apres: number | null; avant: number | null }>(
    'SELECT borne_apres_id AS apres, borne_avant_id AS avant FROM activite WHERE id = $1',
    [id],
  );
  return rows[0]!;
}

async function historique(ctx: TestCtx, id: number) {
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

describe('mode ETAL, API (SPEC §3 « Activité étalée », D-296, D-297)', () => {
  const ctx = useTestApp(() => JOUR);

  it('ETA-1 : bornes jalon, feuille, parent → 201 ; hors ETAL null ; PATCH des bornes → 200', async () => {
    const m = await monde(ctx);
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    expect(x).toMatchObject({ mode: 'ETAL', borne_apres_id: m.j1.id, borne_avant_id: m.j2.id });
    const y = await etal(ctx, m, m.f.id, m.pa.id, { nom: 'Étalée 2' });
    expect(y).toMatchObject({ borne_apres_id: m.f.id, borne_avant_id: m.pa.id });
    expect(m.asap).toMatchObject({ borne_apres_id: null, borne_avant_id: null });
    const res = await patcher(ctx, m, x.id, { borne_avant_id: m.pa.id });
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res)).toMatchObject({ borne_apres_id: m.j1.id, borne_avant_id: m.pa.id });
    const passage = await patcher(ctx, m, m.asap.id, {
      mode: 'ETAL',
      borne_apres_id: m.j1.id,
      borne_avant_id: m.j2.id,
    });
    expect(passage.statusCode, passage.body).toBe(200);
    expect(await enBase(ctx, m.asap.id)).toEqual({ apres: m.j1.id, avant: m.j2.id });
  });

  it('ETA-2 : ordre des refus : 400, 422 existants, bornes_requises, mode_incompatible ; base inchangée', async () => {
    const m = await monde(ctx);
    await refus(ctx, 400, () => poster(ctx, m, { mode: 'ETAL', borne_apres_id: 'J1' }), {
      erreur: 'Données invalides',
    });
    await refus(
      ctx,
      400,
      () => poster(ctx, m, { mode: 'ETAL', borne_apres_id: m.j1.id, priorite: 2000 }),
      { erreur: 'Données invalides' },
    );
    // 422 existant (dates incohérentes) avant bornes_requises
    await refus(
      ctx,
      422,
      () => poster(ctx, m, { mode: 'ETAL', debut_valide: j(15), fin_valide: j(4) }),
      { code: 'dates_incoherentes' },
    );
    await refus(ctx, 422, () => poster(ctx, m, { mode: 'ETAL' }), BORNES_REQUISES, true);
    await refus(
      ctx,
      422,
      () => poster(ctx, m, { mode: 'ETAL', borne_apres_id: m.j1.id }),
      BORNES_REQUISES,
      true,
    );
    await refus(
      ctx,
      422,
      () => poster(ctx, m, { mode: 'ETAL', borne_apres_id: m.j1.id, borne_avant_id: null }),
      BORNES_REQUISES,
      true,
    );
    // bornes_requises avant borne_invalide
    await refus(
      ctx,
      422,
      () => poster(ctx, m, { mode: 'ETAL', borne_apres_id: 2147483647 }),
      BORNES_REQUISES,
      true,
    );
    await refus(
      ctx,
      422,
      () => poster(ctx, m, { borne_apres_id: m.j1.id }),
      MODE_INCOMPATIBLE,
      true,
    );
    // mode_incompatible avant borne_invalide
    await refus(
      ctx,
      422,
      () =>
        poster(ctx, m, {
          mode: 'REGUL',
          debut_valide: j(4),
          fin_valide: j(8),
          borne_avant_id: 2147483647,
        }),
      MODE_INCOMPATIBLE,
      true,
    );
    // PATCH, état fusionné
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    await refus(
      ctx,
      422,
      () => patcher(ctx, m, x.id, { borne_avant_id: null }),
      BORNES_REQUISES,
      true,
    );
    await refus(
      ctx,
      422,
      () => patcher(ctx, m, m.asap.id, { mode: 'ETAL' }),
      BORNES_REQUISES,
      true,
    );
    await refus(
      ctx,
      422,
      () => patcher(ctx, m, m.asap.id, { borne_apres_id: m.j1.id }),
      MODE_INCOMPATIBLE,
      true,
    );
    await refus(
      ctx,
      422,
      () => patcher(ctx, m, x.id, { mode: 'ASAP', borne_apres_id: m.j1.id }),
      MODE_INCOMPATIBLE,
      true,
    );
    await refus(
      ctx,
      422,
      () => patcher(ctx, m, x.id, { debut_valide: j(15), fin_valide: j(4), borne_avant_id: null }),
      { code: 'dates_incoherentes' },
    );
  });

  it('ETA-3 : borne inconnue, d’un autre projet, elle-même, ancêtre, descendant → 422 borne_invalide', async () => {
    const m = await monde(ctx);
    const autre = await creerProjet(ctx, m.admin);
    const ja = await creerJalon(ctx, m.admin, autre.id, {
      nom: 'Autre',
      type: 'fixe',
      date_validee: j(8),
    });
    await refus(
      ctx,
      422,
      () => poster(ctx, m, { mode: 'ETAL', borne_apres_id: 2147483647, borne_avant_id: m.j2.id }),
      BORNE_INVALIDE,
      true,
    );
    await refus(
      ctx,
      422,
      () => poster(ctx, m, { mode: 'ETAL', borne_apres_id: m.j1.id, borne_avant_id: ja.id }),
      BORNE_INVALIDE,
      true,
    );
    // ancêtre : X créée sous le parent qui lui sert de borne
    await refus(
      ctx,
      422,
      () =>
        poster(ctx, m, {
          mode: 'ETAL',
          parent_id: m.pa.id,
          borne_apres_id: m.pa.id,
          borne_avant_id: m.j2.id,
        }),
      BORNE_INVALIDE,
      true,
    );
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    await refus(
      ctx,
      422,
      () => patcher(ctx, m, x.id, { borne_apres_id: x.id }),
      BORNE_INVALIDE,
      true,
    );
    // descendant : le parent passé en ETAL avec son enfant pour borne
    await refus(
      ctx,
      422,
      () =>
        patcher(ctx, m, m.pa.id, { mode: 'ETAL', borne_apres_id: m.f.id, borne_avant_id: m.j2.id }),
      BORNE_INVALIDE,
      true,
    );
  });

  it('ETA-4 : cycle formé par une borne et une dépendance → 422 « Règle de planning non respectée »', async () => {
    const m = await monde(ctx);
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    await creerDependance(ctx, m.admin, m.p.id, x.id, m.asap.id);
    await refus(ctx, 422, () => patcher(ctx, m, x.id, { borne_avant_id: m.asap.id }), CYCLE, true);
    const a2 = await creerActivite(ctx, m.admin, m.p.id, { nom: 'A2' });
    const x2 = await etal(ctx, m, m.j1.id, a2.id, { nom: 'Étalée 2' });
    await refus(
      ctx,
      422,
      () =>
        appel(ctx, m.admin).post(`/api/projets/${m.p.id}/dependances`, {
          predecesseur_id: x2.id,
          successeur_id: a2.id,
        }),
      CYCLE,
      true,
    );
  });

  it('ETA-5 : déplacement qui fait d’une borne un ancêtre ou un descendant → 422 borne_invalide', async () => {
    const m = await monde(ctx);
    const x = await etal(ctx, m, m.f.id, m.j2.id);
    await refus(
      ctx,
      422,
      () => appel(ctx, m.admin).post(`/api/elements/${x.id}/deplacer`, { parent_id: m.f.id }),
      BORNE_INVALIDE,
      true,
    );
    await refus(
      ctx,
      422,
      () => appel(ctx, m.admin).post(`/api/elements/${m.j2.id}/deplacer`, { parent_id: x.id }),
      BORNE_INVALIDE,
      true,
    );
  });

  it('ETA-6 : suppression d’une borne → 422 borne_etalee (première dans l’ordre WBS) ; 409 d’abord ; étalée supprimable', async () => {
    const m = await monde(ctx);
    const xa = await etal(ctx, m, m.j1.id, m.f.id, { nom: 'Xa' });
    const xb = await etal(ctx, m, m.j1.id, m.pa.id, { nom: 'Xb', rang: 1 });
    await refus(
      ctx,
      422,
      () => appel(ctx, m.admin).delete(`/api/jalons/${m.j1.id}`),
      borneEtalee('Xb'),
      true,
    );
    await refus(
      ctx,
      422,
      () => appel(ctx, m.admin).delete(`/api/activites/${m.f.id}`),
      borneEtalee('Xa'),
      true,
    );
    await refus(
      ctx,
      409,
      () => appel(ctx, m.admin).delete(`/api/activites/${m.pa.id}`),
      {
        erreur: 'L’activité a des enfants',
      },
      true,
    );
    const close = await patcher(ctx, m, xa.id, { close: true });
    expect(close.statusCode, close.body).toBe(200);
    await refus(
      ctx,
      422,
      () => appel(ctx, m.admin).delete(`/api/activites/${m.f.id}`),
      borneEtalee('Xa'),
      true,
    );
    expect((await appel(ctx, m.admin).delete(`/api/activites/${xb.id}`)).statusCode).toBe(204);
    expect((await appel(ctx, m.admin).delete(`/api/activites/${xa.id}`)).statusCode).toBe(204);
    expect((await appel(ctx, m.admin).delete(`/api/jalons/${m.j1.id}`)).statusCode).toBe(204);
  });

  it('ETA-7 : changement de mode : bornes vidées et historisées ; charge depuis le taux selon le mode', async () => {
    const m = await monde(ctx);
    const champ = async (id: number) =>
      (
        await ctx.pool.query<{ c: boolean }>(
          'SELECT charge_depuis_taux AS c FROM assignation WHERE id = $1',
          [id],
        )
      ).rows[0]!.c;
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    const ax = await creerAssignation(ctx, m.admin, x.id, m.alice.id, { charge_depuis_taux: true });
    const asap = await patcher(ctx, m, x.id, { mode: 'ASAP' });
    expect(asap.statusCode, asap.body).toBe(200);
    expect(corps(asap)).toMatchObject({ borne_apres_id: null, borne_avant_id: null });
    expect(await enBase(ctx, x.id)).toEqual({ apres: null, avant: null });
    expect(await champ(ax.id)).toBe(false);
    const h = (await historique(ctx, x.id)).filter((e) => e.champ?.startsWith('borne_'));
    expect(h).toEqual([
      {
        operation: 'modification',
        champ: 'borne_apres_id',
        ancienne_valeur: m.j1.id,
        nouvelle_valeur: null,
      },
      {
        operation: 'modification',
        champ: 'borne_avant_id',
        ancienne_valeur: m.j2.id,
        nouvelle_valeur: null,
      },
    ]);
    const y = await etal(ctx, m, m.j1.id, m.j2.id, { nom: 'Y' });
    const ay = await creerAssignation(ctx, m.admin, y.id, m.alice.id, { charge_depuis_taux: true });
    const regul = await patcher(ctx, m, y.id, {
      mode: 'REGUL',
      debut_valide: j(4),
      fin_valide: j(15),
    });
    expect(regul.statusCode, regul.body).toBe(200);
    expect(await champ(ay.id)).toBe(true);
    expect(await enBase(ctx, y.id)).toEqual({ apres: null, avant: null });
    const retour = await patcher(ctx, m, y.id, {
      mode: 'ETAL',
      borne_apres_id: m.j1.id,
      borne_avant_id: m.j2.id,
    });
    expect(retour.statusCode, retour.body).toBe(200);
    expect(await champ(ay.id)).toBe(true);
  });

  it('ETA-8 : historique : création et PATCH d’une borne ; valeur inchangée non historisée', async () => {
    const m = await monde(ctx);
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    const creation = (await historique(ctx, x.id))[0]!;
    expect(creation.operation).toBe('creation');
    expect(creation.nouvelle_valeur).toMatchObject({
      borne_apres_id: m.j1.id,
      borne_avant_id: m.j2.id,
    });
    await patcher(ctx, m, x.id, { borne_avant_id: m.pa.id });
    await patcher(ctx, m, x.id, { borne_avant_id: m.pa.id, borne_apres_id: m.j1.id });
    const modifs = (await historique(ctx, x.id)).filter((e) => e.operation === 'modification');
    expect(modifs).toEqual([
      {
        operation: 'modification',
        champ: 'borne_avant_id',
        ancienne_valeur: m.j2.id,
        nouvelle_valeur: m.pa.id,
      },
    ]);
  });

  it('ETA-9 : copie, création depuis un modèle, enregistrement comme modèle : bornes reportées', async () => {
    const m = await monde(ctx);
    await etal(ctx, m, m.j1.id, m.f.id, { nom: 'X' });
    const bornesPar = async (projetId: number) => {
      const acts = liste(await appel(ctx, m.admin).get(`/api/projets/${projetId}/activites`));
      const jals = liste(await appel(ctx, m.admin).get(`/api/projets/${projetId}/jalons`));
      const nom = new Map([...acts, ...jals].map((e) => [e.id as number, e.nom as string]));
      const x = acts.find((a) => a.nom === 'X')!;
      return [nom.get(x.borne_apres_id as number), nom.get(x.borne_avant_id as number)];
    };
    const copier = async (source: number, champs: Corps) => {
      const res = await appel(ctx, m.admin).post(`/api/projets/${source}/copie`, {
        date_debut: j(4),
        ...champs,
      });
      expect(res.statusCode, res.body).toBe(201);
      return (res.json() as { id: number }).id;
    };
    const copie = await copier(m.p.id, { nom: 'Copie', code: 'COPIE-ETAL' });
    expect(await bornesPar(copie)).toEqual(['J1', 'Feuille']);
    const modele = await copier(m.p.id, { nom: 'Modèle', code: 'MOD-ETAL', est_modele: true });
    expect(await bornesPar(modele)).toEqual(['J1', 'Feuille']);
    const depuis = await copier(modele, { nom: 'Depuis', code: 'DEP-ETAL' });
    expect(await bornesPar(depuis)).toEqual(['J1', 'Feuille']);
  });

  it('ETA-10 : charge_depuis_taux vrai en ETAL → 201 et 200 ; en ASAP → 422 mode_incompatible', async () => {
    const m = await monde(ctx);
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    const res = await appel(ctx, m.admin).post(`/api/activites/${x.id}/assignations`, {
      ressource_id: m.alice.id,
      charge_assignee: 1,
      charge_depuis_taux: true,
    });
    expect(res.statusCode, res.body).toBe(201);
    const id = (res.json() as { id: number }).id;
    expect(
      (await appel(ctx, m.admin).patch(`/api/assignations/${id}`, { charge_depuis_taux: false }))
        .statusCode,
    ).toBe(200);
    const vrai = await appel(ctx, m.admin).patch(`/api/assignations/${id}`, {
      charge_depuis_taux: true,
    });
    expect(vrai.statusCode, vrai.body).toBe(200);
    await refus(
      ctx,
      422,
      () =>
        appel(ctx, m.admin).post(`/api/activites/${m.asap.id}/assignations`, {
          ressource_id: m.alice.id,
          charge_assignee: 1,
          charge_depuis_taux: true,
        }),
      { code: 'mode_incompatible' },
    );
  });

  it('ETA-11 : POST /api/calcul : ETAL-1 (0,5 j/jour du 11 au 21/01) et ETAL-8 (1,8 j écrits sans historique)', async () => {
    const m = await monde(ctx);
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    const ax = await creerAssignation(ctx, m.admin, x.id, m.alice.id, { charge_assignee: 4.5 });
    const y = await etal(ctx, m, m.j1.id, m.j2.id, { nom: 'Y' });
    const ay = await creerAssignation(ctx, m.admin, y.id, m.bob.id, {
      charge_assignee: 0,
      taux: 20,
      charge_depuis_taux: true,
    });
    const histo = async () =>
      (await ctx.pool.query("SELECT 1 FROM historique WHERE entite = 'assignation'")).rowCount;
    const avant = await histo();
    const res = await calculer(ctx, m.admin, { d0: j(4) });
    expect(res.statusCode, res.body).toBe(200);
    expect((await travail(ctx, ax.id)).map((t) => [t.jour, Number(t.charge)])).toEqual(
      [11, 12, 13, 14, 15, 18, 19, 20, 21].map((n) => [j(n), 0.5]),
    );
    const { rows } = await ctx.pool.query<{ charge: string; reste: string }>(
      'SELECT charge_assignee::text AS charge, reste_a_faire::text AS reste FROM assignation WHERE id = $1',
      [ay.id],
    );
    expect(rows[0]).toEqual({ charge: '1.80', reste: '1.80' });
    expect(await histo()).toBe(avant);
  });

  it('ETA-12 : migration 024 : mode ETAL, colonnes nullables, clé étrangère RESTRICT ; suppression du projet → 204', async () => {
    const { rows } = await ctx.pool.query<{
      column_name: string;
      is_nullable: string;
      data_type: string;
    }>(
      `SELECT column_name, is_nullable, data_type FROM information_schema.columns
        WHERE table_name = 'activite' AND column_name LIKE 'borne_%' ORDER BY column_name`,
    );
    expect(rows).toEqual([
      { column_name: 'borne_apres_id', is_nullable: 'YES', data_type: 'integer' },
      { column_name: 'borne_avant_id', is_nullable: 'YES', data_type: 'integer' },
    ]);
    const { rows: fk } = await ctx.pool.query<{ regles: string }>(
      `SELECT string_agg(confdeltype::text, ',' ORDER BY conname) AS regles FROM pg_constraint
        WHERE conrelid = 'activite'::regclass AND contype = 'f' AND confrelid = 'element'::regclass
          AND conname LIKE 'activite_borne_%'`,
    );
    expect(fk[0]!.regles).toBe('r,r');
    const m = await monde(ctx);
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    await expect(
      ctx.pool.query('DELETE FROM element WHERE id = $1', [m.j1.id]),
    ).rejects.toMatchObject({
      code: '23001',
    });
    expect(await enBase(ctx, x.id)).toEqual({ apres: m.j1.id, avant: m.j2.id });
    const res = await appel(ctx, m.admin).delete(`/api/projets/${m.p.id}`);
    expect(res.statusCode, res.body).toBe(204);
  });

  it('ETA-13 : bornes lues par GET activités et par le Gantt, null hors ETAL', async () => {
    const m = await monde(ctx);
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    const acts = liste(await appel(ctx, m.admin).get(`/api/projets/${m.p.id}/activites`));
    expect(acts.find((a) => a.id === x.id)).toMatchObject({
      borne_apres_id: m.j1.id,
      borne_avant_id: m.j2.id,
    });
    expect(acts.find((a) => a.id === m.asap.id)).toMatchObject({
      borne_apres_id: null,
      borne_avant_id: null,
    });
    const g = await appel(ctx, m.admin).get(`/api/projets/${m.p.id}/gantt`);
    expect(g.statusCode, g.body).toBe(200);
    const elements = (g.json() as { elements: Corps[] }).elements;
    expect(elements.find((e) => e.id === x.id)).toMatchObject({
      mode: 'ETAL',
      borne_apres_id: m.j1.id,
      borne_avant_id: m.j2.id,
    });
    expect(elements.find((e) => e.id === m.asap.id)).toMatchObject({
      borne_apres_id: null,
      borne_avant_id: null,
    });
  });

  it('ETA-14 : borne null en base → POST /api/calcul 422 entree_invalide, rien n’est écrit', async () => {
    const m = await monde(ctx);
    const x = await etal(ctx, m, m.j1.id, m.j2.id);
    await creerAssignation(ctx, m.admin, x.id, m.alice.id, { charge_assignee: 1 });
    await ctx.pool.query('UPDATE activite SET borne_avant_id = NULL WHERE id = $1', [x.id]);
    await refus(
      ctx,
      422,
      () => calculer(ctx, m.admin, { d0: j(4) }),
      { erreur: 'Calcul impossible', code: 'entree_invalide', ids: [x.id] },
      true,
    );
  });
});

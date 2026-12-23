// Lot situation (D-495) : interne ou externe, poste et équipe par périodes. SIT-1 à SIT-7.
// Valeurs attendues recopiées de SPEC §3 « Situation datée d'une personne (situation, D-495) » (cas SIT-A à SIT-E).
import { beforeEach, describe, expect, it } from 'vitest';
import { useTestApp, type Role, type TestCtx } from './helpers.js';
import { affecter, appel, corps, creerActeur, liste, type Corps } from './lot1-helpers.js';
import { creerActivite, creerAssignation } from './lot1-t2-helpers.js';
import { imputer, projet } from './pilotage-helpers.js';
import { creerMondeTaux, rattacher, refus, urlDuJour, type MondeTaux } from './taux-helpers.js';
import { tauxEquipeDansLeTemps } from '../src/planning/taux.js';

const url = (id: number | string) => `/api/utilisateurs/${id}/situations`;
const urlUne = (id: number | string) => `/api/situations/${id}`;
const INVALIDE = { erreur: 'Données invalides' };
const INTERDIT = { erreur: 'Interdit' };

async function poser(ctx: TestCtx, m: MondeTaux, id: number, c: Corps) {
  const r = await appel(ctx, m.admin).post(url(id), c);
  expect(r.statusCode, r.body).toBe(201);
  return corps(r) as Corps & { id: number };
}

async function duJour(ctx: TestCtx, m: MondeTaux, id: number, date: string) {
  const r = await appel(ctx, m.admin).get(urlDuJour(date));
  expect(r.statusCode, r.body).toBe(200);
  const e = liste(r).find((x) => x.utilisateur_id === id)!;
  return [e.montant, e.source];
}

const operations = async (ctx: TestCtx) =>
  (
    await ctx.pool.query<{ operation: string }>(
      `SELECT operation FROM historique WHERE entite = 'situation' ORDER BY id`,
    )
  ).rows.map((r) => r.operation);

describe('situation datée d’une personne (SPEC §3, D-495, SIT-n)', () => {
  let jour = '2027-02-15';
  const ctx = useTestApp(() => jour);
  beforeEach(() => {
    jour = '2027-02-15';
  });

  it('SIT-1 : cas SIT-A, SIT-C, SIT-D et SIT-E (taux du jour)', async () => {
    const m = await creerMondeTaux(ctx);
    // SIT-A
    const a = await poser(ctx, m, m.dave.id, {
      debut: '2027-01-01',
      fin: '2027-01-31',
      equipe_id: m.dev,
    });
    await rattacher(ctx, m.dave.id, m.ops);
    expect(await duJour(ctx, m, m.dave.id, '2027-01-15')).toEqual([400, 'equipe']);
    expect(await duJour(ctx, m, m.dave.id, '2027-02-15')).toEqual([300, 'equipe']);
    expect(await duJour(ctx, m, m.dave.id, '2027-07-15')).toEqual([300, 'equipe']);
    // SIT-C
    await appel(ctx, m.admin).delete(urlUne(a.id));
    await rattacher(ctx, m.dave.id, m.dev);
    const c = await poser(ctx, m, m.dave.id, { debut: '2027-03-01', equipe_id: m.ops });
    expect(await duJour(ctx, m, m.dave.id, '2027-02-28')).toEqual([400, 'equipe']);
    expect(await duJour(ctx, m, m.dave.id, '2027-03-01')).toEqual([300, 'equipe']);
    expect(await duJour(ctx, m, m.dave.id, '2027-07-15')).toEqual([300, 'equipe']);
    // SIT-D
    await appel(ctx, m.admin).delete(urlUne(c.id));
    await poser(ctx, m, m.dave.id, {
      debut: '2027-01-01',
      statut: 'externe',
      poste: 'Développeur',
    });
    expect(await duJour(ctx, m, m.dave.id, '2027-02-15')).toEqual([400, 'equipe']);
    expect(await duJour(ctx, m, m.dave.id, '2027-07-15')).toEqual([null, null]);
    // SIT-E
    await poser(ctx, m, m.alice.id, { debut: '2027-01-01', equipe_id: m.ops });
    expect(await duJour(ctx, m, m.alice.id, '2027-01-15')).toEqual([600, 'propre']);
    expect(await duJour(ctx, m, m.alice.id, '2027-02-15')).toEqual([300, 'equipe']);
  });

  it('SIT-2 : cas SIT-B (coûts du Gantt)', async () => {
    const m = await creerMondeTaux(ctx);
    const pt = await projet(ctx, m.admin, 'PT', m.admin, { nom: 'Projet T' });
    await affecter(ctx, pt.id, m.dave.id);
    const a2 = await creerActivite(ctx, m.admin, pt.id, { nom: 'A2' });
    const s = await creerAssignation(ctx, m.admin, a2.id, m.dave.id, { charge_assignee: 5 });
    await ctx.pool.query('UPDATE assignation SET reste_a_faire = 4 WHERE id = $1', [s.id]);
    await imputer(ctx, s.id, '2027-01-15', 1);
    await poser(ctx, m, m.dave.id, { debut: '2027-01-01', fin: '2027-01-31', equipe_id: m.dev });
    await rattacher(ctx, m.dave.id, m.ops);
    const r = await appel(ctx, m.admin).get(`/api/projets/${pt.id}/gantt`);
    const g = r.json() as { elements: Corps[] };
    expect(g.elements.find((e) => e.id === a2.id)).toMatchObject({
      cout_planifie: 1500,
      cout_impute: 400,
      cout_reel: 1600,
      taux_manquant: false,
    });
  });

  it('SIT-3-r1 : création, lecture triée, modification (null efface), suppression, historique', async () => {
    const m = await creerMondeTaux(ctx);
    const e2 = await poser(ctx, m, m.dave.id, { debut: '2027-06-01', statut: 'interne' });
    const e1 = await poser(ctx, m, m.dave.id, {
      debut: '2027-01-01',
      fin: '2027-05-31',
      statut: 'externe',
      poste: '  Testeur ',
      equipe_id: m.dev,
    });
    expect(e1).toEqual({
      id: e1.id,
      utilisateur_id: m.dave.id,
      debut: '2027-01-01',
      fin: '2027-05-31',
      statut: 'externe',
      poste: 'Testeur',
      equipe_id: m.dev,
      site: null,
    });
    expect((await appel(ctx, m.admin).get(url(m.dave.id))).json()).toEqual([e1, e2]);
    const p = await appel(ctx, m.admin).patch(urlUne(e1.id), { poste: null, statut: 'interne' });
    expect(p.statusCode, p.body).toBe(200);
    expect(p.json()).toEqual({ ...e1, poste: null, statut: 'interne' });
    expect((await appel(ctx, m.admin).delete(urlUne(e2.id))).statusCode).toBe(204);
    expect(liste(await appel(ctx, m.admin).get(url(m.dave.id)))).toHaveLength(1);
    expect(await operations(ctx)).toEqual([
      'creation',
      'creation',
      'modification',
      'modification',
      'suppression',
    ]);
  });

  it('SIT-4 : refus 400, 422, 409 ; base inchangée', async () => {
    const m = await creerMondeTaux(ctx);
    const e = await poser(ctx, m, m.dave.id, {
      debut: '2027-01-01',
      fin: '2027-01-31',
      poste: 'Testeur',
    });
    const post =
      (c: Corps, id = m.dave.id) =>
      () =>
        appel(ctx, m.admin).post(url(id), c);
    const debut = '2027-03-01';
    const invalides: Corps[] = [
      { poste: 'X' },
      { debut: '1999-12-31', poste: 'X' },
      { debut: '2100-01-01', poste: 'X' },
      { debut, poste: '   ' },
      { debut, poste: 'x'.repeat(101) },
      { debut, statut: 'prestataire' },
      { debut, poste: 'X', inconnue: 1 },
    ];
    for (const c of invalides) await refus(ctx, post(c), 400, INVALIDE, JSON.stringify(c));
    const cas: [() => ReturnType<ReturnType<typeof post>>, number, Corps][] = [
      [
        post({ debut, poste: 'X' }, m.admin.id),
        422,
        { erreur: 'Seule une ressource a une situation' },
      ],
      [
        post({ debut, fin: '2027-02-01', poste: 'X' }),
        422,
        { erreur: 'La date de fin précède la date de début' },
      ],
      [post({ debut }), 422, { erreur: 'Situation vide' }],
      [post({ debut, equipe_id: m.ops + 1000 }), 422, { erreur: 'Équipe inconnue' }],
      [
        () => appel(ctx, m.admin).patch(urlUne(e.id), { poste: null }),
        422,
        { erreur: 'Situation vide' },
      ],
      [
        post({ debut: '2027-01-31', poste: 'X' }),
        409,
        { erreur: 'Situation qui chevauche une autre', code: 'situation_chevauchement' },
      ],
    ];
    for (const [f, statut, attendu] of cas) {
      await refus(ctx, f, statut, attendu, JSON.stringify(attendu));
    }
  });

  it('SIT-5 : droits (administrateur seul) et 404 ; base inchangée', async () => {
    const m = await creerMondeTaux(ctx);
    const e = await poser(ctx, m, m.dave.id, { debut: '2027-01-01', poste: 'X' });
    const c = { debut: '2027-06-01', poste: 'Y' };
    const autres = [m.dave];
    for (const role of ['chef_de_projet', 'leader_metier', 'controleur_gestion']) {
      autres.push(await creerActeur(ctx, `${role}@example.test`, role as Role));
    }
    await refus(ctx, () => appel(ctx).get(url(m.dave.id)), 401, undefined, 'sans session');
    for (const qui of autres) {
      const a = appel(ctx, qui);
      await refus(ctx, () => a.get(url(m.dave.id)), 403, INTERDIT, `${qui.email} GET`);
      await refus(ctx, () => a.post(url(m.dave.id), c), 403, INTERDIT, `${qui.email} POST`);
      await refus(ctx, () => a.patch(urlUne(e.id), { poste: 'Z' }), 403, INTERDIT, qui.email);
      await refus(ctx, () => a.delete(urlUne(e.id)), 403, INTERDIT, `${qui.email} DELETE`);
    }
    const a = appel(ctx, m.admin);
    const USER = { erreur: 'Utilisateur introuvable' };
    const SITUATION = { erreur: 'Situation introuvable' };
    await refus(ctx, () => a.get(url(999999)), 404, USER, 'GET');
    await refus(ctx, () => a.post(url('99999999999'), c), 404, USER, 'POST');
    await refus(ctx, () => a.patch(urlUne(999999), {}), 404, SITUATION, 'PATCH');
    await refus(ctx, () => a.delete(urlUne(999999)), 404, SITUATION, 'DELETE');
  });

  it('SIT-6 : suppression d’une équipe nommée par une situation', async () => {
    const m = await creerMondeTaux(ctx);
    const r = await appel(ctx, m.admin).post('/api/equipes', { nom: 'Ancienne' });
    const ancienne = (corps(r) as { id: number }).id;
    const e = await poser(ctx, m, m.dave.id, { debut: '2027-01-01', equipe_id: ancienne });
    const supprimer = () => appel(ctx, m.admin).delete(`/api/equipes/${ancienne}`);
    await refus(ctx, supprimer, 409, { erreur: 'Équipe utilisée dans une situation' }, 'active');
    expect((await appel(ctx, m.admin).delete(`/api/utilisateurs/${m.dave.id}`)).statusCode).toBe(
      204,
    );
    expect((await supprimer()).statusCode).toBe(204);
    const { rows } = await ctx.pool.query('SELECT equipe_id FROM situation WHERE id = $1', [e.id]);
    expect(rows).toEqual([{ equipe_id: null }]);
    expect(await operations(ctx)).toEqual(['creation', 'modification']);
  });

  it('SIT-7 : taux d’équipe découpés par les périodes', () => {
    const taux = (debut: string, fin: string | null, montant: number) => ({ debut, fin, montant });
    const fiche = [taux('2027-01-01', null, 400)];
    expect(tauxEquipeDansLeTemps(fiche, [], [])).toEqual(fiche);
    expect(
      tauxEquipeDansLeTemps(
        fiche,
        [
          { debut: '2027-06-01', fin: null },
          { debut: '2027-02-01', fin: '2027-02-28' },
        ],
        [taux('2027-02-10', '2027-02-28', 300)],
      ),
    ).toEqual([
      taux('2027-01-01', '2027-01-31', 400),
      taux('2027-02-10', '2027-02-28', 300),
      taux('2027-03-01', '2027-05-31', 400),
    ]);
    expect(tauxEquipeDansLeTemps(fiche, [{ debut: '2026-01-01', fin: null }], [])).toEqual([]);
  });

  it('SIT-8 : caractère de contrôle refusé ; personne supprimée 404 ; plus ressource 422 ; base inchangée', async () => {
    const m = await creerMondeTaux(ctx);
    const a = appel(ctx, m.admin);
    const c = { debut: '2027-01-01', poste: 'X\u0000Y' };
    await refus(ctx, () => a.post(url(m.dave.id), c), 400, INVALIDE, 'contrôle');
    const e = await poser(ctx, m, m.dave.id, { debut: '2027-01-01', poste: 'X' });
    await ctx.pool.query('UPDATE utilisateur SET est_ressource = false WHERE id = $1', [m.dave.id]);
    const NON_RESSOURCE = { erreur: 'Seule une ressource a une situation' };
    await refus(ctx, () => a.patch(urlUne(e.id), { poste: 'Z' }), 422, NON_RESSOURCE, 'PATCH');
    await ctx.pool.query('UPDATE utilisateur SET est_ressource = true WHERE id = $1', [m.dave.id]);
    expect((await a.delete(`/api/utilisateurs/${m.dave.id}`)).statusCode).toBe(204);
    const INTROUVABLE = { erreur: 'Situation introuvable' };
    await refus(ctx, () => a.patch(urlUne(e.id), { poste: 'Z' }), 404, INTROUVABLE, 'PATCH');
    await refus(ctx, () => a.delete(urlUne(e.id)), 404, INTROUVABLE, 'DELETE');
  });

  it('SIT-9 : personne avec une situation, reste ressource (409) ; personne supprimée, 404 avant 400 ; base inchangée', async () => {
    const m = await creerMondeTaux(ctx);
    const a = appel(ctx, m.admin);
    const e = await poser(ctx, m, m.dave.id, { debut: '2027-01-01', poste: 'X' });
    const fiche = `/api/utilisateurs/${m.dave.id}`;
    await refus(
      ctx,
      () => a.patch(fiche, { est_ressource: false }),
      409,
      { erreur: 'Utilisateur avec une situation : il reste ressource' },
      'fiche',
    );
    expect((await a.delete(fiche)).statusCode).toBe(204);
    const INTROUVABLE = { erreur: 'Situation introuvable' };
    await refus(ctx, () => a.patch(urlUne(e.id), { statut: 'x' }), 404, INTROUVABLE, 'PATCH');
  });
});

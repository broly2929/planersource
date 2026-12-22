import { describe, expect, it } from 'vitest';
import { releve, useTestApp, type TestCtx } from './helpers.js';
import { appel, corps, creerActeur, creerProjet, type Acteur, type Corps } from './lot1-helpers.js';
import {
  attendreRepos,
  creerActivite,
  creerMonde,
  etatProjet,
  type Objet,
} from './lot1-t2-helpers.js';

/* Lot modele-parent (D-490, SPEC §11.3) : projet parent choisi à la création depuis un modèle. */

const ARBORESCENCE = {
  erreur: 'Arborescence de projets invalide',
  code: 'arborescence_invalide',
};
const CORPS = { nom: 'Depuis modèle', code: 'NOUVEAU', date_debut: '2027-02-01' };

async function creerModele(ctx: TestCtx, admin: Acteur, code: string, parent?: number) {
  const res = await appel(ctx, admin).post('/api/modeles', {
    code,
    nom: `Modèle ${code}`,
    date_debut: '2027-01-04',
    ...(parent === undefined ? {} : { parent_id: parent }),
  });
  expect(res.statusCode, res.body).toBe(201);
  return corps(res) as Objet;
}

const copier = (ctx: TestCtx, par: Acteur, source: number, c: Corps) =>
  appel(ctx, par).post(`/api/projets/${source}/copie`, c);

/** Lignes de toutes les tables, sauf les sessions : prouve qu'un refus n'écrit rien. */
async function empreinte(ctx: TestCtx): Promise<Record<string, string[]>> {
  await attendreRepos(ctx);
  const { rows } = await ctx.pool.query<{ t: string }>(
    `SELECT tablename AS t FROM pg_tables
      WHERE schemaname = 'public' AND tablename NOT IN ('session', 'schema_version')`,
  );
  const lignes: Record<string, string[]> = {};
  for (const { t } of rows) lignes[t] = await releve(ctx, `"${t}"`);
  return lignes;
}

async function refusee(
  ctx: TestCtx,
  par: Acteur,
  source: number,
  c: Corps,
  statut: number,
  attendu: Corps,
) {
  const avant = await empreinte(ctx);
  const res = await copier(ctx, par, source, c);
  expect(res.statusCode, res.body).toBe(statut);
  expect(corps(res)).toEqual(attendu);
  expect(await empreinte(ctx), 'base modifiée par un refus').toEqual(avant);
}

describe('projet parent à la création depuis un modèle (D-490)', () => {
  const ctx = useTestApp();

  it('MPA-1-r1 : rattaché en fin de fratrie du parent, sous-modèle copié sous lui, modèle inchangé', async () => {
    const m = await creerMonde(ctx);
    const modele = await creerModele(ctx, m.admin, 'M');
    const sousModele = await creerModele(ctx, m.admin, 'M1', modele.id);
    await creerActivite(ctx, m.admin, sousModele.id, { nom: 'C' });
    const q1 = await creerProjet(ctx, m.admin, { chef_id: m.chef.id, parent_id: m.projet.id });
    const sources = async () => [
      await etatProjet(ctx, m.admin, modele.id),
      await etatProjet(ctx, m.admin, sousModele.id),
      (await ctx.pool.query('SELECT * FROM projet WHERE est_modele ORDER BY id')).rows,
    ];
    const avant = await sources();

    const res = await copier(ctx, m.chef, modele.id, { ...CORPS, parent_id: m.projet.id });
    expect(res.statusCode, res.body).toBe(201);
    const cree = corps(res) as Objet & Corps;
    expect(cree).toMatchObject({ est_modele: false, parent_id: m.projet.id, chef_id: m.chef.id });

    const { rows: fratrie } = await ctx.pool.query<{ id: number }>(
      'SELECT id FROM projet WHERE parent_id = $1 ORDER BY rang',
      [m.projet.id],
    );
    expect(fratrie.map((p) => p.id)).toEqual([q1.id, cree.id]);
    const { rows: enfants } = await ctx.pool.query<{ id: number; code: string }>(
      'SELECT id, code FROM projet WHERE parent_id = $1',
      [cree.id],
    );
    expect(enfants.map((p) => p.code)).toEqual(['NOUVEAU-M1']);
    expect((await etatProjet(ctx, m.admin, enfants[0]!.id)).activites).toHaveLength(1);
    expect(await sources()).toEqual(avant);
  });

  it('MPA-2 : parent_id null ou absent : projet racine', async () => {
    const m = await creerMonde(ctx);
    const modele = await creerModele(ctx, m.admin, 'M');
    const nul = await copier(ctx, m.chef, modele.id, { ...CORPS, parent_id: null });
    expect(nul.statusCode, nul.body).toBe(201);
    expect(corps(nul)).toMatchObject({ parent_id: null, est_modele: false });
    const absent = await copier(ctx, m.chef, modele.id, { ...CORPS, code: 'AUTRE' });
    expect(absent.statusCode, absent.body).toBe(201);
    expect(corps(absent)).toMatchObject({ parent_id: null, est_modele: false });
  });

  it('MPA-3 : parent inconnu, sans écriture, modèle ou clos : refus, base inchangée', async () => {
    const m = await creerMonde(ctx);
    const modele = await creerModele(ctx, m.admin, 'M');
    const autreChef = await creerActeur(ctx, 'autre-chef@example.test', 'chef_de_projet');
    const autre = await creerProjet(ctx, m.admin, { chef_id: autreChef.id });
    const clos = await creerProjet(ctx, m.admin, { chef_id: m.chef.id });
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [clos.id]);
    const avec = (parent_id: number) => ({ ...CORPS, parent_id });

    await refusee(ctx, m.chef, modele.id, avec(2147483647), 404, { erreur: 'Projet introuvable' });
    await refusee(ctx, m.chef, modele.id, avec(autre.id), 403, { erreur: 'Interdit' });
    await refusee(ctx, m.chef, modele.id, avec(modele.id), 403, { erreur: 'Interdit' });
    await refusee(ctx, m.admin, modele.id, avec(modele.id), 422, ARBORESCENCE);
    await refusee(ctx, m.chef, modele.id, avec(clos.id), 422, {
      erreur: 'Le projet ou l’activité parente est clos',
      code: 'parent_clos',
    });
  });

  it('MPA-4 : parent_id refusé hors « Créer depuis un modèle », base inchangée', async () => {
    const m = await creerMonde(ctx);
    const modele = await creerModele(ctx, m.admin, 'M');
    const autre = await creerProjet(ctx, m.admin, { chef_id: m.chef.id });
    await refusee(ctx, m.chef, m.projet.id, { ...CORPS, parent_id: autre.id }, 422, ARBORESCENCE);
    await refusee(
      ctx,
      m.admin,
      modele.id,
      { ...CORPS, est_modele: true, parent_id: m.projet.id },
      422,
      ARBORESCENCE,
    );
  });
});

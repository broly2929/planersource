// Lot priorites (D-313) : GET /api/priorites. PRI-1 à PRI-10.
// Valeurs attendues recopiées de SPEC « Onglet Priorités (priorites, D-313) » et de ses cas PRI-n.
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { appel, corps, type Acteur, type Corps } from './lot1-helpers.js';
import { creerActivite } from './lot1-t2-helpers.js';
import {
  creerMondeDroits,
  INTERDIT,
  JOUR,
  leaderDe,
  lire,
  refusSansEffet,
  requete,
  type MondeDroits,
} from './droits-helpers.js';
import { empreinte } from './lot2a-helpers.js';

interface Ligne {
  projet: { id: number; code: string; nom: string };
  activite: { id: number; wbs: string; nom: string };
  priorite: number;
  derniere_modification: {
    quand: string;
    auteur: string;
    ancienne: number;
    nouvelle: number;
  } | null;
}

const ADRESSE = '/api/priorites';
const NOM_ADMIN = 'Anne Admin';
const NOM_CHEF = 'Charles Chef';

async function patcher(ctx: TestCtx, par: Acteur, id: number, champs: Corps): Promise<void> {
  const res = await appel(ctx, par).patch(`/api/activites/${id}`, champs);
  expect(res.statusCode, res.body).toBe(200);
}

interface MondePriorites extends MondeDroits {
  fp1: { id: number };
  fp3: { id: number };
  fq2: { id: number };
}

/** Données de PRI-1 (SPEC) : `fq` est créée à la priorité 100, les autres priorités sont modifiées. */
async function creerDonnees(ctx: TestCtx): Promise<MondePriorites> {
  const m = await creerMondeDroits(ctx);
  await ctx.pool.query('UPDATE utilisateur SET nom = $2 WHERE id = $1', [m.admin.id, NOM_ADMIN]);
  await ctx.pool.query('UPDATE utilisateur SET nom = $2 WHERE id = $1', [m.chef.id, NOM_CHEF]);
  const fp1 = await creerActivite(ctx, m.admin, m.p1.id, { nom: 'Feuille P1' });
  const fp3 = await creerActivite(ctx, m.admin, m.p.id, { nom: 'Feuille P3' });
  const fq2 = await creerActivite(ctx, m.admin, m.q.id, { nom: 'Feuille Q2' });
  const ordre = await requete(ctx, m.admin, 'PUT', '/api/projets/ordre', {
    parent_id: null,
    ids: [m.q.id, m.p.id],
  });
  expect(ordre.statusCode, ordre.body).toBe(200);
  const fqCreee = await creerActivite(ctx, m.admin, m.q.id, {
    nom: 'Feuille Q créée à 100',
    priorite: 100,
  });
  await patcher(ctx, m.admin, fq2.id, { priorite: 300 });
  await patcher(ctx, m.admin, m.fp.id, { priorite: 300 });
  await patcher(ctx, m.chef, fp3.id, { priorite: 300 });
  await patcher(ctx, m.chef, fp1.id, { priorite: 300 });
  await patcher(ctx, m.admin, m.fp2.id, { priorite: 600 });
  await patcher(ctx, m.admin, m.fp2.id, { priorite: 700 });
  return { ...m, fp1, fp3, fq2, fq: fqCreee } as MondePriorites;
}

const ids = (lignes: Ligne[]) => lignes.map((l) => l.activite.id);

describe('Lot priorites : GET /api/priorites (SPEC « Onglet Priorités », D-313)', () => {
  const ctx = useTestApp(() => JOUR);

  it('PRI-1-r1 : lignes dans l’ordre priorité, ordre de projet, WBS ; champs projet, activite, priorite', async () => {
    const m = await creerDonnees(ctx);
    const res = await lire<{ lignes: Ligne[] }>(ctx, m.admin, ADRESSE);
    expect(ids(res.lignes)).toEqual([m.fq.id, m.fq2.id, m.fp.id, m.fp3.id, m.fp1.id, m.fp2.id]);
    expect(res.lignes.map((l) => l.priorite)).toEqual([100, 300, 300, 300, 300, 700]);
    const fp = res.lignes[2]!;
    expect(fp.projet).toEqual({ id: m.p.id, code: 'PDR', nom: 'Projet P' });
    expect(fp.activite).toEqual({ id: m.fp.id, wbs: '1', nom: 'Feuille P' });
    expect(res.lignes[3]!.activite.wbs).toBe('4');
    expect(res.lignes[4]!.projet).toEqual({ id: m.p1.id, code: 'PDR1', nom: 'Sous-projet P1' });
    expect(Object.keys(fp).sort()).toEqual([
      'activite',
      'derniere_modification',
      'priorite',
      'projet',
      'sans_ressource',
    ]);
  });

  it('PRI-2 : dernière modification de la priorité (600 → 700, pas le renommage) ; auteur = nom affiché', async () => {
    const m = await creerDonnees(ctx);
    await patcher(ctx, m.admin, m.fp2.id, { nom: 'Feuille P2 renommée' });
    const { lignes } = await lire<{ lignes: Ligne[] }>(ctx, m.admin, ADRESSE);
    const fp2 = lignes.find((l) => l.activite.id === m.fp2.id)!;
    expect(fp2.derniere_modification).toMatchObject({
      auteur: NOM_ADMIN,
      ancienne: 600,
      nouvelle: 700,
    });
    expect(Number.isNaN(Date.parse(fp2.derniere_modification!.quand))).toBe(false);
    const fp3 = lignes.find((l) => l.activite.id === m.fp3.id)!;
    expect(fp3.derniere_modification).toMatchObject({
      auteur: NOM_CHEF,
      ancienne: 500,
      nouvelle: 300,
    });
  });

  it('PRI-3 : priorité posée à la création : derniere_modification null', async () => {
    const m = await creerDonnees(ctx);
    const { lignes } = await lire<{ lignes: Ligne[] }>(ctx, m.admin, ADRESSE);
    expect(lignes[0]!.activite.id).toBe(m.fq.id);
    expect(lignes[0]!.derniere_modification).toBeNull();
  });

  it('PRI-4 : retour à 500, activité close, modèle et projet clos ne sont pas listés', async () => {
    const m = await creerDonnees(ctx);
    await patcher(ctx, m.admin, m.fp.id, { priorite: 500 });
    await patcher(ctx, m.admin, m.fp3.id, { close: true });
    const dansM = await appel(ctx, m.admin).post(`/api/projets/${m.m.id}/activites`, {
      nom: 'Activité du modèle',
      priorite: 300,
    });
    expect(dansM.statusCode, dansM.body).toBe(201);
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [m.p1.id]);
    const { lignes } = await lire<{ lignes: Ligne[] }>(ctx, m.admin, ADRESSE);
    expect(ids(lignes)).toEqual([m.fq.id, m.fq2.id, m.fp2.id]);
  });

  it('PRI-5 : chef : lignes de sa portée seulement (C : P et P1 ; H : Q)', async () => {
    const m = await creerDonnees(ctx);
    const chez = await lire<{ lignes: Ligne[] }>(ctx, m.chef, ADRESSE);
    expect(ids(chez.lignes)).toEqual([m.fp.id, m.fp3.id, m.fp1.id, m.fp2.id]);
    const hors = await lire<{ lignes: Ligne[] }>(ctx, m.horsPortee, ADRESSE);
    expect(ids(hors.lignes)).toEqual([m.fq.id, m.fq2.id]);
  });

  it('PRI-6 : leader métier : toutes les lignes des projets ordinaires', async () => {
    const m = await creerDonnees(ctx);
    const { lignes } = await lire<{ lignes: Ligne[] }>(ctx, leaderDe(m), ADRESSE);
    expect(ids(lignes)).toEqual([m.fq.id, m.fq2.id, m.fp.id, m.fp3.id, m.fp1.id, m.fp2.id]);
  });

  it('PRI-7 : 401 sans session ; 403 pour la ressource ; base inchangée', async () => {
    const m = await creerDonnees(ctx);
    await refusSansEffet(ctx, 401, () => requete(ctx, undefined, 'GET', ADRESSE));
    await refusSansEffet(ctx, 403, () => requete(ctx, m.alice, 'GET', ADRESSE), INTERDIT);
  });

  it('PRI-8 : aucune écriture', async () => {
    const m = await creerDonnees(ctx);
    const avant = await empreinte(ctx);
    for (const qui of [m.admin, m.chef, leaderDe(m)]) {
      const res = await requete(ctx, qui, 'GET', ADRESSE);
      expect(res.statusCode, res.body).toBe(200);
    }
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('PRI-9 : aucune priorité modifiée : { lignes: [] }', async () => {
    const m = await creerMondeDroits(ctx);
    const res = await appel(ctx, m.admin).get(ADRESSE);
    expect(res.statusCode, res.body).toBe(200);
    expect(corps(res)).toEqual({ lignes: [] });
  });

  it('PRI-10 : copie de P : la copie est listée, derniere_modification null ; l’original garde la sienne', async () => {
    const m = await creerDonnees(ctx);
    const copie = await appel(ctx, m.admin).post(`/api/projets/${m.p.id}/copie`, {
      nom: 'Copie de P',
      code: 'CPY',
      date_debut: '2027-02-01',
    });
    expect(copie.statusCode, copie.body).toBe(201);
    const idCopie = (corps(copie) as { id: number }).id;
    const { lignes } = await lire<{ lignes: Ligne[] }>(ctx, m.admin, ADRESSE);
    const deLaCopie = lignes.filter((l) => l.projet.id === idCopie);
    expect(deLaCopie.map((l) => l.priorite).sort((a, b) => a - b)).toEqual([300, 300, 700]);
    expect(deLaCopie.every((l) => l.derniere_modification === null)).toBe(true);
    const original = lignes.find((l) => l.activite.id === m.fp.id)!;
    expect(original.derniere_modification).toMatchObject({ ancienne: 500, nouvelle: 300 });
  });
});

// Lot priorites (D-313) : GET /api/priorites. PRI-1 à PRI-10 ; lot priorites-rex (D-426) : PRI-11 à PRI-15.
// Valeurs attendues recopiées de SPEC « Onglet Priorités (priorites, D-313) » et de ses cas PRI-n.
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { affecter, appel, corps, creerActeur, type Acteur, type Corps } from './lot1-helpers.js';
import { creerActivite, creerAssignation } from './lot1-t2-helpers.js';
import { lirePriorites } from '../src/planning/priorites.js';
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
  activite: {
    id: number;
    wbs: string;
    nom: string;
    chemin?: { id: number; wbs: string; nom: string }[];
  };
  ressources?: string[];
  sans_ressource?: boolean;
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

  it('PRI-1-r2 : lignes dans l’ordre priorité, ordre de projet, WBS ; champs projet, activite, priorite', async () => {
    const m = await creerDonnees(ctx);
    const res = await lire<{ lignes: Ligne[] }>(ctx, m.admin, ADRESSE);
    expect(ids(res.lignes)).toEqual([m.fq.id, m.fq2.id, m.fp.id, m.fp3.id, m.fp1.id, m.fp2.id]);
    expect(res.lignes.map((l) => l.priorite)).toEqual([100, 300, 300, 300, 300, 700]);
    const fp = res.lignes[2]!;
    expect(fp.projet).toEqual({ id: m.p.id, code: 'PDR', nom: 'Projet P' });
    expect(fp.activite).toEqual({ id: m.fp.id, wbs: '1', nom: 'Feuille P', chemin: [] });
    expect(res.lignes[3]!.activite.wbs).toBe('4');
    expect(res.lignes[4]!.projet).toEqual({ id: m.p1.id, code: 'PDR1', nom: 'Sous-projet P1' });
    expect(Object.keys(fp).sort()).toEqual([
      'activite',
      'derniere_modification',
      'priorite',
      'projet',
      'ressources',
      'sans_ressource',
    ]);
    expect(Object.keys(fp.activite).sort()).toEqual(['chemin', 'id', 'nom', 'wbs']);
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
  // Lot priorites-rex (D-426) : jeu de PRI-1 complété. Alice (assignée à `fp`) et Bob portent des noms affichés fixes.
  async function nommer(m: MondePriorites): Promise<{ bob: Acteur }> {
    await ctx.pool.query('UPDATE utilisateur SET nom = $2 WHERE id = $1', [m.alice.id, 'Alice']);
    const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
    await ctx.pool.query('UPDATE utilisateur SET nom = $2 WHERE id = $1', [bob.id, 'Bob']);
    await affecter(ctx, m.p.id, bob.id);
    return { bob };
  }

  /** `pa` (WBS 5), `pa1` sous `pa` (5.1), `pa11` sous `pa1` (5.1.1) à 300, `pa1b` sous `pa` (5.2). */
  async function creerParentes(m: MondePriorites) {
    const pa = await creerActivite(ctx, m.admin, m.p.id, { nom: 'pa' });
    const pa1 = await creerActivite(ctx, m.admin, m.p.id, { nom: 'pa1', parent_id: pa.id });
    const pa11 = await creerActivite(ctx, m.admin, m.p.id, { nom: 'pa11', parent_id: pa1.id });
    const pa1b = await creerActivite(ctx, m.admin, m.p.id, { nom: 'pa1b', parent_id: pa.id });
    await patcher(ctx, m.admin, pa11.id, { priorite: 300 });
    return { pa, pa1, pa11, pa1b };
  }

  it('PRI-11 : chemin des ancêtres de la racine au parent ; [] au premier niveau', async () => {
    const m = await creerDonnees(ctx);
    const { pa, pa1, pa11 } = await creerParentes(m);
    const { lignes } = await lire<{ lignes: Ligne[] }>(ctx, m.admin, ADRESSE);
    expect(lignes.find((l) => l.activite.id === pa11.id)!.activite.chemin).toEqual([
      { id: pa.id, wbs: '5', nom: 'pa' },
      { id: pa1.id, wbs: '5.1', nom: 'pa1' },
    ]);
    expect(lignes.find((l) => l.activite.id === m.fp.id)!.activite.chemin).toEqual([]);
  });

  it('PRI-12-r1 : une parente à 300 est listée ; ressources = [] (assignation propre seule, D-320)', async () => {
    const m = await creerDonnees(ctx);
    const { bob } = await nommer(m);
    const { pa, pa11, pa1b } = await creerParentes(m);
    await patcher(ctx, m.admin, pa.id, { priorite: 300 });
    await creerAssignation(ctx, m.admin, pa11.id, m.alice.id);
    await creerAssignation(ctx, m.admin, pa1b.id, bob.id);
    const { lignes } = await lire<{ lignes: Ligne[] }>(ctx, m.admin, ADRESSE);
    const parente = lignes.find((l) => l.activite.id === pa.id);
    expect(parente).toBeDefined();
    expect(parente!.ressources).toEqual([]);
    expect(parente!.sans_ressource).toBe(true);
    expect(lignes.find((l) => l.activite.id === pa11.id)!.ressources).toEqual(['Alice']);
  });

  it('PRI-13 : activité assignée à Bob puis à Alice : [Alice, Bob]', async () => {
    const m = await creerDonnees(ctx);
    const { bob } = await nommer(m);
    const fb = await creerActivite(ctx, m.admin, m.p.id, { nom: 'fb', priorite: 300 });
    await creerAssignation(ctx, m.admin, fb.id, bob.id);
    await creerAssignation(ctx, m.admin, fb.id, m.alice.id);
    const { lignes } = await lire<{ lignes: Ligne[] }>(ctx, m.admin, ADRESSE);
    expect(lignes.find((l) => l.activite.id === fb.id)!.ressources).toEqual(['Alice', 'Bob']);
  });

  it('PRI-14 : sans assignation : ressources = []', async () => {
    const m = await creerDonnees(ctx);
    const fb = await creerActivite(ctx, m.admin, m.p.id, { nom: 'fb', priorite: 300 });
    const { lignes } = await lire<{ lignes: Ligne[] }>(ctx, m.admin, ADRESSE);
    expect(lignes.find((l) => l.activite.id === fb.id)!.ressources).toEqual([]);
  });

  it('PRI-15 : même nombre de requêtes SQL pour 2 et pour 20 lignes', async () => {
    const m = await creerMondeDroits(ctx);
    const compter = async (): Promise<number> => {
      let n = 0;
      const espion = {
        query: (...a: Parameters<typeof ctx.pool.query>) => {
          n += 1;
          return (ctx.pool.query as (...x: unknown[]) => unknown)(...a);
        },
      } as unknown as Pick<typeof ctx.pool, 'query'>;
      const { lignes } = await lirePriorites(espion, { id: m.admin.id, role: 'administrateur' });
      expect(lignes.length).toBeGreaterThan(0);
      return n;
    };
    const ajouter = async (nombre: number, debut: number) => {
      for (let i = 0; i < nombre; i += 1) {
        const parent = await creerActivite(ctx, m.admin, m.p.id, { nom: `lot ${debut + i}` });
        const f = await creerActivite(ctx, m.admin, m.p.id, {
          nom: `f ${debut + i}`,
          parent_id: parent.id,
          priorite: 300,
        });
        await creerAssignation(ctx, m.admin, f.id, m.alice.id);
      }
    };
    await ajouter(2, 0);
    const avec2 = await compter();
    await ajouter(18, 2);
    const avec20 = await compter();
    expect(avec20).toBe(avec2);
  });
});

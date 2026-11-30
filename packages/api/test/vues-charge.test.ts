import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { creerActivite } from './lot1-t2-helpers.js';
import {
  activite,
  admin,
  appel,
  DISPONIBLE_2027,
  equipe,
  jeuExemple,
  LEADER,
  MOIS_2027,
  planifier,
  projet,
  sansEffet,
  utilisateur,
} from './vues-charge-helpers.js';
import type { Acteur } from './lot1-helpers.js';

/*
 * Lot plan-de-charge-detail (D-317), brique 1 : `GET /api/charge` (SPEC §7 « Vues de charge », point 2).
 * Valeurs attendues recopiées de la SPEC : exemple de D-160 point 3 (disponible 21, 20, 23… ; P1 1,5 et 0,5 ;
 * P2 19,5), cas PCA-1 et PCA-2 (§4 point 24).
 */

interface Fines {
  mois: string[];
  ressources: { ressource_id: number; nom: string; actif: boolean; equipe_id: number | null }[];
  projets: { projet_id: number; code: string; nom: string }[];
  activites: { element_id: number; projet_id: number; wbs: string; nom: string }[];
  disponibles: { ressource_id: number; mois: string; disponible: number }[];
  lignes: {
    ressource_id: number;
    projet_id: number;
    element_id: number;
    mois: string;
    planifie: number;
    reel: number;
  }[];
}

async function lire(ctx: TestCtx, qui: Acteur, requete = '?debut=2027-01'): Promise<Fines> {
  const r = await appel(ctx, qui).get(`/api/charge${requete}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Fines;
}

const parElement = (l: Fines['lignes']) =>
  [...l].sort((x, y) => x.element_id - y.element_id || (x.mois < y.mois ? -1 : 1));

const disponiblesDe = (f: Fines, id: number) =>
  f.disponibles.filter((d) => d.ressource_id === id).map((d) => d.disponible);

describe('Vues de charge : données fines (D-317, brique 1)', () => {
  const ctx = useTestApp();

  it('VCF-1 : jeu de l’exemple : clés exactes, projets, activités (WBS), disponibles, lignes ; aucun montant', async () => {
    const j = await jeuExemple(ctx);
    const f = await lire(ctx, j.admin);

    expect(Object.keys(f).sort()).toEqual(
      ['activites', 'disponibles', 'lignes', 'mois', 'projets', 'ressources'].sort(),
    );
    expect(f.mois).toEqual(MOIS_2027);
    expect(f.ressources).toEqual([
      { ressource_id: j.alice.id, nom: 'Alice', actif: true, equipe_id: j.dev },
    ]);
    expect(f.projets).toEqual([
      { projet_id: j.p1.id, code: 'P1', nom: 'Projet un' },
      { projet_id: j.p2.id, code: 'P2', nom: 'Projet deux' },
    ]);
    expect(f.activites).toEqual([
      { element_id: j.analyse.element_id, projet_id: j.p1.id, wbs: '1', nom: 'Analyse' },
      { element_id: j.recette.element_id, projet_id: j.p1.id, wbs: '2', nom: 'Recette' },
      { element_id: j.dvt.element_id, projet_id: j.p2.id, wbs: '1', nom: 'Développement' },
    ]);
    expect(f.disponibles).toEqual(
      MOIS_2027.map((mois, i) => ({
        ressource_id: j.alice.id,
        mois,
        disponible: DISPONIBLE_2027[i],
      })),
    );
    expect(parElement(f.lignes)).toEqual(
      parElement([
        {
          ressource_id: j.alice.id,
          projet_id: j.p1.id,
          element_id: j.analyse.element_id,
          mois: '2027-01',
          planifie: 1.5,
          reel: 0,
        },
        {
          ressource_id: j.alice.id,
          projet_id: j.p1.id,
          element_id: j.recette.element_id,
          mois: '2027-01',
          planifie: 0,
          reel: 0.5,
        },
        {
          ressource_id: j.alice.id,
          projet_id: j.p2.id,
          element_id: j.dvt.element_id,
          mois: '2027-01',
          planifie: 19.5,
          reel: 0,
        },
      ]),
    );
    // Clés exactes de chaque élément : ni coût, ni taux, ni vendu, ni marge.
    const cles = (l: object[]) => [...new Set(l.map((x) => Object.keys(x).sort().join(',')))];
    expect(cles(f.ressources)).toEqual(['actif,equipe_id,nom,ressource_id']);
    expect(cles(f.projets)).toEqual(['code,nom,projet_id']);
    expect(cles(f.activites)).toEqual(['element_id,nom,projet_id,wbs']);
    expect(cles(f.disponibles)).toEqual(['disponible,mois,ressource_id']);
    expect(cles(f.lignes)).toEqual(['element_id,mois,planifie,projet_id,reel,ressource_id']);
  });

  it('VCF-2 : filtre d’équipe : équipe, « aucune », équipe inconnue (listes vides, mois rempli)', async () => {
    const j = await jeuExemple(ctx);
    const bob = await utilisateur(ctx, 'Bob');
    const p3 = await projet(ctx, j.admin, 'P3', 'Projet trois');
    const b = await activite(ctx, j.admin, p3.id, bob, 'Tâche de Bob');
    await planifier(ctx, b.assignation, '2027-02-03', 2);

    const dev = await lire(ctx, j.admin, `?debut=2027-01&equipe=${j.dev}`);
    expect(dev.ressources.map((r) => r.nom)).toEqual(['Alice']);
    expect(dev.projets.map((p) => p.code)).toEqual(['P1', 'P2']);
    expect(new Set(dev.lignes.map((l) => l.ressource_id))).toEqual(new Set([j.alice.id]));
    expect(new Set(dev.disponibles.map((d) => d.ressource_id))).toEqual(new Set([j.alice.id]));

    const aucune = await lire(ctx, j.admin, '?debut=2027-01&equipe=aucune');
    expect(aucune.ressources.map((r) => r.nom)).toEqual(['Bob']);
    expect(aucune.projets.map((p) => p.code)).toEqual(['P3']);
    expect(aucune.activites.map((a) => a.nom)).toEqual(['Tâche de Bob']);
    expect(aucune.lignes).toEqual([
      {
        ressource_id: bob.id,
        projet_id: p3.id,
        element_id: b.element_id,
        mois: '2027-02',
        planifie: 2,
        reel: 0,
      },
    ]);

    const autre = await equipe(ctx, 'Vide');
    for (const filtre of [String(autre), '999999999']) {
      const inconnue = await lire(ctx, j.admin, `?debut=2027-01&equipe=${filtre}`);
      expect(inconnue).toEqual({
        mois: MOIS_2027,
        ressources: [],
        projets: [],
        activites: [],
        disponibles: [],
        lignes: [],
      });
    }
  });

  it('VCF-3 : inactive à charge listée, inactive et non-ressource sans charge absentes ; tri par nom sans casse', async () => {
    const a = await admin(ctx);
    const carl = await utilisateur(ctx, 'carl', 'ressource', { actif: false });
    await utilisateur(ctx, 'Dan', 'ressource', { actif: false });
    await utilisateur(ctx, 'Eve', 'chef_de_projet');
    await utilisateur(ctx, 'Zoé');
    await utilisateur(ctx, 'Bob');
    const p = await projet(ctx, a, 'P1', 'Projet un');
    await ctx.pool.query('UPDATE utilisateur SET actif = true WHERE id = $1', [carl.id]);
    const c = await activite(ctx, a, p.id, carl, 'Tâche de Carl');
    await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [carl.id]);
    await planifier(ctx, c.assignation, '2027-03-10', 3);

    const f = await lire(ctx, a);
    expect(f.ressources.map((r) => [r.nom, r.actif])).toEqual([
      ['Bob', true],
      ['carl', false],
      ['Zoé', true],
    ]);
    expect(f.lignes.map((l) => [l.ressource_id, l.mois, l.planifie])).toEqual([
      [carl.id, '2027-03', 3],
    ]);
    expect(new Set(f.disponibles.map((d) => d.ressource_id)).size).toBe(3);
  });

  it('VCF-4 : absences déduites du disponible (PCA-1, PCA-2)', async () => {
    const j = await jeuExemple(ctx);
    const poser = async (debut: string, fin: string, portion = 'journee') => {
      const r = await appel(ctx, j.alice).post('/api/absences', {
        ressource_id: j.alice.id,
        debut,
        fin,
        portion,
        motif: 'conge',
      });
      expect(r.statusCode, r.body).toBe(201);
    };
    await poser('2027-01-04', '2027-01-08');
    let d = disponiblesDe(await lire(ctx, j.admin), j.alice.id);
    expect(d.slice(0, 2), 'PCA-1').toEqual([16, 20]);
    await ctx.pool.query('DELETE FROM absence');
    await poser('2027-01-05', '2027-01-05', 'matin');
    d = disponiblesDe(await lire(ctx, j.admin), j.alice.id);
    expect(d[0], 'PCA-2').toBe(20.5);
  });

  it('VCF-5 : projet clos et activité close compris ; modèle exclu ; activité d’un sous-projet rattachée au sous-projet', async () => {
    const j = await jeuExemple(ctx);
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [j.p2.id]);
    await ctx.pool.query('UPDATE activite SET close = true WHERE id = $1', [j.analyse.element_id]);
    const sous = await projet(ctx, j.admin, 'P1.1', 'Sous-projet un', { parent_id: j.p1.id });
    const s = await activite(ctx, j.admin, sous.id, j.alice, 'Tâche du sous-projet');
    await planifier(ctx, s.assignation, '2027-01-04', 1);
    const mod = await appel(ctx, j.admin).post('/api/modeles', {
      code: 'MOD-1',
      nom: 'Modèle un',
      date_debut: '2027-01-04',
    });
    expect(mod.statusCode, mod.body).toBe(201);
    const modeleId = (mod.json() as { id: number }).id;
    const am = await creerActivite(ctx, j.admin, modeleId, { nom: 'Activité du modèle' });
    await ctx.pool.query(
      'INSERT INTO affectation_projet (projet_id, ressource_id, taux) VALUES ($1, $2, 100)',
      [modeleId, j.alice.id],
    );
    const { rows } = await ctx.pool.query<{ id: number }>(
      `INSERT INTO assignation (projet_id, activite_id, ressource_id, charge_assignee, reste_a_faire)
       VALUES ($1, $2, $3, 1, 1) RETURNING id`,
      [modeleId, am.id, j.alice.id],
    );
    await planifier(ctx, rows[0]!.id, '2027-01-07', 2);

    const f = await lire(ctx, j.admin);
    expect(f.projets.map((p) => p.code)).toEqual(['P1', 'P1.1', 'P2']);
    expect(f.activites.map((a) => [a.nom, a.projet_id])).toEqual([
      ['Analyse', j.p1.id],
      ['Recette', j.p1.id],
      ['Tâche du sous-projet', sous.id],
      ['Développement', j.p2.id],
    ]);
    expect(f.lignes.some((l) => l.projet_id === modeleId)).toBe(false);
    expect(f.lignes.filter((l) => l.projet_id === sous.id)).toEqual([
      {
        ressource_id: j.alice.id,
        projet_id: sous.id,
        element_id: s.element_id,
        mois: '2027-01',
        planifie: 1,
        reel: 0,
      },
    ]);
    expect(f.lignes.filter((l) => l.element_id === j.analyse.element_id)).toHaveLength(1);
  });

  it('VCF-6 : chef de projet hors de sa portée et leader métier lisent la réponse de l’administrateur', async () => {
    const j = await jeuExemple(ctx);
    const chef = await utilisateur(ctx, 'Chef', 'chef_de_projet');
    const leader = await utilisateur(ctx, 'Leader', LEADER, { ressource: false });
    const attendu = await lire(ctx, j.admin);
    expect(await lire(ctx, chef)).toEqual(attendu);
    expect(await lire(ctx, leader)).toEqual(attendu);
  });

  it('VCF-7 : 401, 403 rôle ressource (avant 400), 400 ; base inchangée', async () => {
    const j = await jeuExemple(ctx);
    await sansEffet(ctx, 401, () => appel(ctx).get('/api/charge?debut=2027-01'), '401');
    for (const q of ['?debut=2027-01', '?debut=x', '']) {
      const r = await sansEffet(ctx, 403, () => appel(ctx, j.alice).get(`/api/charge${q}`), q);
      expect(r.json()).toEqual({ erreur: 'Interdit' });
    }
    for (const q of [
      '',
      '?debut=2027-1',
      '?debut=2027-13',
      '?debut=1999-12',
      '?debut=2100-01',
      '?debut=2027-01&equipe=x',
      '?debut=2027-01&equipe=-1',
    ]) {
      const r = await sansEffet(ctx, 400, () => appel(ctx, j.admin).get(`/api/charge${q}`), q);
      expect(r.json()).toEqual({ erreur: 'Données invalides' });
    }
  });

  it('VCF-8 : lecture 200 sans écriture, base inchangée', async () => {
    const j = await jeuExemple(ctx);
    await sansEffet(ctx, 200, () => appel(ctx, j.admin).get('/api/charge?debut=2027-01'));
  });
});

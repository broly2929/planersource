// Lot rex-imputations (D-342) : PLS-1, PLS-2, CHF-1, ABR-1 à ABR-5.
// Valeurs attendues recopiées de SPEC §7, section « Imputations : planifié, absences de la
// ressource, chemin des parents (rex-imputations, D-342) », points 1, 3, 5 et 6.
import { describe, expect, it } from 'vitest';
import { useTestApp } from './helpers.js';
import { LEADER } from './droits-helpers.js';
import {
  affecter,
  appel,
  creerActeur,
  creerCalendrier,
  creerProjet,
  type Acteur,
} from './lot1-helpers.js';
import { creerActivite } from './lot1-t2-helpers.js';
import { creerMonde, tache } from './lot2a-helpers.js';
import { lireFeuille } from './lot4a-helpers.js';

const JOUR = '2027-01-13';

describe('rex-imputations, Planifié (semaine) et chemin des parents (API)', () => {
  const ctx = useTestApp(() => JOUR);

  async function poserPlanifie(assignation: number, lignes: [string, number][]) {
    for (const [jour, charge] of lignes) {
      await ctx.pool.query(
        'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, $3)',
        [assignation, jour, charge],
      );
    }
  }

  it('PLS-1 : planifie_semaine = somme du travail planifié des 7 jours de la semaine', async () => {
    const m = await creerMonde(ctx);
    const s1 = await tache(ctx, m.chef, m.projet.id, m.alice.id, 5, { nom: 'S1' });
    const s2 = await tache(ctx, m.chef, m.projet.id, m.alice.id, 3, { nom: 'S2' });
    await poserPlanifie(s1.assignation.id as number, [
      ['2027-01-03', 4],
      ['2027-01-04', 1],
      ['2027-01-05', 0.5],
      ['2027-01-10', 0.75],
      ['2027-01-11', 2],
      ['2027-01-12', 1.25],
    ]);
    const parNom = async (semaine: string) => {
      const f = await lireFeuille(ctx, m.alice, semaine);
      return Object.fromEntries(
        f.lignes.map((l) => [
          l.activite_nom,
          (l as unknown as { planifie_semaine: number }).planifie_semaine,
        ]),
      );
    };
    expect(await parNom('2027-01-04')).toEqual({ S1: 2.25, S2: 0 });
    expect((await parNom('2027-01-11')).S1).toBe(3.25);
    expect((await parNom('2027-01-18')).S1).toBe(0);
    expect((await parNom('2026-12-28')).S1).toBe(4);
    expect(s2.assignation.id).toBeGreaterThan(0);
  });

  it('PLS-2 : aucun calcul (table vide) : planifie_semaine 0 sur toutes les lignes', async () => {
    const m = await creerMonde(ctx);
    await tache(ctx, m.chef, m.projet.id, m.alice.id, 5, { nom: 'S1' });
    await tache(ctx, m.chef, m.projet.id, m.alice.id, 3, { nom: 'S2' });
    for (const semaine of ['2026-12-28', '2027-01-04', '2027-01-11']) {
      const f = await lireFeuille(ctx, m.alice, semaine);
      expect(f.lignes.length).toBe(2);
      for (const l of f.lignes) {
        expect((l as unknown as { planifie_semaine: number }).planifie_semaine, semaine).toBe(0);
      }
    }
  });

  it('CHF-1 : parents (racine vers le parent direct) et projet_nom', async () => {
    const m = await creerMonde(ctx);
    const alpha = await creerProjet(ctx, m.admin, {
      code: 'CH1',
      nom: 'Alpha',
      chef_id: m.chef.id,
    });
    await affecter(ctx, alpha.id, m.alice.id);
    const phase = await creerActivite(ctx, m.admin, alpha.id, { nom: 'Phase' });
    await tache(ctx, m.admin, alpha.id, m.alice.id, 1, { nom: 'Étude', parent_id: phase.id });
    await tache(ctx, m.admin, alpha.id, m.alice.id, 1, { nom: 'Maquette', parent_id: phase.id });
    const lot = await creerActivite(ctx, m.admin, alpha.id, { nom: 'Lot' });
    const sousLot = await creerActivite(ctx, m.admin, alpha.id, {
      nom: 'Sous-lot',
      parent_id: lot.id,
    });
    await tache(ctx, m.admin, alpha.id, m.alice.id, 1, { nom: 'Test', parent_id: sousLot.id });
    const beta = await creerProjet(ctx, m.admin, {
      code: 'CH2',
      nom: 'Beta',
      chef_id: m.chef.id,
      parent_id: alpha.id,
    });
    await affecter(ctx, beta.id, m.alice.id);
    await tache(ctx, m.admin, beta.id, m.alice.id, 1, { nom: 'Réalisation' });
    const f = await lireFeuille(ctx, m.alice, '2027-01-04');
    type L = { activite_nom: string; projet_code: string; projet_nom: string; parents: unknown };
    const lignes = f.lignes as unknown as L[];
    const de = (nom: string) => lignes.find((l) => l.activite_nom === nom)!;
    expect(de('Étude').parents).toEqual([{ id: phase.id, wbs: '1', nom: 'Phase' }]);
    expect(de('Test').parents).toEqual([
      { id: lot.id, wbs: '2', nom: 'Lot' },
      { id: sousLot.id, wbs: '2.1', nom: 'Sous-lot' },
    ]);
    expect(de('Réalisation').parents).toEqual([]);
    expect(de('Étude').projet_nom).toBe('Alpha');
    expect(de('Réalisation').projet_nom).toBe('Beta');
  });
});

describe('rex-imputations, grille des absences pour le rôle ressource (API)', () => {
  const ctx = useTestApp(() => JOUR);
  const CLES = ['equipe_id', 'id', 'jours_non_ouvres', 'nom', 'peut_ecrire'];

  async function monde() {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
    const claire = await creerActeur(ctx, 'claire@example.test', 'ressource', false);
    const equipe = (
      await ctx.pool.query<{ id: number }>(`INSERT INTO equipe (nom) VALUES ('Dev') RETURNING id`)
    ).rows[0]!.id;
    const cal = await creerCalendrier(ctx, admin, { jours_travailles: [1, 2, 3, 4, 5] });
    for (const jour of ['2027-01-01', '2027-01-06']) {
      const r = await appel(ctx, admin).post(`/api/calendriers/${cal.id}/feries`, {
        jour,
        libelle: 'Férié',
      });
      expect(r.statusCode, r.body).toBe(201);
    }
    for (const [u, nom] of [
      [alice, 'Alice'],
      [bob, 'Bob'],
      [claire, 'Claire'],
    ] as [Acteur, string][]) {
      await ctx.pool.query('UPDATE utilisateur SET nom = $2 WHERE id = $1', [u.id, nom]);
    }
    await ctx.pool.query(
      'UPDATE utilisateur SET calendrier_id = $2, equipe_id = $3 WHERE id IN ($1, $4)',
      [alice.id, cal.id, equipe, bob.id],
    );
    await ctx.pool.query('UPDATE utilisateur SET calendrier_id = $2 WHERE id = $1', [
      bob.id,
      cal.id,
    ]);
    const p = await creerProjet(ctx, chef);
    await affecter(ctx, p.id, alice.id);
    return { admin, chef, leader, alice, bob, claire, equipe };
  }

  const NON_OUVRES = [
    '2027-01-01',
    '2027-01-02',
    '2027-01-03',
    '2027-01-06',
    '2027-01-09',
    '2027-01-10',
    '2027-01-16',
    '2027-01-17',
    '2027-01-23',
    '2027-01-24',
    '2027-01-30',
    '2027-01-31',
  ];

  it('ABR-1 : rôle ressource : une seule ligne, la sienne, clés exactes, peut_ecrire vrai', async () => {
    const m = await monde();
    const r = await appel(ctx, m.alice).get('/api/absences/grille?mois=2027-01');
    expect(r.statusCode, r.body).toBe(200);
    const lignes = r.json() as {
      id: number;
      nom: string;
      peut_ecrire: boolean;
      jours_non_ouvres: string[];
    }[];
    expect(lignes.length).toBe(1);
    expect(Object.keys(lignes[0]!).sort()).toEqual(CLES);
    expect(lignes[0]).toMatchObject({ id: m.alice.id, nom: 'Alice', peut_ecrire: true });
    expect(lignes[0]!.jours_non_ouvres).toEqual(NON_OUVRES);
  });

  it('ABR-2 : ressource_id d’une autre, equipe_id, mois absent : 400 ; sans cookie : 401 ; base inchangée', async () => {
    const m = await monde();
    await ctx.pool.query(
      `INSERT INTO absence (ressource_id, debut, fin, portion, motif)
       VALUES ($1, '2027-01-04', '2027-01-04', 'journee', 'conge')`,
      [m.bob.id],
    );
    const compte = async () =>
      (
        await ctx.pool.query<{ a: string; h: string }>(
          `SELECT (SELECT count(*) FROM absence) AS a, (SELECT count(*) FROM historique) AS h`,
        )
      ).rows[0]!;
    const avant = await compte();
    for (const q of [
      `?mois=2027-01&ressource_id=${m.bob.id}`,
      `?mois=2027-01&equipe_id=${m.equipe}`,
      '',
      '?mois=2027-13',
    ]) {
      const r = await appel(ctx, m.alice).get(`/api/absences/grille${q}`);
      expect(r.statusCode, q).toBe(400);
    }
    expect((await appel(ctx).get('/api/absences/grille?mois=2027-01')).statusCode).toBe(401);
    expect(await compte()).toEqual(avant);
  });

  it('ABR-3 : rôle ressource sans est_ressource : 200, tableau vide', async () => {
    const m = await monde();
    const r = await appel(ctx, m.claire).get('/api/absences/grille?mois=2027-01');
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual([]);
  });

  it('ABR-4 : une ressource qui crée une absence pour une autre : 403, table absence inchangée', async () => {
    const m = await monde();
    const r = await appel(ctx, m.alice).post('/api/absences', {
      ressource_id: m.bob.id,
      debut: '2027-01-12',
      fin: '2027-01-12',
      portion: 'journee',
      motif: 'conge',
    });
    expect(r.statusCode, r.body).toBe(403);
    const n = await ctx.pool.query('SELECT count(*)::int AS n FROM absence');
    expect(n.rows[0].n).toBe(0);
    const h = await ctx.pool.query(
      `SELECT count(*)::int AS n FROM historique WHERE entite = 'absence'`,
    );
    expect(h.rows[0].n).toBe(0);
  });

  it('ABR-5 : administrateur, chef, leader : grille inchangée (Alice et Bob)', async () => {
    const m = await monde();
    for (const par of [m.admin, m.chef, m.leader]) {
      const r = await appel(ctx, par).get('/api/absences/grille?mois=2027-01');
      expect(r.statusCode, r.body).toBe(200);
      expect((r.json() as { nom: string }[]).map((l) => l.nom)).toEqual(['Alice', 'Bob']);
    }
  });
});

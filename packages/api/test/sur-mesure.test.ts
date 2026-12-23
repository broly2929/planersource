// Lot sur-mesure-1 (D-508) : `GET /api/pilotage/sur-mesure` et son export, SPM-1 à SPM-7 (docs/tests.md). Valeurs
// recopiées de SPEC §12.8 (cas SPM-A à SPM-G, point 11).
import { describe, expect, it } from 'vitest';
import {
  definitionValide,
  lireDefinition,
  parametresDefinition,
} from '../src/charge/sur-mesure.js';
import { useTestApp } from './helpers.js';
import { appel } from './lot1-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { equipe, imputer, nommer } from './pilotage-helpers.js';
import {
  activite,
  assigner,
  compact,
  corps,
  creerProjetSql,
  INTERDIT,
  INVALIDE,
  J,
  lire,
  mondeSurMesure,
  NON_AUTH,
} from './sur-mesure-helpers.js';

const BOM = '﻿';
const fichier = (lignes: string[]) => `${BOM}${lignes.join('\r\n')}\r\n`;
const A = 'lignes=projet,equipe,activite,sous-activite&valeur=impute';

/** Requêtes refusées (400), une par règle du point 7. */
const REFUSEES = [
  '',
  'valeur=impute',
  'lignes=projet',
  'lignes=&valeur=impute',
  'lignes=projet,projet&valeur=impute',
  'lignes=personne&valeur=impute',
  'lignes=projet,&valeur=impute',
  'lignes=projet&lignes=equipe&valeur=impute',
  'lignes=projet&valeur=cout',
  'lignes=projet&valeur=impute&colonnes=semaine',
  'lignes=projet&valeur=impute&debut=2027-13',
  'lignes=projet&valeur=impute&debut=1999-12',
  'lignes=projet&valeur=impute&fin=2100-01',
  'lignes=projet&valeur=impute&debut=2027-03&fin=2027-02',
  'lignes=projet&valeur=impute&periode=mois',
  'lignes=projet&valeur=impute&periode=exercice&debut=2027-01',
  'lignes=projet&valeur=impute&periode=exercice&fin=2027-01',
  'lignes=projet&valeur=impute&equipe=toutes',
  'lignes=projet&valeur=impute&equipe=0',
  'lignes=projet&valeur=impute&projet=abc',
  'lignes=projet&valeur=impute&projet=1&projet=2',
];

describe('Définition d’une vue sur mesure (§12.8 points 1 et 7)', () => {
  const enObjet = (q: string): Record<string, unknown> => {
    const o: Record<string, unknown> = {};
    const p = new URLSearchParams(q);
    for (const c of new Set(p.keys())) {
      const v = p.getAll(c);
      o[c] = v.length === 1 ? v[0] : v;
    }
    return o;
  };

  it('SPM-1 : définitions acceptées, refus un par un, aller-retour', () => {
    expect(lireDefinition(enObjet(A))).toEqual({
      lignes: ['projet', 'equipe', 'activite', 'sous-activite'],
      valeur: 'impute',
      colonnes: 'aucun',
    });
    const complete =
      'lignes=otp,activite&valeur=restant&colonnes=mois&debut=2027-01&fin=2027-12&equipe=aucune&projet=12';
    const d = lireDefinition(enObjet(complete))!;
    expect(d).toEqual({
      lignes: ['otp', 'activite'],
      valeur: 'restant',
      colonnes: 'mois',
      debut: '2027-01',
      fin: '2027-12',
      equipe: 'aucune',
      projet: 12,
    });
    expect(parametresDefinition(d)).toBe(complete);
    expect(definitionValide(d)).toEqual(d);
    const exercice = 'lignes=projet&valeur=impute&colonnes=exercice&periode=exercice&equipe=3';
    expect(parametresDefinition(lireDefinition(enObjet(exercice))!)).toBe(exercice);
    expect(lireDefinition(enObjet('lignes=projet&valeur=impute&fin=2027-02'))).toMatchObject({
      fin: '2027-02',
    });
    for (const q of REFUSEES) expect(lireDefinition(enObjet(q)), q).toBeNull();
    // Forme gardée par une vue : clé inconnue, type faux ou valeur absente refusés.
    for (const x of [null, [], 'projet', {}, { ...d, cout: true }, { ...d, projet: '12' }]) {
      expect(definitionValide(x)).toBeNull();
    }
  });
});

describe('Tableau sur mesure (§12.8)', () => {
  const ctx = useTestApp(() => J);

  it('SPM-2 : cas SPM-A à SPM-G', async () => {
    const m = await mondeSurMesure(ctx);
    const voir = async (q: string) => compact(corps(await lire(ctx, m.admin, q)));

    const brut = corps(await lire(ctx, m.admin, A));
    expect(brut.date_lecture).toBe(J);
    expect(brut.dimensions).toEqual(['projet', 'equipe', 'activite', 'sous-activite']);
    expect(brut.nb_lignes).toBe(4);
    const un = 'P1 · Projet un';
    const deux = 'P2 · Projet deux';
    expect(compact(brut), 'SPM-A').toEqual({
      colonnes: [],
      lignes: [
        [un, 'Dev', '1 Développement', '1.1 Noyau', 5],
        [un, 'Ops', '1 Développement', '1.1 Noyau', 1],
        [un, null, '2 Recette', null, 2.5],
        [deux, 'Dev', '1 Étude', null, 1],
      ],
      totaux: [9.5],
    });
    expect(await voir('lignes=equipe&valeur=impute&colonnes=projet'), 'SPM-B').toEqual({
      colonnes: [un, deux],
      lignes: [
        ['Dev', 5, 1, 6],
        ['Ops', 1, 0, 1],
        [null, 2.5, 0, 2.5],
      ],
      totaux: [8.5, 1, 9.5],
    });
    expect(await voir('lignes=projet,equipe&valeur=restant&colonnes=exercice'), 'SPM-C').toEqual({
      colonnes: ['2026', '2027'],
      lignes: [
        [un, 'Dev', 5, 2, 7],
        [un, 'Ops', 0, 5, 5],
        [un, null, 1.5, 0, 1.5],
        [deux, 'Dev', 0, 3, 3],
      ],
      totaux: [6.5, 10, 16.5],
    });
    expect(await voir('lignes=otp&valeur=impute&colonnes=mois'), 'SPM-D').toEqual({
      colonnes: ['2026-12', '2027-01', '2027-02'],
      lignes: [
        ['OTP-A', 0, 3, 5.5, 8.5],
        [null, 1, 0, 0, 1],
      ],
      totaux: [1, 3, 5.5, 9.5],
    });
    expect(await voir(`${A}&debut=2027-01&fin=2027-01`), 'SPM-E').toEqual({
      colonnes: [],
      lignes: [
        [un, 'Dev', '1 Développement', '1.1 Noyau', 2],
        [un, 'Ops', '1 Développement', '1.1 Noyau', 1],
      ],
      totaux: [3],
    });
    expect(await voir('lignes=activite&valeur=restant'), 'SPM-F').toEqual({
      colonnes: [],
      lignes: [
        ['P1 · 1 Développement', 12],
        ['P1 · 2 Recette', 1.5],
        ['P2 · 1 Étude', 3],
      ],
      totaux: [16.5],
    });
    const p3 = await creerProjetSql(ctx, 'P3', 'Projet trois', m.chef.id, { parent: m.p1 });
    const suite = await activite(ctx, p3, 'Suite', 1);
    await imputer(ctx, await assigner(ctx, p3, suite, m.alice.id), '2027-02-05', 4);
    expect(await voir(`lignes=equipe&valeur=impute&projet=${m.p1}`), 'SPM-G').toEqual({
      colonnes: [],
      lignes: [
        ['Dev', 9],
        ['Ops', 1],
        [null, 2.5],
      ],
      totaux: [12.5],
    });
    // Filtre d'équipe, exercice en cours (2026-2027) et découpage par activité.
    expect(await voir('lignes=projet&valeur=impute&equipe=aucune')).toMatchObject({
      lignes: [[un, 2.5]],
    });
    expect(await voir('lignes=projet&valeur=restant&periode=exercice')).toMatchObject({
      totaux: [6.5],
    });
    expect(await voir('lignes=equipe&valeur=restant&colonnes=activite')).toMatchObject({
      colonnes: ['P1 · 1 Développement', 'P1 · 2 Recette', 'P2 · 1 Étude'],
    });
    expect(await voir('lignes=sous-activite&valeur=restant&projet=' + m.p2)).toMatchObject({
      lignes: [['P2 · 1 Étude', 3]],
    });
  });

  it('SPM-3 : tri, réunion et séparation, mois sans trou', async () => {
    const m = await mondeSurMesure(ctx);
    const z = await creerProjetSql(ctx, 'z9', 'Zoé', m.chef.id, { otp: 'OTP-A' });
    const b = await creerProjetSql(ctx, 'Q1', 'Quoi', m.chef.id);
    for (let i = 1; i <= 10; i += 1) {
      const a = await activite(ctx, z, i === 2 ? 'Lot 1' : `Lot ${i}`, i);
      await imputer(ctx, await assigner(ctx, z, a, m.bob.id), '2026-10-05', 0.1);
    }
    await imputer(
      ctx,
      await assigner(ctx, b, await activite(ctx, b, 'Seule', 1), m.bob.id),
      '2027-01-05',
      0.2,
    );
    const voir = async (q: string) => compact(corps(await lire(ctx, m.admin, q)));
    expect((await voir('lignes=projet&valeur=impute')).lignes.map((l) => l[0])).toEqual([
      'P1 · Projet un',
      'P2 · Projet deux',
      'Q1 · Quoi',
      'z9 · Zoé',
    ]);
    const zoe = await voir(`lignes=activite&valeur=impute&projet=${z}`);
    expect(zoe.lignes.map((l) => l[0])).toEqual([
      'z9 · 1 Lot 1',
      'z9 · 2 Lot 1',
      ...[3, 4, 5, 6, 7, 8, 9, 10].map((i) => `z9 · ${i} Lot ${i}`),
    ]);
    // Somme exacte : dix fois 0,1.
    expect(zoe.totaux).toEqual([1]);
    expect((await voir('lignes=otp&valeur=impute')).lignes).toEqual([
      ['OTP-A', 9.5],
      [null, 1.2],
    ]);
    expect((await voir('lignes=projet&valeur=impute&colonnes=mois')).colonnes).toEqual([
      '2026-10',
      '2026-11',
      '2026-12',
      '2027-01',
      '2027-02',
    ]);
  });

  it('SPM-4 : droits, aucun nom de personne, base inchangée', async () => {
    const m = await mondeSurMesure(ctx);
    const avant = await empreinte(ctx);
    for (const chemin of ['', '/export']) {
      const url = (q: string) => `/api/pilotage/sur-mesure${chemin}?${q}`;
      const sans = await appel(ctx).get(url(A));
      expect(sans.statusCode).toBe(401);
      expect(sans.json()).toEqual(NON_AUTH);
      for (const q of [A, 'lignes=personne']) {
        const r = await appel(ctx, m.alice).get(url(q));
        expect(r.statusCode).toBe(403);
        expect(r.json()).toEqual(INTERDIT);
      }
      const reference = await appel(ctx, m.admin).get(url(A));
      expect(reference.statusCode, reference.body).toBe(200);
      for (const qui of [m.chef, m.autreChef, m.leader, m.controleur]) {
        const r = await appel(ctx, qui).get(url(A));
        expect(r.statusCode, r.body).toBe(200);
        expect(r.body).toBe(reference.body);
      }
      expect(reference.body).not.toMatch(/Alice|Bob|Carol/);
    }
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('SPM-5 : 400, filtres inconnus, modèle exclu', async () => {
    const m = await mondeSurMesure(ctx);
    for (const q of REFUSEES) {
      for (const chemin of ['', '/export']) {
        const r = await appel(ctx, m.admin).get(`/api/pilotage/sur-mesure${chemin}?${q}`);
        expect(r.statusCode, q).toBe(400);
        expect(r.json(), q).toEqual(INVALIDE);
      }
    }
    for (const f of [
      'projet=999999',
      'projet=99999999999',
      'equipe=999999',
      'equipe=99999999999',
    ]) {
      const r = corps(await lire(ctx, m.admin, `${A}&colonnes=mois&${f}`));
      expect(compact(r), f).toEqual({ colonnes: [], lignes: [], totaux: [0] });
      expect(r.nb_lignes).toBe(0);
    }
    const modele = await creerProjetSql(ctx, 'MOD', 'Modèle', m.chef.id, { modele: true });
    const a = await activite(ctx, modele, 'Patron', 1);
    await imputer(ctx, await assigner(ctx, modele, a, m.bob.id), '2027-02-02', 3);
    expect(corps(await lire(ctx, m.admin, 'lignes=projet&valeur=impute')).total).toBe(9.5);
  });

  it('SPM-6 : 60 colonnes au plus, 1 000 lignes au plus à l’écran ; SPM-7 : export complet', async () => {
    const m = await mondeSurMesure(ctx);
    const gros = await creerProjetSql(ctx, 'GROS', 'Gros projet', m.chef.id);
    await ctx.pool.query(
      `WITH e AS (INSERT INTO element (projet_id, type, rang, nom)
                  SELECT $1, 'activite', g, 'A' || g FROM generate_series(1, 1001) g RETURNING id),
            a AS (INSERT INTO activite (id) SELECT id FROM e RETURNING id)
       SELECT count(*) FROM a`,
      [gros],
    );
    await ctx.pool.query(
      'INSERT INTO affectation_projet (projet_id, ressource_id) VALUES ($1, $2)',
      [gros, m.bob.id],
    );
    await ctx.pool.query(
      `INSERT INTO assignation (activite_id, projet_id, ressource_id, charge_assignee, reste_a_faire)
       SELECT id, projet_id, $2, 1, 1 FROM element WHERE projet_id = $1`,
      [gros, m.bob.id],
    );
    await ctx.pool.query(
      `INSERT INTO imputation (assignation_id, jour, charge)
       SELECT id, '2027-02-03', 0.01 FROM assignation WHERE projet_id = $1`,
      [gros],
    );
    const q = `lignes=activite&valeur=impute&projet=${gros}`;
    const r = corps(await lire(ctx, m.admin, q));
    expect(r.lignes).toHaveLength(1000);
    expect(r.nb_lignes).toBe(1001);
    expect(r.total).toBe(10.01);
    const csv = await appel(ctx, m.admin).get(`/api/pilotage/sur-mesure/export?${q}`);
    expect(csv.body.trimEnd().split('\r\n')).toHaveLength(1003);

    for (const chemin of ['', '/export']) {
      const trop = await appel(ctx, m.admin).get(
        `/api/pilotage/sur-mesure${chemin}?lignes=projet&valeur=impute&colonnes=activite&projet=${gros}`,
      );
      expect(trop.statusCode).toBe(422);
      expect(trop.json()).toEqual({ erreur: 'Trop de colonnes', code: 'trop_de_colonnes' });
    }
    // Du 02/2027 au 01/2032 : 60 mois ; au 02/2032 : 61.
    const loin = await activite(ctx, m.p2, 'Loin', 2);
    const s = await assigner(ctx, m.p2, loin, m.carol.id);
    const planifier = (jour: string) =>
      ctx.pool.query(
        'INSERT INTO travail_planifie (assignation_id, jour, charge) VALUES ($1, $2, 1)',
        [s, jour],
      );
    await planifier('2032-01-05');
    const mois = 'lignes=projet&valeur=restant&colonnes=mois';
    expect(corps(await lire(ctx, m.admin, mois)).colonnes).toHaveLength(60);
    await planifier('2032-02-02');
    expect((await lire(ctx, m.admin, mois)).statusCode).toBe(422);
  });

  it('SPM-7 : export, contenu exact, nom du fichier, anglais, formule neutralisée', async () => {
    const m = await mondeSurMesure(ctx);
    const exporter = (q: string) => appel(ctx, m.admin).get(`/api/pilotage/sur-mesure/export?${q}`);
    const a = await exporter(A);
    expect(a.statusCode, a.body).toBe(200);
    expect(a.headers['content-type']).toBe('text/csv; charset=utf-8');
    expect(a.headers['content-disposition']).toBe(
      'attachment; filename="pilotage-sur-mesure-2027-02-15.csv"',
    );
    expect(a.body).toBe(
      fichier([
        'Projet;Équipe;Activité;Sous-activité;Charge imputée à date (j)',
        'P1 · Projet un;Dev;1 Développement;1.1 Noyau;5',
        'P1 · Projet un;Ops;1 Développement;1.1 Noyau;1',
        'P1 · Projet un;Sans équipe;2 Recette;;2,5',
        'P2 · Projet deux;Dev;1 Étude;;1',
        'Total;;;;9,5',
      ]),
    );
    expect((await exporter('lignes=projet,equipe&valeur=restant&colonnes=exercice')).body).toBe(
      fichier([
        'Projet;Équipe;Exercice 2026-2027;Exercice 2027-2028;Total',
        'P1 · Projet un;Dev;5;2;7',
        'P1 · Projet un;Ops;0;5;5',
        'P1 · Projet un;Sans équipe;1,5;0;1,5',
        'P2 · Projet deux;Dev;0;3;3',
        'Total;;6,5;10;16,5',
      ]),
    );
    expect((await exporter('lignes=otp&valeur=impute&colonnes=mois')).body.split('\r\n')[0]).toBe(
      `${BOM}Code d'imputation;2026/12;2027/01;2027/02;Total`,
    );
    await ctx.pool.query(`UPDATE equipe SET nom = '=1+1' WHERE id = $1`, [m.dev]);
    expect((await exporter('lignes=equipe&valeur=impute')).body).toContain(`'=1+1;6`);
    await ctx.pool.query(`UPDATE utilisateur SET langue = 'en' WHERE id = $1`, [m.admin.id]);
    expect((await exporter(A)).body.split('\r\n')[0]).toBe(
      `${BOM}Project;Team;Activity;Sub-activity;Work logged to date (d)`,
    );
  });

  it('SPM-11 : équipes distinctes et sous-activités de même nom séparées', async () => {
    const m = await mondeSurMesure(ctx);
    // Noms d'équipe uniques sans la casse : deux équipes distinctes restent deux lignes.
    const dev2 = await equipe(ctx, 'Dev 2');
    await ctx.pool.query('UPDATE utilisateur SET equipe_id = $2 WHERE id = $1', [m.carol.id, dev2]);
    await nommer(ctx, m.carol, 'Carol');
    const r = compact(corps(await lire(ctx, m.admin, 'lignes=equipe&valeur=impute')));
    expect(r.lignes).toEqual([
      ['Dev', 6],
      ['Dev 2', 2.5],
      ['Ops', 1],
    ]);
    // Une deuxième « Noyau », dans une autre activité : deux sous-activités, deux lignes.
    const annexe = await activite(ctx, m.p1, 'Annexe', 3);
    const noyau = await activite(ctx, m.p1, 'Noyau', 1, annexe);
    await imputer(ctx, await assigner(ctx, m.p1, noyau, m.bob.id), '2027-02-01', 7);
    const s = compact(
      corps(await lire(ctx, m.admin, `lignes=sous-activite&valeur=impute&projet=${m.p1}`)),
    );
    expect(s.lignes).toEqual([
      ['P1 · 1.1 Noyau', 6],
      ['P1 · 2 Recette', 2.5],
      ['P1 · 3.1 Noyau', 7],
    ]);
  });
});

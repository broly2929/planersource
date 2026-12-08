// Lot demo-taux (D-408) : taux journaliers et charge vendue du jeu de démonstration (DTX-1 à DTX-5).
import { describe, expect, it } from 'vitest';
import { creerAdminDeDeveloppement } from '../src/auth/dev-admin.js';
import { motDePasseDemo, remplirDemo } from '../src/demo/remplir.js';
import { useTestApp } from './helpers.js';
import { empreinte } from './lot2a-helpers.js';

const LUNDI = '2027-01-04';

describe('jeu de démonstration, taux et charge vendue (D-408)', () => {
  const ctx = useTestApp(() => '2027-01-20');

  async function demarrer(): Promise<void> {
    await creerAdminDeDeveloppement(
      ctx.pool,
      { nodeEnv: 'development' },
      { warn: () => undefined },
    );
    await remplirDemo(ctx.app, { lundi: LUNDI });
  }
  async function cookie(login: string): Promise<string> {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifiant: login, mot_de_passe: motDePasseDemo(login) },
    });
    expect(res.statusCode, `connexion ${login}`).toBe(200);
    const c = res.cookies.find((x) => x.name === 'session')!;
    return `${c.name}=${c.value}`;
  }
  async function lire<T>(login: string, url: string): Promise<T> {
    const res = await ctx.app.inject({
      method: 'GET',
      url,
      headers: { cookie: await cookie(login) },
    });
    expect(res.statusCode, res.body).toBe(200);
    return res.json() as T;
  }
  async function idProjet(code: string): Promise<number> {
    const { rows } = await ctx.pool.query<{ id: number }>('SELECT id FROM projet WHERE code = $1', [
      code,
    ]);
    return rows[0]!.id;
  }
  type Gantt = { elements: Record<string, unknown>[]; projet: { totaux?: Record<string, number> } };
  const gantt = async (login: string, code: string) =>
    lire<Gantt>(login, `/api/projets/${await idProjet(code)}/gantt`);

  it('DTX-1 : un taux ouvert par ressource, entre 550 et 750 €, tous différents, antérieur à toute charge', async () => {
    await demarrer();
    const { rows } = await ctx.pool.query<{ login: string; montant: number; fin: string | null }>(
      `SELECT u.login, t.montant::float AS montant, t.fin::text AS fin
         FROM taux_journalier t JOIN utilisateur u ON u.id = t.utilisateur_id ORDER BY u.login`,
    );
    expect(rows.map((t) => t.login)).toEqual(['alice', 'bob', 'chefb']);
    expect(rows.every((t) => t.fin === null)).toBe(true);
    const montants = rows.map((t) => t.montant);
    expect(montants.every((m) => m >= 550 && m <= 750)).toBe(true);
    expect(new Set(montants).size).toBe(montants.length);
    const { rows: avant } = await ctx.pool.query(
      `SELECT 1 FROM taux_journalier t WHERE
         EXISTS (SELECT 1 FROM imputation i WHERE i.jour < t.debut)
         OR EXISTS (SELECT 1 FROM activite a WHERE a.debut_planifie < t.debut)`,
    );
    expect(avant).toEqual([]);
  });

  it('DTX-2 : chaque projet ordinaire a une charge vendue ; Cadrage 4 et Conception 2 inchangées ; le modèle aucune', async () => {
    await demarrer();
    const { rows } = await ctx.pool.query<{ code: string; nb: string }>(
      `SELECT p.code, count(a.charge_vendue)::text AS nb
         FROM projet p LEFT JOIN element e ON e.projet_id = p.id LEFT JOIN activite a ON a.id = e.id
        GROUP BY p.code ORDER BY p.code`,
    );
    const nb = Object.fromEntries(rows.map((r) => [r.code, Number(r.nb)]));
    for (const code of ['DEMO-R', 'DEMO-S', 'DEMO-Q', 'DEMO-C'])
      expect(nb[code], code).toBeGreaterThan(0);
    expect(nb['DEMO-M']).toBe(0);
    const { rows: r } = await ctx.pool.query<{ nom: string; vendu: number }>(
      `SELECT e.nom, a.charge_vendue::float AS vendu FROM activite a JOIN element e ON e.id = a.id
         JOIN projet p ON p.id = e.projet_id WHERE p.code = 'DEMO-R' AND a.charge_vendue IS NOT NULL ORDER BY e.nom`,
    );
    expect(r.map((x) => [x.nom, x.vendu])).toEqual([
      ['Cadrage', 4],
      ['Conception', 2],
    ]);
  });

  it('DTX-3 : vendu et marge de chaque projet (administrateur), une marge positive et une négative', async () => {
    await demarrer();
    const attendu: Record<string, [number, number]> = {
      'DEMO-R': [6, 0],
      'DEMO-S': [7, 2],
      'DEMO-Q': [1, -1],
      'DEMO-C': [1, 1],
    };
    const marges: number[] = [];
    for (const [code, [vendu, marge]] of Object.entries(attendu)) {
      const g = await gantt('admin', code);
      expect([g.projet.totaux?.charge_vendue, g.projet.totaux?.marge], code).toEqual([
        vendu,
        marge,
      ]);
      marges.push(marge);
    }
    expect(marges.some((m) => m > 0)).toBe(true);
    expect(marges.some((m) => m < 0)).toBe(true);
  });

  it('DTX-4 : coûts non nuls pour R, S et Q en administrateur, aucun travail sans coût', async () => {
    await demarrer();
    const c = await lire<{
      lignes: {
        projet_id: number;
        realise: number;
        reste: number;
        cout: number;
        taux_manquant: boolean;
      }[];
    }>('admin', '/api/charge/couts?debut=2027-01');
    for (const code of ['DEMO-R', 'DEMO-S', 'DEMO-Q']) {
      const id = await idProjet(code);
      const l = c.lignes.filter((x) => x.projet_id === id);
      expect(
        l.some((x) => x.cout > 0),
        code,
      ).toBe(true);
    }
    expect(c.lignes.filter((x) => x.realise + x.reste > 0 && !(x.cout > 0))).toEqual([]);
    expect(c.lignes.some((x) => x.taux_manquant)).toBe(false);
  });

  it('DTX-5 : en chefb, montants de DEMO-S seulement ; DEMO-R et DEMO-Q en jours seulement ; base inchangée', async () => {
    await demarrer();
    const avant = await empreinte(ctx);
    const c = await lire<{ lignes: { projet_id: number; cout: number }[] }>(
      'chefb',
      '/api/charge/couts?debut=2027-01',
    );
    const s = await idProjet('DEMO-S');
    expect(c.lignes.length).toBeGreaterThan(0);
    expect(c.lignes.every((x) => x.projet_id === s)).toBe(true);
    expect(c.lignes.some((x) => x.cout > 0)).toBe(true);
    for (const code of ['DEMO-R', 'DEMO-Q']) {
      const g = await gantt('chefb', code);
      const json = JSON.stringify(g);
      expect(json, code).not.toMatch(/"(charge_vendue|marge|cout_[a-z]+|taux_manquant)"/);
    }
    expect(await empreinte(ctx)).toEqual(avant);
  });
});

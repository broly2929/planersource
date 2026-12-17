// Lot demo-controleur (D-436) : compte contrôleur de gestion du jeu de démonstration (DCG-1, DCG-2, docs/tests.md,
// section « Lot demo-controleur »). Valeurs recopiées de D-436 (1).
import { describe, expect, it } from 'vitest';
import { creerAdminDeDeveloppement } from '../src/auth/dev-admin.js';
import { motDePasseDemo, remplirDemo } from '../src/demo/remplir.js';
import { useTestApp } from './helpers.js';

const LUNDI = '2027-01-04';

describe('jeu de démonstration, contrôleur de gestion (D-436)', () => {
  const ctx = useTestApp(() => '2027-01-20');

  async function demarrer(): Promise<void> {
    await creerAdminDeDeveloppement(
      ctx.pool,
      { nodeEnv: 'development' },
      { warn: () => undefined },
    );
    await remplirDemo(ctx.app, { lundi: LUNDI });
  }
  async function lire<T>(login: string, url: string): Promise<T> {
    const connexion = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { identifiant: login, mot_de_passe: motDePasseDemo(login) },
    });
    expect(connexion.statusCode, `connexion ${login}`).toBe(200);
    const c = connexion.cookies.find((x) => x.name === 'session')!;
    const res = await ctx.app.inject({
      method: 'GET',
      url,
      headers: { cookie: `${c.name}=${c.value}` },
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

  it('DCG-1 : compte « controle », rôle contrôleur de gestion, périmètre DEMO-R et DEMO-S, bilans permis', async () => {
    await demarrer();
    const { rows } = await ctx.pool.query<{ role: string; nom: string }>(
      "SELECT role, nom FROM utilisateur WHERE login = 'controle'",
    );
    expect(rows).toEqual([{ role: 'controleur_gestion', nom: 'Contrôle de gestion' }]);
    expect(await lire('controle', '/api/mon-perimetre')).toEqual({
      projets: [await idProjet('DEMO-R'), await idProjet('DEMO-S')].sort((a, b) => a - b),
      peut_enregistrer_arretes: true,
    });
  });

  it('DCG-2 : « controle » : totaux du Gantt de DEMO-R ; aucun pour DEMO-Q', async () => {
    await demarrer();
    type Gantt = { projet: { totaux?: Record<string, unknown> } };
    const r = await lire<Gantt>('controle', `/api/projets/${await idProjet('DEMO-R')}/gantt`);
    const q = await lire<Gantt>('controle', `/api/projets/${await idProjet('DEMO-Q')}/gantt`);
    expect(r.projet.totaux).toBeDefined();
    expect(q.projet.totaux).toBeUndefined();
  });
});

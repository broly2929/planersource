// Lot interco-2 (D-534) : ICO-8 à ICO-10. SPEC §14 points 3 et 4 : instances lues, copie gardée, relecture de nuit.
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { CopieInstance, Lecture } from '../src/interco/client.js';
import { aRelire, relireInstances } from '../src/interco/instances.js';
import { testConfig, useTestApp } from './helpers.js';
import { appel, creerActeur, type Acteur } from './lot1-helpers.js';
import { LEADER } from './droits-helpers.js';
import { CONTROLEUR, JOUR, refus } from './interco-helpers.js';

const URL = '/api/instances-distantes';
const JETON = `psi_${'B'.repeat(43)}`;
const ADRESSE = 'https://a.example.test';
export const copie = (champs: Partial<CopieInstance> = {}): CopieInstance => ({
  version: 1,
  instance: 'Site A',
  lu_le: '2027-01-15T02:00:00.000Z',
  projets: [
    {
      id: 1,
      code: 'SRC',
      nom: 'Socle',
      parent_id: null,
      debut: null,
      fin: null,
      clos: false,
      charge: 5,
      reel: 2,
      reste: 3,
      jalons: [{ id: 7, nom: 'Livraison', date: '2027-02-10' }],
    },
  ],
  ...champs,
});

describe('Instances distantes (SPEC §14 points 3 et 4)', () => {
  const ctx = useTestApp(() => JOUR);
  const distant: { lecture: Lecture; appels: string[][] } = {
    lecture: { ok: true, copie: copie() },
    appels: [],
  };
  const lecteur = async (adresse: string, jeton: string): Promise<Lecture> => {
    distant.appels.push([adresse, jeton]);
    return distant.lecture;
  };
  async function monde() {
    distant.lecture = { ok: true, copie: copie() };
    distant.appels = [];
    await ctx.app.close();
    ctx.app = buildApp({
      pool: ctx.pool,
      config: testConfig(),
      aujourdhui: () => JOUR,
      lireInstance: lecteur,
    });
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
    const controleur = await creerActeur(ctx, 'ctg@example.test', CONTROLEUR);
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    return { admin, chef, leader, controleur, alice };
  }
  const creer = async (admin: Acteur, champs: Record<string, unknown> = {}) => {
    const r = await appel(ctx, admin).post(URL, {
      nom: 'Site A',
      adresse: `${ADRESSE}/`,
      jeton: JETON,
      ...champs,
    });
    expect(r.statusCode, r.body).toBe(201);
    return r.json() as { id: number } & Record<string, unknown>;
  };

  it('ICO-8 : créer, lister, modifier, actualiser, tester, supprimer ; copie gardée après un échec ; jeton chiffré, jamais renvoyé', async () => {
    const m = await monde();
    const a = appel(ctx, m.admin);
    const cree = await creer(m.admin);
    const instant = expect.any(String) as string;
    expect(cree).toEqual({
      id: cree.id,
      nom: 'Site A',
      adresse: ADRESSE,
      lue_le: instant,
      tentee_le: instant,
      erreur: null,
      projets: 1,
      liens: 0,
    });
    expect(distant.appels).toEqual([[ADRESSE, JETON]]);
    expect((await a.get(URL)).json()).toEqual([cree]);
    const { rows } = await ctx.pool.query('SELECT * FROM instance_distante');
    expect(JSON.stringify(rows)).not.toContain(JETON);
    const histo = await ctx.pool.query(
      `SELECT * FROM historique WHERE entite = 'instance_distante'`,
    );
    expect(histo.rows).toHaveLength(1);
    expect(JSON.stringify(histo.rows)).not.toMatch(/psi_|jeton/);

    // échec : la dernière copie et sa date restent
    distant.lecture = { ok: false, erreur: 'injoignable' };
    const url = `${URL}/${cree.id}`;
    const echec = await a.post(`${url}/actualiser`, {});
    expect(echec.statusCode, echec.body).toBe(200);
    expect(echec.json()).toMatchObject({
      erreur: 'injoignable',
      lue_le: cree.lue_le,
      projets: 1,
    });
    const catalogue = (await a.get(`${URL}/catalogue`)).json() as unknown[];
    expect(catalogue).toEqual([
      {
        id: cree.id,
        nom: 'Site A',
        lue_le: cree.lue_le,
        erreur: 'injoignable',
        projets: copie().projets,
      },
    ]);

    // le nom seul : aucune lecture ; adresse et jeton : relue aussitôt
    distant.appels = [];
    expect((await a.patch(url, { nom: 'Site AA' })).json()).toMatchObject({ nom: 'Site AA' });
    expect(distant.appels).toEqual([]);
    distant.lecture = { ok: true, copie: copie({ projets: [] }) };
    const autre = JETON.replace(/B/g, 'C');
    const change = await a.patch(url, { adresse: 'https://b.example.test', jeton: autre });
    expect(change.json()).toMatchObject({
      adresse: 'https://b.example.test',
      erreur: null,
      projets: 0,
    });
    expect(distant.appels).toEqual([['https://b.example.test', autre]]);

    // essai : rien n'est écrit
    await refus(ctx, 200, () => a.post(`${URL}/tester`, { adresse: ADRESSE, jeton: JETON }), {
      ok: true,
      projets: 0,
      jalons: 0,
    });
    distant.lecture = { ok: false, erreur: 'jeton_refuse' };
    await refus(ctx, 200, () => a.post(`${URL}/tester`, { adresse: ADRESSE, jeton: JETON }), {
      ok: false,
      erreur: 'jeton_refuse',
    });

    // secret de l'application changé : jeton illisible, aucune lecture
    await ctx.app.close();
    ctx.app = buildApp({
      pool: ctx.pool,
      config: testConfig(),
      lireInstance: lecteur,
      aujourdhui: () => JOUR,
    });
    await ctx.pool.query(`UPDATE instance_distante SET jeton_chiffre = 'AAAA' || jeton_chiffre`);
    distant.appels = [];
    expect((await appel(ctx, m.admin).post(`${url}/actualiser`, {})).json()).toMatchObject({
      erreur: 'jeton_illisible',
    });
    expect(distant.appels).toEqual([]);

    expect((await appel(ctx, m.admin).delete(url)).statusCode).toBe(204);
    expect((await appel(ctx, m.admin).get(URL)).json()).toEqual([]);
  });

  it('ICO-9 : refus 401, 403, 404, 400, 422, 409 ; base inchangée ; catalogue par rôle', async () => {
    const m = await monde();
    const { id } = await creer(m.admin);
    await creer(m.admin, { nom: 'Site B' });
    const url = `${URL}/${id}`;
    const corps = { nom: 'C', adresse: ADRESSE, jeton: JETON };
    const routes = (qui?: Acteur) => {
      const a = appel(ctx, qui);
      return [
        () => a.get(URL),
        () => a.post(URL, corps),
        () => a.patch(url, { nom: 'Z' }),
        () => a.delete(url),
        () => a.post(`${url}/actualiser`, {}),
        () => a.post(`${URL}/tester`, { adresse: ADRESSE, jeton: JETON }),
      ];
    };
    distant.appels = [];
    for (const envoi of routes()) await refus(ctx, 401, envoi);
    for (const qui of [m.chef, m.leader, m.controleur, m.alice]) {
      for (const envoi of routes(qui)) await refus(ctx, 403, envoi, undefined, qui.email);
    }
    const a = appel(ctx, m.admin);
    for (const x of ['999999', 'abc']) {
      await refus(ctx, 404, () => a.patch(`${URL}/${x}`, { nom: 'Z' }));
      await refus(ctx, 404, () => a.delete(`${URL}/${x}`));
      await refus(ctx, 404, () => a.post(`${URL}/${x}/actualiser`, {}));
    }
    for (const c of [
      { nom: ' ' },
      { adresse: 'http://a.example.test' },
      { adresse: 'https://u:p@a.example.test' },
      { jeton: 'x' },
      { inconnu: 1 },
    ]) {
      await refus(ctx, 400, () => a.post(URL, { ...corps, ...c }), undefined, JSON.stringify(c));
      await refus(ctx, 400, () => a.patch(url, c), undefined, JSON.stringify(c));
    }
    await refus(ctx, 400, () => a.patch(url, {}));
    await refus(ctx, 422, () => a.patch(url, { adresse: 'https://b.example.test' }), {
      code: 'jeton_requis',
    });
    await refus(ctx, 409, () => a.post(URL, { ...corps, nom: 'site a' }));
    await refus(ctx, 409, () => a.patch(url, { nom: 'SITE B' }));
    expect(distant.appels).toEqual([]);

    const catalogue = `${URL}/catalogue`;
    for (const qui of [m.admin, m.chef, m.leader, m.controleur]) {
      const r = await appel(ctx, qui).get(catalogue);
      expect(r.statusCode, qui.email).toBe(200);
      expect(r.json()).toHaveLength(2);
      expect(r.body).not.toContain('example.test');
    }
    expect((await appel(ctx, m.alice).get(catalogue)).statusCode).toBe(403);
    expect((await appel(ctx).get(catalogue)).statusCode).toBe(401);
  });

  it('ICO-10 : relecture de nuit : après 02:00 UTC, une fois par nuit, nouvel essai après 3 heures ; une erreur n’arrête pas les autres', async () => {
    const d = (s: string) => new Date(`${s}Z`);
    const [soir, nuit] = [d('2027-01-14T23:30:00'), d('2027-01-15T02:05:00')];
    expect(aRelire(soir, soir, d('2027-01-15T01:59:00'))).toBe(false);
    expect(aRelire(soir, soir, d('2027-01-15T02:00:00'))).toBe(false); // tentée il y a 2 h 30
    expect(aRelire(soir, soir, d('2027-01-15T02:31:00'))).toBe(true);
    expect(aRelire(nuit, nuit, d('2027-01-16T01:00:00'))).toBe(false);
    expect(aRelire(nuit, nuit, d('2027-01-16T02:10:00'))).toBe(true);
    expect(aRelire(soir, nuit, d('2027-01-15T04:00:00'))).toBe(false);
    expect(aRelire(soir, nuit, d('2027-01-15T05:06:00'))).toBe(true);
    expect(aRelire(null, null, nuit)).toBe(true);

    const m = await monde();
    await creer(m.admin);
    await creer(m.admin, { nom: 'Site B', adresse: 'https://b.example.test' });
    await ctx.pool.query(
      `UPDATE instance_distante SET lue_le = now() - interval '3 days', tentee_le = now() - interval '3 days'`,
    );
    const secret = testConfig().sessionSecret;
    const lus: string[] = [];
    const relire = () =>
      relireInstances(ctx.pool, secret, new Date(), async (adresse) => {
        lus.push(adresse);
        if (adresse === ADRESSE) throw new Error('panne');
        return { ok: true, copie: copie() };
      });
    await relire();
    expect(lus).toEqual([ADRESSE, 'https://b.example.test']);
    const { rows } = await ctx.pool.query<{ erreur: string | null; fraiche: boolean }>(
      `SELECT erreur, lue_le > now() - interval '1 hour' AS fraiche FROM instance_distante ORDER BY id`,
    );
    expect(rows).toEqual([
      { erreur: 'injoignable', fraiche: false },
      { erreur: null, fraiche: true },
    ]);
    await relire();
    expect(lus).toHaveLength(2);
  });
});

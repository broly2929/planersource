// Lot fuseau (D-375) : date du jour du serveur dans le fuseau du processus (`TZ`), FUS-1 à FUS-9.
// Valeurs : 23:30 UTC le 2026-06-14 (été) = 01:30 le 2026-06-15 à Paris ; 23:30 UTC le 2026-12-14 (hiver) = 00:30 le 2026-12-15.
// Le 2026-06-14 est un dimanche : à Paris, la semaine en cours est celle du lundi 2026-06-15.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { jourDuServeur } from '../src/jour.js';
import { testConfig, useTestApp } from './helpers.js';
import { appel, creerActeur, creerProjet, affecter } from './lot1-helpers.js';
import { creerActivite, creerAssignation } from './lot1-t2-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { mondeArretes } from './arretes-helpers.js';
import { poserTaux } from './couts-helpers.js';

const ETE = new Date('2026-06-14T23:30:00Z');
const HIVER = new Date('2026-12-14T23:30:00Z');
const TZ_AVANT = process.env.TZ;

function fuseau(tz: string | undefined, instant?: Date) {
  if (tz === undefined) delete process.env.TZ;
  else process.env.TZ = tz;
  if (instant) vi.useFakeTimers({ toFake: ['Date'], now: instant });
}

afterEach(() => {
  vi.useRealTimers();
  if (TZ_AVANT === undefined) delete process.env.TZ;
  else process.env.TZ = TZ_AVANT;
});

describe('jourDuServeur (D-375 (1))', () => {
  it('FUS-1 : TZ=Europe/Paris à 23:30 UTC en hiver : le lendemain', () => {
    fuseau('Europe/Paris');
    expect(jourDuServeur(HIVER)).toBe('2026-12-15');
  });
  it('FUS-2 : TZ=Europe/Paris à 22:30 UTC en été : le lendemain aussi', () => {
    fuseau('Europe/Paris');
    expect(jourDuServeur(new Date('2026-06-14T22:30:00Z'))).toBe('2026-06-15');
    expect(jourDuServeur(new Date('2026-06-14T21:59:00Z'))).toBe('2026-06-14');
  });
  it('FUS-3 : sans TZ, la date UTC ; sans argument, l’instant courant', () => {
    fuseau(undefined);
    process.env.TZ = 'UTC';
    expect(jourDuServeur(HIVER)).toBe('2026-12-14');
    vi.useFakeTimers({ toFake: ['Date'], now: ETE });
    expect(jourDuServeur()).toBe('2026-06-14');
  });
});

describe('routes : la date du jour est celle de Paris (TZ=Europe/Paris, 23:30 UTC)', () => {
  const ctx = useTestApp(); // sans horloge injectée : chemin par défaut
  beforeEach(() => fuseau('Europe/Paris', ETE));

  it('FUS-4 : imputations : borne de la semaine en cours (dimanche 2027-06-20 accepté, lundi 2027-06-21 refusé), base inchangée au refus', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const projet = await creerProjet(ctx, admin, { chef_id: chef.id });
    await affecter(ctx, projet.id, alice.id);
    const act = await creerActivite(ctx, admin, projet.id, { nom: 'A' });
    const a = await creerAssignation(ctx, admin, act.id, alice.id, { charge_assignee: 5 });
    await ctx.pool.query('UPDATE assignation SET reste_a_faire = charge_assignee');
    const put = (semaine: string, jour: string) =>
      ctx.app.inject({
        method: 'PUT',
        url: `/api/feuilles?semaine=${semaine}`,
        payload: { lignes: [{ assignation_id: a.id, imputations: [{ jour, charge: 1 }] }] },
        headers: { cookie: alice.cookie },
      });
    const ok = await put('2027-06-14', '2027-06-20');
    expect(ok.statusCode, ok.body).toBe(200);
    const avant = await empreinte(ctx);
    const refus = await put('2027-06-21', '2027-06-21');
    expect(refus.statusCode, refus.body).toBe(422);
    expect(refus.json()).toMatchObject({ code: 'jour_trop_lointain' });
    expect(await empreinte(ctx)).toEqual(avant);
  });

  it('FUS-5 : bilan : date d’arrêté 2026-06-15 acceptée, 2026-06-16 refusée (date_future), base inchangée', async () => {
    const { adm: admin } = await mondeArretes(ctx);
    const ok = await appel(ctx, admin).post('/api/arretes', {
      nom: 'A',
      date_arrete: '2026-06-15',
    });
    expect(ok.statusCode, ok.body).toBe(201);
    const avant = await empreinte(ctx);
    const r = await appel(ctx, admin).post('/api/arretes', { nom: 'B', date_arrete: '2026-06-16' });
    expect(r.statusCode, r.body).toBe(422);
    expect(r.json()).toMatchObject({ code: 'date_future' });
    expect(await empreinte(ctx)).toEqual(avant);
  });

  async function mondeTaux() {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const projet = await creerProjet(ctx, admin, { code: 'PJ' });
    await affecter(ctx, projet.id, alice.id);
    await poserTaux(ctx, alice.id, [
      ['2026-01-01', '2026-06-14', 500],
      ['2026-06-15', null, 700],
    ]);
    const act = await creerActivite(ctx, admin, projet.id, { nom: 'A' });
    await creerAssignation(ctx, admin, act.id, alice.id, { charge_assignee: 5 });
    await ctx.pool.query('UPDATE assignation SET reste_a_faire = charge_assignee');
    return { admin, projet };
  }

  /** Réponse par défaut (TZ + horloge) = réponse sous injection du jour de Paris, ≠ sous injection du jour UTC. */
  async function jourDeParis(url: string, admin: { cookie: string }) {
    const lire = async (jour?: string) => {
      const app = jour
        ? buildApp({ pool: ctx.pool, config: testConfig(), aujourdhui: () => jour })
        : ctx.app;
      await app.ready();
      const r = await app.inject({ method: 'GET', url, headers: { cookie: admin.cookie } });
      if (jour) await app.close();
      expect(r.statusCode, r.body).toBe(200);
      return r.body;
    };
    const defaut = await lire();
    expect(defaut).toBe(await lire('2026-06-15'));
    expect(defaut).not.toBe(await lire('2026-06-14'));
  }

  it('FUS-6 : pilotage : J des coûts fins = date de Paris (réponse identique à l’injection 2026-06-15, différente de 2026-06-14)', async () => {
    const { admin } = await mondeTaux();
    await jourDeParis('/api/charge/couts?debut=2026-06', admin);
  });

  it('FUS-7 : calcul : d0 par défaut = 2026-06-15', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const r = await appel(ctx, admin).post('/api/calcul', {});
    expect(r.statusCode, r.body).toBe(200);
    const { rows } = await ctx.pool.query('SELECT d0::text AS d0 FROM dernier_calcul');
    expect(rows[0].d0).toBe('2026-06-15');
  });

  it('FUS-8 : export des coûts : nom du fichier couts-<code>-2026-06-15.csv', async () => {
    const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
    const projet = await creerProjet(ctx, admin, { code: 'PEX' });
    const r = await appel(ctx, admin).get(`/api/projets/${projet.id}/couts/export`);
    expect(r.statusCode, r.body).toBe(200);
    expect(r.headers['content-disposition']).toBe(
      'attachment; filename="couts-PEX-2026-06-15.csv"',
    );
  });

  it('FUS-9 : Gantt du projet : même réponse que l’injection 2026-06-15, différente de 2026-06-14', async () => {
    const { admin, projet } = await mondeTaux();
    await jourDeParis(`/api/projets/${projet.id}/gantt`, admin);
  });
});

// Lot securite-5 (D-410 (5)), SEC-67 à SEC-71 : bilans (arrêtés). BLN-1 à BLN-5.
import pg from 'pg';
import { buildApp } from '../src/app.js';
import { describe, expect, it } from 'vitest';
import { testConfig, testDbUrl, useTestApp, releve } from './helpers.js';
import { creerProjet } from './lot1-helpers.js';
import { creerActivite } from './lot1-t2-helpers.js';
import { appel, enregistrer, J_FEVRIER, mondeArretes, sansEffet } from './arretes-helpers.js';

const horloge = { jour: J_FEVRIER };

describe('Bilans : durcissement (SEC-67 à SEC-71)', () => {
  const ctx = useTestApp(() => horloge.jour);
  const tables = async () => [
    ...(await releve(ctx, 'arrete')),
    ...(await releve(ctx, 'arrete_projet')),
    ...(await releve(ctx, 'arrete_ligne')),
  ];

  it('BLN-1 : verrou tenu par une autre connexion : 503 après le délai, base inchangée, pool intact', async () => {
    const m = await mondeArretes(ctx);
    const pressee = buildApp({
      pool: ctx.pool,
      config: testConfig(),
      aujourdhui: () => horloge.jour,
      delaiVerrouCalcul: 300,
    });
    await pressee.ready();
    const verrou = new pg.Client({ connectionString: testDbUrl() });
    await verrou.connect();
    try {
      await verrou.query("SELECT pg_advisory_lock(hashtext('arretes'))");
      const avant = await tables();
      const debut = Date.now();
      // Course contre 3 s : sans délai borné, la requête attendrait le verrou sans fin (et le test avec elle).
      const res = await Promise.race([
        pressee.inject({
          method: 'POST',
          url: '/api/arretes',
          headers: { cookie: m.adm.cookie },
          payload: { nom: 'Verrouillé', date_arrete: J_FEVRIER },
        }),
        new Promise<never>((_r, rejeter) =>
          setTimeout(() => rejeter(new Error('attente du verrou non bornée')), 3000),
        ),
      ]);
      expect(res.statusCode, res.body).toBe(503);
      expect(Date.now() - debut).toBeLessThan(5000);
      expect(await tables()).toEqual(avant);
    } finally {
      await verrou.end();
    }
    // Verrou libéré : la même demande réussit, la connexion a été rendue.
    const ok = await pressee.inject({
      method: 'POST',
      url: '/api/arretes',
      headers: { cookie: m.adm.cookie },
      payload: { nom: 'Libre', date_arrete: J_FEVRIER },
    });
    expect(ok.statusCode, ok.body).toBe(201);
    await pressee.close();
  });

  it('BLN-2 : nom avec NUL ou caractère de contrôle : 400, jamais 500, base inchangée', async () => {
    const m = await mondeArretes(ctx);
    for (const nom of ['Fé\u0000vrier', 'Fé\u0007vrier', 'Fé\nvrier', 'Fé\u007fvrier']) {
      await sansEffet(ctx, 400, () =>
        appel(ctx, m.adm).post('/api/arretes', { nom, date_arrete: J_FEVRIER }),
      );
    }
    const ok = await appel(ctx, m.adm).post('/api/arretes', {
      nom: 'Février',
      date_arrete: J_FEVRIER,
    });
    expect(ok.statusCode).toBe(201);
  });

  it('BLN-3 : périmètre sans aucune ligne (vendu seul) : 422 aucun_projet, base inchangée', async () => {
    const m = await mondeArretes(ctx);
    const p = await creerProjet(ctx, m.adm, { code: 'VENDU', nom: 'Vendu seul', chef_id: m.k.id });
    await creerActivite(ctx, m.adm, p.id, { nom: 'Vendue', charge_vendue: 4 });
    const r = await sansEffet(ctx, 422, () =>
      appel(ctx, m.k).post('/api/arretes', { nom: 'Sans ligne', date_arrete: J_FEVRIER }),
    );
    expect(r.json()).toEqual({ erreur: 'Aucun projet', code: 'aucun_projet' });
  });

  it('BLN-4 : no-store sur création, liste, lecture, export et export du Pilotage avec arrete', async () => {
    const m = await mondeArretes(ctx);
    const a = await enregistrer(ctx, m.adm);
    const creation = await appel(ctx, m.adm).post('/api/arretes', {
      nom: 'Autre',
      date_arrete: J_FEVRIER,
    });
    expect(creation.statusCode).toBe(201);
    const reponses = [
      creation,
      await appel(ctx, m.adm).get('/api/arretes'),
      await appel(ctx, m.adm).get(`/api/arretes/${a.id}?debut=2027-01`),
      await appel(ctx, m.adm).get(`/api/arretes/${a.id}/export`),
      await appel(ctx, m.adm).get(
        `/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=projet&arrete=${a.id}`,
      ),
    ];
    for (const r of reponses) {
      expect(r.statusCode, `${r.statusCode} ${r.body.slice(0, 120)}`).toBeLessThan(300);
      expect(r.headers['cache-control']).toBe('no-store');
    }
  });

  it('BLN-5 : plafond de 100 bilans par auteur : le 101e est refusé, un autre auteur non', async () => {
    const m = await mondeArretes(ctx);
    await ctx.pool.query(
      `INSERT INTO arrete (nom, date_arrete, auteur_id, auteur_nom)
       SELECT 'Bilan ' || g, '2027-02-01', $1, 'Adm' FROM generate_series(1, 100) g`,
      [m.adm.id],
    );
    const r = await sansEffet(ctx, 422, () =>
      appel(ctx, m.adm).post('/api/arretes', { nom: 'Un de trop', date_arrete: J_FEVRIER }),
    );
    expect(r.json()).toEqual({ erreur: 'Trop de bilans', code: 'plafond_arretes' });
    const autre = await appel(ctx, m.c).post('/api/arretes', {
      nom: 'De C',
      date_arrete: J_FEVRIER,
    });
    expect(autre.statusCode, autre.body).toBe(201);
  });
});

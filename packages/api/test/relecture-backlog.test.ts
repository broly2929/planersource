// Lot relecture-backlog (D-528) : SPEC §6 « Saisie des activités » point 1, §8 « Demandes simultanées » points 3, 8 et 9,
// « Bornes de saisie et de charge » points 5 à 7. RLC-1 à RLC-7 (docs/tests.md).
import pg from 'pg';
import { describe, expect, it } from 'vitest';
import { createPool } from '../src/db/pool.js';
import { creerFileAttente } from '../src/file-attente.js';
import { refusSansEffet, requete } from './droits-helpers.js';
import { testDbUrl, useTestApp, type Role } from './helpers.js';
import { affecter, appel, creerActeur, creerProjet } from './lot1-helpers.js';
import { creerActivite, creerJalon, url, type Objet } from './lot1-t2-helpers.js';

const OCCUPE = { erreur: 'Service occupé' };
const LONG = 'x'.repeat(201);

describe('Corrections de la relecture commune (D-528)', () => {
  const ctx = useTestApp(() => '2027-01-04');
  const administrateur = () => creerActeur(ctx, 'admin@example.test', 'administrateur');

  it('RLC-1 : vente et parent dans le même envoi : seul l’état final est contrôlé', async () => {
    const admin = await administrateur();
    const p = (await creerProjet(ctx, admin, { date_debut: '2027-01-04' })) as Objet;
    const v = await creerActivite(ctx, admin, p.id, { nom: 'V', charge_vendue: 30 });
    const a = await creerActivite(ctx, admin, p.id, { nom: 'A', charge_vendue: 1 });
    const b = await creerActivite(ctx, admin, p.id, { nom: 'B' });
    const modifier = (id: number, corps: object) =>
      requete(ctx, admin, 'PATCH', url.activite(id), corps);
    for (const [id, corps] of [
      [a.id, { parent_id: v.id }],
      [a.id, { parent_id: v.id, charge_vendue: 2 }],
      [b.id, { parent_id: v.id, charge_vendue: 2 }],
    ] as const) {
      await refusSansEffet(ctx, 422, async () => {
        const r = await modifier(id, corps);
        expect(r.json()).toMatchObject({ code: 'vendu_branche' });
        return r;
      });
    }
    const r = await modifier(a.id, { parent_id: v.id, charge_vendue: null });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toMatchObject({ parent_id: v.id, charge_vendue: null });
  });

  it('RLC-2 : projet rattaché à un parent clos, code déjà pris → 422 parent_clos, base inchangée', async () => {
    const admin = await administrateur();
    const clos = await creerProjet(ctx, admin, { code: 'CLOS', date_debut: '2027-01-04' });
    const p = await creerProjet(ctx, admin, { code: 'P', date_debut: '2027-01-04' });
    const c = await appel(ctx, admin).patch(`/api/projets/${clos.id}`, { clos: true });
    expect(c.statusCode, c.body).toBe(200);
    await refusSansEffet(ctx, 422, async () => {
      const r = await requete(ctx, admin, 'PATCH', `/api/projets/${p.id}`, {
        parent_id: clos.id,
        code: 'CLOS',
      });
      expect(r.json()).toMatchObject({ code: 'parent_clos' });
      return r;
    });
  });

  it('RLC-3 : création sans code pendant une autre qui dure → 503 après l’attente, base inchangée', async () => {
    const admin = await administrateur();
    const autre = new pg.Client({ connectionString: testDbUrl() });
    await autre.connect();
    try {
      await autre.query('BEGIN');
      await autre.query("SELECT pg_advisory_xact_lock(hashtext('projet_code'))");
      // l'autre création finit après 9 s : sans borne, la demande répondrait 201
      const fin = setTimeout(() => void autre.query('COMMIT'), 9000);
      await refusSansEffet(ctx, 503, async () => {
        const r = await requete(ctx, admin, 'POST', '/api/projets', {
          nom: 'Été 2027',
          date_debut: '2027-01-04',
        });
        expect(r.json()).toEqual(OCCUPE);
        expect(r.headers['retry-after']).toBe('5');
        return r;
      });
      clearTimeout(fin);
    } finally {
      await autre.end();
    }
  }, 20000);

  it('RLC-4 : file d’attente : ordre, longueur, demande abandonnée ; 20 connexions', async () => {
    const file = creerFileAttente(1, 2);
    const faites: string[] = [];
    let finir = () => {};
    const tache = (nom: string) => async () => {
      faites.push(nom);
      return nom;
    };
    const premiere = file(async () => {
      await new Promise<void>((r) => (finir = r));
      return 'a';
    });
    let partie = false;
    const b = file(tache('b'), () => partie);
    const c = file(tache('c'), () => false);
    await expect(file(tache('d'))).rejects.toThrow('Service occupé');
    partie = true;
    finir();
    expect(await premiere).toBe('a');
    await expect(b).rejects.toThrow('Service occupé');
    expect(await c).toBe('c');
    expect(faites).toEqual(['c']);
    // la place est rendue après un abandon comme après une réussite
    expect(await file(tache('e'))).toBe('e');

    const pool = createPool(testDbUrl());
    expect(pool.options.max).toBe(20);
    await pool.end();
  });

  it('RLC-5 : copie hors de 2000 à 2099 refusée ; affectation ramenée à la borne', async () => {
    const admin = await administrateur();
    const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
    const copier = (id: number) =>
      requete(ctx, admin, 'POST', `/api/projets/${id}/copie`, {
        nom: 'Copie',
        date_debut: '2000-01-03',
      });
    const racine = (code: string) => creerProjet(ctx, admin, { code, date_debut: '2027-01-04' });

    // sous-projet qui commence avant la racine, puis jalon daté avant elle
    const s = await racine('S');
    await creerProjet(ctx, admin, { code: 'S1', date_debut: '2026-01-05', parent_id: s.id });
    const j = await racine('J');
    await creerJalon(ctx, admin, j.id, { nom: 'J', type: 'fixe', date_validee: '2026-01-05' });
    for (const id of [s.id, j.id]) await refusSansEffet(ctx, 422, () => copier(id));

    const a = await racine('A');
    await affecter(ctx, a.id, alice.id);
    await ctx.pool.query(
      "UPDATE affectation_projet SET date_debut = '2026-01-05', date_fin = '2027-01-08' WHERE projet_id = $1",
      [a.id],
    );
    const r = await copier(a.id);
    expect(r.statusCode, r.body).toBe(201);
    const { rows } = await ctx.pool.query(
      'SELECT date_debut::text, date_fin::text FROM affectation_projet WHERE projet_id = $1',
      [(r.json() as { id: number }).id],
    );
    expect(rows).toEqual([{ date_debut: '2000-01-01', date_fin: '2000-01-07' }]);
  });

  it('RLC-6 : code et libellé de jour férié : 200 caractères au plus', async () => {
    const admin = await administrateur();
    const p = await creerProjet(ctx, admin, { code: 'P', date_debut: '2027-01-04' });
    const cal = await requete(ctx, admin, 'POST', '/api/calendriers', { nom: 'Lyon' });
    const calId = (cal.json() as { id: number }).id;
    const debut = { nom: 'N', date_debut: '2027-01-04' };
    const cas: ['POST' | 'PATCH', string, (v: string) => object][] = [
      ['POST', '/api/projets', (code) => ({ ...debut, code })],
      ['POST', '/api/modeles', (code) => ({ ...debut, code: `${code.slice(1)}m` })],
      ['PATCH', `/api/projets/${p.id}`, (code) => ({ code: `${code.slice(1)}p` })],
      ['POST', `/api/projets/${p.id}/copie`, (code) => ({ ...debut, code: `${code.slice(1)}c` })],
      ['POST', `/api/calendriers/${calId}/feries`, (libelle) => ({ jour: '2027-07-14', libelle })],
    ];
    for (const [methode, adresse, corps] of cas) {
      await refusSansEffet(ctx, 400, () => requete(ctx, admin, methode, adresse, corps(LONG)));
      const r = await requete(ctx, admin, methode, adresse, corps(LONG.slice(1)));
      expect(r.statusCode, `${adresse} ${r.body}`).toBeLessThan(300);
    }
  });

  it('RLC-7 : départ du rôle contrôleur de gestion : case cochée historisée', async () => {
    const admin = await administrateur();
    const quitter = async (login: string, cochee: boolean) => {
      const k = await creerActeur(ctx, login, 'controleur_gestion' as unknown as Role);
      if (cochee) {
        const r = await requete(ctx, admin, 'PUT', `/api/utilisateurs/${k.id}/reglage-controleur`, {
          peut_enregistrer_arretes: true,
        });
        expect(r.statusCode, r.body).toBe(200);
      }
      const r = await requete(ctx, admin, 'PATCH', `/api/utilisateurs/${k.id}`, {
        role: 'ressource',
      });
      expect(r.statusCode, r.body).toBe(200);
      const { rows } = await ctx.pool.query(
        `SELECT utilisateur_id, ancienne_valeur, nouvelle_valeur FROM historique
          WHERE entite = 'utilisateur' AND entite_id = $1 AND champ = 'peut_enregistrer_arretes' ORDER BY id`,
        [k.id],
      );
      return rows;
    };
    const ligne = (avant: boolean, apres: boolean) => ({
      utilisateur_id: admin.id,
      ancienne_valeur: avant,
      nouvelle_valeur: apres,
    });
    expect(await quitter('k1@example.test', true)).toEqual([
      ligne(false, true),
      ligne(true, false),
    ]);
    expect(await quitter('k2@example.test', false)).toEqual([]);
  });
});

// Lot controleur-1 (D-433) : rôle contrôleur de gestion, API. CTG-1 à CTG-16 (docs/tests.md, section « Lot
// controleur-1 »). Valeurs recopiées de SPEC §2 « Rôle contrôleur de gestion, API (controleur-1, D-433) », point 7.
// Lot dette-tests (D-453) : CTG-21 à CTG-25, cas ajoutés au point 7 de controleur-1.
// Lot controleur-2 (D-434) : CTG-17, SPEC §2 « Rôle contrôleur de gestion, écrans (controleur-2, D-434) », point 8.
// Lot controleur-3 (D-435) : CTG-18, CTG-19, SPEC §2 « Rôle contrôleur de gestion, changement de rôle », point 2.
import { describe, expect, it } from 'vitest';
import type { Role, TestCtx } from './helpers.js';
import { useTestApp } from './helpers.js';
import { appel, creerActeur, type Acteur, type Corps } from './lot1-helpers.js';
import {
  clesProfondes,
  creerMondeDroits,
  INTERDIT,
  JOUR,
  lire,
  refusSansEffet,
  requete,
  TOTAUX_COMPLETS,
  type MondeDroits,
} from './droits-helpers.js';
import { urlDuJour, urlTaux } from './taux-helpers.js';

const CONTROLEUR = 'controleur_gestion' as unknown as Role;
const DEBUT = '2027-01';
const CLES_MONTANTS = [
  'charge_vendue',
  'marge',
  'cout_planifie',
  'cout_impute',
  'cout_reel',
  'taux_manquant',
];
const url = {
  perimetre: (id: number) => `/api/utilisateurs/${id}/perimetre`,
  gantt: (id: number) => `/api/projets/${id}/gantt`,
};

interface Monde extends MondeDroits {
  k: Acteur;
}

/** Monde de D-265 (droits-helpers), feuille de Q à charge vendue 5, contrôleur K de périmètre [P]. */
async function monde(ctx: TestCtx, arretes = false): Promise<Monde> {
  const m = await creerMondeDroits(ctx, { sansLeader: true });
  const v = await appel(ctx, m.admin).patch(`/api/activites/${m.fq.id}`, { charge_vendue: 5 });
  expect(v.statusCode, v.body).toBe(200);
  const k = await creerActeur(ctx, 'k@ctg.test', CONTROLEUR);
  const res = await requete(ctx, m.admin, 'PUT', url.perimetre(k.id), {
    projets: [m.p.id],
    peut_enregistrer_arretes: arretes,
  });
  expect(res.statusCode, res.body).toBe(200);
  return { ...m, k };
}

type Gantt = {
  projet: Corps & { peut_ecrire: boolean; totaux?: Corps };
  elements: (Corps & { id: number })[];
};

describe('Lot controleur-1 : rôle contrôleur de gestion (SPEC §2, D-433)', () => {
  const ctx = useTestApp(() => JOUR);

  it('CTG-1 : création d’un contrôleur : A 201, rôle controleur_gestion ; C 403, rien de créé', async () => {
    const m = await creerMondeDroits(ctx, { sansLeader: true });
    const corpsK = {
      nom: 'Contrôleur',
      login: 'ctg1',
      mot_de_passe: 'motdepasse-ctg',
      role: 'controleur_gestion',
    };
    await refusSansEffet(
      ctx,
      403,
      () => appel(ctx, m.chef).post('/api/utilisateurs', corpsK),
      INTERDIT,
      'C',
    );
    const res = await appel(ctx, m.admin).post('/api/utilisateurs', corpsK);
    expect(res.statusCode, res.body).toBe(201);
    expect((res.json() as Corps).role).toBe('controleur_gestion');
  });

  it('CTG-2 : périmètre : PUT [P, P] puis GET : { projets: [P], peut_enregistrer_arretes: false }', async () => {
    const m = await creerMondeDroits(ctx, { sansLeader: true });
    const k = await creerActeur(ctx, 'k@ctg.test', CONTROLEUR);
    const attendu = { projets: [m.p.id], peut_enregistrer_arretes: false };
    const res = await requete(ctx, m.admin, 'PUT', url.perimetre(k.id), {
      projets: [m.p.id, m.p.id],
      peut_enregistrer_arretes: false,
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual(attendu);
    expect(await lire(ctx, m.admin, url.perimetre(k.id))).toEqual(attendu);
  });

  it('CTG-3 : périmètre : 422 pas un contrôleur, 422 projet inconnu (modèle), 403 au chef ; base inchangée', async () => {
    const m = await monde(ctx);
    await refusSansEffet(
      ctx,
      422,
      () =>
        requete(ctx, m.admin, 'PUT', url.perimetre(m.chef.id), {
          projets: [m.p.id],
          peut_enregistrer_arretes: false,
        }),
      { erreur: 'Pas un contrôleur de gestion' },
      'pas un contrôleur',
    );
    await refusSansEffet(
      ctx,
      422,
      () =>
        requete(ctx, m.admin, 'PUT', url.perimetre(m.k.id), {
          projets: [m.m.id],
          peut_enregistrer_arretes: false,
        }),
      { erreur: 'Projet inconnu' },
      'modèle',
    );
    await refusSansEffet(
      ctx,
      403,
      () =>
        requete(ctx, m.chef, 'PUT', url.perimetre(m.k.id), {
          projets: [m.q.id],
          peut_enregistrer_arretes: true,
        }),
      INTERDIT,
      'PUT par C',
    );
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.chef, 'GET', url.perimetre(m.k.id)),
      INTERDIT,
      'GET par C',
    );
  });

  it('CTG-4 : GET /api/projets : P, P1, Q présents, peut_ecrire faux', async () => {
    const m = await monde(ctx);
    const projets = await lire<{ id: number; peut_ecrire: boolean }[]>(ctx, m.k, '/api/projets');
    for (const id of [m.p.id, m.p1.id, m.q.id]) {
      const p = projets.find((x) => x.id === id);
      expect(p, `projet ${id}`).toBeDefined();
      expect(p!.peut_ecrire).toBe(false);
    }
  });

  it('CTG-5 : Gantt de P et de P1 : huit clés de totaux ; feuille de P : charge vendue 10 et marge', async () => {
    const m = await monde(ctx);
    for (const id of [m.p.id, m.p1.id]) {
      const g = await lire<Gantt>(ctx, m.k, url.gantt(id));
      expect(g.projet.peut_ecrire).toBe(false);
      expect(Object.keys(g.projet.totaux ?? {}).sort()).toEqual(TOTAUX_COMPLETS);
    }
    const g = await lire<Gantt>(ctx, m.k, url.gantt(m.p.id));
    const fp = g.elements.find((e) => e.id === m.fp.id)!;
    expect(fp.charge_vendue).toBe(10);
    expect(Object.keys(fp)).toContain('marge');
  });

  it('CTG-6 : Gantt de Q : ni totaux, ni charge vendue, ni marge', async () => {
    const m = await monde(ctx);
    const g = await lire<Gantt>(ctx, m.k, url.gantt(m.q.id));
    expect(g.projet.peut_ecrire).toBe(false);
    const cles = [...clesProfondes(g)];
    expect(cles).not.toContain('totaux');
    for (const c of CLES_MONTANTS) expect(cles).not.toContain(c);
  });

  it('CTG-7 : écritures, copie, création de projet, calcul : 403, base inchangée', async () => {
    const m = await monde(ctx);
    const cas: [string, () => ReturnType<typeof requete>][] = [
      ['PATCH projet', () => requete(ctx, m.k, 'PATCH', `/api/projets/${m.p.id}`, { nom: 'X' })],
      [
        'POST activité',
        () => requete(ctx, m.k, 'POST', `/api/projets/${m.p.id}/activites`, { nom: 'X' }),
      ],
      [
        'PATCH activité',
        () => requete(ctx, m.k, 'PATCH', `/api/activites/${m.fp.id}`, { nom: 'X' }),
      ],
      [
        'copie',
        () =>
          requete(ctx, m.k, 'POST', `/api/projets/${m.p.id}/copie`, {
            code: 'CPY',
            nom: 'Copie',
            date_debut: '2027-01-04',
            est_modele: false,
          }),
      ],
      [
        'POST projet',
        () =>
          requete(ctx, m.k, 'POST', '/api/projets', {
            code: 'KX',
            nom: 'X',
            date_debut: '2027-01-04',
          }),
      ],
      ['calcul', () => requete(ctx, m.k, 'POST', '/api/calcul', {})],
    ];
    for (const [libelle, envoyer] of cas) {
      await refusSansEffet(ctx, 403, envoyer, INTERDIT, libelle);
    }
  });

  it('CTG-8 : historique de P 200, de Q 403', async () => {
    const m = await monde(ctx);
    await lire(ctx, m.k, `/api/projets/${m.p.id}/historique`);
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.k, 'GET', `/api/projets/${m.q.id}/historique`),
      INTERDIT,
    );
  });

  it('CTG-9 : export des coûts de P 200, de Q 403', async () => {
    const m = await monde(ctx);
    const p = await requete(ctx, m.k, 'GET', `/api/projets/${m.p.id}/couts/export`);
    expect(p.statusCode, p.body).toBe(200);
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.k, 'GET', `/api/projets/${m.q.id}/couts/export`),
      INTERDIT,
    );
  });

  it('CTG-10 : GET /api/charge/couts : lignes de P seulement', async () => {
    const m = await monde(ctx);
    const lu = await lire<{ lignes: { projet_id: number }[] }>(
      ctx,
      m.k,
      `/api/charge/couts?debut=${DEBUT}`,
    );
    expect([...new Set(lu.lignes.map((l) => l.projet_id))]).toEqual([m.p.id]);
  });

  it('CTG-11 : taux 403 (écriture base inchangée), taux du jour [], export des imputations 403', async () => {
    const m = await monde(ctx);
    await refusSansEffet(ctx, 403, () => requete(ctx, m.k, 'GET', urlTaux(m.alice.id)), INTERDIT);
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.k, 'POST', urlTaux(m.alice.id), { debut: '2027-06-01', montant: 1 }),
      INTERDIT,
    );
    // Révision CTG-11-r1 (D-271) : la route exige `date` (avant : sans paramètre, 400).
    expect(await lire(ctx, m.k, urlDuJour(JOUR))).toEqual([]);
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.k, 'GET', '/api/imputations/export?du=2027-01-04&au=2027-01-31'),
      INTERDIT,
    );
  });

  it('CTG-12 : case fausse : POST /api/arretes 403, base inchangée', async () => {
    const m = await monde(ctx);
    await refusSansEffet(
      ctx,
      403,
      () =>
        requete(ctx, m.k, 'POST', '/api/arretes', { nom: 'Bilan K', date_arrete: '2027-01-15' }),
      INTERDIT,
    );
  });

  it('CTG-13 : case vraie : arrêté 201, lignes de P seules, suppression 403', async () => {
    const m = await monde(ctx, true);
    const res = await requete(ctx, m.k, 'POST', '/api/arretes', {
      nom: 'Bilan K',
      date_arrete: '2027-01-15',
    });
    expect(res.statusCode, res.body).toBe(201);
    const id = (res.json() as { id: number }).id;
    const lu = await lire<{ lignes: { projet_id: number }[] }>(
      ctx,
      m.k,
      `/api/arretes/${id}?debut=${DEBUT}`,
    );
    expect([...new Set(lu.lignes.map((l) => l.projet_id))]).toEqual([m.p.id]);
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.k, 'DELETE', `/api/arretes/${id}`),
      INTERDIT,
    );
  });

  it('CTG-14 : périmètre vide : Gantt de P sans montant, totaux absent', async () => {
    const m = await monde(ctx);
    const vide = await requete(ctx, m.admin, 'PUT', url.perimetre(m.k.id), {
      projets: [],
      peut_enregistrer_arretes: false,
    });
    expect(vide.statusCode, vide.body).toBe(200);
    const cles = [...clesProfondes(await lire<Gantt>(ctx, m.k, url.gantt(m.p.id)))];
    expect(cles).not.toContain('totaux');
    for (const c of CLES_MONTANTS) expect(cles).not.toContain(c);
  });
  it('CTG-15 : aucun taux individuel : taux du jour des coûts fins vide ; ressources d’un arrêté sans taux (SEC-144)', async () => {
    const m = await monde(ctx, true);
    const couts = await lire<{ taux_du_jour: unknown[] }>(
      ctx,
      m.k,
      `/api/charge/couts?debut=${DEBUT}`,
    );
    expect(couts.taux_du_jour).toEqual([]);
    const res = await requete(ctx, m.k, 'POST', '/api/arretes', {
      nom: 'Bilan K15',
      date_arrete: '2027-01-15',
    });
    expect(res.statusCode, res.body).toBe(201);
    const id = (res.json() as { id: number }).id;
    const lu = await lire<{ ressources: { taux: unknown; taux_source: unknown }[] }>(
      ctx,
      m.k,
      `/api/arretes/${id}?debut=${DEBUT}`,
    );
    expect(lu.ressources.length).toBeGreaterThan(0);
    for (const r of lu.ressources) expect([r.taux, r.taux_source]).toEqual([null, null]);
  });

  it('CTG-16 : historique de P sans date client (SEC-145)', async () => {
    const m = await monde(ctx);
    const h = await lire(ctx, m.k, `/api/projets/${m.p.id}/historique`);
    expect(JSON.stringify(h)).not.toContain('date_client');
    const a = await lire(ctx, m.admin, `/api/projets/${m.p.id}/historique`);
    expect(JSON.stringify(a)).toContain('date_client');
  });
});

describe('Lot controleur-2 : mon périmètre (SPEC §2, D-434 point 5)', () => {
  const ctx = useTestApp(() => JOUR);

  it('CTG-17 : GET /api/mon-perimetre : K { [P, P1], vrai } ; C { [], faux } ; sans session 401', async () => {
    const m = await monde(ctx, true);
    expect(await lire(ctx, m.k, '/api/mon-perimetre')).toEqual({
      projets: [m.p.id, m.p1.id],
      peut_enregistrer_arretes: true,
    });
    expect(await lire(ctx, m.chef, '/api/mon-perimetre')).toEqual({
      projets: [],
      peut_enregistrer_arretes: false,
    });
    const anonyme = await ctx.app.inject({ method: 'GET', url: '/api/mon-perimetre' });
    expect(anonyme.statusCode).toBe(401);
  });
});

describe('Lot controleur-3 : changement de rôle (SPEC §2, D-435)', () => {
  const ctx = useTestApp(() => JOUR);
  const lignesK = async (id: number) => {
    const { rows } = await ctx.pool.query<{ n: string }>(
      `SELECT (SELECT count(*) FROM controleur_perimetre WHERE utilisateur_id = $1)
            + (SELECT count(*) FROM controleur_reglage WHERE utilisateur_id = $1) AS n`,
      [id],
    );
    return Number(rows[0]!.n);
  };

  it('CTG-18 : rôle quitté puis repris : périmètre et case effacés (SEC-149)', async () => {
    const m = await monde(ctx, true);
    const r1 = await appel(ctx, m.admin).patch(`/api/utilisateurs/${m.k.id}`, {
      role: 'chef_de_projet',
    });
    expect(r1.statusCode, r1.body).toBe(200);
    expect(await lignesK(m.k.id)).toBe(0);
    const r2 = await appel(ctx, m.admin).patch(`/api/utilisateurs/${m.k.id}`, {
      role: 'controleur_gestion',
    });
    expect(r2.statusCode, r2.body).toBe(200);
    expect(await lire(ctx, m.admin, url.perimetre(m.k.id))).toEqual({
      projets: [],
      peut_enregistrer_arretes: false,
    });
  });

  it('CTG-19 : PATCH refusé (400) : périmètre et case gardés, base inchangée', async () => {
    const m = await monde(ctx, true);
    await refusSansEffet(ctx, 400, () =>
      appel(ctx, m.admin).patch(`/api/utilisateurs/${m.k.id}`, {
        role: 'chef_de_projet',
        capacite: -1,
      }),
    );
    expect(await lire(ctx, m.admin, url.perimetre(m.k.id))).toEqual({
      projets: [m.p.id],
      peut_enregistrer_arretes: true,
    });
  });

  it('CTG-20 : suppression du contrôleur : périmètre et case effacés (SEC-150)', async () => {
    const m = await monde(ctx, true);
    expect(await lignesK(m.k.id)).toBe(2);
    const res = await appel(ctx, m.admin).delete(`/api/utilisateurs/${m.k.id}`);
    expect(res.statusCode, res.body).toBe(204);
    expect(await lignesK(m.k.id)).toBe(0);
  });
});

// Lot dette-tests (D-453) : CTG-21 à CTG-25, cas ajoutés à SPEC §2 controleur-1 point 7 (tests demandés par @reviewer, D-433).
describe('Lot dette-tests : contrôleur de gestion, cas complémentaires (SPEC §2, D-453)', () => {
  const ctx = useTestApp(() => JOUR);
  type LigneHistorique = { entite: string; operation: string; nouvelle_valeur: Corps | null };

  it('CTG-21 : historique de P : la création de la feuille de P porte charge_vendue 10', async () => {
    const m = await monde(ctx);
    const h = await lire<LigneHistorique[]>(ctx, m.k, `/api/projets/${m.p.id}/historique`);
    const creation = h.find(
      (l) =>
        l.entite === 'activite' &&
        l.operation === 'creation' &&
        l.nouvelle_valeur?.nom === 'Feuille P',
    );
    expect(creation?.nouvelle_valeur).toHaveProperty('charge_vendue', 10);
  });

  it('CTG-22-r1 : export du Pilotage en Coût : lignes de P seulement, aucune de Q', async () => {
    const m = await monde(ctx);
    const res = await requete(
      ctx,
      m.k,
      'GET',
      `/api/pilotage/export?debut=${DEBUT}&affichage=cout&regroupement=projet`,
    );
    expect(res.statusCode, res.body).toBe(200);
    // révision -r1 (D-453, @reviewer) : codes des projets des lignes (1re colonne « <code> · <nom> ») dans {P, P1}
    const codes = new Set(
      res.body
        .split('\r\n')
        .slice(1)
        .filter((l) => l !== '')
        .map((l) => l.split(';')[0]!.split(' · ')[0]),
    );
    expect(codes.has('PDR')).toBe(true);
    for (const c of codes) expect(['PDR', 'PDR1'], c).toContain(c);
  });

  it('CTG-23 : taux d’une équipe : 403, base inchangée', async () => {
    const m = await monde(ctx);
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.k, 'GET', `/api/equipes/${m.equipe.id}/taux`),
      INTERDIT,
    );
  });

  it('CTG-24 : arrêté de H (lignes de Q seules) : 404 pour K, absent de sa liste', async () => {
    const m = await monde(ctx, true);
    const res = await requete(ctx, m.horsPortee, 'POST', '/api/arretes', {
      nom: 'Bilan H',
      date_arrete: '2027-01-15',
    });
    expect(res.statusCode, res.body).toBe(201);
    const id = (res.json() as { id: number }).id;
    const lu = await requete(ctx, m.k, 'GET', `/api/arretes/${id}?debut=${DEBUT}`);
    expect(lu.statusCode, lu.body).toBe(404);
    const liste = await lire<{ id: number }[]>(ctx, m.k, '/api/arretes');
    expect(liste.map((a) => a.id)).not.toContain(id);
  });

  it('CTG-25 : PATCH de Zoé vers controleur_gestion : 200, périmètre vide, case fausse', async () => {
    const m = await monde(ctx);
    const res = await appel(ctx, m.admin).patch(`/api/utilisateurs/${m.zoe.id}`, {
      role: 'controleur_gestion',
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ role: 'controleur_gestion' });
    expect(await lire(ctx, m.admin, url.perimetre(m.zoe.id))).toEqual({
      projets: [],
      peut_enregistrer_arretes: false,
    });
  });
});

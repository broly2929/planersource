// Lot controleur-1 (D-433) : rôle contrôleur de gestion, API. CTG-1 à CTG-16 (docs/tests.md, section « Lot
// controleur-1 »). Valeurs recopiées de SPEC §2 « Rôle contrôleur de gestion, API (controleur-1, D-433) », point 7.
// Lot dette-tests (D-453) : CTG-21 à CTG-25, cas ajoutés au point 7 de controleur-1.
// Lot controleur-2 (D-434) : CTG-17, SPEC §2 « Rôle contrôleur de gestion, écrans (controleur-2, D-434) », point 8.
// Lot controleur-4 (D-513, « lecture de tout ») : plus de périmètre ; CTG-2 à CTG-25 révisés, CTG-26 à CTG-28.
// Lot controleur-3 (D-435) : CTG-18, CTG-19, SPEC §2 « Rôle contrôleur de gestion, changement de rôle », point 2.
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { Role, TestCtx } from './helpers.js';
import { testConfig, useTestApp } from './helpers.js';
import { appel, creerActeur, type Acteur, type Corps } from './lot1-helpers.js';
import {
  creerMondeDroits,
  INTERDIT,
  JOUR,
  lire,
  refusSansEffet,
  requete,
  TOTAUX_COMPLETS,
  type MondeDroits,
} from './droits-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { urlDuJour, urlTaux, urlUnTaux } from './taux-helpers.js';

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
  reglage: (id: number) => `/api/utilisateurs/${id}/reglage-controleur`,
  gantt: (id: number) => `/api/projets/${id}/gantt`,
};

interface Monde extends MondeDroits {
  k: Acteur;
}

/** Monde de D-265 (droits-helpers), feuille de Q à charge vendue 5, contrôleur K. */
async function monde(ctx: TestCtx, arretes = false): Promise<Monde> {
  const m = await creerMondeDroits(ctx, { sansLeader: true });
  const v = await appel(ctx, m.admin).patch(`/api/activites/${m.fq.id}`, { charge_vendue: 5 });
  expect(v.statusCode, v.body).toBe(200);
  const k = await creerActeur(ctx, 'k@ctg.test', CONTROLEUR);
  const res = await requete(ctx, m.admin, 'PUT', url.reglage(k.id), {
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

  it('CTG-2-r1 : réglage : PUT puis GET : { peut_enregistrer_arretes }, faux au départ ; plus de `projets`', async () => {
    const m = await creerMondeDroits(ctx, { sansLeader: true });
    const k = await creerActeur(ctx, 'k@ctg.test', CONTROLEUR);
    expect(await lire(ctx, m.admin, url.reglage(k.id))).toEqual({
      peut_enregistrer_arretes: false,
    });
    const vrai = { peut_enregistrer_arretes: true };
    const res = await requete(ctx, m.admin, 'PUT', url.reglage(k.id), vrai);
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toEqual(vrai);
    expect(await lire(ctx, m.admin, url.reglage(k.id))).toEqual(vrai);
    await refusSansEffet(ctx, 400, () =>
      requete(ctx, m.admin, 'PUT', url.reglage(k.id), { ...vrai, projets: [m.p.id] }),
    );
  });

  it('CTG-3-r1 : réglage : 422 pas un contrôleur, 403 au chef ; base inchangée', async () => {
    const m = await monde(ctx);
    const corpsR = { peut_enregistrer_arretes: true };
    const put = (qui: Acteur, id: number) => () =>
      requete(ctx, qui, 'PUT', url.reglage(id), corpsR);
    const erreur = { erreur: 'Pas un contrôleur de gestion' };
    await refusSansEffet(ctx, 422, put(m.admin, m.chef.id), erreur);
    await refusSansEffet(ctx, 403, put(m.chef, m.k.id), INTERDIT, 'PUT par C');
    await refusSansEffet(ctx, 403, put(m.k, m.k.id), INTERDIT, 'PUT par K');
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.chef, 'GET', url.reglage(m.k.id)),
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

  it('CTG-6-r1 : Gantt de Q : huit clés de totaux ; feuille de Q : charge vendue 5', async () => {
    const m = await monde(ctx);
    const g = await lire<Gantt>(ctx, m.k, url.gantt(m.q.id));
    expect(g.projet.peut_ecrire).toBe(false);
    expect(Object.keys(g.projet.totaux ?? {}).sort()).toEqual(TOTAUX_COMPLETS);
    const fq = g.elements.find((e) => e.id === m.fq.id)!;
    expect(fq.charge_vendue).toBe(5);
    for (const c of CLES_MONTANTS) expect(Object.keys(fq), c).toContain(c);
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

  it('CTG-8-r1 : historique de P et de Q 200', async () => {
    const m = await monde(ctx);
    for (const id of [m.p.id, m.q.id]) await lire(ctx, m.k, `/api/projets/${id}/historique`);
  });

  it('CTG-9-r1 : export des coûts de P et de Q 200, égal à celui de l’administrateur', async () => {
    const m = await monde(ctx);
    for (const id of [m.p.id, m.q.id]) {
      const adresse = `/api/projets/${id}/couts/export`;
      const res = await requete(ctx, m.k, 'GET', adresse);
      expect(res.statusCode, res.body).toBe(200);
      expect(res.body).toBe((await requete(ctx, m.admin, 'GET', adresse)).body);
    }
  });

  it('CTG-10-r1 : GET /api/charge/couts : lignes de P et de Q', async () => {
    const m = await monde(ctx);
    const lu = await lire<{ lignes: { projet_id: number }[] }>(
      ctx,
      m.k,
      `/api/charge/couts?debut=${DEBUT}`,
    );
    const projets = new Set(lu.lignes.map((l) => l.projet_id));
    expect(projets).toEqual(new Set([m.p.id, m.q.id]));
  });

  it('CTG-11-r2 : taux et taux du jour lus, écriture 403 ; export des imputations égal à celui de l’administrateur', async () => {
    const m = await monde(ctx);
    const taux = await lire<{ montant: number }[]>(ctx, m.k, urlTaux(m.alice.id));
    expect(taux.map((t) => t.montant)).toEqual([600]);
    const refusees: [string, 'POST' | 'PATCH' | 'DELETE', string][] = [
      ['création', 'POST', urlTaux(m.alice.id)],
      ['modification', 'PATCH', urlUnTaux(m.tauxAlice.id)],
      ['suppression', 'DELETE', urlUnTaux(m.tauxAlice.id)],
    ];
    for (const [nom, methode, adresse] of refusees) {
      const corpsT = methode === 'POST' ? { debut: '2027-06-01', montant: 1 } : { montant: 1 };
      await refusSansEffet(
        ctx,
        403,
        () => requete(ctx, m.k, methode, adresse, methode === 'DELETE' ? undefined : corpsT),
        INTERDIT,
        nom,
      );
    }
    const duJour = await lire<{ utilisateur_id: number; montant: number | null }[]>(
      ctx,
      m.k,
      urlDuJour(JOUR),
    );
    expect(duJour.find((t) => t.utilisateur_id === m.alice.id)?.montant).toBe(600);
    expect(duJour).toEqual(await lire(ctx, m.admin, urlDuJour(JOUR)));
    const adresse = '/api/imputations/export?du=2027-01-04&au=2027-01-31';
    const e = await requete(ctx, m.k, 'GET', adresse);
    expect(e.statusCode, e.body).toBe(200);
    expect(e.body).toBe((await requete(ctx, m.admin, 'GET', adresse)).body);
    for (const nom of ['Feuille P', 'Feuille Q']) expect(e.body).toContain(nom);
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

  it('CTG-13-r1 : case vraie : arrêté 201, lignes de P et de Q, suppression 403', async () => {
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
    const projets = new Set(lu.lignes.map((l) => l.projet_id));
    expect(projets).toEqual(new Set([m.p.id, m.q.id]));
    await refusSansEffet(
      ctx,
      403,
      () => requete(ctx, m.k, 'DELETE', `/api/arretes/${id}`),
      INTERDIT,
    );
  });

  it('CTG-14-r1 : ancien périmètre en base : sans effet, montants de P et de Q', async () => {
    const m = await monde(ctx);
    await ctx.pool.query(
      'INSERT INTO controleur_perimetre (utilisateur_id, projet_id) VALUES ($1, $2)',
      [m.k.id, m.p.id],
    );
    for (const id of [m.p.id, m.q.id]) {
      const g = await lire<Gantt>(ctx, m.k, url.gantt(id));
      expect(Object.keys(g.projet.totaux ?? {}).sort()).toEqual(TOTAUX_COMPLETS);
    }
  });
  it('CTG-15-r1 : taux du jour des coûts fins et taux figés d’un arrêté : Alice 600', async () => {
    const m = await monde(ctx, true);
    const couts = await lire<{ taux_du_jour: { ressource_id: number; montant: number }[] }>(
      ctx,
      m.k,
      `/api/charge/couts?debut=${DEBUT}`,
    );
    expect(couts.taux_du_jour.find((t) => t.ressource_id === m.alice.id)?.montant).toBe(600);
    const res = await requete(ctx, m.k, 'POST', '/api/arretes', {
      nom: 'Bilan K15',
      date_arrete: '2027-01-15',
    });
    expect(res.statusCode, res.body).toBe(201);
    const id = (res.json() as { id: number }).id;
    const lu = await lire<{
      ressources: { ressource_id: number; taux: unknown; taux_source: unknown }[];
    }>(ctx, m.k, `/api/arretes/${id}?debut=${DEBUT}`);
    const alice = lu.ressources.find((r) => r.ressource_id === m.alice.id)!;
    expect([alice.taux, alice.taux_source]).toEqual([600, 'propre']);
  });

  it('CTG-16-r1 : date client lue : Gantt, planning, jalons et historique de P', async () => {
    const m = await monde(ctx);
    const g = await lire<Gantt>(ctx, m.k, url.gantt(m.p.id));
    expect(g.elements.find((e) => e.id === m.jp.id)?.date_client).toBe('2027-02-01');
    for (const chemin of ['planning', 'jalons', 'activites', 'historique']) {
      const adresse = `/api/projets/${m.p.id}/${chemin}`;
      const lu = await lire(ctx, m.k, adresse);
      expect(lu, chemin).toEqual(await lire(ctx, m.admin, adresse));
      if (chemin !== 'activites') expect(JSON.stringify(lu), chemin).toContain('date_client');
    }
  });
});

describe('Lot controleur-2 : mon réglage (SPEC §2, D-434 point 5, D-513 point 5)', () => {
  const ctx = useTestApp(() => JOUR);

  it('CTG-17-r1 : GET /api/mon-reglage-controleur : K vrai ; C faux ; sans session 401', async () => {
    const m = await monde(ctx, true);
    const adresse = '/api/mon-reglage-controleur';
    expect(await lire(ctx, m.k, adresse)).toEqual({ peut_enregistrer_arretes: true });
    expect(await lire(ctx, m.chef, adresse)).toEqual({ peut_enregistrer_arretes: false });
    const anonyme = await ctx.app.inject({ method: 'GET', url: adresse });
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

  it('CTG-18-r1 : rôle quitté puis repris : périmètre et case effacés (SEC-149)', async () => {
    const m = await monde(ctx, true);
    await ctx.pool.query(
      'INSERT INTO controleur_perimetre (utilisateur_id, projet_id) VALUES ($1, $2)',
      [m.k.id, m.p.id],
    );
    expect(await lignesK(m.k.id)).toBe(2);
    const r1 = await appel(ctx, m.admin).patch(`/api/utilisateurs/${m.k.id}`, {
      role: 'chef_de_projet',
    });
    expect(r1.statusCode, r1.body).toBe(200);
    expect(await lignesK(m.k.id)).toBe(0);
    const r2 = await appel(ctx, m.admin).patch(`/api/utilisateurs/${m.k.id}`, {
      role: 'controleur_gestion',
    });
    expect(r2.statusCode, r2.body).toBe(200);
    expect(await lire(ctx, m.admin, url.reglage(m.k.id))).toEqual({
      peut_enregistrer_arretes: false,
    });
  });

  it('CTG-19-r1 : PATCH refusé (400) : périmètre et case gardés, base inchangée', async () => {
    const m = await monde(ctx, true);
    await ctx.pool.query(
      'INSERT INTO controleur_perimetre (utilisateur_id, projet_id) VALUES ($1, $2)',
      [m.k.id, m.p.id],
    );
    expect(await lignesK(m.k.id)).toBe(2);
    await refusSansEffet(ctx, 400, () =>
      appel(ctx, m.admin).patch(`/api/utilisateurs/${m.k.id}`, {
        role: 'chef_de_projet',
        capacite: -1,
      }),
    );
    expect(await lire(ctx, m.admin, url.reglage(m.k.id))).toEqual({
      peut_enregistrer_arretes: true,
    });
    expect(await lignesK(m.k.id)).toBe(2);
  });

  it('CTG-20-r1 : suppression du contrôleur : périmètre et case effacés (SEC-150)', async () => {
    const m = await monde(ctx, true);
    await ctx.pool.query(
      'INSERT INTO controleur_perimetre (utilisateur_id, projet_id) VALUES ($1, $2)',
      [m.k.id, m.p.id],
    );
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

  it('CTG-22-r2 : export du Pilotage en Coût : lignes de P et de Q', async () => {
    const m = await monde(ctx);
    const res = await requete(
      ctx,
      m.k,
      'GET',
      `/api/pilotage/export?debut=${DEBUT}&affichage=cout&regroupement=projet`,
    );
    expect(res.statusCode, res.body).toBe(200);
    const codes = new Set(
      res.body
        .split('\r\n')
        .slice(1)
        .filter((l) => l !== '')
        .map((l) => l.split(';')[0]!.split(' · ')[0]),
    );
    for (const c of ['PDR', 'QDR']) expect(codes.has(c), c).toBe(true);
  });

  it('CTG-23-r1 : taux d’une équipe et montée en compétence lus ; écriture 403', async () => {
    const m = await monde(ctx);
    const adresse = `/api/equipes/${m.equipe.id}/taux`;
    const taux = await lire<{ montant: number }[]>(ctx, m.k, adresse);
    expect(taux.map((t) => t.montant)).toEqual([400]);
    const nouveau = { debut: '2028-01-01', montant: 1 };
    await refusSansEffet(ctx, 403, () => requete(ctx, m.k, 'POST', adresse, nouveau), INTERDIT);
    const efficacites = `/api/utilisateurs/${m.alice.id}/efficacites`;
    const pose = await appel(ctx, m.admin).post(efficacites, { debut: '2027-01-01', valeur: 0.5 });
    expect(pose.statusCode, pose.body).toBe(201);
    expect(await lire(ctx, m.k, efficacites)).toEqual(await lire(ctx, m.admin, efficacites));
  });

  it('CTG-24-r1 : arrêté de H (lignes de Q seules) : lu par K, dans sa liste', async () => {
    const m = await monde(ctx, true);
    const res = await requete(ctx, m.horsPortee, 'POST', '/api/arretes', {
      nom: 'Bilan H',
      date_arrete: '2027-01-15',
    });
    expect(res.statusCode, res.body).toBe(201);
    const id = (res.json() as { id: number }).id;
    const lu = await requete(ctx, m.k, 'GET', `/api/arretes/${id}?debut=${DEBUT}`);
    expect(lu.statusCode, lu.body).toBe(200);
    const liste = await lire<{ id: number }[]>(ctx, m.k, '/api/arretes');
    expect(liste.map((a) => a.id)).toContain(id);
  });

  it('CTG-25-r1 : PATCH de Zoé vers controleur_gestion : 200, case fausse', async () => {
    const m = await monde(ctx);
    const res = await appel(ctx, m.admin).patch(`/api/utilisateurs/${m.zoe.id}`, {
      role: 'controleur_gestion',
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json()).toMatchObject({ role: 'controleur_gestion' });
    expect(await lire(ctx, m.admin, url.reglage(m.zoe.id))).toEqual({
      peut_enregistrer_arretes: false,
    });
  });
});

// Lot controleur-4 (D-513) : le contrôleur ne modifie rien. Toute route d'écriture de l'API est rangée ici.
describe('Lot controleur-4 : aucune écriture (SPEC §2, D-513 point 6)', () => {
  const ctx = useTestApp(() => JOUR);

  /** Permises : ce qui n'appartient qu'à lui, et le bilan (case, CTG-12 et CTG-13). */
  const PERMISES = [
    'POST /api/auth/login',
    'POST /api/auth/logout',
    'POST /api/auth/mot-de-passe',
    'PATCH /api/auth/langue',
    'PATCH /api/auth/mode',
    'POST /api/modeles-vue',
    'PATCH /api/modeles-vue/:id',
    'DELETE /api/modeles-vue/:id',
    'POST /api/vues-sur-mesure',
    'PATCH /api/vues-sur-mesure/:id',
    'DELETE /api/vues-sur-mesure/:id',
  ];

  /** Toutes les routes d'écriture que l'application enregistre : « MÉTHODE adresse ». */
  async function routesEcriture(): Promise<string[]> {
    const trouvees = new Set<string>();
    const app = buildApp({ pool: ctx.pool, config: testConfig() });
    app.addHook('onRoute', (route) => {
      for (const methode of [route.method].flat()) {
        if (!['GET', 'HEAD', 'OPTIONS'].includes(methode)) trouvees.add(`${methode} ${route.url}`);
      }
    });
    await app.ready();
    await app.close();
    return [...trouvees];
  }

  it('CTG-26-r4 : chaque route d’écriture, avec de vrais identifiants : refus, base inchangée', async () => {
    const m = await monde(ctx);
    const cree = async (adresse: string, corpsC: Corps) => {
      const res = await appel(ctx, m.admin).post(adresse, corpsC);
      expect(res.statusCode, `${adresse} ${res.body}`).toBe(201);
      return (res.json() as { id: number }).id;
    };
    const un = async (sql: string) => {
      const { rows } = await ctx.pool.query<{ id: number }>(sql);
      expect(rows.length, sql).toBeGreaterThan(0);
      return rows[0]!.id;
    };
    const alice = `/api/utilisateurs/${m.alice.id}`;
    const ids: Record<string, number> = {
      projets: m.p.id,
      activites: m.fp.id,
      elements: m.fp.id,
      jalons: m.jp.id,
      utilisateurs: m.alice.id,
      equipes: m.equipe.id,
      feuilles: m.feuilleAlice,
      assignations: m.aliceFp.id,
      taux: m.tauxAlice.id,
      'taux-equipe': m.tauxEquipe.id,
      affectations: await un('SELECT id FROM affectation_projet ORDER BY id LIMIT 1'),
      dependances: await un('SELECT id FROM dependance ORDER BY id LIMIT 1'),
      calendriers: await un('SELECT id FROM calendrier ORDER BY id LIMIT 1'),
      references: await cree(`/api/projets/${m.p.id}/references`, { nom: 'R' }),
      situations: await cree(`${alice}/situations`, { debut: '2027-01-01', statut: 'interne' }),
      efficacites: await cree(`${alice}/efficacites`, { debut: '2027-01-01', valeur: 0.5 }),
      absences: await cree('/api/absences', {
        ressource_id: m.alice.id,
        debut: '2027-03-01',
        fin: '2027-03-01',
        portion: 'journee',
        motif: 'conge',
      }),
      'champs-libres': await cree('/api/champs-libres', { nom: 'Badge' }),
      arretes: await cree('/api/arretes', { nom: 'Bilan A', date_arrete: '2027-01-15' }),
      // connexion entre instances (SPEC §14)
      'jetons-instance': await un(
        `INSERT INTO jeton_instance (nom, jeton_hash, expire_le) VALUES ('B', repeat('a', 64), '2027-12-31')
         RETURNING id`,
      ),
      'instances-distantes': await un(
        `INSERT INTO instance_distante (nom, adresse, jeton_chiffre)
         VALUES ('A', 'https://a.example.test', 'x') RETURNING id`,
      ),
    };
    ids['liens-distants'] = await un(
      `INSERT INTO lien_distant (element_id, nature, instance_id, distant_id)
       VALUES (${m.fp.id}, 'jalon', ${ids['instances-distantes']!}, 1) RETURNING id`,
    );
    const corpsDe: Record<string, Corps> = {
      'POST /api/absences': {
        ressource_id: m.alice.id,
        debut: '2027-04-01',
        fin: '2027-04-01',
        portion: 'journee',
        motif: 'conge',
      },
      'POST /api/projets/:id/copie': { nom: 'Copie', code: 'CTC', date_debut: '2027-01-04' },
      'PUT /api/feuilles': {
        lignes: [
          { assignation_id: m.aliceFp.id, imputations: [{ jour: '2027-01-12', charge: 1 }] },
        ],
      },
    };
    // La feuille d'un tiers n'existe pas pour lui (SPEC, point 6).
    const attendu = (route: string) =>
      route.startsWith('POST /api/feuilles/:id/') ? 404 : route === 'PUT /api/feuilles' ? 422 : 403;
    const routes = await routesEcriture();
    expect(routes.length).toBeGreaterThan(75);
    expect(routes).toContain('PUT /api/parametres/logo/clair');
    for (const permise of PERMISES) expect(routes).toContain(permise);
    const avant = await empreinte(ctx);
    const ecarts: string[] = [];
    for (const route of routes.filter((x) => !PERMISES.includes(x))) {
      const [methode, modele] = route.split(' ') as ['POST', string];
      const famille = modele.split('/')[2]!;
      if (modele.includes(':id')) expect(ids[famille], route).toBeDefined();
      const adresse =
        modele.replace(':id', String(ids[famille])).replace(':jour', '2027-01-01') +
        (route === 'PUT /api/feuilles' ? `?semaine=2027-01-11` : '');
      const res = await requete(
        ctx,
        m.k,
        methode,
        adresse,
        (methode as string) === 'DELETE' ? undefined : (corpsDe[route] ?? {}),
      );
      if (res.statusCode !== attendu(route))
        ecarts.push(`${route} : ${res.statusCode} ${res.body}`);
    }
    expect(ecarts).toEqual([]);
    expect(await empreinte(ctx)).toEqual(avant);
  });
});

describe('Lot controleur-4 : absences et bilans (SPEC §2, D-513 points 1 et 8)', () => {
  const ctx = useTestApp(() => JOUR);

  it('CTG-27-r1 : absences d’autrui sans motif ; les siennes avec ; administrateur avec, chef sans (D-531)', async () => {
    const m = await monde(ctx);
    await ctx.pool.query('UPDATE utilisateur SET est_ressource = true WHERE id = $1', [m.k.id]);
    for (const [id, motif] of [
      [m.alice.id, 'conge'],
      [m.k.id, 'formation'],
    ]) {
      await ctx.pool.query(
        `INSERT INTO absence (ressource_id, debut, fin, portion, motif)
         VALUES ($1, '2027-03-01', '2027-03-01', 'journee', $2)`,
        [id, motif],
      );
    }
    const lues = await lire<Corps[]>(ctx, m.k, '/api/absences?du=2027-01-01&au=2027-12-31');
    const de = (id: number) => lues.find((a) => a.ressource_id === id)!;
    expect(de(m.alice.id)).toMatchObject({ debut: '2027-03-01', portion: 'journee' });
    expect(de(m.alice.id)).not.toHaveProperty('motif');
    expect(de(m.k.id)).toHaveProperty('motif', 'formation');
    const seule = await lire<Corps[]>(
      ctx,
      m.k,
      `/api/absences?ressource_id=${m.alice.id}&du=2027-01-01&au=2027-12-31`,
    );
    expect(seule).toHaveLength(1);
    expect(seule[0]).not.toHaveProperty('motif');
    for (const qui of [m.admin, m.chef]) {
      const autres = await lire<Corps[]>(
        ctx,
        qui,
        `/api/absences?ressource_id=${m.alice.id}&du=2027-01-01&au=2027-12-31`,
      );
      if (qui === m.admin) expect(autres[0]).toHaveProperty('motif', 'conge');
      else expect(autres[0]).not.toHaveProperty('motif');
    }
  });

  it('CTG-28 : bilan dont les projets n’existent plus : dans sa liste, lu comme par l’administrateur', async () => {
    const m = await monde(ctx);
    const res = await requete(ctx, m.admin, 'POST', '/api/arretes', {
      nom: 'Bilan A',
      date_arrete: '2027-01-15',
    });
    expect(res.statusCode, res.body).toBe(201);
    const id = (res.json() as { id: number }).id;
    await ctx.pool.query('DELETE FROM arrete_ligne WHERE arrete_id = $1 AND projet_id <> $2', [
      id,
      m.q.id,
    ]);
    await ctx.pool.query('UPDATE arrete_ligne SET projet_id = 999999 WHERE arrete_id = $1', [id]);
    const adresse = `/api/arretes/${id}?debut=${DEBUT}`;
    expect(await lire(ctx, m.k, adresse)).toEqual(await lire(ctx, m.admin, adresse));
    const liste = await lire<{ id: number }[]>(ctx, m.k, '/api/arretes');
    expect(liste.map((a) => a.id)).toContain(id);
  });
});

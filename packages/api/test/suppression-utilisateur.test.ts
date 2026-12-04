// Suppression d'un utilisateur (D-326) : SUP-1 à SUP-18. Valeurs recopiées de SPEC §2 « Suppression d'un utilisateur
// (suppression-utilisateur, D-326) », points 1 à 6. Tout refus : empreinte de la base relue, inchangée.
import { describe, expect, it } from 'vitest';
import { libelleUtilisateur } from '../src/db/utilisateurs.js';
import { supprimerUtilisateur } from '../src/planning/suppression-utilisateur.js';
import { login, MOT_DE_PASSE, useTestApp, type TestCtx } from './helpers.js';
import {
  affecter,
  appel,
  corps,
  creerActeur,
  creerProjet,
  liste,
  type Acteur,
  type Corps,
} from './lot1-helpers.js';
import { creerActivite, creerAssignation, type Objet } from './lot1-t2-helpers.js';
import { LEADER } from './droits-helpers.js';
import { empreinte } from './lot2a-helpers.js';
import { coutsLus, planLu } from './lecture-service.js';

const supprimer = (ctx: TestCtx, par: Acteur | undefined, id: number | string) =>
  appel(ctx, par).delete(`/api/utilisateurs/${id}`);

/** Refus : code, corps partiel attendu, empreinte (sessions comprises) inchangée. */
async function refus(
  ctx: TestCtx,
  envoi: () => ReturnType<typeof supprimer>,
  code: number,
  attendu?: Record<string, unknown>,
  libelle = '',
): Promise<void> {
  const sessions = async () =>
    (await ctx.pool.query<{ n: number }>('SELECT count(*)::int AS n FROM session')).rows[0]!.n;
  const avant = await empreinte(ctx);
  const nbSessions = await sessions();
  const res = await envoi();
  expect(res.statusCode, `${libelle} ${res.body}`).toBe(code);
  if (attendu) expect(res.json(), libelle).toMatchObject(attendu);
  expect(await empreinte(ctx), libelle).toEqual(avant);
  expect(await sessions(), `${libelle} sessions`).toBe(nbSessions);
}

interface MondeSup {
  admin: Acteur;
  chef: Acteur;
  leader: Acteur;
  alice: Acteur;
  bob: Acteur;
  p1: Objet;
  analyse: Objet;
  /** Assignation d'Alice : réel 2, reste 0 (activité finie), imputée le 2027-01-15. */
  aAnalyse: Objet;
}

async function nommer(ctx: TestCtx, id: number, nom: string): Promise<void> {
  await ctx.pool.query('UPDATE utilisateur SET nom = $2 WHERE id = $1', [id, nom]);
}

/** Alice : ressource sans travail en cours (réel 2 j le 2027-01-15, reste 0, feuille validée). Chef C dirige P1. */
async function monde(ctx: TestCtx): Promise<MondeSup> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const chef = await creerActeur(ctx, 'chef@example.test', 'chef_de_projet');
  const leader = await creerActeur(ctx, 'leader@example.test', LEADER);
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const bob = await creerActeur(ctx, 'bob@example.test', 'ressource', true);
  await nommer(ctx, chef.id, 'Chef C');
  await nommer(ctx, alice.id, 'Alice');
  await nommer(ctx, bob.id, 'Bob');
  const p1 = await creerProjet(ctx, admin, { code: 'P1', nom: 'Projet un', chef_id: chef.id });
  await affecter(ctx, p1.id, alice.id);
  await affecter(ctx, p1.id, bob.id);
  const analyse = await creerActivite(ctx, admin, p1.id, { nom: 'Analyse' });
  const aAnalyse = await creerAssignation(ctx, admin, analyse.id, alice.id, { charge_assignee: 2 });
  await ctx.pool.query(
    'UPDATE assignation SET charge_reelle = 2, reste_a_faire = 0 WHERE id = $1',
    [aAnalyse.id],
  );
  await ctx.pool.query(
    "INSERT INTO imputation (assignation_id, jour, charge) VALUES ($1, '2027-01-15', 2)",
    [aAnalyse.id],
  );
  await ctx.pool.query(
    "INSERT INTO feuille_temps (ressource_id, lundi, statut) VALUES ($1, '2027-01-11', 'validee')",
    [alice.id],
  );
  return { admin, chef, leader, alice, bob, p1, analyse, aAnalyse };
}

interface LigneUtilisateur {
  nom: string;
  role: string;
  est_ressource: boolean;
  equipe_id: number | null;
  calendrier_id: number;
  actif: boolean;
  supprime_le: Date | null;
  login: string | null;
  email: string | null;
  mot_de_passe_hash: string | null;
}

async function ligne(ctx: TestCtx, id: number): Promise<LigneUtilisateur> {
  const { rows } = await ctx.pool.query<LigneUtilisateur>(
    `SELECT nom, role, est_ressource, equipe_id, calendrier_id, actif, supprime_le, login, email,
            mot_de_passe_hash FROM utilisateur WHERE id = $1`,
    [id],
  );
  return rows[0]!;
}

async function nbSessions(ctx: TestCtx, id: number): Promise<number> {
  const { rows } = await ctx.pool.query<{ n: number }>(
    'SELECT count(*)::int AS n FROM session WHERE utilisateur_id = $1',
    [id],
  );
  return rows[0]!.n;
}

describe("suppression d'un utilisateur (D-326)", () => {
  const ctx = useTestApp();

  it('SUP-1 : 204, ligne gardée, identifiants effacés, sessions supprimées, historique', async () => {
    const m = await monde(ctx);
    const avant = await ligne(ctx, m.alice.id);
    expect(await nbSessions(ctx, m.alice.id)).toBe(1);
    const res = await supprimer(ctx, m.admin, m.alice.id);
    expect(res.statusCode, res.body).toBe(204);
    expect(res.body).toBe('');
    const apres = await ligne(ctx, m.alice.id);
    expect(apres.supprime_le).not.toBeNull();
    expect(apres).toMatchObject({
      nom: 'Alice',
      role: avant.role,
      est_ressource: true,
      equipe_id: avant.equipe_id,
      calendrier_id: avant.calendrier_id,
      actif: false,
      login: null,
      email: null,
      mot_de_passe_hash: null,
    });
    expect(await nbSessions(ctx, m.alice.id)).toBe(0);
    // Ancien cookie : plus de session.
    expect((await appel(ctx, m.alice).get('/api/auth/me')).statusCode).toBe(401);
    // Historique : une entrée « suppression », auteur = l'administrateur.
    const { rows } = await ctx.pool.query(
      "SELECT utilisateur_id, entite, entite_id, operation, ancienne_valeur, nouvelle_valeur FROM historique WHERE entite = 'utilisateur'",
    );
    expect(rows).toEqual([
      {
        utilisateur_id: m.admin.id,
        entite: 'utilisateur',
        entite_id: m.alice.id,
        operation: 'suppression',
        ancienne_valeur: { id: m.alice.id, nom: 'Alice', role: 'ressource' },
        nouvelle_valeur: null,
      },
    ]);
  });

  it('SUP-2 : connexion impossible comme un identifiant inconnu ; email et identifiant réutilisables', async () => {
    const m = await monde(ctx);
    expect((await supprimer(ctx, m.admin, m.alice.id)).statusCode).toBe(204);
    const inconnu = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'inconnu@example.test', mot_de_passe: MOT_DE_PASSE },
    });
    const supprime = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'alice@example.test', mot_de_passe: MOT_DE_PASSE },
    });
    expect(supprime.statusCode).toBe(401);
    expect(supprime.body).toBe(inconnu.body);
    expect((await login(ctx.app, 'alice@example.test')).status).toBe(401);
    const neuf = await appel(ctx, m.admin).post('/api/utilisateurs', {
      nom: 'Alice bis',
      email: 'alice@example.test',
      login: 'alice@example.test',
      mot_de_passe: MOT_DE_PASSE,
      role: 'ressource',
    });
    expect(neuf.statusCode, neuf.body).toBe(201);
    expect((await login(ctx.app, 'alice@example.test')).status).toBe(200);
  });

  it("SUP-3 : refus d'accès et identifiants invalides, base inchangée", async () => {
    const m = await monde(ctx);
    await refus(ctx, () => supprimer(ctx, undefined, m.alice.id), 401, undefined, 'sans session');
    await refus(ctx, () => supprimer(ctx, m.chef, m.alice.id), 403, undefined, 'chef');
    await refus(ctx, () => supprimer(ctx, m.leader, m.alice.id), 403, undefined, 'leader');
    await refus(ctx, () => supprimer(ctx, m.bob, m.alice.id), 403, undefined, 'ressource');
    await refus(ctx, () => supprimer(ctx, m.admin, 999999), 404, undefined, 'inconnu');
    await refus(
      ctx,
      () => supprimer(ctx, m.admin, '99999999999999999999'),
      404,
      undefined,
      'hors plage',
    );
    await refus(ctx, () => supprimer(ctx, m.admin, 'abc'), 404, undefined, 'mal formé');
    expect((await supprimer(ctx, m.admin, m.alice.id)).statusCode).toBe(204);
    await refus(ctx, () => supprimer(ctx, m.admin, m.alice.id), 404, undefined, 'déjà supprimé');
  });

  it("SUP-4 : l'administrateur ne se supprime pas lui-même (422 soi_meme)", async () => {
    const m = await monde(ctx);
    await creerActeur(ctx, 'admin2@example.test', 'administrateur');
    await refus(ctx, () => supprimer(ctx, m.admin, m.admin.id), 422, { code: 'soi_meme' });
  });

  it('SUP-5 : dernier administrateur actif refusé ; avec un second administrateur actif, supprimé', async () => {
    const m = await monde(ctx);
    const avant = await empreinte(ctx);
    // L'acteur du service n'est pas administrateur : la cible est le seul administrateur actif.
    const refuse = await supprimerUtilisateur(ctx.pool, m.chef.id, m.admin.id);
    expect(refuse).toMatchObject({ refus: 'dernier_administrateur' });
    expect(await empreinte(ctx)).toEqual(avant);
    const second = await creerActeur(ctx, 'admin2@example.test', 'administrateur');
    const res = await supprimer(ctx, m.admin, second.id);
    expect(res.statusCode, res.body).toBe(204);
    // Un administrateur inactif ne compte pas : le seul administrateur actif reste protégé.
    const inactif = await creerActeur(ctx, 'admin3@example.test', 'administrateur');
    await ctx.pool.query('UPDATE utilisateur SET actif = false WHERE id = $1', [inactif.id]);
    expect(await supprimerUtilisateur(ctx.pool, m.chef.id, m.admin.id)).toMatchObject({
      refus: 'dernier_administrateur',
    });
  });

  it("SUP-6 : chef d'un projet (clos, modèle, sous-projet compris) : 422 utilisateur_bloque", async () => {
    const m = await monde(ctx);
    const clos = await creerProjet(ctx, m.admin, {
      code: 'P0',
      nom: 'Projet zéro',
      chef_id: m.chef.id,
    });
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [clos.id]);
    const sous = await creerProjet(ctx, m.admin, {
      code: 'P1.1',
      nom: 'Sous un',
      chef_id: m.chef.id,
      parent_id: m.p1.id,
    });
    const res = await supprimer(ctx, m.admin, m.chef.id);
    expect(res.statusCode, res.body).toBe(422);
    expect(corps(res)).toMatchObject({ code: 'utilisateur_bloque' });
    expect(corps(res).motifs).toEqual({
      chef_projet: [
        { id: clos.id, code: 'P0', nom: 'Projet zéro' },
        { id: m.p1.id, code: 'P1', nom: 'Projet un' },
        { id: sous.id, code: 'P1.1', nom: 'Sous un' },
      ],
    });
    await refus(ctx, () => supprimer(ctx, m.admin, m.chef.id), 422, { code: 'utilisateur_bloque' });
  });

  it('SUP-7 : reste à faire sur une activité non close ; reste 0 ou activité close : pas bloquant', async () => {
    const m = await monde(ctx);
    const suite = await creerActivite(ctx, m.admin, m.p1.id, { nom: 'Suite' });
    const aSuite = await creerAssignation(ctx, m.admin, suite.id, m.bob.id, { charge_assignee: 3 });
    await ctx.pool.query('UPDATE assignation SET reste_a_faire = 3 WHERE id = $1', [aSuite.id]);
    const res = await supprimer(ctx, m.admin, m.bob.id);
    expect(res.statusCode, res.body).toBe(422);
    expect(corps(res).motifs).toEqual({
      reste_a_faire: {
        activites: [
          {
            id: suite.id,
            wbs: '2',
            nom: 'Suite',
            projet_id: m.p1.id,
            projet_code: 'P1',
            reste: 3,
          },
        ],
        total: 3,
      },
    });
    await refus(ctx, () => supprimer(ctx, m.admin, m.bob.id), 422, { code: 'utilisateur_bloque' });
    // Activité close : le reste ne bloque plus.
    await ctx.pool.query('UPDATE activite SET close = true WHERE id = $1', [suite.id]);
    expect((await supprimer(ctx, m.admin, m.bob.id)).statusCode).toBe(204);
  });

  it('SUP-8 : feuille soumise non validée ; brouillon, rejetée et validée : pas bloquant', async () => {
    const m = await monde(ctx);
    await ctx.pool.query(
      "INSERT INTO feuille_temps (ressource_id, lundi, statut) VALUES ($1, '2027-02-01', 'brouillon'), ($1, '2027-02-08', 'rejetee')",
      [m.alice.id],
    );
    await ctx.pool.query(
      "INSERT INTO feuille_temps (ressource_id, lundi, statut) VALUES ($1, '2027-01-18', 'soumise'), ($1, '2027-01-04', 'soumise')",
      [m.alice.id],
    );
    const res = await supprimer(ctx, m.admin, m.alice.id);
    expect(res.statusCode, res.body).toBe(422);
    expect(corps(res).motifs).toEqual({
      feuille_soumise: [{ lundi: '2027-01-04' }, { lundi: '2027-01-18' }],
    });
    await refus(ctx, () => supprimer(ctx, m.admin, m.alice.id), 422, {
      code: 'utilisateur_bloque',
    });
    await ctx.pool.query("UPDATE feuille_temps SET statut = 'validee' WHERE ressource_id = $1", [
      m.alice.id,
    ]);
    expect((await supprimer(ctx, m.admin, m.alice.id)).statusCode).toBe(204);
  });

  it('SUP-9 : les trois motifs ensemble, puis 204 après correction', async () => {
    const m = await monde(ctx);
    // Un chef de projet ressource : chef de P2, reste à faire sur P1, feuille soumise.
    const cr = await creerActeur(ctx, 'cr@example.test', 'chef_de_projet', true);
    await nommer(ctx, cr.id, 'Chef R');
    const p2 = await creerProjet(ctx, m.admin, { code: 'P2', nom: 'Projet deux', chef_id: cr.id });
    await affecter(ctx, m.p1.id, cr.id);
    const suite = await creerActivite(ctx, m.admin, m.p1.id, { nom: 'Suite' });
    const aSuite = await creerAssignation(ctx, m.admin, suite.id, cr.id, { charge_assignee: 2 });
    await ctx.pool.query('UPDATE assignation SET reste_a_faire = 2 WHERE id = $1', [aSuite.id]);
    await ctx.pool.query(
      "INSERT INTO feuille_temps (ressource_id, lundi, statut) VALUES ($1, '2027-01-11', 'soumise')",
      [cr.id],
    );
    const res = await supprimer(ctx, m.admin, cr.id);
    expect(res.statusCode, res.body).toBe(422);
    const motifs = corps(res).motifs as Corps;
    expect(Object.keys(motifs).sort()).toEqual(['chef_projet', 'feuille_soumise', 'reste_a_faire']);
    expect(motifs.chef_projet).toEqual([{ id: p2.id, code: 'P2', nom: 'Projet deux' }]);
    await refus(ctx, () => supprimer(ctx, m.admin, cr.id), 422, { code: 'utilisateur_bloque' });
    // Corrections : chef changé, activité finie, feuille validée.
    await ctx.pool.query('UPDATE projet SET chef_id = $2 WHERE id = $1', [p2.id, m.chef.id]);
    await ctx.pool.query('UPDATE assignation SET reste_a_faire = 0 WHERE id = $1', [aSuite.id]);
    await ctx.pool.query("UPDATE feuille_temps SET statut = 'validee' WHERE ressource_id = $1", [
      cr.id,
    ]);
    expect((await supprimer(ctx, m.admin, cr.id)).statusCode).toBe(204);
  });

  it("SUP-10 : absent de l'écran Utilisateurs, de l'annuaire et des choix ; jamais réactivé", async () => {
    const m = await monde(ctx);
    expect((await supprimer(ctx, m.admin, m.alice.id)).statusCode).toBe(204);
    const utilisateurs = liste(await appel(ctx, m.admin).get('/api/utilisateurs'));
    expect(utilisateurs.map((u) => u.id)).not.toContain(m.alice.id);
    const annuaire = liste(await appel(ctx, m.admin).get('/api/annuaire'));
    expect(annuaire.map((u) => u.id)).not.toContain(m.alice.id);
    // Choix refusés comme pour un utilisateur inconnu ou inactif : base inchangée.
    const p3 = await creerProjet(ctx, m.admin, {
      code: 'P3',
      nom: 'Projet trois',
      chef_id: m.chef.id,
    });
    const autre = await creerActivite(ctx, m.admin, m.p1.id, { nom: 'Autre' });
    const chefD = await creerActeur(ctx, 'chefd@example.test', 'chef_de_projet');
    expect((await supprimer(ctx, m.admin, chefD.id)).statusCode).toBe(204);
    await refus(
      ctx,
      () => appel(ctx, m.admin).patch(`/api/projets/${p3.id}`, { chef_id: chefD.id }),
      422,
      undefined,
      'chef de projet',
    );
    const aff = await appel(ctx, m.admin).post(`/api/projets/${p3.id}/affectations`, {
      ressource_id: m.alice.id,
    });
    expect([409, 422], aff.body).toContain(aff.statusCode);
    await refus(
      ctx,
      () =>
        appel(ctx, m.admin).post(`/api/activites/${autre.id}/assignations`, {
          ressource_id: m.alice.id,
          charge_assignee: 1,
        }),
      422,
      undefined,
      'assignation',
    );
    // Saisie pour autrui : lecture permise (feuilles passées), écriture et changement de statut refusés.
    expect(
      (await appel(ctx, m.admin).get(`/api/feuilles?semaine=2027-01-11&ressource_id=${m.alice.id}`))
        .statusCode,
    ).toBe(200);
    await refus(
      ctx,
      () =>
        ctx.app.inject({
          method: 'PUT',
          url: `/api/feuilles?semaine=2027-01-11&ressource_id=${m.alice.id}`,
          headers: { cookie: m.admin.cookie },
          payload: { lignes: [] },
        }),
      404,
      undefined,
      'saisie pour autrui',
    );
    const { rows: fs } = await ctx.pool.query<{ id: number }>(
      'SELECT id FROM feuille_temps WHERE ressource_id = $1',
      [m.alice.id],
    );
    await refus(
      ctx,
      () => appel(ctx, m.admin).post(`/api/feuilles/${fs[0]!.id}/devalider`),
      404,
      undefined,
      'dévalidation',
    );
    // Jamais réactivé : plus aucune route ne la trouve.
    await refus(
      ctx,
      () => appel(ctx, m.admin).patch(`/api/utilisateurs/${m.alice.id}`, { actif: true }),
      404,
      undefined,
      'réactivation',
    );
  });

  it('SUP-11 : annuaire avec les supprimés : supprime vrai, actif faux, nom libellé', async () => {
    const m = await monde(ctx);
    expect((await supprimer(ctx, m.admin, m.alice.id)).statusCode).toBe(204);
    const avec = liste(await appel(ctx, m.bob).get('/api/annuaire?supprimes=inclus'));
    const alice = avec.find((u) => u.id === m.alice.id);
    expect(alice).toMatchObject({ nom: 'Alice (supprimé)', actif: false, supprime: true });
    const bob = avec.find((u) => u.id === m.bob.id);
    expect(bob).toMatchObject({ nom: 'Bob', supprime: false });
    const sans = liste(await appel(ctx, m.bob).get('/api/annuaire'));
    expect(sans.find((u) => u.id === m.alice.id)).toBeUndefined();
  });

  it('SUP-12 : plan de charge et vue de charge : « Alice (supprimé) » seulement sur les mois à charge', async () => {
    const m = await monde(ctx);
    expect((await supprimer(ctx, m.admin, m.alice.id)).statusCode).toBe(204);
    const noms = async (url: string) =>
      (
        (url.startsWith('/api/plan-de-charge')
          ? // Lecture par `GET /api/charge` (D-361).
            await planLu(ctx, m.admin, url.slice(url.indexOf('?')))
          : corps(await appel(ctx, m.admin).get(url))
        ).ressources as Corps[]
      ).map((r) => r.nom);
    expect(await noms('/api/plan-de-charge?debut=2027-01')).toContain('Alice (supprimé)');
    expect(await noms('/api/charge?debut=2027-01')).toContain('Alice (supprimé)');
    // Période sans charge : absente.
    expect(await noms('/api/plan-de-charge?debut=2028-01')).not.toContain('Alice (supprimé)');
    expect(await noms('/api/plan-de-charge?debut=2028-01')).not.toContain('Alice');
  });

  it('SUP-13 : Coûts et leur export CSV : « Alice (supprimé) »', async () => {
    const m = await monde(ctx);
    expect((await supprimer(ctx, m.admin, m.alice.id)).statusCode).toBe(204);
    // Lecture par `GET /api/charge/couts`, `GET /api/charge` et l'export du tableau (D-361).
    const couts = await coutsLus(ctx, m.admin, '?debut=2027-01');
    const ressources = couts.projets.flatMap((p) => p.ressources);
    expect(ressources.map((r) => r.nom)).toContain('Alice (supprimé)');
    const csv = await appel(ctx, m.admin).get(
      '/api/pilotage/export?debut=2027-01&affichage=cout&regroupement=projet',
    );
    expect(csv.statusCode).toBe(200);
    expect(csv.body).toContain('Alice (supprimé)');
    expect(csv.body).not.toContain('(supprimé) (inactif)');
    const plan = await appel(ctx, m.admin).get(
      '/api/pilotage/export?debut=2027-01&affichage=charge&regroupement=ressource',
    );
    expect(plan.statusCode).toBe(200);
    expect(plan.body).toContain('Alice (supprimé);');
    expect(plan.body).not.toContain('(inactif)');
  });

  it("SUP-14 : auteur d'une version et dernier calcul : « (supprimé) » ; ligne absente : nom null", async () => {
    const m = await monde(ctx);
    const auteur = await creerActeur(ctx, 'auteur@example.test', 'administrateur');
    await nommer(ctx, auteur.id, 'Auteur A');
    const v = await appel(ctx, auteur).post(`/api/projets/${m.p1.id}/references`, {
      nom: 'Initiale',
    });
    expect(v.statusCode, v.body).toBe(201);
    const calcul = await appel(ctx, auteur).post('/api/calcul', {});
    expect(calcul.statusCode, calcul.body).toBe(200);
    expect((await supprimer(ctx, m.admin, auteur.id)).statusCode).toBe(204);
    const versions = liste(await appel(ctx, m.admin).get(`/api/projets/${m.p1.id}/references`));
    expect(versions[0]).toMatchObject({ nom: 'Initiale', auteur: 'Auteur A (supprimé)' });
    const ecart = corps(
      await appel(ctx, m.admin).get(`/api/ecarts?projet=${m.p1.id}&reference=${versions[0]!.id}`),
    );
    expect(ecart.reference).toMatchObject({ auteur: 'Auteur A (supprimé)' });
    const dernier = corps(await appel(ctx, m.admin).get('/api/calcul/dernier'));
    expect(dernier.dernier).toMatchObject({
      utilisateur_id: auteur.id,
      nom: 'Auteur A (supprimé)',
    });
    // Ligne `dernier_calcul` dont l'utilisateur est absent : nom null (D-318, inchangé).
    await ctx.pool.query('UPDATE dernier_calcul SET utilisateur_id = NULL');
    const absent = corps(await appel(ctx, m.admin).get('/api/calcul/dernier'));
    expect(absent.dernier).toMatchObject({ utilisateur_id: null, nom: null });
  });

  it('SUP-15 : export des imputations, Gantt, validations : « Alice (supprimé) »', async () => {
    const m = await monde(ctx);
    expect((await supprimer(ctx, m.admin, m.alice.id)).statusCode).toBe(204);
    const csv = await appel(ctx, m.admin).get(
      '/api/imputations/export?du=2027-01-11&au=2027-01-17',
    );
    expect(csv.statusCode, csv.body).toBe(200);
    expect(csv.body).toContain('Alice (supprimé)');
    const gantt = corps(await appel(ctx, m.admin).get(`/api/projets/${m.p1.id}/gantt`));
    const el = (gantt.elements as Corps[]).find((e) => e.id === m.analyse.id)!;
    expect((el.assignations as Corps[]).map((a) => a.nom)).toEqual(['Alice (supprimé)']);
    const val = corps(await appel(ctx, m.admin).get('/api/validations?semaine=2027-01-11'));
    expect((val.feuilles as Corps[]).map((f) => f.ressource_nom)).toEqual(['Alice (supprimé)']);
  });

  it('SUP-16 : historique transversal ; données passées gardées telles quelles', async () => {
    const m = await monde(ctx);
    await ctx.pool.query(
      "INSERT INTO absence (ressource_id, debut, fin, portion, motif) VALUES ($1, '2027-02-01', '2027-02-02', 'journee', 'conge')",
      [m.alice.id],
    );
    const tables = ['assignation', 'affectation_projet', 'imputation', 'absence', 'feuille_temps'];
    const releves = async () =>
      Promise.all(
        tables.map(async (t) =>
          (await ctx.pool.query(`SELECT t::text AS l FROM ${t} t ORDER BY 1`)).rows.map((r) => r.l),
        ),
      );
    const avant = await releves();
    expect((await supprimer(ctx, m.admin, m.alice.id)).statusCode).toBe(204);
    expect(await releves()).toEqual(avant);
    const h = liste(await appel(ctx, m.admin).get('/api/historique?entite=utilisateur'));
    expect(h).toHaveLength(1);
    expect(h[0]).toMatchObject({
      utilisateur_id: m.admin.id,
      entite: 'utilisateur',
      entite_id: m.alice.id,
      operation: 'suppression',
    });
  });

  it('SUP-17 : migration 029 : colonnes, NULL permis, contrainte de cohérence', async () => {
    const m = await monde(ctx);
    const { rows } = await ctx.pool.query<{ column_name: string; is_nullable: string }>(
      `SELECT column_name, is_nullable FROM information_schema.columns
        WHERE table_name = 'utilisateur'
          AND column_name IN ('supprime_le', 'login', 'email', 'mot_de_passe_hash')
        ORDER BY column_name`,
    );
    expect(rows).toEqual([
      { column_name: 'email', is_nullable: 'YES' },
      { column_name: 'login', is_nullable: 'YES' },
      { column_name: 'mot_de_passe_hash', is_nullable: 'YES' },
      { column_name: 'supprime_le', is_nullable: 'YES' },
    ]);
    // Lignes existantes inchangées : aucune n'est supprimée, tous gardent login et hachage.
    const { rows: l } = await ctx.pool.query<{ n: number }>(
      'SELECT count(*)::int AS n FROM utilisateur WHERE supprime_le IS NOT NULL OR login IS NULL OR mot_de_passe_hash IS NULL',
    );
    expect(l[0]!.n).toBe(0);
    // Un utilisateur marqué supprimé garde ses identifiants : refusé par la contrainte.
    await expect(
      ctx.pool.query('UPDATE utilisateur SET supprime_le = now() WHERE id = $1', [m.bob.id]),
    ).rejects.toThrow();
    // Cohérence inverse : identifiants effacés sans suppression, refusés pour un utilisateur actif.
    await expect(
      ctx.pool.query('UPDATE utilisateur SET mot_de_passe_hash = NULL WHERE id = $1', [m.bob.id]),
    ).rejects.toThrow();
  });
});

describe('écritures refusées sur un utilisateur supprimé (SEC-56, D-326)', () => {
  const ctx = useTestApp();

  it("SUP-19 : absence et taux d'un utilisateur supprimé : 404, base inchangée", async () => {
    const m = await monde(ctx);
    expect((await supprimer(ctx, m.admin, m.alice.id)).statusCode).toBe(204);
    await refus(
      ctx,
      () =>
        appel(ctx, m.admin).post('/api/absences', {
          ressource_id: m.alice.id,
          debut: '2027-03-01',
          fin: '2027-03-01',
          portion: 'journee',
          motif: 'conge',
        }),
      404,
      undefined,
      'absence',
    );
    await refus(
      ctx,
      () =>
        appel(ctx, m.admin).post(`/api/utilisateurs/${m.alice.id}/taux`, {
          debut: '2027-01-01',
          fin: null,
          montant: 500,
        }),
      404,
      undefined,
      'taux',
    );
  });
});

describe("libellé d'un utilisateur supprimé (D-326)", () => {
  it('SUP-18 : libelleUtilisateur', () => {
    expect(libelleUtilisateur('Alice', null)).toBe('Alice');
    expect(libelleUtilisateur('Alice', new Date('2027-01-20T10:00:00Z'))).toBe('Alice (supprimé)');
  });
});

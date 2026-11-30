// Lot rex-accueil (D-316) : champ `sans_ressource` des lectures de projets et d'éléments. SRA-1 à SRA-12.
// Valeurs attendues recopiées de SPEC « Lignes sans ressource (rex-accueil, D-316) » et de ses cas SRA-n.
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { affecter, appel, corps, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import { creerActivite, creerAssignation, creerJalon, type Objet } from './lot1-t2-helpers.js';
import { clesProfondes, JOUR, lire, LEADER, refusSansEffet, requete } from './droits-helpers.js';

interface ElementLu {
  id: number;
  type: string;
  nom: string;
  wbs: string;
  sans_ressource: boolean;
}
interface GanttLu {
  projet: { id: number; sans_ressource: boolean };
  elements: ElementLu[];
  sous_projets: { id: number; sans_ressource: boolean }[];
}
interface ProjetLu {
  id: number;
  nom: string;
  sans_ressource: boolean;
}

interface Monde {
  admin: Acteur;
  alice: Acteur;
  p: Objet;
  fa: Objet;
  fb: Objet;
  pa: Objet;
  pa1: Objet;
  pa2: Objet;
  pb: Objet;
  pb1: Objet;
  ja: Objet;
  s: Objet;
  sj: Objet;
  q: Objet;
  r: Objet;
  r1: Objet;
  r2: Objet;
  t: Objet;
  ta: Objet;
  u: Objet;
  uc: Objet;
  ud: Objet;
  m: Objet;
  ma: Objet;
}

async function fermer(ctx: TestCtx, admin: Acteur, url: string, champ: string): Promise<void> {
  const res = await appel(ctx, admin).patch(url, { [champ]: true });
  expect(res.statusCode, res.body).toBe(200);
}

/** Jeu de données de SPEC (SRA-1 à SRA-12). */
async function creerMonde(ctx: TestCtx): Promise<Monde> {
  const admin = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const sousProjet = async (code: string, parent: Objet) =>
    creerProjet(ctx, admin, { code, nom: `Projet ${code}`, parent_id: parent.id });
  const p = await creerProjet(ctx, admin, { code: 'P', nom: 'Projet P' });
  const s = await creerProjet(ctx, admin, { code: 'S', nom: 'Projet S' });
  const q = await creerProjet(ctx, admin, { code: 'Q', nom: 'Projet Q' });
  const r = await creerProjet(ctx, admin, { code: 'R', nom: 'Projet R' });
  const r1 = await sousProjet('R1', r);
  const r2 = await sousProjet('R2', r);
  const t = await creerProjet(ctx, admin, { code: 'T', nom: 'Projet T' });
  const u = await creerProjet(ctx, admin, { code: 'U', nom: 'Projet U' });
  for (const x of [p, r1, r2, t, u]) await affecter(ctx, x.id, alice.id);

  const fa = await creerActivite(ctx, admin, p.id, { nom: 'fa' });
  const fb = await creerActivite(ctx, admin, p.id, { nom: 'fb' });
  const pa = await creerActivite(ctx, admin, p.id, { nom: 'pa' });
  const pa1 = await creerActivite(ctx, admin, p.id, { nom: 'pa1', parent_id: pa.id });
  const pa2 = await creerActivite(ctx, admin, p.id, { nom: 'pa2', parent_id: pa.id });
  const pb = await creerActivite(ctx, admin, p.id, { nom: 'pb' });
  const pb1 = await creerActivite(ctx, admin, p.id, { nom: 'pb1', parent_id: pb.id });
  const ja = await creerJalon(ctx, admin, p.id, { nom: 'ja' });
  await creerAssignation(ctx, admin, fa.id, alice.id);
  await creerAssignation(ctx, admin, pa1.id, alice.id);

  const sj = await creerJalon(ctx, admin, s.id, { nom: 'sj' });
  const r1a = await creerActivite(ctx, admin, r1.id, { nom: 'r1a' });
  await creerAssignation(ctx, admin, r1a.id, alice.id);
  await creerActivite(ctx, admin, r2.id, { nom: 'r2a' });
  const ta = await creerActivite(ctx, admin, t.id, { nom: 'ta' });
  const uc = await creerActivite(ctx, admin, u.id, { nom: 'uc' });
  const ud = await creerActivite(ctx, admin, u.id, { nom: 'ud' });
  await creerAssignation(ctx, admin, uc.id, alice.id);
  await fermer(ctx, admin, `/api/activites/${uc.id}`, 'close');
  await fermer(ctx, admin, `/api/activites/${ud.id}`, 'close');
  await fermer(ctx, admin, `/api/activites/${ta.id}`, 'close');
  await fermer(ctx, admin, `/api/projets/${t.id}`, 'clos');

  const resM = await appel(ctx, admin).post('/api/modeles', {
    code: 'M',
    nom: 'Modèle M',
    date_debut: '2027-01-04',
  });
  expect(resM.statusCode, resM.body).toBe(201);
  const m = corps(resM) as Objet;
  const ma = await creerActivite(ctx, admin, m.id, { nom: 'ma' });
  return {
    admin,
    alice,
    p,
    fa,
    fb,
    pa,
    pa1,
    pa2,
    pb,
    pb1,
    ja,
    s,
    sj,
    q,
    r,
    r1,
    r2,
    t,
    ta,
    u,
    uc,
    ud,
    m,
    ma,
  };
}

const gantt = (ctx: TestCtx, m: Monde, projet: Objet) =>
  lire<GanttLu>(ctx, m.admin, `/api/projets/${projet.id}/gantt`);
const parId = (lignes: { id: number; sans_ressource: boolean }[]) =>
  Object.fromEntries(lignes.map((l) => [l.id, l.sans_ressource]));

describe('Lot rex-accueil : sans_ressource (SPEC « Lignes sans ressource », D-316)', () => {
  const ctx = useTestApp(() => JOUR);

  it('SRA-1 : gantt de P : feuilles, parents, jalon, projet', async () => {
    const m = await creerMonde(ctx);
    const g = await gantt(ctx, m, m.p);
    expect(parId(g.elements)).toEqual({
      [m.fa.id]: false,
      [m.fb.id]: true,
      [m.pa.id]: false,
      [m.pa1.id]: false,
      [m.pa2.id]: true,
      [m.pb.id]: true,
      [m.pb1.id]: true,
      [m.ja.id]: false,
    });
    expect(g.projet.sans_ressource).toBe(false);
  });

  it('SRA-2 : gantt de S (un jalon, aucune activité) : jalon faux, projet vrai', async () => {
    const m = await creerMonde(ctx);
    const g = await gantt(ctx, m, m.s);
    expect(parId(g.elements)).toEqual({ [m.sj.id]: false });
    expect(g.projet.sans_ressource).toBe(true);
  });

  it('SRA-3 : GET /api/projets : P, S, Q, R, R1, R2, T, U', async () => {
    const m = await creerMonde(ctx);
    const liste = await lire<ProjetLu[]>(ctx, m.admin, '/api/projets');
    expect(parId(liste)).toEqual({
      [m.p.id]: false,
      [m.s.id]: true,
      [m.q.id]: true,
      [m.r.id]: false,
      [m.r1.id]: false,
      [m.r2.id]: true,
      [m.t.id]: true,
      [m.u.id]: false,
    });
  });

  it('SRA-4 : gantt de R : projet faux ; sous_projets R1 faux, R2 vrai', async () => {
    const m = await creerMonde(ctx);
    const g = await gantt(ctx, m, m.r);
    expect(g.projet.sans_ressource).toBe(false);
    expect(parId(g.sous_projets)).toEqual({ [m.r1.id]: false, [m.r2.id]: true });
  });

  it('SRA-5 : gantt de Q (vide) : projet vrai, éléments vides', async () => {
    const m = await creerMonde(ctx);
    const g = await gantt(ctx, m, m.q);
    expect(g.projet.sans_ressource).toBe(true);
    expect(g.elements).toEqual([]);
  });

  it('SRA-6 : projet clos T et activités closes de U : même règle', async () => {
    const m = await creerMonde(ctx);
    const gt = await gantt(ctx, m, m.t);
    expect(parId(gt.elements)).toEqual({ [m.ta.id]: true });
    expect(gt.projet.sans_ressource).toBe(true);
    const gu = await gantt(ctx, m, m.u);
    expect(parId(gu.elements)).toEqual({ [m.uc.id]: false, [m.ud.id]: true });
    expect(gu.projet.sans_ressource).toBe(false);
  });

  it('SRA-7 : GET /api/modeles et gantt du modèle : vrai', async () => {
    const m = await creerMonde(ctx);
    const modeles = await lire<ProjetLu[]>(ctx, m.admin, '/api/modeles');
    expect(parId(modeles)).toEqual({ [m.m.id]: true });
    const g = await gantt(ctx, m, m.m);
    expect(parId(g.elements)).toEqual({ [m.ma.id]: true });
    expect(g.projet.sans_ressource).toBe(true);
  });

  it('SRA-8 : GET /api/priorites : sans_ressource sur la ligne', async () => {
    const m = await creerMonde(ctx);
    for (const a of [m.fa, m.fb, m.pa, m.pb1]) {
      const res = await appel(ctx, m.admin).patch(`/api/activites/${a.id}`, { priorite: 300 });
      expect(res.statusCode, res.body).toBe(200);
    }
    const { lignes } = await lire<{
      lignes: { activite: { id: number }; sans_ressource: boolean }[];
    }>(ctx, m.admin, '/api/priorites');
    expect(Object.fromEntries(lignes.map((l) => [l.activite.id, l.sans_ressource]))).toEqual({
      [m.fa.id]: false,
      [m.fb.id]: true,
      [m.pa.id]: false,
      [m.pb1.id]: true,
    });
  });

  it('SRA-9 : GET /api/projets/:id/planning : mêmes valeurs que SRA-1', async () => {
    const m = await creerMonde(ctx);
    const lignes = await lire<ElementLu[]>(ctx, m.admin, `/api/projets/${m.p.id}/planning`);
    expect(parId(lignes)).toEqual({
      [m.fa.id]: false,
      [m.fb.id]: true,
      [m.pa.id]: false,
      [m.pa1.id]: false,
      [m.pa2.id]: true,
      [m.pb.id]: true,
      [m.pb1.id]: true,
      [m.ja.id]: false,
    });
  });

  it('SRA-10 : assignation créée puis supprimée : fb faux puis vrai, pb inchangé', async () => {
    const m = await creerMonde(ctx);
    const a = await creerAssignation(ctx, m.admin, m.fb.id, m.alice.id);
    let g = await gantt(ctx, m, m.p);
    expect(parId(g.elements)[m.fb.id]).toBe(false);
    expect(parId(g.elements)[m.pb.id]).toBe(true);
    const res = await appel(ctx, m.admin).delete(`/api/assignations/${a.id}`);
    expect(res.statusCode, res.body).toBe(204);
    g = await gantt(ctx, m, m.p);
    expect(parId(g.elements)[m.fb.id]).toBe(true);
    expect(parId(g.elements)[m.pb.id]).toBe(true);
  });

  it('SRA-11 : refus inchangés, base inchangée ; leader : champ présent, aucune clé de montant ajoutée', async () => {
    const m = await creerMonde(ctx);
    const routes = [
      '/api/projets',
      '/api/modeles',
      '/api/priorites',
      `/api/projets/${m.p.id}/gantt`,
      `/api/projets/${m.p.id}/planning`,
    ];
    for (const url of routes) {
      await refusSansEffet(ctx, 401, () => requete(ctx, undefined, 'GET', url), undefined, url);
    }
    for (const url of ['/api/projets', '/api/modeles', '/api/priorites']) {
      await refusSansEffet(
        ctx,
        403,
        () => requete(ctx, m.alice, 'GET', url),
        { erreur: 'Interdit' },
        url,
      );
    }
    await refusSansEffet(
      ctx,
      404,
      () => requete(ctx, m.admin, 'GET', '/api/projets/999999/gantt'),
      { erreur: 'Introuvable' },
      'projet inconnu',
    );
    const leader = await creerActeur(ctx, 'leader@example.test', LEADER, true);
    const g = await lire<GanttLu>(ctx, leader, `/api/projets/${m.p.id}/gantt`);
    expect(parId(g.elements)[m.fb.id]).toBe(true);
    const cles = clesProfondes(g);
    for (const montant of ['cout_planifie', 'cout_impute', 'cout_reel', 'charge_vendue', 'marge']) {
      expect(cles.has(montant), montant).toBe(false);
    }
  });

  it('SRA-12 : sans_ressource booléen présent sur chaque élément, projet et ligne', async () => {
    const m = await creerMonde(ctx);
    const estBool = (v: unknown) => typeof v === 'boolean';
    for (const projet of [m.p, m.r, m.s, m.q, m.t, m.u, m.m]) {
      const g = await gantt(ctx, m, projet);
      expect(estBool(g.projet.sans_ressource)).toBe(true);
      for (const e of g.elements) expect(estBool(e.sans_ressource), e.nom).toBe(true);
      for (const sp of g.sous_projets) expect(estBool(sp.sans_ressource)).toBe(true);
    }
    for (const url of ['/api/projets', '/api/modeles']) {
      const liste = await lire<ProjetLu[]>(ctx, m.admin, url);
      expect(liste.length).toBeGreaterThan(0);
      for (const l of liste) expect(estBool(l.sans_ressource), `${url} ${l.nom}`).toBe(true);
    }
    const planning = await lire<ElementLu[]>(ctx, m.admin, `/api/projets/${m.p.id}/planning`);
    for (const e of planning) expect(estBool(e.sans_ressource), e.nom).toBe(true);
    await appel(ctx, m.admin).patch(`/api/activites/${m.fb.id}`, { priorite: 300 });
    const { lignes } = await lire<{ lignes: { sans_ressource: boolean }[] }>(
      ctx,
      m.admin,
      '/api/priorites',
    );
    expect(lignes.length).toBe(1);
    expect(estBool(lignes[0]!.sans_ressource)).toBe(true);
  });
});

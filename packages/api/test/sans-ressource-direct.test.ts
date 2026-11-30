// Lot gris-direct (D-320) : `sans_ressource` suit la seule colonne Ressources (assignation propre, sans montée vers les
// parents ni les sous-projets). SRA-13 à SRA-20. Valeurs attendues recopiées de SPEC « Lignes sans ressource », cas SRA-n.
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { affecter, appel, corps, creerActeur, creerProjet, type Acteur } from './lot1-helpers.js';
import { creerActivite, creerAssignation, creerJalon, type Objet } from './lot1-t2-helpers.js';
import { lire } from './droits-helpers.js';

interface Ligne {
  id: number;
  sans_ressource: boolean;
}
interface GanttLu {
  projet: Ligne;
  elements: Ligne[];
  sous_projets: Ligne[];
}

/** Sous-ensemble du jeu de données de SPEC : P (fa, fb, pa/pa1/pa2, ja), Q vide, R/R1/R2, T clos, modèle M. */
async function monde(ctx: TestCtx) {
  const admin: Acteur = await creerActeur(ctx, 'admin@example.test', 'administrateur');
  const alice = await creerActeur(ctx, 'alice@example.test', 'ressource', true);
  const p = await creerProjet(ctx, admin, { code: 'P', nom: 'Projet P' });
  const q = await creerProjet(ctx, admin, { code: 'Q', nom: 'Projet Q' });
  const r = await creerProjet(ctx, admin, { code: 'R', nom: 'Projet R' });
  const r1 = await creerProjet(ctx, admin, { code: 'R1', nom: 'Projet R1', parent_id: r.id });
  const t = await creerProjet(ctx, admin, { code: 'T', nom: 'Projet T' });
  for (const x of [p, r1, t]) await affecter(ctx, x.id, alice.id);
  const fa = await creerActivite(ctx, admin, p.id, { nom: 'fa' });
  const fb = await creerActivite(ctx, admin, p.id, { nom: 'fb' });
  const pa = await creerActivite(ctx, admin, p.id, { nom: 'pa' });
  const pa1 = await creerActivite(ctx, admin, p.id, { nom: 'pa1', parent_id: pa.id });
  const ja = await creerJalon(ctx, admin, p.id, { nom: 'ja' });
  await creerAssignation(ctx, admin, fa.id, alice.id);
  await creerAssignation(ctx, admin, pa1.id, alice.id);
  const r1a = await creerActivite(ctx, admin, r1.id, { nom: 'r1a' });
  await creerAssignation(ctx, admin, r1a.id, alice.id);
  const ta = await creerActivite(ctx, admin, t.id, { nom: 'ta' });
  await creerAssignation(ctx, admin, ta.id, alice.id);
  for (const [url, champ] of [
    [`/api/activites/${ta.id}`, 'close'],
    [`/api/projets/${t.id}`, 'clos'],
  ] as const) {
    const res = await appel(ctx, admin).patch(url, { [champ]: true });
    expect(res.statusCode, res.body).toBe(200);
  }
  const resM = await appel(ctx, admin).post('/api/modeles', {
    code: 'M',
    nom: 'Modèle M',
    date_debut: '2027-01-04',
  });
  expect(resM.statusCode, resM.body).toBe(201);
  const m = corps(resM) as Objet;
  await creerActivite(ctx, admin, m.id, { nom: 'ma' });
  return { admin, p, q, r, r1, t, m, fa, fb, pa, pa1, ja };
}

const gantt = (ctx: TestCtx, admin: Acteur, projet: Objet) =>
  lire<GanttLu>(ctx, admin, `/api/projets/${projet.id}/gantt`);
const etat = (lignes: Ligne[], id: number) => lignes.find((l) => l.id === id)?.sans_ressource;

describe('Lot gris-direct : sans_ressource = colonne Ressources vide (D-320)', () => {
  const ctx = useTestApp();

  it('SRA-13 : activité feuille assignée : non grisée', async () => {
    const m = await monde(ctx);
    const g = await gantt(ctx, m.admin, m.p);
    expect(etat(g.elements, m.fa.id)).toBe(false);
  });

  it('SRA-14 : activité feuille sans assignation : grisée', async () => {
    const m = await monde(ctx);
    const g = await gantt(ctx, m.admin, m.p);
    expect(etat(g.elements, m.fb.id)).toBe(true);
  });

  it('SRA-15 : activité parente dont une sous-activité est assignée : grisée', async () => {
    const m = await monde(ctx);
    const g = await gantt(ctx, m.admin, m.p);
    expect(etat(g.elements, m.pa.id)).toBe(true);
    expect(etat(g.elements, m.pa1.id)).toBe(false);
  });

  it('SRA-16 : jalon : non grisé', async () => {
    const m = await monde(ctx);
    const g = await gantt(ctx, m.admin, m.p);
    expect(etat(g.elements, m.ja.id)).toBe(false);
  });

  it('SRA-17 : projet dont des activités sont assignées : grisé (gantt et liste)', async () => {
    const m = await monde(ctx);
    const g = await gantt(ctx, m.admin, m.p);
    expect(g.projet.sans_ressource).toBe(true);
    const liste = await lire<Ligne[]>(ctx, m.admin, '/api/projets');
    expect(etat(liste, m.p.id)).toBe(true);
  });

  it('SRA-18 : projet vide : grisé (gantt et liste)', async () => {
    const m = await monde(ctx);
    const g = await gantt(ctx, m.admin, m.q);
    expect(g.projet.sans_ressource).toBe(true);
    const liste = await lire<Ligne[]>(ctx, m.admin, '/api/projets');
    expect(etat(liste, m.q.id)).toBe(true);
  });

  it('SRA-19 : sous-projet (activité assignée) : grisé (liste et sous_projets du gantt)', async () => {
    const m = await monde(ctx);
    const liste = await lire<Ligne[]>(ctx, m.admin, '/api/projets');
    expect(etat(liste, m.r1.id)).toBe(true);
    const g = await gantt(ctx, m.admin, m.r);
    expect(etat(g.sous_projets, m.r1.id)).toBe(true);
    expect(g.projet.sans_ressource).toBe(true);
  });

  it('SRA-20 : modèle (aucune assignation possible) et projet clos (activité assignée) : grisés', async () => {
    const m = await monde(ctx);
    const modeles = await lire<Ligne[]>(ctx, m.admin, '/api/modeles');
    expect(etat(modeles, m.m.id)).toBe(true);
    expect((await gantt(ctx, m.admin, m.m)).projet.sans_ressource).toBe(true);
    const liste = await lire<Ligne[]>(ctx, m.admin, '/api/projets');
    expect(etat(liste, m.t.id)).toBe(true);
    expect((await gantt(ctx, m.admin, m.t)).projet.sans_ressource).toBe(true);
  });
});

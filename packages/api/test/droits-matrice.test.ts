// Lot droits-matrice (D-395) : visibilité des montants par route. MNT-1 à MNT-7, PZR-3 (docs/tests.md, section
// « Lot droits-matrice (D-395) »). Règle recopiée de SPEC §2 « Matrice des droits (D-395) » et §2 D-265 point 3 :
// administrateur, tous les montants ; chef de projet, les montants des projets de sa portée d'écriture seulement ;
// leader métier et rôle ressource, aucun. Monde : `creerMondeDroits` (cas DR de SPEC §2 point 7) : C chef de P,
// H chef de Q (hors portée de P), L leader métier, Alice affectée à P et à Q, Zoé affectée à P seulement.
// Cas déjà couverts, cités et non réécrits : Gantt (LCH-3, LCH-8, LDM-4, LDM-15), POST et PATCH d'activité du leader
// (LDM-5), écritures du chef hors portée (LCH-4), historique et export des coûts hors portée (LCH-5), refus du
// leader sur les coûts, l'export et les taux (LDM-9, LDM-10), taux d'une ressource (LCH-7), arrêtés (ARR-3 à ARR-6,
// ARE-2), lignes grises en Coût (CRP-7).
import { describe, expect, it } from 'vitest';
import type { TestCtx } from './helpers.js';
import { useTestApp } from './helpers.js';
import { appel, type Acteur, type Corps } from './lot1-helpers.js';
import {
  clesProfondes,
  creerMondeDroits,
  JOUR,
  leaderDe,
  lire,
  requete,
} from './droits-helpers.js';

const DEBUT = '2027-01';

/** Texte d'une réponse CSV attendue en 200. */
async function csv(ctx: TestCtx, qui: Acteur, url: string): Promise<string> {
  const res = await appel(ctx, qui).get(url);
  expect(res.statusCode, `${url} ${res.body}`).toBe(200);
  return res.body;
}

/** Nom propre à une ressource (les comptes de test s'appellent tous « Test »), posé en base. */
async function nommer(ctx: TestCtx, id: number, nom: string): Promise<string> {
  await ctx.pool.query('UPDATE utilisateur SET nom = $1 WHERE id = $2', [nom, id]);
  return nom;
}

describe('Lot droits-matrice : visibilité des montants par route (D-395)', () => {
  const ctx = useTestApp(() => JOUR);

  it('MNT-1 : planning et activités de P : vendu et marge pour l’administrateur et le chef de P, aucun pour le chef hors portée et le leader', async () => {
    const m = await creerMondeDroits(ctx);
    const base = `/api/projets/${m.p.id}`;
    for (const url of [`${base}/planning`, `${base}/activites`]) {
      for (const qui of [m.admin, m.chef]) {
        const cles = clesProfondes(await lire(ctx, qui, url));
        expect([...cles], `${url} : charge_vendue`).toContain('charge_vendue');
        expect([...cles], `${url} : marge`).toContain('marge');
      }
      for (const qui of [m.horsPortee, leaderDe(m)]) {
        const cles = clesProfondes(await lire(ctx, qui, url));
        expect([...cles], `${url} : charge_vendue`).not.toContain('charge_vendue');
        expect([...cles], `${url} : marge`).not.toContain('marge');
      }
    }
  });

  it('MNT-2 : réponses d’écriture (POST, PATCH, finir, déplacer) : vendu pour l’administrateur et le chef de P, aucun pour le leader', async () => {
    const m = await creerMondeDroits(ctx);
    const l = leaderDe(m);
    const ecrire = async (qui: Acteur, rang: number): Promise<Corps[]> => {
      const reponses: Corps[] = [];
      const creee = await requete(ctx, qui, 'POST', `/api/projets/${m.p.id}/activites`, {
        nom: `Nouvelle ${rang}`,
      });
      expect(creee.statusCode, creee.body).toBe(201);
      reponses.push(creee.json() as Corps);
      const id = (creee.json() as { id: number }).id;
      const modifiee = await requete(ctx, qui, 'PATCH', `/api/activites/${m.fp.id}`, {
        nom: `Feuille P ${rang}`,
      });
      expect(modifiee.statusCode, modifiee.body).toBe(200);
      reponses.push(modifiee.json() as Corps);
      const deplacee = await requete(ctx, qui, 'POST', `/api/elements/${id}/deplacer`, { rang: 1 });
      expect(deplacee.statusCode, deplacee.body).toBe(200);
      reponses.push(deplacee.json() as Corps);
      const finie = await requete(ctx, qui, 'POST', `/api/activites/${id}/finir`, {});
      expect(finie.statusCode, finie.body).toBe(200);
      reponses.push(finie.json() as Corps);
      return reponses;
    };
    for (const [qui, rang] of [
      [m.admin, 1],
      [m.chef, 2],
    ] as const) {
      for (const r of await ecrire(qui, rang)) expect(Object.keys(r)).toContain('charge_vendue');
    }
    for (const r of await ecrire(l, 3)) {
      expect(Object.keys(r)).not.toContain('charge_vendue');
      expect(Object.keys(r)).not.toContain('marge');
    }
  });

  it('MNT-3 : historique de P : charge vendue pour l’administrateur et le chef de P, absente pour le leader', async () => {
    const m = await creerMondeDroits(ctx);
    const url = `/api/projets/${m.p.id}/historique`;
    for (const qui of [m.admin, m.chef]) {
      expect([...clesProfondes(await lire(ctx, qui, url))]).toContain('charge_vendue');
    }
    expect([...clesProfondes(await lire(ctx, leaderDe(m), url))]).not.toContain('charge_vendue');
  });

  it('MNT-4 : GET /api/charge?mesures=oui : charge vendue des activités de P pour l’administrateur et le chef de P seulement ; leader aucune', async () => {
    const m = await creerMondeDroits(ctx);
    const url = `/api/charge?debut=${DEBUT}&mesures=oui`;
    type Lu = { activites: (Corps & { element_id: number })[] };
    const activite = (lu: Lu, id: number) => {
      const a = lu.activites.find((x) => x.element_id === id);
      expect(a, `activité ${id} absente`).toBeDefined();
      return a!;
    };
    for (const qui of [m.admin, m.chef]) {
      expect(Object.keys(activite(await lire<Lu>(ctx, qui, url), m.fp.id))).toContain(
        'charge_vendue',
      );
    }
    const h = await lire<Lu>(ctx, m.horsPortee, url);
    expect(Object.keys(activite(h, m.fp.id))).not.toContain('charge_vendue');
    expect(Object.keys(activite(h, m.fq.id))).toContain('charge_vendue');
    expect([...clesProfondes(await lire(ctx, leaderDe(m), url))]).not.toContain('charge_vendue');
  });

  it('MNT-5 : coûts fins et export du tableau en Coût : administrateur P et Q ; chef de P : P seul ; chef de Q : Q seul', async () => {
    const m = await creerMondeDroits(ctx);
    const projets = async (qui: Acteur) => {
      const lu = await lire<{ lignes: { projet_id: number }[] }>(
        ctx,
        qui,
        `/api/charge/couts?debut=${DEBUT}`,
      );
      return [...new Set(lu.lignes.map((x) => x.projet_id))].sort((a, b) => a - b);
    };
    expect(await projets(m.admin)).toEqual([m.p.id, m.q.id].sort((a, b) => a - b));
    expect(await projets(m.chef)).toEqual([m.p.id]);
    expect(await projets(m.horsPortee)).toEqual([m.q.id]);
    const exporter = (qui: Acteur) =>
      csv(ctx, qui, `/api/pilotage/export?debut=${DEBUT}&affichage=cout&regroupement=projet`);
    const a = await exporter(m.admin);
    expect(a).toContain('PDR · Projet P');
    expect(a).toContain('QDR · Projet Q');
    const c = await exporter(m.chef);
    expect(c).toContain('PDR · Projet P');
    expect(c).not.toContain('QDR · Projet Q');
    const h = await exporter(m.horsPortee);
    expect(h).not.toContain('PDR · Projet P');
    expect(h).toContain('QDR · Projet Q');
  });

  it('MNT-6 : export des coûts de P : administrateur et chef de P 200 avec les colonnes de coût', async () => {
    const m = await creerMondeDroits(ctx, { sansLeader: true });
    for (const qui of [m.admin, m.chef]) {
      const corps = await csv(ctx, qui, `/api/projets/${m.p.id}/couts/export`);
      expect(corps).toContain('Coût planifié');
      expect(corps).toContain('Total;');
    }
  });

  it('MNT-7 : taux du jour : administrateur toutes les ressources ; chef de P les ressources de P ; chef de Q celles de Q', async () => {
    const m = await creerMondeDroits(ctx);
    const l = leaderDe(m);
    const ids = async (qui: Acteur) =>
      (await lire<{ utilisateur_id: number }[]>(ctx, qui, `/api/taux/du-jour?date=${JOUR}`)).map(
        (t) => t.utilisateur_id,
      );
    const tri = (x: number[]) => [...x].sort((a, b) => a - b);
    expect(await ids(m.admin)).toEqual(expect.arrayContaining([m.alice.id, m.zoe.id, l.id]));
    expect(tri(await ids(m.chef))).toEqual(tri([m.alice.id, m.zoe.id, l.id]));
    expect(await ids(m.horsPortee)).toEqual([m.alice.id]);
  });

  it('PZR-3 : export du tableau, Coût « Par ressource » : le chef de Q n’a pas de ligne Zoé (paires sur P seulement) ; Charge : ligne Zoé ; administrateur : ligne Zoé en Coût', async () => {
    const m = await creerMondeDroits(ctx, { sansLeader: true });
    const calcul = await appel(ctx, m.admin).post('/api/calcul', { d0: JOUR });
    expect(calcul.statusCode, calcul.body).toBe(200);
    const zoe = await nommer(ctx, m.zoe.id, 'Zoé');
    const alice = await nommer(ctx, m.alice.id, 'Alice');
    const url = (affichage: string) =>
      `/api/pilotage/export?debut=${DEBUT}&affichage=${affichage}&regroupement=ressource`;
    const lignesDe = (corps: string, qui: string) =>
      corps.split('\r\n').filter((x) => x.startsWith(`${qui};`));
    const coutH = await csv(ctx, m.horsPortee, url('cout'));
    expect(lignesDe(coutH, alice).length).toBeGreaterThan(0);
    expect(lignesDe(coutH, zoe)).toEqual([]);
    expect(lignesDe(await csv(ctx, m.horsPortee, url('charge')), zoe).length).toBeGreaterThan(0);
    expect(lignesDe(await csv(ctx, m.admin, url('cout')), zoe).length).toBeGreaterThan(0);
  });
});

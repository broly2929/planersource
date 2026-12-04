// Lot arretes-1 (D-338) : `GET /api/charge/couts` (SPEC §12.7 point 5), ARM-10 à ARM-13.
// Valeurs attendues recopiées de SPEC §12.7 point 16 (ARC-1, ARC-2, ARC-5, ARC-7), date du jour 15/02/2027.
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import type { Acteur } from './lot1-helpers.js';
import {
  appel,
  chefLecteurDePt,
  creerMondeMesures,
  J_FEVRIER,
  sansEffet,
  type MondeMesures,
} from './mesures-helpers.js';

type Objet = Record<string, unknown>;
interface Couts {
  mois: string[];
  date_lecture: string;
  lignes: (Objet & { element_id: number; mois: string })[];
  mesures: (Objet & { element_id: number })[];
  taux_du_jour: (Objet & { ressource_id: number })[];
}

const MOIS_2027 = Array.from({ length: 12 }, (_, i) => `2027-${String(i + 1).padStart(2, '0')}`);

async function lire(ctx: TestCtx, qui: Acteur, requete = '?debut=2027-01'): Promise<Couts> {
  const r = await appel(ctx, qui).get(`/api/charge/couts${requete}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Couts;
}

const lignesTriees = (l: Couts['lignes']) =>
  [...l].sort((x, y) => x.element_id - y.element_id || (x.mois < y.mois ? -1 : 1));
const mesuresTriees = (l: Couts['mesures']) => [...l].sort((x, y) => x.element_id - y.element_id);
const ressources = (c: Couts) => c.taux_du_jour.map((t) => t.ressource_id).sort((a, b) => a - b);

describe('Coûts fins : GET /api/charge/couts (SPEC §12.7 point 5)', () => {
  const ctx = useTestApp(() => J_FEVRIER);
  const monde = (): Promise<MondeMesures> => creerMondeMesures(ctx);

  it('ARM-10 : administrateur : clés exactes, lignes et mesures en euros (ARC-1, ARC-2, ARC-5), taux du jour', async () => {
    const m = await monde();
    const c = await lire(ctx, m.adm);
    expect(Object.keys(c).sort()).toEqual(
      ['date_lecture', 'lignes', 'mesures', 'mois', 'taux_du_jour'].sort(),
    );
    expect(c.mois).toEqual(MOIS_2027);
    expect(c.date_lecture).toBe('2027-02-15');
    const ligne = (e: number, r: number, p: number, mois: string, v: number[], tm = false) => ({
      ressource_id: r,
      projet_id: p,
      element_id: e,
      mois,
      realise: v[0],
      realise_non_valide: v[1],
      reste: v[2],
      cout: v[3],
      taux_manquant: tm,
    });
    expect(lignesTriees(c.lignes)).toEqual([
      ligne(m.a1.id, m.alice.id, m.pt.id, '2027-01', [600, 0, 0, 600]),
      ligne(m.a1.id, m.alice.id, m.pt.id, '2027-02', [400, 400, 600, 1000]),
      ligne(m.a1.id, m.alice.id, m.pt.id, '2027-03', [0, 0, 700, 700]),
      ligne(m.a2.id, m.dave.id, m.pt.id, '2027-01', [800, 0, 0, 800]),
      ligne(m.a2.id, m.dave.id, m.pt.id, '2027-03', [0, 0, 400, 400]),
      ligne(m.a2.id, m.dave.id, m.pt.id, '2027-07', [0, 0, 0, 0], true),
      ligne(m.b1.id, m.erin.id, m.q.id, '2027-02', [0, 0, 0, 0]),
    ]);
    expect(mesuresTriees(c.mesures)).toEqual([
      {
        ressource_id: m.alice.id,
        projet_id: m.pt.id,
        element_id: m.a1.id,
        realise: 1000,
        realise_non_valide: 400,
        reste: 1300,
        terminaison: 2300,
        taux_manquant: false,
      },
      {
        ressource_id: m.dave.id,
        projet_id: m.pt.id,
        element_id: m.a2.id,
        realise: 800,
        realise_non_valide: 0,
        reste: 400,
        terminaison: 1200,
        taux_manquant: true,
      },
      {
        ressource_id: m.erin.id,
        projet_id: m.q.id,
        element_id: m.b1.id,
        realise: 0,
        realise_non_valide: 0,
        reste: 0,
        terminaison: 0,
        taux_manquant: false,
      },
    ]);
    expect(c.taux_du_jour).toEqual(
      [
        { ressource_id: m.alice.id, montant: 400, source: 'equipe' },
        { ressource_id: m.dave.id, montant: 400, source: 'equipe' },
        { ressource_id: m.erin.id, montant: null, source: null },
      ].sort((x, y) => x.ressource_id - y.ressource_id),
    );
  });

  it('ARM-11 : portée : chef C voit PT seul, chef H Q seul, chef K et chef lecteur rien', async () => {
    const m = await monde();
    const c = await lire(ctx, m.c);
    expect([...new Set(c.lignes.map((l) => l.projet_id))]).toEqual([m.pt.id]);
    expect(c.lignes.length).toBe(6);
    expect(mesuresTriees(c.mesures).map((x) => x.element_id)).toEqual([m.a1.id, m.a2.id]);
    expect(ressources(c)).toEqual([m.alice.id, m.dave.id].sort((a, b) => a - b));

    const h = await lire(ctx, m.h);
    expect(h.lignes.map((l) => l.element_id)).toEqual([m.b1.id]);
    expect(h.mesures.map((x) => x.element_id)).toEqual([m.b1.id]);
    expect(h.taux_du_jour).toEqual([{ ressource_id: m.erin.id, montant: null, source: null }]);

    for (const sans of [m.k, await chefLecteurDePt(ctx, m)]) {
      const v = await lire(ctx, sans);
      expect(v.mois).toEqual(MOIS_2027);
      expect(v.date_lecture).toBe('2027-02-15');
      expect([v.lignes, v.mesures, v.taux_du_jour]).toEqual([[], [], []]);
    }
  });

  it('ARM-12 : refus : 401 ; 403 leader et ressource avant 400 ; 400 ; base inchangée', async () => {
    const m = await monde();
    await sansEffet(ctx, 401, () => appel(ctx).get('/api/charge/couts?debut=2027-01'));
    for (const qui of [m.l, m.alice]) {
      for (const q of ['?debut=2027-01', '', '?debut=x', '?debut=2027-01&equipe=abc']) {
        const res = await sansEffet(
          ctx,
          403,
          () => appel(ctx, qui).get(`/api/charge/couts${q}`),
          q,
        );
        expect(res.json()).toEqual({ erreur: 'Interdit' });
      }
    }
    for (const qui of [m.adm, m.c]) {
      for (const q of [
        '',
        '?debut=2027-13',
        '?debut=1999-01',
        '?debut=2100-01',
        '?debut=2027-01&equipe=abc',
      ]) {
        const res = await sansEffet(
          ctx,
          400,
          () => appel(ctx, qui).get(`/api/charge/couts${q}`),
          q,
        );
        expect(res.json()).toEqual({ erreur: 'Données invalides' });
      }
    }
    await sansEffet(ctx, 200, () => appel(ctx, m.adm).get('/api/charge/couts?debut=2027-01'));
  });

  it('ARM-13 : filtre d’équipe : Dev, aucune, équipe inconnue', async () => {
    const m = await monde();
    const dev = await lire(ctx, m.adm, `?debut=2027-01&equipe=${m.dev}`);
    expect(mesuresTriees(dev.mesures).map((x) => x.ressource_id)).toEqual([m.alice.id, m.dave.id]);
    expect(ressources(dev)).toEqual([m.alice.id, m.dave.id].sort((a, b) => a - b));
    const aucune = await lire(ctx, m.adm, '?debut=2027-01&equipe=aucune');
    expect(aucune.mesures.map((x) => x.ressource_id)).toEqual([m.erin.id]);
    expect(aucune.lignes.map((l) => l.element_id)).toEqual([m.b1.id]);
    const inconnue = await lire(ctx, m.adm, '?debut=2027-01&equipe=99999');
    expect(inconnue.mois).toEqual(MOIS_2027);
    expect([inconnue.lignes, inconnue.mesures, inconnue.taux_du_jour]).toEqual([[], [], []]);
  });
});

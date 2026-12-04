// Lot arretes-1 (D-338) : `GET /api/charge?mesures=oui` (SPEC §12.7 point 4), ARM-1 à ARM-8.
// Valeurs attendues recopiées de SPEC §12.7 point 16 (ARC-1, ARC-2, ARC-4, ARC-5).
import { describe, expect, it } from 'vitest';
import { useTestApp, type TestCtx } from './helpers.js';
import { creerProjet, type Acteur } from './lot1-helpers.js';
import {
  activite,
  appel,
  chefLecteurDePt,
  creerMondeMesures,
  imputer,
  J_DIRECT,
  J_FEVRIER,
  sansEffet,
  type MondeMesures,
} from './mesures-helpers.js';

const horloge = { jour: J_DIRECT };

type Objet = Record<string, unknown>;
interface Fines {
  mois: string[];
  ressources: Objet[];
  projets: (Objet & { projet_id: number; code: string })[];
  activites: (Objet & { element_id: number })[];
  disponibles: Objet[];
  lignes: Objet[];
  date_lecture?: string;
  mesures?: (Objet & { element_id: number })[];
}

async function lire(ctx: TestCtx, qui: Acteur, requete: string): Promise<Fines> {
  const r = await appel(ctx, qui).get(`/api/charge${requete}`);
  expect(r.statusCode, r.body).toBe(200);
  return r.json() as Fines;
}

const cles = (o: object) => Object.keys(o).sort();
const parElement = <T extends { element_id: number }>(l: T[]) =>
  [...l].sort((x, y) => x.element_id - y.element_id);

/** Toutes les clés d'un document JSON, à tout niveau. */
function toutesLesCles(v: unknown, sortie = new Set<string>()): Set<string> {
  if (Array.isArray(v)) for (const x of v) toutesLesCles(x, sortie);
  else if (v !== null && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      sortie.add(k);
      toutesLesCles(x, sortie);
    }
  }
  return sortie;
}

describe('Données fines étendues : mesures=oui (SPEC §12.7 point 4)', () => {
  const ctx = useTestApp(() => horloge.jour);
  const monde = async (jour = J_DIRECT): Promise<MondeMesures> => {
    horloge.jour = jour;
    return creerMondeMesures(ctx);
  };

  // Révision ARM-1-r1 (D-343, tag `tests-arretes-1-r1`) : `activites[]` porte aussi `parents` (chemin des parents).
  it('ARM-1-r1 : sans `mesures`, corps identique octet pour octet à la réponse `oui` privée des clés ajoutées ; clés exactes du point 4', async () => {
    const m = await monde();
    const sans = await appel(ctx, m.adm).get('/api/charge?debut=2027-01');
    const avec = (await lire(ctx, m.adm, '?debut=2027-01&mesures=oui')) as unknown as Objet;
    expect(cles(avec)).toEqual(
      [
        'activites',
        'date_lecture',
        'disponibles',
        'lignes',
        'mesures',
        'mois',
        'projets',
        'ressources',
      ].sort(),
    );
    const f = avec as unknown as Fines;
    for (const p of f.projets) {
      expect(cles(p)).toEqual(
        [
          'chef',
          'clos',
          'code',
          'debut_planifie',
          'fin_planifiee',
          'nom',
          'otp_effectif',
          'parent_id',
          'projet_id',
        ].sort(),
      );
    }
    for (const a of f.activites) {
      expect(cles(a)).toEqual(
        [
          'charge_vendue',
          'debut_planifie',
          'element_id',
          'fin_planifiee',
          'nom',
          'otp_effectif',
          'parents',
          'projet_id',
          'wbs',
        ].sort(),
      );
    }
    for (const x of f.mesures!) {
      expect(cles(x)).toEqual(
        [
          'element_id',
          'projet_id',
          'realise',
          'realise_non_valide',
          'reste',
          'ressource_id',
          'terminaison',
        ].sort(),
      );
    }
    // Retire les clés ajoutées : le reste doit être, octet pour octet, la réponse sans `mesures`.
    const reduit: Objet = { ...avec };
    delete reduit.date_lecture;
    delete reduit.mesures;
    reduit.projets = f.projets.map((p) => {
      const { parent_id, otp_effectif, chef, debut_planifie, fin_planifiee, clos, ...reste } = p;
      void [parent_id, otp_effectif, chef, debut_planifie, fin_planifiee, clos];
      return reste;
    });
    reduit.activites = f.activites.map((a) => {
      const { otp_effectif, debut_planifie, fin_planifiee, charge_vendue, parents, ...reste } = a;
      void [otp_effectif, debut_planifie, fin_planifiee, charge_vendue, parents];
      return reste;
    });
    expect(sans.body).toBe(JSON.stringify(reduit));
  });

  // Révision ARM-2-r1 (D-343, tag `tests-arretes-1-r2`) : chaque activité porte `parents` ([] : aucune activité parente).
  it('ARM-2-r1 : administrateur, J = 20/02/2027 : date de lecture, projets, activités, mesures (ARC-2, ARC-4, ARC-5)', async () => {
    const m = await monde(J_DIRECT);
    const f = await lire(ctx, m.adm, '?debut=2027-01&mesures=oui');
    expect(f.date_lecture).toBe('2027-02-20');
    expect(f.projets).toEqual([
      {
        projet_id: m.pt.id,
        code: 'PT',
        nom: 'Projet test',
        parent_id: null,
        otp_effectif: 'OTP-T',
        chef: 'C',
        debut_planifie: null,
        fin_planifiee: null,
        clos: false,
      },
      {
        projet_id: m.q.id,
        code: 'Q',
        nom: 'Projet Q',
        parent_id: null,
        otp_effectif: null,
        chef: 'H',
        debut_planifie: null,
        fin_planifiee: null,
        clos: false,
      },
    ]);
    expect(parElement(f.activites)).toEqual([
      {
        element_id: m.a1.id,
        projet_id: m.pt.id,
        wbs: '1',
        nom: 'Conception',
        otp_effectif: 'OTP-T',
        debut_planifie: null,
        fin_planifiee: null,
        charge_vendue: 6,
        parents: [],
      },
      {
        element_id: m.a2.id,
        projet_id: m.pt.id,
        wbs: '2',
        nom: 'Réalisation',
        otp_effectif: 'OTP-T',
        debut_planifie: null,
        fin_planifiee: null,
        charge_vendue: 3,
        parents: [],
      },
      {
        element_id: m.b1.id,
        projet_id: m.q.id,
        wbs: '1',
        nom: 'Support',
        otp_effectif: null,
        debut_planifie: null,
        fin_planifiee: null,
        charge_vendue: null,
        parents: [],
      },
    ]);
    expect(parElement(f.mesures!)).toEqual([
      {
        ressource_id: m.alice.id,
        projet_id: m.pt.id,
        element_id: m.a1.id,
        realise: 3,
        realise_non_valide: 2,
        reste: 1.5,
        terminaison: 4.5,
      },
      {
        ressource_id: m.dave.id,
        projet_id: m.pt.id,
        element_id: m.a2.id,
        realise: 2,
        realise_non_valide: 0,
        reste: 2,
        terminaison: 4,
      },
      {
        ressource_id: m.erin.id,
        projet_id: m.q.id,
        element_id: m.b1.id,
        realise: 1,
        realise_non_valide: 0,
        reste: 0,
        terminaison: 1,
      },
    ]);
  });

  it('ARM-3 : les mesures dépendent de la date du jour (ARC-1 à J = 15/02/2027) et portent sur toute la vie, paires de `lignes` seules', async () => {
    const m = await monde(J_FEVRIER);
    const f = await lire(ctx, m.adm, '?debut=2027-01&mesures=oui');
    expect(f.date_lecture).toBe('2027-02-15');
    expect(parElement(f.mesures!)[0]).toMatchObject({
      element_id: m.a1.id,
      realise: 2,
      realise_non_valide: 1,
      reste: 2.5,
      terminaison: 4.5,
    });
    // Fenêtre de mars 2027 à février 2028 : les lignes d'Erin (02/2027) sortent, les mesures de A1 et A2 restent
    // celles de toute la vie (le réalisé de janvier est hors fenêtre).
    const mars = await lire(ctx, m.adm, '?debut=2027-03&mesures=oui');
    expect(parElement(mars.mesures!)).toEqual([
      {
        ressource_id: m.alice.id,
        projet_id: m.pt.id,
        element_id: m.a1.id,
        realise: 2,
        realise_non_valide: 1,
        reste: 2.5,
        terminaison: 4.5,
      },
      {
        ressource_id: m.dave.id,
        projet_id: m.pt.id,
        element_id: m.a2.id,
        realise: 2,
        realise_non_valide: 0,
        reste: 2,
        terminaison: 4,
      },
    ]);
  });

  it('ARM-4 : `charge_vendue` seulement sous `voit_finances` du projet ; aucune clé de coût, de taux ou de marge', async () => {
    const m = await monde();
    const vendu = (f: Fines) =>
      parElement(f.activites).map((a) => ('charge_vendue' in a ? a.charge_vendue : 'absent'));
    expect(vendu(await lire(ctx, m.adm, '?debut=2027-01&mesures=oui'))).toEqual([6, 3, null]);
    // Chef C : écrit sur PT, lit Q sans écrire.
    expect(vendu(await lire(ctx, m.c, '?debut=2027-01&mesures=oui'))).toEqual([6, 3, 'absent']);
    // Chef H : écrit sur Q, lit PT sans écrire : clé absente (pas null) sur PT.
    expect(vendu(await lire(ctx, m.h, '?debut=2027-01&mesures=oui'))).toEqual([
      'absent',
      'absent',
      null,
    ]);
    const lecteur = await chefLecteurDePt(ctx, m);
    expect(vendu(await lire(ctx, lecteur, '?debut=2027-01&mesures=oui'))).toEqual([
      'absent',
      'absent',
      'absent',
    ]);
    // Leader métier : lit tout, aucun vendu.
    const leader = await lire(ctx, m.l, '?debut=2027-01&mesures=oui');
    expect(vendu(leader)).toEqual(['absent', 'absent', 'absent']);
    expect(leader.mesures!.length).toBe(3);
    for (const qui of [m.adm, m.c, m.l]) {
      const interdites = [
        ...toutesLesCles(await lire(ctx, qui, '?debut=2027-01&mesures=oui')),
      ].filter((k) => /cout|taux|marge|montant/.test(k));
      expect(interdites).toEqual([]);
    }
  });

  it('ARM-5 : `mesures` invalide : 400 ; ordre 401, 403 (rôle ressource), 400 ; base inchangée', async () => {
    const m = await monde();
    for (const v of ['non', '', 'OUI', '1', 'oui,oui']) {
      const res = await sansEffet(
        ctx,
        400,
        () => appel(ctx, m.adm).get(`/api/charge?debut=2027-01&mesures=${v}`),
        `mesures=${v}`,
      );
      expect(res.json()).toEqual({ erreur: 'Données invalides' });
    }
    await sansEffet(ctx, 400, () => appel(ctx, m.adm).get('/api/charge?mesures=oui'), 'sans debut');
    await sansEffet(ctx, 401, () => appel(ctx).get('/api/charge?debut=2027-01&mesures=non'));
    const refus = await sansEffet(ctx, 403, () =>
      appel(ctx, m.alice).get('/api/charge?debut=x&mesures=non'),
    );
    expect(refus.json()).toEqual({ erreur: 'Interdit' });
  });

  it('ARM-6 : filtre d’équipe : mesures des seules paires listées', async () => {
    const m = await monde();
    const dev = await lire(ctx, m.adm, `?debut=2027-01&equipe=${m.dev}&mesures=oui`);
    expect(parElement(dev.mesures!).map((x) => x.ressource_id)).toEqual([m.alice.id, m.dave.id]);
    const aucune = await lire(ctx, m.adm, '?debut=2027-01&equipe=aucune&mesures=oui');
    expect(aucune.mesures!.map((x) => x.ressource_id)).toEqual([m.erin.id]);
    const ops = await lire(ctx, m.adm, `?debut=2027-01&equipe=${m.ops}&mesures=oui`);
    expect(ops.mesures).toEqual([]);
    expect(ops.date_lecture).toBe('2027-02-20');
  });

  it('ARM-7 : sous-projet (`parent_id`, OTP hérité) et projet clos', async () => {
    const m = await monde();
    const spt = await creerProjet(ctx, m.adm, {
      code: 'SPT',
      nom: 'Sous-projet',
      parent_id: m.pt.id,
      chef_id: m.c.id,
    });
    const s = await activite(ctx, m.adm, spt.id, m.alice, 'Étude');
    await imputer(ctx, m.alice, s.assignation, spt.id, '2027-01-14', 'validee', m.adm);
    await ctx.pool.query('UPDATE projet SET clos = true WHERE id = $1', [spt.id]);
    const f = await lire(ctx, m.adm, '?debut=2027-01&mesures=oui');
    const sous = f.projets.find((p) => p.code === 'SPT')!;
    expect(sous).toMatchObject({ parent_id: m.pt.id, otp_effectif: 'OTP-T', clos: true });
    expect(f.projets.find((p) => p.code === 'PT')).toMatchObject({ parent_id: null, clos: false });
    expect(f.mesures!.some((x) => x.projet_id === spt.id && x.realise === 1)).toBe(true);
  });

  it('ARM-8 : lecture seule : base inchangée', async () => {
    const m = await monde();
    await sansEffet(ctx, 200, () => appel(ctx, m.adm).get('/api/charge?debut=2027-01&mesures=oui'));
    await sansEffet(ctx, 200, () => appel(ctx, m.l).get('/api/charge?debut=2027-01&mesures=oui'));
    await sansEffet(ctx, 200, () => appel(ctx, m.adm).get('/api/charge/couts?debut=2027-01'));
  });
});

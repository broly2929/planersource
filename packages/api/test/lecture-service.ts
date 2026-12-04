import { expect } from 'vitest';
import type { TestCtx } from './helpers.js';
import { appel, type Acteur } from './lot1-helpers.js';

/**
 * Lecture par les routes en service (D-361) : les anciennes routes `GET /api/plan-de-charge` et
 * `GET /api/couts` sont retirées (D-345) ; ces aides recomposent leur forme depuis `GET /api/charge` et
 * `GET /api/charge/couts`, pour que les tests de calcul gardent leurs assertions. Aucun module de `src`.
 */

interface Fines {
  mois: string[];
  ressources: { ressource_id: number; nom: string; actif: boolean; equipe_id: number | null }[];
  projets: {
    projet_id: number;
    code: string;
    nom: string;
    otp_effectif?: string | null;
    clos?: boolean;
  }[];
  disponibles: { ressource_id: number; mois: string; disponible: number }[];
  lignes: {
    ressource_id: number;
    projet_id: number;
    mois: string;
    planifie: number;
    reel: number;
  }[];
}

interface Couts {
  lignes: {
    ressource_id: number;
    projet_id: number;
    mois: string;
    realise: number;
    reste: number;
    cout: number;
    taux_manquant: boolean;
  }[];
}

const c = (v: number): number => Math.round(v * 100);
const j = (v: number): number => v / 100;
const comparer = (x: string, y: string): number => {
  const a = x.toLowerCase();
  const b = y.toLowerCase();
  return a < b ? -1 : a > b ? 1 : 0;
};

async function get<T>(ctx: TestCtx, qui: Pick<Acteur, 'cookie'>, adresse: string): Promise<T> {
  const res = await appel(ctx, qui as Acteur).get(adresse);
  expect(res.statusCode, `${adresse} ${res.body}`).toBe(200);
  return res.json() as T;
}

export interface MoisPlan {
  mois: string;
  disponible: number;
  reel: number;
  planifie: number;
  charge: number;
  ecart: number;
}

export interface PlanLu {
  mois: string[];
  ressources: {
    ressource_id: number;
    nom: string;
    actif: boolean;
    equipe_id: number | null;
    mois: MoisPlan[];
    projets: {
      projet_id: number;
      code: string;
      nom: string;
      mois: { mois: string; reel: number; planifie: number; charge: number }[];
    }[];
  }[];
}

/** Forme de l'ancien `GET /api/plan-de-charge?<requete>`, lue dans `GET /api/charge?<requete>`. */
export async function planLu(ctx: TestCtx, qui: Acteur, requete: string): Promise<PlanLu> {
  const f = await get<Fines>(ctx, qui, `/api/charge${requete}`);
  const n = f.mois.length;
  const idx = new Map(f.mois.map((m, i) => [m, i]));
  const zeros = () => Array.from({ length: n }, () => ({ reel: 0, plan: 0 }));
  const parR = new Map(
    f.ressources.map((r) => [
      r.ressource_id,
      { tot: zeros(), proj: new Map<number, ReturnType<typeof zeros>>() },
    ]),
  );
  for (const l of f.lignes) {
    const r = parR.get(l.ressource_id);
    const i = idx.get(l.mois);
    if (!r || i === undefined || !f.projets.some((p) => p.projet_id === l.projet_id)) continue;
    const p = r.proj.get(l.projet_id) ?? zeros();
    r.proj.set(l.projet_id, p);
    for (const x of [r.tot[i]!, p[i]!]) {
      x.reel += c(l.reel);
      x.plan += c(l.planifie);
    }
  }
  const dispo = new Map<string, number>(
    f.disponibles.map((d) => [`${d.ressource_id}:${d.mois}`, c(d.disponible)]),
  );
  const ressources = [...f.ressources]
    .sort((x, y) => comparer(x.nom, y.nom) || x.ressource_id - y.ressource_id)
    .map((r) => {
      const p = parR.get(r.ressource_id)!;
      return {
        ressource_id: r.ressource_id,
        nom: r.nom,
        actif: r.actif,
        equipe_id: r.equipe_id,
        mois: f.mois.map((m, i) => {
          const d = dispo.get(`${r.ressource_id}:${m}`) ?? 0;
          const charge = p.tot[i]!.reel + p.tot[i]!.plan;
          return {
            mois: m,
            disponible: j(d),
            reel: j(p.tot[i]!.reel),
            planifie: j(p.tot[i]!.plan),
            charge: j(charge),
            ecart: j(d - charge),
          };
        }),
        projets: [...p.proj.entries()]
          .map(([id, t]) => {
            const pr = f.projets.find((x) => x.projet_id === id)!;
            return {
              projet_id: id,
              code: pr.code,
              nom: pr.nom,
              mois: f.mois.map((m, i) => ({
                mois: m,
                reel: j(t[i]!.reel),
                planifie: j(t[i]!.plan),
                charge: j(t[i]!.reel + t[i]!.plan),
              })),
            };
          })
          .sort((x, y) => comparer(x.code, y.code) || x.projet_id - y.projet_id),
      };
    });
  return { mois: f.mois, ressources };
}

interface Cumul {
  reel: number;
  planifie: number;
  cout: number;
  manquant: boolean;
}

const vide = (): Cumul => ({ reel: 0, planifie: 0, cout: 0, manquant: false });
const ajouter = (a: Cumul, b: Cumul): void => {
  a.reel += b.reel;
  a.planifie += b.planifie;
  a.cout += b.cout;
  a.manquant = a.manquant || b.manquant;
};
const arrondi = (a: Cumul) => ({
  reel: Math.round(a.reel * 100) / 100,
  planifie: Math.round(a.planifie * 100) / 100,
  cout: Math.round(a.cout * 100) / 100,
  taux_manquant: a.manquant,
});

export interface CoutsLus {
  mois: string[];
  projets: {
    projet_id: number;
    code: string;
    nom: string;
    otp_effectif: string | null;
    clos: boolean;
    mois: ReturnType<typeof moisCouts>;
    total: ReturnType<typeof arrondi>;
    ressources: {
      ressource_id: number;
      nom: string;
      actif: boolean;
      mois: ReturnType<typeof moisCouts>;
      total: ReturnType<typeof arrondi>;
    }[];
  }[];
  total: { mois: ReturnType<typeof moisCouts>; total: ReturnType<typeof arrondi> };
}

const moisCouts = (mois: string[], parMois: Map<string, Cumul>) =>
  mois.map((m) => ({ mois: m, ...arrondi(parMois.get(m) ?? vide()) }));

/** Forme de l'ancien `GET /api/couts?<requete>`, lue dans `GET /api/charge/couts` et `GET /api/charge`. */
export async function coutsLus(ctx: TestCtx, qui: Acteur, requete: string): Promise<CoutsLus> {
  const f = await get<Fines>(ctx, qui, `/api/charge${requete}`);
  const k = await get<Couts>(ctx, qui, `/api/charge/couts${requete}`);
  const parPR = new Map<string, Map<string, Cumul>>();
  for (const l of k.lignes) {
    const cle = `${l.projet_id}:${l.ressource_id}`;
    const m = parPR.get(cle) ?? new Map<string, Cumul>();
    parPR.set(cle, m);
    const x = m.get(l.mois) ?? vide();
    m.set(l.mois, x);
    ajouter(x, { reel: l.realise, planifie: l.reste, cout: l.cout, manquant: l.taux_manquant });
  }
  const somme = (liste: Map<string, Cumul>[]): Map<string, Cumul> => {
    const s = new Map<string, Cumul>();
    for (const m of liste) {
      for (const [mois, x] of m) {
        const y = s.get(mois) ?? vide();
        s.set(mois, y);
        ajouter(y, x);
      }
    }
    return s;
  };
  const total = (m: Map<string, Cumul>) => {
    const t = vide();
    for (const x of m.values()) ajouter(t, x);
    return arrondi(t);
  };
  const idsProjets = [...new Set(k.lignes.map((l) => l.projet_id))];
  const projets = f.projets
    .filter((p) => idsProjets.includes(p.projet_id))
    .map((p) => {
      const ressources = [
        ...new Set(k.lignes.filter((l) => l.projet_id === p.projet_id).map((l) => l.ressource_id)),
      ]
        .map((id) => {
          const r = f.ressources.find((x) => x.ressource_id === id)!;
          const m = parPR.get(`${p.projet_id}:${id}`)!;
          return {
            ressource_id: id,
            nom: r.nom,
            actif: r.actif,
            mois: moisCouts(f.mois, m),
            total: total(m),
          };
        })
        .sort((x, y) => comparer(x.nom, y.nom) || x.ressource_id - y.ressource_id);
      const m = somme(ressources.map((r) => parPR.get(`${p.projet_id}:${r.ressource_id}`)!));
      return {
        projet_id: p.projet_id,
        code: p.code,
        nom: p.nom,
        otp_effectif: p.otp_effectif ?? null,
        clos: p.clos ?? false,
        mois: moisCouts(f.mois, m),
        total: total(m),
        ressources,
        _m: m,
      };
    })
    .sort((x, y) => comparer(x.code, y.code) || x.projet_id - y.projet_id);
  const general = somme(projets.map((p) => p._m));
  return {
    mois: f.mois,
    projets: projets.map(({ _m, ...p }) => p),
    total: { mois: moisCouts(f.mois, general), total: total(general) },
  };
}

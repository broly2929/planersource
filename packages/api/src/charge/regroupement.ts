/**
 * Vues de charge, brique 2 (D-317, SPEC §7 « Vues de charge », point 3) : regroupements purs des données fines.
 * Aucun accès base, réseau ni horloge. Les sommes se font en centièmes (valeurs fines à 2 décimales au plus).
 */
import type {
  LigneProjet,
  LigneRessource,
  MoisProjet,
  PlanDeCharge,
} from '../planning/plan-de-charge.js';

/** Données fines : réponse de `GET /api/charge` (point 2). */
export interface ChargeFine {
  mois: string[];
  ressources: { ressource_id: number; nom: string; actif: boolean; equipe_id: number | null }[];
  projets: { projet_id: number; code: string; nom: string }[];
  activites: { element_id: number; projet_id: number; wbs: string; nom: string }[];
  disponibles: { ressource_id: number; mois: string; disponible: number }[];
  lignes: {
    ressource_id: number;
    projet_id: number;
    element_id: number;
    mois: string;
    planifie: number;
    reel: number;
  }[];
}

export interface LigneActivite {
  element_id: number;
  wbs: string;
  nom: string;
  mois: MoisProjet[];
}
export interface LigneProjetDetail extends LigneProjet {
  activites: LigneActivite[];
}
export interface LigneRessourceDetail extends Omit<LigneRessource, 'projets'> {
  projets: LigneProjetDetail[];
}
/** Présélection « Détail par activité » : ressource › projet › activité, par mois. */
export interface DetailParActivite {
  mois: string[];
  ressources: LigneRessourceDetail[];
}

const cents = (v: number): number => Math.round(v * 100);
const jours = (c: number): number => c / 100;

/** Comparaison de textes, casse ignorée (D-154 (4) et (5)). */
const comparer = (x: string, y: string): number => {
  const a = x.toLowerCase();
  const b = y.toLowerCase();
  return a < b ? -1 : a > b ? 1 : 0;
};

/** Ordre WBS : segments numériques comparés un à un (1 < 1.2 < 1.10 < 2). */
function comparerWbs(x: string, y: string): number {
  const a = x.split('.').map(Number);
  const b = y.split('.').map(Number);
  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    if (a[i] !== b[i]) return a[i]! - b[i]!;
  }
  return a.length - b.length;
}

/** Réel et planifié en centièmes, par mois. */
interface Cumul {
  reel: number[];
  plan: number[];
}
const cumulVide = (n: number): Cumul => ({
  reel: Array.from({ length: n }, () => 0),
  plan: Array.from({ length: n }, () => 0),
});
const moisDe = (mois: string[], c: Cumul): MoisProjet[] =>
  mois.map((m, i) => ({
    mois: m,
    reel: jours(c.reel[i]!),
    planifie: jours(c.plan[i]!),
    charge: jours(c.reel[i]! + c.plan[i]!),
  }));

interface ProjetCumule {
  projet: ChargeFine['projets'][number];
  cumul: Cumul;
  activites: Map<number, Cumul>;
}

/** Arbre commun aux deux présélections : par ressource, totaux et projets (avec leurs activités). */
function cumuler(f: ChargeFine) {
  const n = f.mois.length;
  const indexMois = new Map(f.mois.map((m, i) => [m, i]));
  const projets = new Map(f.projets.map((p) => [p.projet_id, p]));
  const parRessource = new Map<number, { total: Cumul; projets: Map<number, ProjetCumule> }>();
  for (const r of f.ressources) {
    parRessource.set(r.ressource_id, { total: cumulVide(n), projets: new Map() });
  }
  for (const l of f.lignes) {
    const r = parRessource.get(l.ressource_id);
    const i = indexMois.get(l.mois);
    const projet = projets.get(l.projet_id);
    if (!r || i === undefined || !projet) continue;
    let p = r.projets.get(l.projet_id);
    if (!p) {
      p = { projet, cumul: cumulVide(n), activites: new Map() };
      r.projets.set(l.projet_id, p);
    }
    let a = p.activites.get(l.element_id);
    if (!a) {
      a = cumulVide(n);
      p.activites.set(l.element_id, a);
    }
    for (const c of [r.total, p.cumul, a]) {
      c.reel[i]! += cents(l.reel);
      c.plan[i]! += cents(l.planifie);
    }
  }
  const dispo = new Map<number, number[]>();
  for (const d of f.disponibles) {
    const i = indexMois.get(d.mois);
    if (i === undefined) continue;
    const liste = dispo.get(d.ressource_id) ?? Array.from({ length: n }, () => 0);
    liste[i] = cents(d.disponible);
    dispo.set(d.ressource_id, liste);
  }
  const ressources = [...f.ressources]
    .sort((x, y) => comparer(x.nom, y.nom) || x.ressource_id - y.ressource_id)
    .map((r) => {
      const c = parRessource.get(r.ressource_id)!;
      const disponibles = dispo.get(r.ressource_id) ?? Array.from({ length: n }, () => 0);
      return {
        ressource: r,
        mois: f.mois.map((m, i) => {
          const charge = c.total.reel[i]! + c.total.plan[i]!;
          return {
            mois: m,
            disponible: jours(disponibles[i]!),
            reel: jours(c.total.reel[i]!),
            planifie: jours(c.total.plan[i]!),
            charge: jours(charge),
            ecart: jours(disponibles[i]! - charge),
          };
        }),
        projets: [...c.projets.values()].sort(
          (x, y) =>
            comparer(x.projet.code, y.projet.code) || x.projet.projet_id - y.projet.projet_id,
        ),
      };
    });
  return ressources;
}

/** Présélection « Synthèse » : exactement la réponse de `GET /api/plan-de-charge` (D-154 (2), D-317). */
export function synthese(f: ChargeFine): PlanDeCharge {
  return {
    mois: f.mois,
    ressources: cumuler(f).map((r) => ({
      ressource_id: r.ressource.ressource_id,
      nom: r.ressource.nom,
      actif: r.ressource.actif,
      equipe_id: r.ressource.equipe_id,
      mois: r.mois,
      projets: r.projets.map((p) => ({
        projet_id: p.projet.projet_id,
        code: p.projet.code,
        nom: p.projet.nom,
        mois: moisDe(f.mois, p.cumul),
      })),
    })),
  };
}

/** Présélection « Détail par activité » : ressource › projet › activité (D-317, point 3). */
export function detailParActivite(f: ChargeFine): DetailParActivite {
  const activites = new Map(f.activites.map((a) => [a.element_id, a]));
  return {
    mois: f.mois,
    ressources: cumuler(f).map((r) => ({
      ressource_id: r.ressource.ressource_id,
      nom: r.ressource.nom,
      actif: r.ressource.actif,
      equipe_id: r.ressource.equipe_id,
      mois: r.mois,
      projets: r.projets.map((p) => ({
        projet_id: p.projet.projet_id,
        code: p.projet.code,
        nom: p.projet.nom,
        mois: moisDe(f.mois, p.cumul),
        activites: [...p.activites.entries()]
          .flatMap(([id, c]) => {
            const a = activites.get(id);
            return a ? [{ a, c }] : [];
          })
          .sort((x, y) => comparerWbs(x.a.wbs, y.a.wbs) || x.a.element_id - y.a.element_id)
          .map(({ a, c }) => ({
            element_id: a.element_id,
            wbs: a.wbs,
            nom: a.nom,
            mois: moisDe(f.mois, c),
          })),
      })),
    })),
  };
}

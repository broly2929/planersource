import type { CalendrierCompile } from './calendrier.js';
import { estOuvre } from './calendrier.js';
import { joursDepuis } from './dates.js';
import { requis } from './graphe.js';
import type { Abattement } from './types.js';

export interface RessourceCtx {
  capacite: number;
  /** calendrier de la ressource, jours d'absence en journée entière comptés comme fériés (D-276) */
  cal: CalendrierCompile;
  /** jours d'absence en demi-journée : capacité du jour divisée par deux (D-276) */
  demi?: ReadonlySet<number>;
  /** capacité des jours ouvrés réduits par un forfait de congés (D-455) ; jour absent : capacité ordinaire */
  reduits?: ReadonlyMap<number, number>;
}

/** Capacité d'un jour sans forfait de congés (D-276) : moitié, au centième inférieur, un jour de demi-journée d'absence. */
function capacitePleine(r: RessourceCtx, jour: number): number {
  return r.demi?.has(jour) ? Math.floor(r.capacite / 2) : r.capacite;
}

/** Capacité d'un jour, forfait de congés déduit (D-455). */
export function capaciteJour(r: RessourceCtx, jour: number): number {
  return r.reduits?.get(jour) ?? capacitePleine(r, jour);
}

/**
 * Capacité des jours réduits (D-455, SPEC §4 « Congés prévisionnels dans le calcul », point 2) : sur chaque période,
 * C = capacité des jours ouvrés, absences déduites ; capacité du jour × max(0, C − A) ÷ C, plancher au centième.
 */
export function capacitesReduites(
  r: RessourceCtx,
  abattements: readonly Abattement[],
): Map<number, number> {
  const reduits = new Map<number, number>();
  for (const a of abattements) {
    if (a.charge === 0) continue;
    const jours: number[] = [];
    let total = 0;
    const fin = joursDepuis(a.fin);
    for (let j = joursDepuis(a.debut); j <= fin; j += 1) {
      if (!estOuvre(r.cal, j)) continue;
      jours.push(j);
      total += capacitePleine(r, j);
    }
    const garde = Math.max(0, total - a.charge);
    for (const j of jours) {
      reduits.set(j, total === 0 ? 0 : Math.floor((capacitePleine(r, j) * garde) / total));
    }
  }
  return reduits;
}

/** Abattements refusés (entree_invalide, D-455) : charge non entière ou négative, fin avant début, chevauchement. */
export function abattementsInvalides(abattements: readonly Abattement[]): boolean {
  const tries = [...abattements].sort((a, b) => (a.debut < b.debut ? -1 : 1));
  return tries.some(
    (a, i) =>
      !Number.isInteger(a.charge) ||
      a.charge < 0 ||
      a.fin < a.debut ||
      (i > 0 && (tries[i - 1] as Abattement).fin >= a.debut),
  );
}

export interface FenetreAffectation {
  debut: number | null;
  fin: number | null;
  /** taux d'affectation au projet, en dix-millièmes (5000 = 50 %) */
  taux: number;
}

/** Numéro de semaine ISO (lundi à dimanche) d'un jour ; le lundi 1970-01-05 ouvre la semaine 0. */
export const semaineDe = (jour: number): number => Math.floor((jour - 4) / 7);

/** Charge déjà consommée par ressource et par jour ; disponibilité = capacité − consommé, plancher 0. */
export class Disponibilites {
  private readonly consomme = new Map<number, Map<number, number>>();
  /** Travail décompté du plafond de projet, par ressource, projet plafonnant et semaine. */
  private readonly decompte = new Map<string, number>();

  /** `parents` : projet → projet parent (D-062 Q2) ; un parent absent de la table n'impose rien (Q5). */
  constructor(
    private readonly ressources: ReadonlyMap<number, RessourceCtx>,
    private readonly fenetres: ReadonlyMap<string, FenetreAffectation>,
    private readonly parents: ReadonlyMap<number, number | null>,
  ) {}

  /** Projets dont le plafond s'applique à une activité de `projetId` pour la ressource (D-062 Q2). */
  private plafonnants(ressourceId: number, projetId: number): number[] {
    const ids: number[] = [];
    for (let q: number | null = projetId; q !== null && this.parents.has(q);) {
      if (ids.includes(q)) break;
      if (this.fenetres.has(`${q}:${ressourceId}`)) ids.push(q);
      q = this.parents.get(q) ?? null;
    }
    return ids;
  }

  /** Plafond de la semaine d'un projet pour une ressource, en centièmes (D-062 Q1). */
  private plafondSemaine(ressourceId: number, projetId: number, semaine: number): number {
    const r = requis(this.ressources, ressourceId);
    const taux = requis(this.fenetres, `${projetId}:${ressourceId}`).taux;
    const debut = 4 + 7 * semaine;
    // en demi-centièmes : une demi-journée d'absence compte pour 0,5 jour ouvré (D-276), un jour réduit pour sa
    // capacité (D-455)
    let capacite = 0;
    for (let j = debut; j < debut + 7; j += 1) {
      if (!estOuvre(r.cal, j)) continue;
      const reduit = r.reduits?.get(j);
      capacite += reduit === undefined ? r.capacite * (r.demi?.has(j) ? 1 : 2) : 2 * reduit;
    }
    return Math.floor((taux * capacite) / 20000);
  }

  /** Reliquat du plafond de projet le plus serré qui s'applique ce jour-là ; infini sans plafond. */
  reliquatPlafond(ressourceId: number, projetId: number, jour: number): number {
    const semaine = semaineDe(jour);
    let reliquat = Infinity;
    for (const q of this.plafonnants(ressourceId, projetId)) {
      const pris = this.decompte.get(`${ressourceId}:${q}:${semaine}`) ?? 0;
      reliquat = Math.min(
        reliquat,
        Math.max(0, this.plafondSemaine(ressourceId, q, semaine) - pris),
      );
    }
    return reliquat;
  }

  /**
   * Charge posable un jour : disponibilité de la ressource et reliquat des plafonds de projet.
   * `dejaPoseSemaine` : charge déjà posée, mais pas encore décomptée, par le remplissage en cours
   * dans la même semaine.
   */
  posable(ressourceId: number, projetId: number, jour: number, dejaPoseSemaine = 0): number {
    return Math.min(
      this.disponible(ressourceId, projetId, jour),
      Math.max(0, this.reliquatPlafond(ressourceId, projetId, jour) - dejaPoseSemaine),
    );
  }

  capacite(ressourceId: number): number {
    return requis(this.ressources, ressourceId).capacite;
  }

  /** Vrai si un forfait de congés réduit la capacité de la ressource ce jour-là (D-455). */
  estReduit(ressourceId: number, jour: number): boolean {
    return requis(this.ressources, ressourceId).reduits?.has(jour) ?? false;
  }

  /** Capacité de la ressource ce jour-là (demi-journée d'absence, D-276, et forfait de congés, D-455, déduits). */
  capaciteDuJour(ressourceId: number, jour: number): number {
    return capaciteJour(requis(this.ressources, ressourceId), jour);
  }

  /** Jour ouvré du calendrier de la ressource. */
  estOuvre(ressourceId: number, jour: number): boolean {
    return estOuvre(requis(this.ressources, ressourceId).cal, jour);
  }

  /**
   * Décompte une charge ; avec `projetId`, c'est du travail de ce projet : il est aussi décompté des
   * plafonds de projet (le sien et ceux de ses ancêtres), sans jamais être limité par eux.
   */
  consommer(ressourceId: number, jour: number, charge: number, projetId?: number): void {
    if (projetId !== undefined) {
      const semaine = semaineDe(jour);
      for (const q of this.plafonnants(ressourceId, projetId)) {
        const cle = `${ressourceId}:${q}:${semaine}`;
        this.decompte.set(cle, (this.decompte.get(cle) ?? 0) + charge);
      }
    }
    let parJour = this.consomme.get(ressourceId);
    if (!parJour) {
      parJour = new Map();
      this.consomme.set(ressourceId, parJour);
    }
    parJour.set(jour, (parJour.get(jour) ?? 0) + charge);
  }

  disponible(ressourceId: number, projetId: number, jour: number): number {
    return this.libre(ressourceId, projetId, jour, capaciteJour);
  }

  /** Disponibilité sans forfait de congés : juge la surcharge des modes DDUR et MAN (D-455, point 4). */
  disponiblePleine(ressourceId: number, projetId: number, jour: number): number {
    return this.libre(ressourceId, projetId, jour, capacitePleine);
  }

  private libre(
    ressourceId: number,
    projetId: number,
    jour: number,
    capacite: (r: RessourceCtx, jour: number) => number,
  ): number {
    const r = requis(this.ressources, ressourceId);
    const f = this.fenetres.get(`${projetId}:${ressourceId}`);
    if (!f || !estOuvre(r.cal, jour)) return 0;
    if ((f.debut !== null && jour < f.debut) || (f.fin !== null && jour > f.fin)) return 0;
    const pris = this.consomme.get(ressourceId)?.get(jour) ?? 0;
    return Math.max(0, capacite(r, jour) - pris);
  }
}

/**
 * Mesures et valorisation d'une paire (activité feuille, ressource), SPEC §12.7 points 1 à 3 (D-337, D-338).
 * Fonctions pures : aucune base, aucune horloge ; la date de lecture est un paramètre. Jours en centièmes
 * (entiers), euros en unités internes de 1/10 000 € (centième de jour × centime), arrondis au centime une seule
 * fois, à la sortie.
 */
import type { PeriodeTaux } from '../planning/couts.js';
import { resoudreTaux } from '../planning/taux.js';

/**
 * Un jour imputé ou planifié d'une paire, ou le cumul de plusieurs jours du même mois, au même taux et du même côté de la
 * date de lecture (D-480) ; `jour` est alors le premier.
 */
export interface JourMesure {
  /** AAAA-MM-JJ */
  jour: string;
  /** Jours, 2 décimales au plus. */
  charge: number;
  nature: 'imputation' | 'planifie';
  /** Imputation portée par une feuille sans validation pour le projet de l'activité (D-176). */
  non_valide: boolean;
}

export interface MoisJours {
  mois: string;
  realise: number;
  realise_non_valide: number;
  reste: number;
}

export interface MesureJours {
  realise: number;
  realise_non_valide: number;
  reste: number;
  terminaison: number;
}

export interface MoisEuros extends MoisJours {
  cout: number;
  taux_manquant: boolean;
}

export interface MesureEuros extends MesureJours {
  taux_manquant: boolean;
}

interface Cumul {
  realise: number;
  non_valide: number;
  reste: number;
}

const centiemes = (n: number): number => Math.round(n * 100);
const enJours = (c: number): number => c / 100;
const enEuros = (u: number): number => Math.round(u / 100) / 100;

const vide = (): Cumul => ({ realise: 0, non_valide: 0, reste: 0 });

/**
 * Répartit chaque jour en réalisé (imputation datée au plus de `lecture`), dont non validé, ou reste
 * (imputation postérieure, travail planifié). `valeur` donne le montant du jour dans l'unité du cumul.
 */
function cumuler(
  jours: JourMesure[],
  lecture: string,
  mois: string[],
  valeur: (j: JourMesure) => number,
): { parMois: Map<string, Cumul>; vie: Cumul } {
  const parMois = new Map<string, Cumul>(mois.map((m) => [m, vide()]));
  const vie = vide();
  for (const j of jours) {
    const v = valeur(j);
    const cibles = [vie, parMois.get(j.jour.slice(0, 7))].filter(
      (c): c is Cumul => c !== undefined,
    );
    for (const c of cibles) {
      if (j.nature === 'imputation' && j.jour <= lecture) {
        c.realise += v;
        if (j.non_valide) c.non_valide += v;
      } else {
        c.reste += v;
      }
    }
  }
  return { parMois, vie };
}

/** Mesures en jours d'une paire sur les `mois` donnés et sur toute sa vie (point 1). */
export function mesurerPaire(entree: { jours: JourMesure[]; lecture: string; mois: string[] }): {
  mois: MoisJours[];
  vie: MesureJours;
} {
  const { parMois, vie } = cumuler(entree.jours, entree.lecture, entree.mois, (j) =>
    centiemes(j.charge),
  );
  return {
    mois: entree.mois.map((m) => {
      const c = parMois.get(m)!;
      return {
        mois: m,
        realise: enJours(c.realise),
        realise_non_valide: enJours(c.non_valide),
        reste: enJours(c.reste),
      };
    }),
    vie: {
      realise: enJours(vie.realise),
      realise_non_valide: enJours(vie.non_valide),
      reste: enJours(vie.reste),
      terminaison: enJours(vie.realise + vie.reste),
    },
  };
}

/** Mesures en euros d'une paire, chaque jour valorisé au taux résolu à ce jour (point 2, §12.6 point 3). */
export function valoriserPaire(entree: {
  jours: JourMesure[];
  lecture: string;
  mois: string[];
  taux: PeriodeTaux[];
  taux_equipe?: PeriodeTaux[];
}): { mois: MoisEuros[]; vie: MesureEuros } {
  const equipe = entree.taux_equipe ?? [];
  // Ressource sans aucune période, propre ou d'équipe : 0, sans marque (§12.3 points 6 et 8).
  const sansTaux = entree.taux.length + equipe.length === 0;
  const manquants = new Set<string>();
  let manquantVie = false;
  const { parMois, vie } = cumuler(entree.jours, entree.lecture, entree.mois, (j) => {
    if (sansTaux || j.charge <= 0) return 0;
    const resolu = resoudreTaux(entree.taux, equipe, j.jour);
    if (!resolu) {
      manquants.add(j.jour.slice(0, 7));
      manquantVie = true;
      return 0;
    }
    return centiemes(j.charge) * centiemes(resolu.montant);
  });
  return {
    mois: entree.mois.map((m) => {
      const c = parMois.get(m)!;
      return {
        mois: m,
        realise: enEuros(c.realise),
        realise_non_valide: enEuros(c.non_valide),
        reste: enEuros(c.reste),
        cout: enEuros(c.realise + c.reste),
        taux_manquant: manquants.has(m),
      };
    }),
    vie: {
      realise: enEuros(vie.realise),
      realise_non_valide: enEuros(vie.non_valide),
      reste: enEuros(vie.reste),
      terminaison: enEuros(vie.realise + vie.reste),
      taux_manquant: manquantVie,
    },
  };
}

/** Somme des mesures de plusieurs paires : nombres additionnés au centième, `taux_manquant` en OU. */
export function sommerMesures<T extends object>(mesures: T[]): T {
  const somme: Record<string, number | boolean> = {};
  for (const m of mesures) {
    for (const [cle, v] of Object.entries(m) as [string, number | boolean][]) {
      const avant = somme[cle];
      somme[cle] =
        typeof v === 'boolean'
          ? v || avant === true
          : enJours(centiemes(typeof avant === 'number' ? avant : 0) + centiemes(v));
    }
  }
  return somme as T;
}

/** Écart à terminaison d'une activité (point 3) : vendu − terminaison ; null sans charge vendue. */
export function ecartTerminaison(vendu: number | null, terminaison: number): number | null {
  return vendu === null ? null : enJours(centiemes(vendu) - centiemes(terminaison));
}

/** Vendu et écart à terminaison d'un agrégat : sommes sur les activités renseignées, null s'il n'y en a aucune. */
export function agregerVendu(activites: { vendu: number | null; terminaison: number }[]): {
  vendu: number | null;
  ecart_terminaison: number | null;
} {
  const renseignees = activites.filter((a) => a.vendu !== null);
  if (renseignees.length === 0) return { vendu: null, ecart_terminaison: null };
  const somme = (valeurs: number[]): number =>
    enJours(valeurs.reduce((t, v) => t + centiemes(v), 0));
  return {
    vendu: somme(renseignees.map((a) => a.vendu!)),
    ecart_terminaison: somme(renseignees.map((a) => ecartTerminaison(a.vendu, a.terminaison)!)),
  };
}

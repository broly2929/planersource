/**
 * Plan de charge (lot 6d, D-154) : forme de la réponse (présélection « Synthèse », D-317) et période de 12 mois.
 * Le calcul passe par les données fines (`charge/donnees.ts`) et leur regroupement (`charge/regroupement.ts`).
 */
export interface MoisRessource {
  mois: string;
  disponible: number;
  reel: number;
  planifie: number;
  charge: number;
  ecart: number;
}

export interface MoisProjet {
  mois: string;
  reel: number;
  planifie: number;
  charge: number;
}

export interface LigneProjet {
  projet_id: number | null;
  code: string | null;
  nom: string | null;
  mois: MoisProjet[];
}

export interface LigneRessource {
  ressource_id: number;
  nom: string;
  actif: boolean;
  equipe_id: number | null;
  mois: MoisRessource[];
  projets: LigneProjet[];
}

export interface PlanDeCharge {
  mois: string[];
  ressources: LigneRessource[];
}

export type FiltreEquipe =
  { genre: 'toutes' } | { genre: 'aucune' } | { genre: 'equipe'; id: number };

/** 12 mois consécutifs à partir de `debut` (AAAA-MM). */
export function listerMois(debut: string): string[] {
  const annee = Number(debut.slice(0, 4));
  const mois0 = Number(debut.slice(5, 7)) - 1;
  return Array.from({ length: 12 }, (_, i) => {
    const total = annee * 12 + mois0 + i;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
  });
}

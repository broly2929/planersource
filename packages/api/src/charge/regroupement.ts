/**
 * Données fines de charge (D-317, SPEC §7 « Vues de charge », point 2). Les regroupements `synthese` et
 * `detailParActivite` sont retirés (D-361) : le regroupement en service est celui du tableau de Pilotage
 * (`charge/tableau.ts`).
 */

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

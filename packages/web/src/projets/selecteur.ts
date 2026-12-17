// Menu du titre de la fiche d'un projet (selecteur-projet, D-437, SPEC §3 points 2 et 3). Fonctions pures.
import { aplatir, type ProjetArbre } from './arbre';

export interface EntreeSelecteur {
  id: number;
  libelle: string;
  profondeur: number;
  coche: boolean;
}

/** Entrées du menu : ordre de l'arborescence de l'écran Projets, tout déplié, sans éléments ; « code — nom ». */
export function entreesSelecteur(projets: ProjetArbre[], courant: number): EntreeSelecteur[] {
  const ouverts = new Set(projets.map((p) => p.id));
  return aplatir(projets, ouverts, new Map()).flatMap((l) =>
    l.type === 'projet'
      ? [
          {
            id: l.projet.id,
            libelle: `${l.projet.code} — ${l.projet.nom}`,
            profondeur: l.profondeur,
            coche: l.projet.id === courant,
          },
        ]
      : [],
  );
}

/** Adresse du projet choisi : `onglet` conservé s'il est présent, tout autre paramètre abandonné. */
export function adresseAutreProjet(id: number, recherche: URLSearchParams): string {
  const onglet = recherche.get('onglet');
  return onglet ? `/projets/${id}?onglet=${encodeURIComponent(onglet)}` : `/projets/${id}`;
}

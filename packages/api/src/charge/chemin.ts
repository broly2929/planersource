/**
 * Chemin des parents (SPEC « Chemin des parents : Accueil et Pilotage (rex-chemins, D-343) » et D-342 point 6) :
 * fonctions pures, sans accès base, partagées par la Feuille de temps, l'Accueil et Pilotage.
 */
import type { LigneTableau } from './tableau.js';

/** Activité parente d'une activité, de la racine vers le parent direct. */
export interface Parent {
  id: number;
  wbs: string;
  nom: string;
}

/** Ligne grise de chemin : le projet (retrait 0) ou une activité parente (retrait = rang, 1 pour le premier niveau). */
export interface LigneChemin {
  cle: string;
  type: 'projet' | 'parent';
  retrait: number;
  libelle: string;
}

export const libelleParent = (p: Parent): string => `${p.wbs} ${p.nom}`;

/**
 * Lignes de chemin à poser avant une activité : son projet (absent si `projet` est null : la ligne de projet existe
 * déjà) puis ses parents, sans ceux déjà affichés (`vus`, complété au passage). Un sous-projet est un projet à part
 * entière : jamais précédé de son projet parent.
 */
export function cheminAAfficher(
  projet: { id: number | string; nom: string } | null,
  parents: Parent[],
  vus: Set<string>,
  prefixe = '',
): LigneChemin[] {
  const chemin: LigneChemin[] = [
    ...(projet
      ? [{ cle: `p-${projet.id}`, type: 'projet' as const, retrait: 0, libelle: projet.nom }]
      : []),
    ...parents.map((p, i) => ({
      cle: `a-${p.id}`,
      type: 'parent' as const,
      retrait: i + 1,
      libelle: libelleParent(p),
    })),
  ];
  return chemin
    .map((c) => ({ ...c, cle: `${prefixe}${c.cle}` }))
    .filter((c) => {
      if (vus.has(c.cle)) return false;
      vus.add(c.cle);
      return true;
    });
}

export type ElementChemin<T> =
  { genre: 'chemin'; ligne: LigneChemin } | { genre: 'ligne'; item: T };

interface Noeud<T> {
  /** Ligne de chemin du noeud (projet ou parent) ; les éléments sont dans l'ordre de première apparition. */
  ligne: LigneChemin | null;
  enfants: ({ item: T } | { noeud: Noeud<T> })[];
}

/**
 * Regroupe des lignes déjà triées par projet puis par parent (Accueil, SPEC point 1) : chaque groupe prend la place de
 * sa première ligne dans l'ordre reçu, les éléments d'un groupe gardent leur ordre relatif. Une ligne sans projet
 * (masquée) reste seule, sans chemin.
 */
export function regrouperParChemin<T>(
  items: T[],
  lire: (t: T) => { projet: { id: number | string; nom: string } | null; parents: Parent[] },
): ElementChemin<T>[] {
  const racine: Noeud<T> = { ligne: null, enfants: [] };
  const projets = new Map<string, Noeud<T>>();
  const fils = new Map<Noeud<T>, Map<number, Noeud<T>>>();
  for (const item of items) {
    const { projet, parents } = lire(item);
    if (!projet) {
      racine.enfants.push({ item });
      continue;
    }
    let courant = projets.get(String(projet.id));
    if (!courant) {
      courant = {
        ligne: { cle: `p-${projet.id}`, type: 'projet', retrait: 0, libelle: projet.nom },
        enfants: [],
      };
      projets.set(String(projet.id), courant);
      racine.enfants.push({ noeud: courant });
    }
    parents.forEach((p, i) => {
      const dessous = fils.get(courant!) ?? new Map<number, Noeud<T>>();
      fils.set(courant!, dessous);
      let n = dessous.get(p.id);
      if (!n) {
        n = {
          ligne: { cle: `a-${p.id}`, type: 'parent', retrait: i + 1, libelle: libelleParent(p) },
          enfants: [],
        };
        dessous.set(p.id, n);
        courant!.enfants.push({ noeud: n });
      }
      courant = n;
    });
    courant.enfants.push({ item });
  }
  const sortie: ElementChemin<T>[] = [];
  const parcourir = (n: Noeud<T>): void => {
    if (n.ligne) sortie.push({ genre: 'chemin', ligne: n.ligne });
    for (const e of n.enfants) {
      if ('item' in e) sortie.push({ genre: 'ligne', item: e.item });
      else parcourir(e.noeud);
    }
  };
  parcourir(racine);
  return sortie;
}

/** Ligne du tableau ou ligne grise de chemin ; `profondeur` : celle de l'activité que la ligne grise précède. */
export type LignePilotage = LigneTableau | { chemin: LigneChemin; profondeur: number };

/**
 * Pilotage (SPEC point 2) : lignes visibles du tableau, avec les lignes grises des activités parentes insérées avant
 * la première activité qui en dépend, sous sa ligne de projet (`parent` de la ligne d'activité), une fois par ligne de
 * projet. La ligne de projet existante tient lieu de projet du chemin. `parentsDe` renvoie undefined sans hiérarchie
 * (arrêté) : aucune ligne grise. Une activité parente déjà affichée (enveloppe, D-518) n'a pas de ligne grise ensuite.
 */
export function cheminsPilotage(
  visibles: LigneTableau[],
  parentsDe: (elementId: number) => Parent[] | undefined,
): LignePilotage[] {
  const vus = new Set<string>();
  const sortie: LignePilotage[] = [];
  for (const l of visibles) {
    if (l.niveau === 'activite' && l.element_id !== null && l.parent !== null) {
      const parents = parentsDe(l.element_id) ?? [];
      for (const c of cheminAAfficher(null, parents, vus, `${l.parent}/`))
        sortie.push({ chemin: c, profondeur: l.profondeur });
      // D-518 point 7 : la ligne d'une enveloppe tient lieu de ligne grise pour son détail
      vus.add(`${l.parent}/a-${l.element_id}`);
    }
    sortie.push(l);
  }
  return sortie;
}

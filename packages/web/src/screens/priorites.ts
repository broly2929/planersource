import { jourDeInstant } from '../dates';
import { langueCourante, nomUtilisateur, t } from '../langue';
/** Ligne de `GET /api/priorites` : dernière modification de la priorité d'une activité (D-313). */
export interface DerniereModification {
  quand: string;
  auteur: string;
  ancienne: number;
  nouvelle: number;
}

/** « <AAAA/MM/JJ> par <auteur> : <ancienne> → <nouvelle> » (jour local du navigateur) ; « — » sans modification. */
export function phraseDerniereModification(d: DerniereModification | null): string {
  if (d === null) return '—';
  const jour = new Date(d.quand);
  const date = Number.isNaN(jour.getTime()) ? d.quand : jourDeInstant(jour);
  return t('{0} par {1} : {2} → {3}', date, nomUtilisateur(d.auteur), d.ancienne, d.nouvelle);
}

const milliers = (n: number) =>
  langueCourante() === 'fr'
    ? n.toLocaleString('fr-FR').replace(/\s/g, ' ')
    : n.toLocaleString('en-GB');

/** Note sous la liste plafonnée (D-412 (3)) : null si la liste est complète. */
export function noteTronque(r: { tronque?: { total: number; affichees: number } }): string | null {
  if (!r.tronque) return null;
  return t(
    'Affichage limité aux {0} premières activités sur {1}.',
    milliers(r.tronque.affichees),
    milliers(r.tronque.total),
  );
}

/** Activité ancêtre d'une ligne de `GET /api/priorites` (D-426). */
export interface ElementChemin {
  id: number;
  wbs: string;
  nom: string;
}

/** « <WBS> <nom> › <WBS> <nom> » : ancêtres de la racine au parent direct ; vide au premier niveau (D-426). */
export function texteChemin(chemin: ElementChemin[]): string {
  return chemin.map((e) => `${e.wbs} ${e.nom}`).join(' › ');
}

/** Cellule « Activité » en texte : chemin des ancêtres puis « <WBS> <nom> » de l'activité (D-426). */
export function texteActivite(a: { wbs: string; nom: string; chemin: ElementChemin[] }): string {
  const chemin = texteChemin(a.chemin);
  return `${chemin === '' ? '' : `${chemin} › `}${a.wbs} ${a.nom}`;
}

/** Lien de l'activité : Gantt du projet, dialogue de l'activité ouvert sur sa priorité (D-426). */
export function lienActivite(projetId: number, activiteId: number): string {
  return `/projets/${projetId}?onglet=gantt&activite=${activiteId}`;
}

/** Cellule « Ressources » : noms séparés par « , » ; « — » si aucune (D-426). */
export function texteRessources(noms: string[]): string {
  return noms.length === 0 ? '—' : noms.map(nomUtilisateur).join(', ');
}

/** Paramètre `activite` du Gantt : entier positif, sinon null (D-426). */
export function lireActiviteCible(valeur: string | null): number | null {
  if (valeur === null || !/^[0-9]+$/.test(valeur)) return null;
  const n = Number(valeur);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

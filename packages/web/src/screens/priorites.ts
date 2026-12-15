/** Ligne de `GET /api/priorites` : dernière modification de la priorité d'une activité (D-313). */
export interface DerniereModification {
  quand: string;
  auteur: string;
  ancienne: number;
  nouvelle: number;
}

const deux = (n: number) => String(n).padStart(2, '0');

/** « <JJ/MM/AAAA> par <auteur> : <ancienne> → <nouvelle> » (jour local du navigateur) ; « — » sans modification. */
export function phraseDerniereModification(d: DerniereModification | null): string {
  if (d === null) return '—';
  const jour = new Date(d.quand);
  const date = Number.isNaN(jour.getTime())
    ? d.quand
    : `${deux(jour.getDate())}/${deux(jour.getMonth() + 1)}/${jour.getFullYear()}`;
  return `${date} par ${d.auteur} : ${d.ancienne} → ${d.nouvelle}`;
}

const milliers = (n: number) => n.toLocaleString('fr-FR').replace(/\s/g, ' ');

/** Note sous la liste plafonnée (D-412 (3)) : null si la liste est complète. */
export function noteTronque(r: { tronque?: { total: number; affichees: number } }): string | null {
  if (!r.tronque) return null;
  return `Affichage limité aux ${milliers(r.tronque.affichees)} premières activités sur ${milliers(r.tronque.total)}.`;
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
  return noms.length === 0 ? '—' : noms.join(', ');
}

/** Paramètre `activite` du Gantt : entier positif, sinon null (D-426). */
export function lireActiviteCible(valeur: string | null): number | null {
  if (valeur === null || !/^[0-9]+$/.test(valeur)) return null;
  const n = Number(valeur);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

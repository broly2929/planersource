/* Calcul global (D-318, SPEC §6 « Calcul global ») : logique pure du bouton, du dialogue et de la mention. */

export interface DernierCalcul {
  date: string;
  utilisateur_id: number | null;
  nom: string | null;
  d0: string;
}

export interface ReponseDernierCalcul {
  dernier: DernierCalcul | null;
  nombre_projets: number;
}

const deux = (n: number) => String(n).padStart(2, '0');

/** Mention « Dernier calcul : JJ/MM/AAAA à HH:MM, par <nom> », en heure locale du navigateur (point 7). */
export function texteDernierCalcul(dernier: DernierCalcul | null): string {
  if (!dernier) return 'Aucun calcul';
  const d = new Date(dernier.date);
  const jour = `${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()}`;
  const heure = `${deux(d.getHours())}:${deux(d.getMinutes())}`;
  return `Dernier calcul : ${jour} à ${heure}, par ${dernier.nom ?? 'un utilisateur supprimé'}`;
}

/** Phrase du dialogue « Calculer le planning » (point 6) ; singulier pour 0 et 1. */
export function phraseNombreProjets(n: number): string {
  return `Tous les projets ouverts sont recalculés (${n} ${n < 2 ? 'projet' : 'projets'}).`;
}

/** Bouton « Calculer » (point 5) : administrateur, leader métier, chef de projet ; jamais ressource. */
export function peutCalculer(role: string | undefined): boolean {
  return role === 'administrateur' || role === 'leader_metier' || role === 'chef_de_projet';
}

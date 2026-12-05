// Lignes sans ressource (D-316, SPEC « Lignes sans ressource »). Fonctions pures : le champ `sans_ressource` est calculé par
// l'API ; l'apparence (jeton `--fond-sans-ressource`, index.css) est portée par l'attribut ci-dessous, partout.

/** Attribut de la ligne du tableau et du fond de ligne du calendrier (marqueur des tests et de l'apparence). */
export function attributsSansRessource(sans: boolean | undefined): {
  'data-sans-ressource'?: 'true';
} {
  return sans === true ? { 'data-sans-ressource': 'true' } : {};
}

/** Ligne d'arbre (projet ou élément) : `sans_ressource` ; un jalon n'est jamais sans ressource. */
export function sansRessourceDeLigne(
  ligne:
    | { type: 'projet'; projet: { sans_ressource?: boolean | undefined } }
    | { type: 'element'; element: { type: string; sans_ressource?: boolean | undefined } },
): boolean {
  if (ligne.type === 'projet') return ligne.projet.sans_ressource === true;
  return ligne.element.type !== 'jalon' && ligne.element.sans_ressource === true;
}

/** Ligne d'arbre de groupe (projet, activité parente) : fond de la zone f quand des couleurs sont choisies (param-2). */
export function ligneArbreDeGroupe(
  ligne:
    | { type: 'projet' }
    | { type: 'element'; element: { type: string; est_parent?: boolean | undefined } },
): boolean {
  if (ligne.type === 'projet') return true;
  return ligne.element.type !== 'jalon' && ligne.element.est_parent === true;
}

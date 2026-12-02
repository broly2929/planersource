/** Utilisateurs supprimés (D-326) : prédicat SQL et libellé uniques, partagés par toutes les lectures. */

/** Libellé d'un utilisateur : « <nom> (supprimé) » s'il est supprimé (SPEC §2 « Suppression d'un utilisateur » point 4). */
export function libelleUtilisateur(nom: string, supprimeLe: Date | string | null): string {
  return supprimeLe === null ? nom : `${nom} (supprimé)`;
}

/** Libellé d'une ressource dans un export : « (inactif) » si elle est inactive, sauf si son nom porte déjà « (supprimé) ». */
export const libelleExport = (nom: string, actif: boolean): string =>
  actif || nom.endsWith(' (supprimé)') ? nom : `${nom} (inactif)`;

/** Prédicat SQL « utilisateur non supprimé » : listes de choix, filtres, écran Utilisateurs (point 3). */
export const NON_SUPPRIME = 'supprime_le IS NULL';

/** Expression SQL du libellé (même règle que `libelleUtilisateur`) pour la table ou l'alias donné. */
export const libelleSql = (nom: string, supprimeLe: string): string =>
  `CASE WHEN ${supprimeLe} IS NULL THEN ${nom} ELSE ${nom} || ' (supprimé)' END`;

export const nomAffiche = (alias: string): string =>
  libelleSql(`${alias}.nom`, `${alias}.supprime_le`);

// Colonnes du tableau de Pilotage (SPEC §12.7 point 8, D-339) : choix gardé dans le navigateur, par compte et par
// regroupement. Aucune dépendance au DOM.
import {
  COLONNES_DEFAUT,
  normaliserColonnes,
  type Regroupement,
} from '../../../api/src/charge/tableau';

const cle = (regroupement: Regroupement, utilisateurId: number | string) =>
  `planersource.pilotage.colonnes.${regroupement}.${utilisateurId}`;

/**
 * Colonnes choisies par ce compte pour ce regroupement : liste ordonnée d'identifiants ; clé absente, valeur
 * illisible, stockage absent ou en panne : défaut du regroupement ; identifiant inconnu ou en double ignoré.
 */
export function lireColonnes(
  stockage: Pick<Storage, 'getItem'> | null,
  regroupement: Regroupement,
  utilisateurId: number | string,
): string[] {
  try {
    const brut = stockage?.getItem(cle(regroupement, utilisateurId));
    if (!brut) return [...COLONNES_DEFAUT[regroupement]];
    const lu: unknown = JSON.parse(brut);
    return Array.isArray(lu) ? normaliserColonnes(lu) : [...COLONNES_DEFAUT[regroupement]];
  } catch {
    return [...COLONNES_DEFAUT[regroupement]];
  }
}

/** Écrit le choix de ce compte pour ce regroupement ; stockage absent ou en panne : ignoré. */
export function ecrireColonnes(
  stockage: Pick<Storage, 'setItem'> | null,
  regroupement: Regroupement,
  utilisateurId: number | string,
  colonnes: string[],
): void {
  try {
    stockage?.setItem(cle(regroupement, utilisateurId), JSON.stringify(colonnes));
  } catch {
    /* stockage indisponible */
  }
}

/** « Rétablir l'affichage par défaut » : retire le choix de ce compte pour ce regroupement. */
export function retablirColonnes(
  stockage: Pick<Storage, 'removeItem'> | null,
  regroupement: Regroupement,
  utilisateurId: number | string,
): void {
  try {
    stockage?.removeItem(cle(regroupement, utilisateurId));
  } catch {
    /* stockage indisponible */
  }
}

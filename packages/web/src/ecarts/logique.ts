// Lot reference (D-325, SPEC §7 « Planning de référence et écarts », point 6) : fonctions pures de l'onglet
// « Écarts » du Pilotage. Aucune dépendance au DOM.

import type { OngletPilotage } from '../plan-de-charge/logique';

export type OngletPilotageEcarts = OngletPilotage;

/** Onglet affiché : `couts` ramené à `charge` pour le leader métier ; inconnu ou absent : `charge`. */
export function ongletPilotage(brut: string | null, leader: boolean): OngletPilotageEcarts {
  if (brut === 'ecarts') return 'ecarts';
  if (brut === 'couts' && !leader) return 'couts';
  return 'charge';
}

/** AAAA-MM-JJ → JJ/MM/AAAA. */
const jjmmaaaa = (jour: string): string => jour.split('-').reverse().join('/');

/** « <nom> (<JJ/MM/AAAA>) », date UTC de `cree_le`. */
export function libelleVersion(nom: string, creeLe: string): string {
  return `${nom} (${jjmmaaaa(creeLe.slice(0, 10))})`;
}

/** Valeur d'une cellule : null « — » ; nombre à virgule, 2 décimales au plus ; date AAAA-MM-JJ → JJ/MM/AAAA. */
export function valeurEcart(v: number | string | null): string {
  if (v === null) return '—';
  if (typeof v === 'string') return jjmmaaaa(v);
  const arrondi = Math.round(v * 100) / 100;
  return String(arrondi === 0 ? 0 : arrondi).replace('.', ',');
}

/** Adresse de l'export CSV de l'écart. */
export function adresseExportEcarts(projet: number, reference: number): string {
  return `/api/ecarts/export?projet=${projet}&reference=${reference}`;
}

const cle = (utilisateurId: number | string) => `planersource.pilotage.ecarts.${utilisateurId}`;

/** Projet choisi par ce compte ; illisible, stockage absent ou en panne : null. */
export function lireProjetEcarts(
  stockage: Pick<Storage, 'getItem'> | null,
  utilisateurId: number | string,
): number | null {
  try {
    const brut = stockage?.getItem(cle(utilisateurId));
    if (!brut) return null;
    const lu: unknown = JSON.parse(brut);
    return typeof lu === 'number' && Number.isInteger(lu) && lu > 0 ? lu : null;
  } catch {
    return null;
  }
}

/** Écrit le projet choisi par ce compte ; stockage absent ou en panne : ignoré. */
export function ecrireProjetEcarts(
  stockage: Pick<Storage, 'setItem'> | null,
  utilisateurId: number | string,
  projet: number | null,
): void {
  try {
    stockage?.setItem(cle(utilisateurId), JSON.stringify(projet));
  } catch {
    /* stockage indisponible */
  }
}

import { formaterDate, produireCsv, type Champ } from '../export/csv.js';
import type { Ecarts, LigneElement } from './calcul.js';

const ENTETES = [
  'Projet',
  'Élément',
  'Charge de référence',
  'Charge actuelle',
  'Écart de charge (j)',
  'Écart de charge (%)',
  'Fin de référence',
  'Fin actuelle',
  'Écart de fin (j ouvrés)',
];

const date = (d: string | null): Champ => (d === null ? null : formaterDate(d));

/** « <WBS> <nom> », suivi de « (jalon) », « (nouvelle) » ou « (retirée) ». */
export function libelleElement(e: Pick<LigneElement, 'wbs' | 'nom' | 'type' | 'etat'>): string {
  const marques = [
    e.type === 'jalon' ? '(jalon)' : null,
    e.etat === 'nouvelle' ? '(nouvelle)' : e.etat === 'retiree' ? '(retirée)' : null,
  ].filter((m) => m !== null);
  return [`${e.wbs} ${e.nom}`, ...marques].join(' ');
}

/** Export CSV de l'écart (D-325, SPEC §7 « Planning de référence et écarts », point 5). */
export function exporterEcarts(ecarts: Ecarts): string {
  const lignes: Champ[][] = [];
  for (const p of ecarts.projets) {
    const projet = `${p.code} · ${p.nom}`;
    const valeurs = (v: Omit<LigneElement, 'element_id' | 'type' | 'wbs' | 'nom' | 'etat'>) => [
      v.charge_reference,
      v.charge_actuelle,
      v.ecart_charge,
      v.ecart_pourcent,
      date(v.fin_reference),
      date(v.fin_actuelle),
      v.ecart_fin,
    ];
    lignes.push([projet, 'Total', ...valeurs(p)]);
    for (const e of p.elements) lignes.push([projet, libelleElement(e), ...valeurs(e)]);
  }
  return produireCsv(ENTETES, lignes);
}

import { formaterDate, produireCsv, type Champ } from '../export/csv.js';
import { TEXTES_FR, type CleServeur, type Textes } from '../langue/textes.js';
import type { Ecarts, LigneElement } from './calcul.js';

const ENTETES: CleServeur[] = [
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
export function libelleElement(
  e: Pick<LigneElement, 'wbs' | 'nom' | 'type' | 'etat'>,
  { t }: Textes = TEXTES_FR,
): string {
  const marques = [
    e.type === 'jalon' ? t('(jalon)') : null,
    e.etat === 'nouvelle' ? t('(nouvelle)') : e.etat === 'retiree' ? t('(retirée)') : null,
  ].filter((m) => m !== null);
  return [`${e.wbs} ${e.nom}`, ...marques].join(' ');
}

/** Export CSV de l'écart (D-325, SPEC §7 « Planning de référence et écarts », point 5). */
export function exporterEcarts(ecarts: Ecarts, textes: Textes = TEXTES_FR): string {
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
    lignes.push([projet, textes.t('Total'), ...valeurs(p)]);
    for (const e of p.elements) lignes.push([projet, libelleElement(e, textes), ...valeurs(e)]);
  }
  return produireCsv(
    ENTETES.map((cle) => textes.t(cle)),
    lignes,
  );
}

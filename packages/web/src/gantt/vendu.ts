import { t } from '../langue';
import { VIDE, formaterNombre } from './libelles';
import { formatMontant } from '../couts';

/** Charge vendue, totaux du projet et écart client (lot 6c, D-149 (7), (8)). */

const MOINS = '−';
const MAX_VENDU = 999999.99;

export type ChargeVendueSaisie = { ok: true; valeur: number | null } | { ok: false };

/** Texte du champ « Charge vendue (j) » : virgule ou point, vide = null ; au plus 2 décimales, 0 à 999999,99. */
export function analyserChargeVendue(texte: string): ChargeVendueSaisie {
  const t = texte.trim();
  if (t === '') return { ok: true, valeur: null };
  if (!/^\d+([.,]\d{1,2})?$/.test(t)) return { ok: false };
  const valeur = Number(t.replace(',', '.'));
  return valeur <= MAX_VENDU ? { ok: true, valeur } : { ok: false };
}

/** Nombre en jours à la virgule décimale, moins typographique si négatif ; « — » si null. */
export function formaterJours(n: number | null): string {
  if (n === null) return VIDE;
  return n < 0 ? `${MOINS}${formaterNombre(-n)}` : formaterNombre(n);
}

export interface TotauxProjet {
  charge_vendue: number | null;
  charge_assignee: number;
  marge: number | null;
  charge_reelle: number;
  /** Coûts (D-229) : présents quand l'utilisateur écrit le projet. */
  cout_planifie?: number;
  cout_reel?: number;
  taux_manquant?: boolean;
}

/** Texte de la région « Totaux du projet » (D-149 (8a)). */
export function texteTotaux(totaux: TotauxProjet): string {
  const couts =
    totaux.cout_planifie === undefined || totaux.cout_reel === undefined
      ? []
      : [
          t('Coût planifié {0}', formatMontant(totaux.cout_planifie)),
          t('Coût à terminaison {0}', formatMontant(totaux.cout_reel)),
        ];
  return [
    t('Vendu {0} j', formaterJours(totaux.charge_vendue)),
    t('Assigné {0} j', formaterJours(totaux.charge_assignee)),
    t('Marge {0} j', formaterJours(totaux.marge)),
    t('Réel {0} j', formaterJours(totaux.charge_reelle)),
    ...couts,
  ].join(' · ');
}

export { formaterEcartClient } from './libelles';

import { formatMontant, tauxEnVigueur, type PeriodeTaux } from './couts';

/** Colonne « Taux du jour » de l'onglet Équipes (SPEC §6 « Lisibilité » point 4) : « 400,00 € » ou « — ». */
export function texteTauxEquipe(periodes: PeriodeTaux[], date: string): string {
  const montant = tauxEnVigueur(periodes, date);
  return montant === null ? '—' : formatMontant(montant);
}

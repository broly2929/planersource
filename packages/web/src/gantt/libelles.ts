import { formaterJour } from '../dates';
import { nombreAffiche, t } from '../langue';
import { libelleMode } from '../modes';

/** Libellés français du Gantt (D-066 6) et formatages d'affichage ; les modes : `modes.ts` (D-123 (5)). */

const DRAPEAUX: Record<string, string> = {
  retard: t('Retard'),
  debut_non_respecte: t('Début non respecté'),
  surcharge: t('Surcharge'),
  depassement_enveloppe: t("Dépassement de l'enveloppe"),
  dependance_non_respectee: t('Dépendance non respectée'),
};

export { libelleMode };
export const libelleDrapeau = (code: string): string => DRAPEAUX[code] ?? code;

/** Initiales d'une feuille : « AB, CD » ; vide sans initiales. */
export const libelleInitiales = (initiales: string[]): string => initiales.join(', ');

export const VIDE = '—';

/** AAAA-MM-JJ → AAAA/MM/JJ ; « — » si absent. */
export function formaterDate(date: string | null): string {
  if (!date) return VIDE;
  return formaterJour(date);
}

/** Nombre à virgule décimale (3 → « 3 », 2.5 → « 2,5 »). */
export function formaterNombre(n: number | null): string {
  return n === null ? VIDE : nombreAffiche(n);
}

/** Avancement en pourcentage : « 0 % », « 12,5 % » ; « — » si vide. */
export function formaterAvancement(n: number | null): string {
  return n === null ? VIDE : `${formaterNombre(n)} %`;
}

/** Nom de la barre « Part non détaillée » d'une enveloppe (D-518 point 1). */
export const nomPart = (enveloppe: string): string => t('{0}, part non détaillée', enveloppe);

/** Avancement (%) de la part non détaillée : réel ÷ (réel + reste), null sans travail. */
export const avancementPart = (reel: number, reste: number): number | null =>
  reel + reste > 0 ? Math.round((reel / (reel + reste)) * 10000) / 100 : null;

/**
 * Nom accessible d'une barre (D-066 12) : « A, du 2027/01/04 au 2027/01/06, retard ». Feuille ETAL ouverte
 * (D-299) : « A, du … au …, après <Après>, avant <Avant> » avant les drapeaux.
 */
export function nomBarre(
  nom: string,
  debut: string,
  fin: string,
  drapeaux: string[],
  bornes?: { apres: string; avant: string },
): string {
  return [t('{0}, du {1} au {2}', nom, formaterDate(debut), formaterDate(fin))]
    .concat(bornes ? [t('après {0}', bornes.apres), t('avant {0}', bornes.avant)] : [])
    .concat(drapeaux.map((d) => libelleDrapeau(d).toLowerCase()))
    .join(', ');
}

/** Texte d'écart client : « +2 j », « −3 j » (moins typographique), « 0 j » (D-149 (8c)). */
export function formaterEcartClient(ecart: number): string {
  if (ecart > 0) return t('+{0} j', ecart);
  if (ecart < 0) return t('−{0} j', -ecart);
  return t('0 j');
}

/** Nom accessible d'un jalon (D-066 12, D-068) : « Jalon, le 2027/01/06 », puis « , retard » si en retard. Avec une date client (D-149 (8e)) : « , date client AAAA/MM/JJ, écart +N j[, engagement client dépassé] ». */
export function nomJalon(
  nom: string,
  date: string,
  drapeaux: string[],
  client?: { date: string; ecart: number; depasse: boolean },
): string {
  const parties = [t('{0}, le {1}', nom, formaterDate(date))].concat(
    drapeaux.map((d) => libelleDrapeau(d).toLowerCase()),
  );
  if (client) {
    parties.push(
      t('date client {0}', formaterDate(client.date)),
      t('écart {0}', formaterEcartClient(client.ecart)),
    );
    if (client.depasse) parties.push(t('engagement client dépassé'));
  }
  return parties.join(', ');
}

/** Informations client d'un jalon pour son nom accessible (D-149 (8e)), undefined sans date client ni écart. */
export function infoClient(e: {
  date_client?: string | null;
  ecart_client?: number | null;
  engagement_depasse?: boolean;
}): { date: string; ecart: number; depasse: boolean } | undefined {
  const ecart = e.ecart_client ?? null;
  if (!e.date_client || ecart === null) return undefined;
  return { date: e.date_client, ecart, depasse: e.engagement_depasse === true };
}

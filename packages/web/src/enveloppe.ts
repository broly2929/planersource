import { formaterNombre } from './gantt/libelles';
import { t } from './langue';

/**
 * Enveloppe à l'écran (SPEC §5.6 « Enveloppe, écrans », D-518) : bandeau de l'onglet « Charge » et encart « Reste à
 * détailler ». Fonctions pures ; les valeurs viennent de l'API, clé `enveloppe` d'une activité (D-517 point 4).
 */
export interface Enveloppe {
  charge_commune: number | null;
  charge_detail: number;
  charge_propre: number;
  charge_reelle: number;
  reste_a_faire: number;
  debut: string | null;
  fin: string | null;
  /** Avec le suivi du projet seulement ; null sans charge commune. */
  reste_a_detailler?: number | null;
  depassement?: number | null;
}

/** Au centième : les différences de nombres décimaux ne laissent pas de résidu. */
const centieme = (n: number): number => Math.round(n * 100) / 100;

export interface PartBandeau {
  cle: 'realise' | 'detail' | 'non-detaille' | 'depassement';
  nom: string;
  jours: number;
}

/** Bandeau (point 3), `reel` = réel de l'activité entière ; null sans charge commune ou sans suivi. */
export function bandeau(
  e: Enveloppe,
  reel: number,
): { titre: string; bilan: string; parts: PartBandeau[] } | null {
  const { reste_a_detailler: aDetailler, depassement: trop } = e;
  if (e.charge_commune === null || typeof aDetailler !== 'number' || typeof trop !== 'number')
    return null;
  const detail = centieme(Math.max(0, e.charge_detail - (reel - e.charge_reelle) - trop));
  const n = formaterNombre;
  const detaille = e.charge_detail >= 2;
  const bilan =
    trop > 0
      ? detaille
        ? t('{0} j détaillés, {1} j de trop', n(e.charge_detail), n(trop))
        : t('{0} j détaillé, {1} j de trop', n(e.charge_detail), n(trop))
      : reel > 0
        ? reel >= 2
          ? t('{0} j réalisés, {1} j à faire', n(reel), n(centieme(detail + aDetailler)))
          : t('{0} j réalisé, {1} j à faire', n(reel), n(centieme(detail + aDetailler)))
        : e.charge_detail > 0
          ? detaille
            ? t('{0} j détaillés, {1} j à détailler', n(e.charge_detail), n(aDetailler))
            : t('{0} j détaillé, {1} j à détailler', n(e.charge_detail), n(aDetailler))
          : t('{0} j à détailler', n(aDetailler));
  const parts: PartBandeau[] = [
    { cle: 'realise', nom: t('Réalisé'), jours: reel },
    { cle: 'detail', nom: reel > 0 ? t('Détail à faire') : t('Détail'), jours: detail },
    {
      cle: 'non-detaille',
      nom: reel > 0 ? t('Non détaillé à faire') : t('Non détaillé'),
      jours: aDetailler,
    },
    { cle: 'depassement', nom: t('Dépassement'), jours: trop },
  ];
  return {
    titre: t('Enveloppe de {0} j', n(e.charge_commune)),
    bilan,
    parts: parts.filter((p) => p.jours > 0),
  };
}

/** Encart (point 4), `ajout` = charge ajoutée au détail, null si elle n'est pas connue ; null : pas d'encart. */
export function encart(
  e: Enveloppe | null,
  ajout: number | null,
): { titre: string; texte: string; depasse: boolean } | null {
  if (
    e === null ||
    e.charge_commune === null ||
    typeof e.reste_a_detailler !== 'number' ||
    typeof e.depassement !== 'number'
  )
    return null;
  const n = formaterNombre;
  const solde = centieme(e.reste_a_detailler - e.depassement - (ajout ?? 0));
  if (solde < 0)
    return {
      titre: t("Dépasse l'enveloppe de {0} j", n(-solde)),
      texte: t("L'enregistrement reste possible. Le drapeau sera affiché dans le Gantt."),
      depasse: true,
    };
  return {
    titre:
      ajout === null || ajout === 0
        ? t('Reste à détailler : {0} j', n(solde))
        : t('Reste à détailler : {0} j → {1} j', n(e.reste_a_detailler), n(solde)),
    texte:
      e.charge_detail >= 2
        ? t('{0} j déjà détaillés sur {1} j.', n(e.charge_detail), n(e.charge_commune))
        : t('{0} j déjà détaillé sur {1} j.', n(e.charge_detail), n(e.charge_commune)),
    depasse: false,
  };
}

/** Ce que lit `enveloppeDe` d'une activité (`GET /api/projets/:id/activites`). */
export interface ActiviteEnveloppe {
  id: number;
  parent_id: number | null;
  mode?: string | undefined;
  close?: boolean | undefined;
  est_parent?: boolean | undefined;
  charge_commune?: number | null | undefined;
  charge_reelle?: number | undefined;
  enveloppe?: Enveloppe | undefined;
}

/**
 * Enveloppe où est prise la charge d'un élément placé sous l'activité `id` (elle-même comprise), null sinon. Une activité
 * « Charge d'équipe » encore sans enfant et sans réel compte comme une enveloppe non détaillée ; close : aucune.
 */
export function enveloppeDe(
  activites: readonly ActiviteEnveloppe[],
  id: number | null,
): Enveloppe | null {
  const parId = new Map(activites.map((a) => [a.id, a]));
  const premiere = id === null ? undefined : parId.get(id);
  if (
    premiere?.mode === 'EQUIPE' &&
    !premiere.close &&
    premiere.est_parent === false &&
    typeof premiere.charge_commune === 'number' &&
    premiere.charge_reelle === 0 &&
    enveloppeDe(activites, premiere.parent_id) === null
  )
    return {
      charge_commune: premiere.charge_commune,
      charge_detail: 0,
      charge_propre: 0,
      charge_reelle: 0,
      reste_a_faire: 0,
      debut: null,
      fin: null,
      reste_a_detailler: premiere.charge_commune,
      depassement: 0,
    };
  for (let a = premiere; a; a = a.parent_id === null ? undefined : parId.get(a.parent_id))
    if (a.enveloppe) return a.close ? null : a.enveloppe;
  return null;
}

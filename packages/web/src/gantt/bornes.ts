import { t } from '../langue';
import { datesLigne, rectLigne, type ElementGantt, type LigneSvg } from './GanttSvg';
import { pointsLien, type Point } from './liens';
import type { Zoom } from './echelle';

/** Bornes d'une activité étalée dans le Gantt (SPEC §6 Affichage 7, 12 et tableau des gestes, D-299). */
export const TITRE_BARRE_ETALEE = t('Dates fixées par les bornes');

/** Trait de borne : élément étalé, côté, tracé orthogonal sans flèche. */
export interface TraitBorne {
  element: number;
  cote: 'apres' | 'avant';
  points: Point[];
}

/** Feuille ETAL ouverte, la seule dont les bornes sont dessinées et nommées. */
function etaleeOuverte(l: LigneSvg): ElementGantt | null {
  if (l.genre !== 'element') return null;
  const e = l.element;
  return e.type === 'activite' && e.mode === 'ETAL' && !e.est_parent && !e.close ? e : null;
}

/** Infobulle de la barre d'une feuille ETAL ouverte ; undefined pour toute autre. */
export const titreBarre = (e: ElementGantt): string | undefined =>
  etaleeOuverte({ genre: 'element', element: e }) ? TITRE_BARRE_ETALEE : undefined;

const indexDe = (lignes: LigneSvg[], id: number | null | undefined): number =>
  id === null || id === undefined
    ? -1
    : lignes.findIndex((l) => l.genre === 'element' && l.element.id === id);

/** Noms des éléments d'un projet (id → nom), lus dans ses données et non dans les lignes affichées (D-301). */
export const nomsDuProjet = (
  elements: readonly { id: number; nom: string }[],
): Map<number, string> => new Map(elements.map((e) => [e.id, e.nom]));

/**
 * Noms des deux bornes d'une feuille ETAL ouverte (nom accessible), lus dans `noms` (données du projet), affichées
 * ou non (D-301) ; sans `noms`, dans les lignes ; undefined si un nom est inconnu. Noms fournis par l'élément
 * (`noms_bornes`, planning d'une ressource, D-311) : pris tels quels.
 */
export function nomsBornes(
  l: LigneSvg,
  lignes: LigneSvg[],
  noms?: ReadonlyMap<number, string>,
): { apres: string; avant: string } | undefined {
  const e = etaleeOuverte(l);
  if (!e) return undefined;
  if (e.noms_bornes) return e.noms_bornes;
  const nom = (id: number | null | undefined) => {
    if (id === null || id === undefined) return undefined;
    if (noms) return noms.get(id);
    const ligne = lignes[indexDe(lignes, id)];
    return ligne?.genre === 'element' ? ligne.element.nom : undefined;
  };
  const apres = nom(e.borne_apres_id);
  const avant = nom(e.borne_avant_id);
  return apres === undefined || avant === undefined ? undefined : { apres, avant };
}

/**
 * Traits en pointillés des bornes : « Après » de la fin de la borne au début de la barre, « Avant » de la fin
 * de la barre au début de la borne (tracé d'un lien FD) ; un trait n'est dessiné que si ses deux extrémités
 * sont affichées et datées ; aucun pour une activité ETAL close ou parente.
 */
export function traitsBornes(lignes: LigneSvg[], origine: string, zoom: Zoom): TraitBorne[] {
  const traits: TraitBorne[] = [];
  lignes.forEach((l, i) => {
    const e = etaleeOuverte(l);
    if (!e || !datesLigne(l)) return;
    const barre = rectLigne(l, i, origine, zoom);
    if (!barre) return;
    for (const [cote, id] of [
      ['apres', e.borne_apres_id],
      ['avant', e.borne_avant_id],
    ] as const) {
      const j = indexDe(lignes, id);
      const borne = j === -1 ? null : rectLigne(lignes[j]!, j, origine, zoom);
      if (!borne) continue;
      traits.push({
        element: e.id,
        cote,
        points: cote === 'apres' ? pointsLien('FD', borne, barre) : pointsLien('FD', barre, borne),
      });
    }
  });
  return traits;
}

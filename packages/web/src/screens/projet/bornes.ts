import { messageServeur, t } from '../../langue';
import { ApiError } from '../../api';
import { ancetresDe, descendantsDe, type LigneArbo, type OptionListe } from '../../saisieActivites';

/** Bornes « Après » et « Avant » d'une activité étalée dans le dialogue (SPEC §6 Affichage 17, D-299). */
export const LIBELLE_CHOIX_BORNE = t('Choisir un élément');
const NBSP = ' ';

/** Les deux listes ne sont affichées qu'en mode Étalé. */
export const bornesVisibles = (mode: string): boolean => mode === 'ETAL';

/**
 * Éléments interdits comme borne : l'activité (`id`), ses descendants et ses ancêtres ; à la création (`id` null),
 * le parent choisi et les ancêtres de ce parent (D-301) ; en modification avec un parent choisi dans le dialogue
 * (`parent` défini), ce parent et ses ancêtres à la place des ancêtres actuels (D-311).
 */
function exclusBornes(
  lignes: LigneArbo[],
  id: number | null,
  parent: number | null | undefined,
): Set<number> {
  const exclus = new Set<number>();
  if (id !== null) {
    exclus.add(id);
    for (const d of descendantsDe(lignes, id)) exclus.add(d);
  }
  if (id !== null && parent === undefined) {
    for (const a of ancetresDe(lignes, id)) exclus.add(a);
  } else if (parent !== null && parent !== undefined) {
    exclus.add(parent);
    for (const a of ancetresDe(lignes, parent)) exclus.add(a);
  }
  return exclus;
}

/**
 * Candidats d'une liste de borne : jalons et activités du projet, sauf les éléments interdits (`exclusBornes`) ;
 * ordre WBS, indentation par niveau ; deux éléments de même nom du projet sont départagés par leur numéro WBS
 * (« nom (1.2) »). `parent` : parent choisi dans le dialogue (null : racine) ; en modification, undefined tant
 * que la liste « Activité parente » n'a pas changé (D-311).
 */
export function candidatsBornes(
  lignes: LigneArbo[],
  id: number | null,
  parent?: number | null,
): OptionListe[] {
  const exclus = exclusBornes(lignes, id, id === null ? (parent ?? null) : parent);
  const noms = new Map<string, number>();
  for (const l of lignes) noms.set(l.nom, (noms.get(l.nom) ?? 0) + 1);
  return [
    { value: '', label: LIBELLE_CHOIX_BORNE },
    ...lignes
      .filter((l) => !exclus.has(l.id))
      .map((l) => ({
        value: String(l.id),
        label:
          NBSP.repeat(2 * (l.wbs.split('.').length - 1)) +
          ((noms.get(l.nom) ?? 0) > 1 ? `${l.nom} (${l.wbs})` : l.nom),
      })),
  ];
}

/**
 * Bornes après un changement du parent dans le dialogue de création (D-301) ou de modification (`id`, D-311) : une
 * borne devenue interdite est vidée, l'autre est gardée.
 */
export function bornesApresParent(
  lignes: LigneArbo[],
  parent: number | null,
  apres: string,
  avant: string,
  id: number | null = null,
): { apres: string; avant: string } {
  const exclus = exclusBornes(lignes, id, parent);
  const garder = (v: string) => (v !== '' && exclus.has(Number(v)) ? '' : v);
  return { apres: garder(apres), avant: garder(avant) };
}

/**
 * Texte d'aide en quittant le mode Étalé : les bornes enregistrées seront retirées ; null si l'activité
 * n'était pas étalée avec ses deux bornes, ou si le mode reste Étalé.
 */
export function texteBornesRetirees(
  modeInitial: string,
  mode: string,
  apresInitial: number | null,
  avantInitial: number | null,
  lignes: LigneArbo[],
): string | null {
  if (modeInitial !== 'ETAL' || mode === 'ETAL') return null;
  const nom = (id: number | null) => lignes.find((l) => l.id === id)?.nom;
  const apres = nom(apresInitial);
  const avant = nom(avantInitial);
  if (apres === undefined || avant === undefined) return null;
  return t("Les bornes (après {0}, avant {1}) seront retirées à l'enregistrement.", apres, avant);
}

/** Bornes envoyées : les deux en mode Étalé, aucune sinon (l'API les remet à null, SPEC §3). */
export function corpsBornes(
  mode: string,
  apres: string,
  avant: string,
): { borne_apres_id?: number; borne_avant_id?: number } {
  return bornesVisibles(mode)
    ? { borne_apres_id: Number(apres), borne_avant_id: Number(avant) }
    : {};
}

/** Saisie complète : hors du mode Étalé, toujours ; en mode Étalé, les deux listes renseignées. */
export const bornesCompletes = (mode: string, apres: string, avant: string): boolean =>
  !bornesVisibles(mode) || (apres !== '' && avant !== '');

const CODES_BORNES = ['bornes_requises', 'mode_incompatible', 'borne_invalide'];

/**
 * Refus 422 des bornes affichés avec le message de l'API ; le cycle (422 sans code) seulement en mode Étalé ;
 * null pour tout autre refus (texte habituel).
 */
export function texteRefusBornes(err: unknown, modeEtal: boolean): string | null {
  if (!(err instanceof ApiError) || err.status !== 422 || !err.erreur) return null;
  if (err.code !== undefined)
    return CODES_BORNES.includes(err.code) ? messageServeur(err.erreur) : null;
  return modeEtal ? messageServeur(err.erreur) : null;
}

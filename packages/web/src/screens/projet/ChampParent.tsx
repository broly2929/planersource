import { t } from '../../langue';
import { useState } from 'react';
import { useDialoguePret } from '../../components/Dialog';
import { Select } from '../../components/Select';
import { optionsParent, parentChange, type LigneArbo } from '../../saisieActivites';
import { useListe } from './commun';

/** Éléments du projet en ordre WBS, ou null tant qu'ils ne sont pas chargés. */
export function useArbo(projetId: number) {
  const [etat, relire] = useListe<LigneArbo[]>(`/api/projets/${projetId}/planning`);
  return { lignes: etat.statut === 'ok' ? etat.donnees : null, relire };
}

/** Liste « Activité parente » ; absente tant que les éléments du projet ne sont pas chargés. */
export function ChampParent({
  lignes,
  id,
  valeur,
  onChange,
}: {
  lignes: LigneArbo[] | null;
  /** Élément modifié (exclu de la liste avec ses descendants), null à la création. */
  id: number | null;
  valeur: string;
  onChange: (valeur: string) => void;
}) {
  useDialoguePret(lignes !== null);
  if (lignes === null) return null;
  return (
    <Select
      label={t('Activité parente')}
      value={valeur}
      onChange={(e) => onChange(e.target.value)}
      options={optionsParent(lignes, id)}
    />
  );
}

/**
 * Parent d'un élément modifié : champ, et clé du PATCH. Le parent part avec les autres champs, en un seul
 * enregistrement (SPEC §6 « Saisie des activités » 1, D-525) ; refusé, rien n'est écrit.
 */
export function useParentModif(projetId: number, id: number) {
  const { lignes } = useArbo(projetId);
  const actuel = lignes?.find((l) => l.id === id)?.parent_id ?? null;
  const [choix, setChoix] = useState<string | null>(null);
  const valeur = choix ?? (actuel === null ? '' : String(actuel));
  /** Parent choisi et non enregistré (null : racine) ; undefined si la liste n'a pas changé (D-311). */
  const choisi =
    lignes !== null && parentChange(actuel, valeur)
      ? valeur === ''
        ? null
        : Number(valeur)
      : undefined;
  return {
    champ: <ChampParent lignes={lignes} id={id} valeur={valeur} onChange={setChoix} />,
    /** Valeur de la liste ('' : racine) et changement, pour un champ composé par l'appelant (D-311). */
    valeur,
    choisir: setChoix,
    choisi,
    lignes,
    /** Absent si le parent n'a pas changé. */
    corps: choisi === undefined ? {} : { parent_id: choisi },
  };
}

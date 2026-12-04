import { useEffect, useRef } from 'react';

/** Commande « Tout déplier » / « Tout replier » d'un tableau de Pilotage (D-335). */
export interface CommandeTout {
  /** Bouton affiché : faux tant que le tableau n'est pas chargé ou s'il est vide. */
  visible: boolean;
  /** Vrai quand tout est déplié : le libellé est alors « Tout replier ». */
  toutOuvert: boolean;
  basculer: () => void;
}

export const TOUT_ABSENT: CommandeTout = { visible: false, toutOuvert: false, basculer: () => {} };

/** Publie la commande du tableau vers l'écran Pilotage ; retirée au démontage (changement de vue ou d'onglet). */
export function usePublierTout(
  onTout: (c: CommandeTout) => void,
  visible: boolean,
  toutOuvert: boolean,
  basculer: () => void,
): void {
  const dernier = useRef(basculer);
  dernier.current = basculer;
  useEffect(() => {
    onTout({ visible, toutOuvert, basculer: () => dernier.current() });
  }, [onTout, visible, toutOuvert]);
  useEffect(() => () => onTout(TOUT_ABSENT), [onTout]);
}

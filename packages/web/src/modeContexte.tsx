import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ecrireChoix, lireChoix, modeDe, type ChoixMode, type ModeResolu } from './mode';

/**
 * Mode clair et mode sombre (SPEC §8 « Paramètres (param, D-374) » point 7, lot param-3, D-382). Le script
 * d'`index.html` pose `data-choix` et `data-mode` avant le premier rendu ; ce fournisseur les tient à jour : choix de
 * l'utilisateur (`localStorage`, trois choix depuis D-393) ; le réglage du poste n'est pas suivi (D-383). Aucun calcul par
 * composant : la bascule est l'attribut de `<html>`, les couleurs sont des variables CSS (index.css).
 */
interface Valeur {
  choix: ChoixMode;
  mode: ModeResolu;
  definir: (choix: ChoixMode) => void;
}

const Contexte = createContext<Valeur>({
  choix: 'organisation',
  mode: 'clair',
  definir: () => undefined,
});

export const useMode = (): Valeur => useContext(Contexte);

const stockage = (): Storage | undefined => {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
};

export function ModeProvider({ children }: { children: ReactNode }) {
  const [choix, setChoix] = useState<ChoixMode>(() => lireChoix(stockage()));
  const mode: ModeResolu = modeDe(choix);
  useLayoutEffect(() => {
    document.documentElement.setAttribute('data-choix', choix);
    document.documentElement.setAttribute('data-mode', mode);
  }, [choix, mode]);

  const definir = useCallback((c: ChoixMode) => {
    ecrireChoix(stockage(), c);
    setChoix(c);
  }, []);

  const valeur = useMemo(() => ({ choix, mode, definir }), [choix, mode, definir]);
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

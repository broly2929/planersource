import * as Tabs from '@radix-ui/react-tabs';
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { creerDemandeFocus } from './focus-dialogue';
import { ONGLET } from '../screens/projet/commun';

/** Onglets d'un écran (D-247), au modèle de l'écran Utilisateurs (D-165) : liste `role="tablist"`, contenu de l'onglet actif. */
export interface EtatOnglets {
  libelle: string;
  onglets: { valeur: string; titre: string }[];
  actif: string;
  changer: (valeur: string) => void;
}

type DemandeFocus = ReturnType<typeof creerDemandeFocus>;
const Contexte = createContext<{ etat: EtatOnglets; focus: DemandeFocus } | null>(null);

/**
 * Le changement d'onglet remplace l'écran entier (chaque onglet garde son titre h1) : le focus est
 * rendu à l'onglet actif au montage suivant, pour que la navigation au clavier continue. La demande
 * est propre à chaque fournisseur (D-309 B2).
 */
export function FournisseurOnglets({ etat, children }: { etat: EtatOnglets; children: ReactNode }) {
  const focus = useRef<DemandeFocus | undefined>(undefined);
  focus.current ??= creerDemandeFocus();
  const demande = focus.current;
  const valeur = {
    etat: {
      ...etat,
      changer: (v: string) => {
        demande.demander();
        etat.changer(v);
      },
    },
    focus: demande,
  };
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

/** Entoure le corps d'un écran : liste d'onglets au-dessus du contenu ; sans fournisseur, le contenu seul. */
export function Onglets({ children }: { children: ReactNode }) {
  const contexte = useContext(Contexte);
  const etat = contexte?.etat;
  const demande = contexte?.focus;
  useEffect(() => {
    if (!demande?.consommer()) return;
    document.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
  }, [demande]);
  if (!etat) return <>{children}</>;
  return (
    <Tabs.Root value={etat.actif} onValueChange={etat.changer} className="flex flex-col gap-4">
      <Tabs.List aria-label={etat.libelle} className="flex gap-2 border-b border-gray-200">
        {etat.onglets.map((o) => (
          <Tabs.Trigger key={o.valeur} value={o.valeur} className={ONGLET}>
            {o.titre}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      <Tabs.Content value={etat.actif}>{children}</Tabs.Content>
    </Tabs.Root>
  );
}

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  LIBELLES_DEFAUT,
  MONNAIE_DEFAUT,
  type Couleurs,
  type Libelles,
} from '@planersource/engine';
import { api } from './api';
import { couleursAppliquees, poserCouleurs } from './couleurs';
import { langueCourante, type Langue } from './langue';
import { useMode } from './modeContexte';
import { definirMonnaieAffichage } from './couts';

/** Paramètres publics de l'instance (SPEC §8 « Paramètres (param, D-374) » point 2, D-376). */
export interface ParametresPublics {
  nom_organisation: string | null;
  monnaie: string;
  bandeau: { texte: string; fin: string | null } | null;
  logo: { clair: string | null; sombre: string | null };
  /** Couleurs par zone (point 6) ; null = défaut (rendu actuel). */
  couleurs: Couleurs | null;
  /** Libellés renommables effectifs (point 10, D-400) : les trois clés, toujours présentes. */
  libelles: Libelles;
  /** Mois de début de l'exercice fiscal (point 11, D-416), 1 à 12. */
  exercice_debut: number;
  /** Langue par défaut de l'instance (point 12, D-470). */
  langue: Langue;
}

const DEFAUT: ParametresPublics = {
  nom_organisation: null,
  monnaie: MONNAIE_DEFAUT,
  bandeau: null,
  logo: { clair: null, sombre: null },
  couleurs: null,
  libelles: LIBELLES_DEFAUT,
  exercice_debut: 1,
  // Paramètres illisibles : l'écran garde sa langue.
  langue: langueCourante(),
};

interface Valeur {
  parametres: ParametresPublics;
  /** Relecture après un enregistrement réussi de l'écran « Paramètres » (administrateur qui l'a fait). */
  recharger: () => Promise<void>;
}

const Contexte = createContext<Valeur>({ parametres: DEFAUT, recharger: async () => undefined });

export const useParametres = (): Valeur => useContext(Contexte);

/**
 * Vrai quand l'administrateur a choisi des couleurs et que l'utilisateur a choisi « Couleurs de l'organisation » : les
 * composants prennent alors les classes des zones. « Clair » (origine) et « Sombre » les ignorent (SPEC §8 point 7,
 * D-377 (6) (ix), D-393).
 */
export const useCouleursPerso = (): boolean => {
  const couleurs = useContext(Contexte).parametres.couleurs;
  const { choix } = useMode();
  return couleursAppliquees(couleurs, choix) !== null;
};

/** Titre de l'onglet : « <nom> · PlanerSource », sinon « PlanerSource ». */
export const titreOnglet = (nom: string | null): string =>
  nom ? `${nom} · PlanerSource` : 'PlanerSource';

/**
 * Lit `GET /api/parametres/public` une fois au chargement de l'application (écran de connexion compris), pose la
 * monnaie d'affichage et le titre de l'onglet. Rien n'est rendu avant cette lecture : pas de bascule visible.
 * Un changement de monnaie remonte les écrans (clé) : ils reformatent leurs montants.
 */
export function ParametresProvider({ children }: { children: ReactNode }) {
  const [parametres, setParametres] = useState<ParametresPublics | null>(null);

  const lire = useCallback(async () => {
    try {
      const p = await api<ParametresPublics>('/api/parametres/public');
      definirMonnaieAffichage(p.monnaie);
      setParametres(p);
    } catch {
      // Paramètres illisibles : valeurs par défaut (comportement actuel).
      setParametres((courant) => courant ?? DEFAUT);
    }
  }, []);

  useEffect(() => {
    void lire();
  }, [lire]);

  // Variables des zones posées avant la peinture, une fois au chargement et après chaque enregistrement.
  const { choix, mode } = useMode();
  useLayoutEffect(() => {
    if (parametres)
      poserCouleurs(couleursAppliquees(parametres.couleurs, choix), document.documentElement, mode);
  }, [parametres, choix, mode]);

  useEffect(() => {
    if (parametres) document.title = titreOnglet(parametres.nom_organisation);
  }, [parametres]);

  const valeur = useMemo<Valeur | null>(
    () => (parametres ? { parametres, recharger: lire } : null),
    [parametres, lire],
  );
  if (!valeur) return null;
  return <Contexte.Provider value={valeur}>{children}</Contexte.Provider>;
}

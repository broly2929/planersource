import { useEffect, useState } from 'react';
import { api } from './api';

/** Réponse de `GET /api/mon-reglage-controleur` (D-513, SPEC §2 « lecture de tout », point 5). */
export interface ReglageControleur {
  peut_enregistrer_arretes: boolean;
}

/**
 * Réglage du contrôleur connecté, lu une fois quand `actif` est vrai ; null pendant la lecture, en cas d'erreur
 * ou si `actif` est faux (aucune requête alors).
 */
export function useMonReglageControleur(actif: boolean): ReglageControleur | null {
  const [reglage, setReglage] = useState<ReglageControleur | null>(null);
  useEffect(() => {
    if (!actif) return;
    const abandon = new AbortController();
    api<ReglageControleur>('/api/mon-reglage-controleur', { signal: abandon.signal })
      .then(setReglage)
      .catch(() => setReglage(null));
    return () => abandon.abort();
  }, [actif]);
  return actif ? reglage : null;
}

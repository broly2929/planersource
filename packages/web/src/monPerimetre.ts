import { useEffect, useState } from 'react';
import { api } from './api';

/** Réponse de `GET /api/mon-perimetre` (D-434, SPEC §2 « Rôle contrôleur de gestion, écrans », point 5). */
export interface MonPerimetre {
  /** Projets couverts : racines du périmètre et leurs descendants, hors modèles. */
  projets: number[];
  peut_enregistrer_arretes: boolean;
}

/**
 * Périmètre du contrôleur connecté, lu une fois quand `actif` est vrai ; null pendant la lecture, en cas d'erreur
 * ou si `actif` est faux (aucune requête alors).
 */
export function useMonPerimetre(actif: boolean): MonPerimetre | null {
  const [perimetre, setPerimetre] = useState<MonPerimetre | null>(null);
  useEffect(() => {
    if (!actif) return;
    const abandon = new AbortController();
    api<MonPerimetre>('/api/mon-perimetre', { signal: abandon.signal })
      .then(setPerimetre)
      .catch(() => setPerimetre(null));
    return () => abandon.abort();
  }, [actif]);
  return actif ? perimetre : null;
}

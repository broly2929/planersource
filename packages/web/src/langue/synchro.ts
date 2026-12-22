import { useEffect } from 'react';
import { useAuth } from '../auth';
import { useParametres } from '../parametres';
import { suivreLangue, langueEffective, lireLangue, stockagePoste } from './index';

/**
 * Met l'écran dans la langue effective (SPEC §8 point 12 b) : compte connecté, sa langue ou celle de l'instance ; écran
 * de connexion, la dernière langue du poste, sinon celle de l'instance.
 */
export function useSynchroLangue(): void {
  const { etat } = useAuth();
  const instance = useParametres().parametres.langue;
  const compte = etat.statut === 'connecte' ? etat.user.langue : null;
  useEffect(() => {
    if (etat.statut === 'connecte') suivreLangue(langueEffective(compte, instance));
    else if (etat.statut === 'anonyme') {
      suivreLangue(langueEffective(lireLangue(stockagePoste()), instance));
    }
  }, [etat.statut, compte, instance]);
}

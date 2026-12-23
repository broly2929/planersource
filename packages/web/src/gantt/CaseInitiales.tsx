import { t } from '../langue';
import { Case } from '../components/Case';
import { navigate } from '../router';

/**
 * Case « Initiales » : état dans l'adresse, les autres paramètres sont conservés. Cochée par défaut,
 * `initiales=0` quand elle est décochée (D-218 (4), D-502).
 */
export function CaseInitiales({ actif, chemin }: { actif: boolean; chemin: string }) {
  const basculer = (coche: boolean) => {
    const parametres = new URLSearchParams(window.location.search);
    if (coche) parametres.delete('initiales');
    else parametres.set('initiales', '0');
    const suite = parametres.toString();
    navigate(suite ? `${chemin}?${suite}` : chemin);
  };
  return (
    <Case label={t('Initiales')} checked={actif} onChange={(e) => basculer(e.target.checked)} />
  );
}

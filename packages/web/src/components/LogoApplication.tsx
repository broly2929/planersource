import logoClair from '../assets/logo/logo-clair.png';
import logoSombre from '../assets/logo/logo-sombre.png';
import { choisirLogo, couleursAppliquees } from '../couleurs';
import { useMode } from '../modeContexte';
import { useParametres } from '../parametres';

/**
 * Logo de l'application (SPEC §8 « Paramètres (param, D-374) » point 3) : logo personnalisé ou logo PlanerSource.
 * Variante choisie selon le fond de la barre latérale (texte calculé blanc : sombre ; sans variante sombre, la
 * claire) ; `fixe="clair"` : écran de connexion, variante claire en mode clair (fond clair fixe, zone a sans effet) ;
 * en mode sombre, variante sombre partout (SPEC §8 point 7). `alt` = nom de l'organisation, ou
 * « PlanerSource » sans nom.
 */
export function LogoApplication({ className = '', fixe }: { className?: string; fixe?: 'clair' }) {
  const { parametres } = useParametres();
  const { choix, mode } = useMode();
  const src = choisirLogo(
    {
      logo: parametres.logo,
      couleurs: fixe ? null : couleursAppliquees(parametres.couleurs, choix),
    },
    { clair: logoClair, sombre: logoSombre },
    mode,
  );
  return (
    <img src={src} alt={parametres.nom_organisation ?? 'PlanerSource'} className={className} />
  );
}

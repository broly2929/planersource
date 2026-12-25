import { t } from '../langue';
import { Moon, Palette, Sun } from 'lucide-react';
import type { ComponentType } from 'react';
import { api } from '../api';
import { useMode } from '../modeContexte';
import { OPTIONS_MODE, type ChoixMode } from '../mode';

const ICONES: Record<ChoixMode, ComponentType<{ className?: string; 'aria-hidden'?: boolean }>> = {
  origine: Sun,
  sombre: Moon,
  organisation: Palette,
};

/**
 * Commande du choix d'affichage (SPEC §8 « Paramètres » point 7, D-393) : trois boutons à icône, Soleil (« Clair
 * (couleurs PlanerSource) »), Lune (« Sombre »), Palette (« Couleurs de l'organisation »). Dans le menu
 * « Préférences » de la barre latérale, pour tous les rôles (D-500). Le nom complet sert d'infobulle et de libellé accessible ; l'état
 * sélectionné est annoncé par `aria-pressed` et se lit à son fond plein.
 */
export function CommandeMode({ className = '' }: { className?: string }) {
  const { choix, definir } = useMode();
  // Appliqué tout de suite, puis gardé sur le compte (D-524) ; en échec, le choix vaut pour ce poste.
  const choisir = (mode: ChoixMode) => {
    definir(mode);
    api<void>('/api/auth/mode', { method: 'PATCH', body: { mode } }).catch(() => undefined);
  };
  return (
    <div
      role="group"
      aria-label={t('Mode d’affichage')}
      className={`flex overflow-hidden rounded-ui border border-bordure-forte ${className}`}
    >
      {OPTIONS_MODE.map(({ valeur, libelle }) => {
        const Icone = ICONES[valeur];
        const actif = choix === valeur;
        return (
          <button
            key={valeur}
            type="button"
            title={libelle}
            aria-label={libelle}
            aria-pressed={actif}
            onClick={() => choisir(valeur)}
            className={`flex h-7 flex-1 items-center justify-center focus-visible:outline-offset-[-2px] ${
              actif
                ? 'bg-accent text-texte-inverse'
                : 'bg-surface text-texte hover:bg-surface-entete'
            }`}
          >
            <Icone aria-hidden className="size-4 shrink-0" />
          </button>
        );
      })}
    </div>
  );
}

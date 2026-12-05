import { Moon, Sun } from 'lucide-react';
import type { ComponentType } from 'react';
import { useMode } from '../modeContexte';
import type { ChoixMode } from '../mode';

const OPTIONS: {
  valeur: ChoixMode;
  libelle: string;
  icone: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
}[] = [
  { valeur: 'clair', libelle: 'Clair', icone: Sun },
  { valeur: 'sombre', libelle: 'Sombre', icone: Moon },
];

/**
 * Commande du mode d'affichage (SPEC §8 « Paramètres » point 7) : « Clair », « Sombre ». En bas de la
 * barre latérale, pour tous les rôles, et sur l'écran de connexion. Groupe nommé de deux boutons à bascule.
 */
export function CommandeMode({ className = '' }: { className?: string }) {
  const { choix, definir } = useMode();
  return (
    <div
      role="group"
      aria-label="Mode d’affichage"
      className={`flex overflow-hidden rounded-ui border border-bordure-forte ${className}`}
    >
      {OPTIONS.map(({ valeur, libelle, icone: Icone }) => (
        <button
          key={valeur}
          type="button"
          aria-pressed={choix === valeur}
          onClick={() => definir(valeur)}
          className={`flex flex-1 items-center justify-center gap-1 px-1 py-1 text-petit focus-visible:outline-offset-[-2px] ${
            choix === valeur
              ? 'bg-accent text-texte-inverse'
              : 'bg-surface text-texte hover:bg-surface-entete'
          }`}
        >
          <Icone aria-hidden className="size-3 shrink-0" />
          {libelle}
        </button>
      ))}
    </div>
  );
}

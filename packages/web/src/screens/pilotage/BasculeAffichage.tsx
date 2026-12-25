import { t } from '../../langue';
import type { Affichage } from '../../../../api/src/charge/tableau';

/** Bascule « Afficher » du Pilotage (SPEC §12.7 points 6 et 41 a) : boutons radio en ligne. */
export function BasculeAffichage({
  options,
  valeur,
  onChoisir,
}: {
  options: { value: Affichage; label: string }[];
  valeur: Affichage;
  onChoisir: (a: Affichage) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span id="libelle-affichage" className="font-semibold text-texte-fort">
        {t('Afficher')}
      </span>
      <div
        role="radiogroup"
        aria-labelledby="libelle-affichage"
        className="inline-flex h-8 overflow-hidden rounded-ui border border-bordure-forte bg-surface focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-accent"
      >
        {options.map((o) => (
          <label
            key={o.value}
            className={`relative flex cursor-pointer items-center px-3 select-none ${valeur === o.value ? 'bg-accent text-texte-inverse' : 'text-texte hover:bg-surface-entete'}`}
          >
            <input
              type="radio"
              name="affichage"
              value={o.value}
              checked={valeur === o.value}
              onChange={() => onChoisir(o.value)}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
            {o.label}
          </label>
        ))}
      </div>
    </div>
  );
}

import type { ButtonHTMLAttributes, ComponentType } from 'react';

/** Bouton de ligne : icône seule, `aria-label` et `title` identiques (le libellé). */
export function BoutonIcone({
  libelle,
  icone: Icone,
  className = '',
  serre = false,
  type = 'button',
  ...rest
}: {
  libelle: string;
  icone: ComponentType<{ className?: string; 'aria-hidden'?: boolean }>;
  /** Cible de 24 px au lieu de 32 px : lignes de 26 px des tableaux Gantt (D-306). */
  serre?: boolean;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'title' | 'children'>) {
  return (
    <button
      type={type}
      aria-label={libelle}
      title={libelle}
      className={`inline-flex ${serre ? 'size-6' : 'size-8'} items-center justify-center rounded-ui border border-bordure-champ bg-surface text-texte-fort hover:bg-surface-entete disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
      {...rest}
    >
      <Icone aria-hidden className="size-4" />
    </button>
  );
}

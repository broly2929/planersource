import { Loader2 } from 'lucide-react';
import type { ButtonHTMLAttributes } from 'react';

type Variante = 'primaire' | 'secondaire' | 'danger' | 'discrete' | 'barre';

const VARIANTES: Record<Variante, string> = {
  primaire: 'bg-accent text-texte-inverse hover:bg-accent-hover border-transparent',
  secondaire: 'bg-surface text-texte-fort hover:bg-surface-entete border-bordure-champ',
  discrete: 'bg-transparent text-texte-second hover:bg-surface-entete border-transparent',
  danger: 'bg-danger text-texte-inverse hover:bg-danger/90 border-transparent',
  // Barre latérale aux couleurs choisies (param-2) : texte calculé de la zone, survol sur l'élément actif.
  barre:
    'bg-transparent text-texte-barre-laterale hover:bg-barre-active hover:text-texte-barre-active border-transparent',
};

export function Button({
  variante = 'primaire',
  enCours = false,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variante?: Variante; enCours?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || enCours}
      className={`inline-flex h-8 items-center justify-center gap-2 rounded-ui border px-3 font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${VARIANTES[variante]} ${className}`}
      {...rest}
    >
      {enCours && <Loader2 aria-hidden className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

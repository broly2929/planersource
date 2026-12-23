import { Download } from 'lucide-react';

/** Lien de téléchargement présenté comme un bouton secondaire (lot 6f, D-160 (5)) ; ne modifie aucun état. */
export function LienTelechargement({
  href,
  inactif = false,
  children,
}: {
  href: string;
  /** Rien à télécharger : le lien reste à sa place, sans adresse. */
  inactif?: boolean;
  children: string;
}) {
  if (inactif) {
    return (
      <a
        role="link"
        aria-disabled="true"
        className="inline-flex h-8 cursor-not-allowed items-center justify-center gap-2 rounded-ui border border-bordure-champ bg-surface px-3 font-semibold text-texte-fort opacity-60"
      >
        <Download aria-hidden className="size-4" />
        {children}
      </a>
    );
  }
  return (
    <a
      href={href}
      download
      className="inline-flex h-8 items-center justify-center gap-2 rounded-ui border border-bordure-champ bg-surface px-3 font-semibold text-texte-fort hover:bg-surface-entete"
    >
      <Download aria-hidden className="size-4" />
      {children}
    </a>
  );
}

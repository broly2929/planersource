import { t } from '../langue';
import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';

/** États non nominaux d'un écran : chargement et vide (l'erreur utilise Notification). */
export function Chargement({ libelle = t('Chargement…') }: { libelle?: string }) {
  return (
    <p role="status" className="flex items-center gap-2 text-texte-aide">
      <Loader2 aria-hidden className="size-4 animate-spin" />
      {libelle}
    </p>
  );
}

export function Vide({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-ui border border-dashed border-bordure-champ bg-surface p-6 text-center text-texte-aide">
      {children}
    </p>
  );
}

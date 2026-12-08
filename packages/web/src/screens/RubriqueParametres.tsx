import { useId, type FormEvent, type ReactNode } from 'react';
import { ApiError } from '../api';
import { Button } from '../components/Button';
import { Notification } from '../components/Notification';
import { messageRefusContraste } from '../couleurs';

// Éléments communs des rubriques de l'écran « Paramètres » (SPEC §8 point 1).

export const MSG_FORMAT = 'Format refusé : PNG, JPEG ou WebP seulement.';
export const MSG_LOURD = 'Fichier trop volumineux : 500 Ko au plus.';
export const MSG_ECHEC = 'Enregistrement impossible pour le moment. Réessayez.';

export function texteRefus(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 413) return MSG_LOURD;
    if (err.status === 422 && err.code === 'logo_format') return MSG_FORMAT;
    if (err.status === 422 && err.code === 'logo_clair_requis') {
      return 'Envoyez d’abord le logo clair : la variante sombre en dépend.';
    }
    if (err.status === 422 && err.code?.startsWith('contraste_')) {
      return messageRefusContraste(err.code, err.zone);
    }
    if (err.status === 422 && err.code === 'libelles_doublon') {
      return 'Deux libellés identiques : choisissez des libellés distincts.';
    }
    if (err.status === 400) return 'Valeur refusée : vérifiez les champs de cette rubrique.';
  }
  return MSG_ECHEC;
}

export /** Rubrique : formulaire nommé par son titre h2, message de retour en `status` ou `alert`. */
function Rubrique({
  titre,
  retour,
  enCours,
  onSoumettre,
  inactif = false,
  children,
}: {
  titre: string;
  retour: { type: 'succes' | 'erreur'; texte: string } | null;
  enCours: boolean;
  onSoumettre: () => void;
  inactif?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const soumettre = (e: FormEvent) => {
    e.preventDefault();
    onSoumettre();
  };
  return (
    <form
      aria-labelledby={id}
      onSubmit={soumettre}
      className="flex max-w-2xl flex-col gap-4 rounded-ui border border-bordure bg-surface p-4"
    >
      <h2 id={id} className="text-titre font-semibold">
        {titre}
      </h2>
      {retour && <Notification type={retour.type}>{retour.texte}</Notification>}
      {children}
      <div className="flex justify-end">
        <Button type="submit" enCours={enCours} disabled={inactif}>
          Enregistrer
        </Button>
      </div>
    </form>
  );
}

export type Retour = { type: 'succes' | 'erreur'; texte: string } | null;

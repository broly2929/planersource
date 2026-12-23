import { messageServeur, t } from '../langue';
import { useState } from 'react';
import { ApiError } from '../api';
import { deplaceEntreTemps, TEXTE_DEPLACE } from '../elementDeplace';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Notification } from './Notification';

/** Texte du refus d'une suppression ; `borne_etalee` : message de l'API, qui nomme l'activité étalée (D-299). */
export function messageRefusSuppression(err: unknown): string {
  if (deplaceEntreTemps(err)) return TEXTE_DEPLACE;
  if (err instanceof ApiError) {
    if (err.status === 422 && err.code === 'borne_etalee' && err.erreur)
      return messageServeur(err.erreur);
    if (err.status === 403) return t('Vous n’avez pas le droit d’effectuer cette suppression.');
    if (err.status === 404) return t('Cet élément n’existe plus.');
    if (err.status === 409) return t('Suppression refusée : cet élément est encore utilisé.');
    if (err.status === 422) return t('Suppression refusée : elle enfreint une règle du planning.');
  }
  return t('Suppression impossible pour le moment. Réessayez.');
}

/**
 * Confirmation, unique pour toute l'application (D-040) : suppression par défaut (`action` = l'appel à confirmer) ; `titre`,
 * `description`, `libelleConfirmer` et `variante` la généralisent (« Abandonner les modifications ? »,
 * D-120 (11)). Le refus de l'API s'affiche dans le dialogue, qui reste ouvert.
 */
export function Confirmation({
  nom = '',
  action,
  onSucces,
  onAnnuler,
  titre = t('Supprimer {0} ?', nom),
  description = t('Cette action est définitive.'),
  libelleConfirmer = t('Supprimer'),
  variante = 'danger',
  messageErreur = messageRefusSuppression,
  focusRetour,
  alerte = false,
}: {
  nom?: string;
  action: () => Promise<unknown>;
  onSucces: () => void;
  onAnnuler: () => void;
  titre?: string;
  description?: string;
  libelleConfirmer?: string;
  variante?: 'primaire' | 'danger';
  /** Texte du refus de l'API (défaut : textes de suppression). */
  messageErreur?: (err: unknown) => string;
  /** Élément qui reprend le focus à la fermeture (D-188). */
  focusRetour?: (() => HTMLElement | null) | undefined;
  /** Rôle `alertdialog` au lieu de `dialog` (confirmations des écrans qui l'adoptent, D-276). */
  alerte?: boolean;
}) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const confirmer = async () => {
    setErreur(null);
    setEnCours(true);
    try {
      await action();
      onSucces();
    } catch (err) {
      setErreur(messageErreur(err));
      setEnCours(false);
    }
  };

  return (
    <Dialog
      sansGarde
      moyen
      role={alerte ? 'alertdialog' : undefined}
      focusRetour={focusRetour}
      focusInitial="[data-focus-initial]"
      ouvert
      onOuvertChange={(o) => !o && onAnnuler()}
      titre={titre}
      description={description}
    >
      <div className="flex flex-col gap-4">
        {erreur && (
          <Notification type="erreur">
            <span className="whitespace-pre-line">{erreur}</span>
          </Notification>
        )}
        <div className="flex justify-end gap-2">
          <Button variante="secondaire" onClick={onAnnuler} data-focus-initial>
            {t('Annuler')}
          </Button>
          <Button variante={variante} onClick={confirmer} enCours={enCours}>
            {libelleConfirmer}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

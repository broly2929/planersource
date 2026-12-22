import { formaterJour, heureDeInstant, jourDeInstant } from '../../dates';
import { nomUtilisateur, t } from '../../langue';
import { Save, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api, ApiError } from '../../api';
import { Button } from '../../components/Button';
import { Confirmation } from '../../components/Confirmation';
import { Dialog } from '../../components/Dialog';
import { Chargement, Vide } from '../../components/Etat';
import { ChampDate } from '../../components/ChampDate';
import { Field } from '../../components/Field';
import { LienTelechargement } from '../../components/LienTelechargement';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import { aujourdhuiLocal } from '../../imputations/logique';
import { FormulaireDialogue } from '../projet/commun';
import type { ResumeArrete } from '../../../../api/src/charge/arrete-entrees';

const ID_SUPPRIMER = 'supprimer-arrete';

/** « <nom> (AAAA/MM/JJ date d'arrêté) » (SPEC §12.7 point 13). */
export const libelleArrete = (a: ResumeArrete): string =>
  `${a.nom} (${formaterJour(a.date_arrete)})`;

/** « Arrêté au AAAA/MM/JJ, enregistré le AAAA/MM/JJ à HH:MM par <auteur> » (date et heure locales du navigateur). */
export function enteteArrete(a: ResumeArrete): string {
  const d = new Date(a.cree_le);
  return t(
    'Bilan au {0}, enregistré le {1} à {2} par {3}',
    formaterJour(a.date_arrete),
    jourDeInstant(d),
    heureDeInstant(d),
    nomUtilisateur(a.auteur.nom),
  );
}

/**
 * Barre de l'onglet « Arrêtés » (SPEC §12.7 point 13) : liste « Arrêté », en-tête, « Enregistrer un bilan »,
 * suppression (administrateur seul), export de l'arrêté. Le tableau et ses filtres sont ceux du Pilotage.
 */
export function BarreArretes({
  liste,
  courant,
  administrateur,
  controleur = false,
  peutEnregistrer = true,
  onChoisir,
  onEnregistre,
  onSupprime,
  aide,
}: {
  liste: ResumeArrete[] | null | 'erreur';
  courant: ResumeArrete | null;
  administrateur: boolean;
  /** Contrôleur de gestion (D-434 point 4) : description du dialogue « Les projets de votre périmètre. ». */
  controleur?: boolean;
  /** « Enregistrer un bilan » : faux pour un contrôleur dont la case n'est pas cochée (D-434 point 4). */
  peutEnregistrer?: boolean;
  onChoisir: (id: number) => void;
  onEnregistre: (a: ResumeArrete) => void;
  onSupprime: () => void;
  /** Bouton « ? » (§12.7 point 17), en bout de rangée. */
  aide: ReactNode;
}) {
  const [enregistrement, setEnregistrement] = useState(false);
  const [suppression, setSuppression] = useState(false);

  if (liste === null) return <Chargement />;
  if (liste === 'erreur') {
    return <Notification type="erreur">{t('Impossible de charger les bilans.')}</Notification>;
  }
  return (
    <div className="flex flex-col gap-3 rounded-ui border border-bordure bg-surface p-3 shadow-ui">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        {liste.length > 0 && (
          <Select
            label={t('Bilan')}
            className="min-w-64"
            value={courant ? String(courant.id) : ''}
            onChange={(e) => onChoisir(Number(e.target.value))}
            options={liste.map((a) => ({ value: String(a.id), label: libelleArrete(a) }))}
          />
        )}
        {peutEnregistrer && (
          <Button variante="secondaire" onClick={() => setEnregistrement(true)}>
            <Save aria-hidden className="size-4" />
            {t('Enregistrer un bilan')}
          </Button>
        )}
        {administrateur && courant && (
          <Button id={ID_SUPPRIMER} variante="secondaire" onClick={() => setSuppression(true)}>
            <Trash2 aria-hidden className="size-4" />
            {t('Supprimer le bilan')} {courant.nom}
          </Button>
        )}
        {courant && (
          <LienTelechargement href={`/api/arretes/${courant.id}/export`}>
            {t('Exporter le bilan (CSV)')}
          </LienTelechargement>
        )}
        {aide}
      </div>
      {courant ? (
        <p className="text-texte-fort">{enteteArrete(courant)}</p>
      ) : (
        <Vide>{t('Aucun bilan.')}</Vide>
      )}

      <Dialog
        ouvert={enregistrement}
        onOuvertChange={setEnregistrement}
        titre={t('Enregistrer un bilan')}
        description={
          administrateur
            ? t('Tous les projets.')
            : controleur
              ? t('Les projets de votre périmètre.')
              : t('Les projets dont vous êtes chef.')
        }
      >
        <FormulaireArrete
          onAnnuler={() => setEnregistrement(false)}
          onSucces={(a) => {
            setEnregistrement(false);
            onEnregistre(a);
          }}
        />
      </Dialog>
      {suppression && courant && (
        <Confirmation
          alerte
          titre={t('Supprimer le bilan ?')}
          description={t('Le bilan {0} sera supprimé définitivement.', courant.nom)}
          action={() => api(`/api/arretes/${courant.id}`, { method: 'DELETE' })}
          onSucces={() => {
            setSuppression(false);
            onSupprime();
          }}
          onAnnuler={() => setSuppression(false)}
          focusRetour={() => document.getElementById(ID_SUPPRIMER)}
        />
      )}
    </div>
  );
}

function texteRefus(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'nom_existant') return t('Vous avez déjà un bilan de ce nom.');
    if (err.code === 'date_future')
      return t('La date du bilan ne peut pas dépasser la date du jour.');
    if (err.code === 'aucun_projet') return t('Aucun projet pour ce bilan.');
  }
  return t('Enregistrement impossible pour le moment. Réessayez.');
}

function FormulaireArrete({
  onSucces,
  onAnnuler,
}: {
  onSucces: (a: ResumeArrete) => void;
  onAnnuler: () => void;
}) {
  const aujourdhui = aujourdhuiLocal();
  const [nom, setNom] = useState('');
  const [date, setDate] = useState(aujourdhui);
  return (
    <FormulaireDialogue<ResumeArrete>
      libelle={t('Enregistrer')}
      inactif={nom.trim() === '' || date === '' || date > aujourdhui}
      envoyer={() =>
        api<ResumeArrete>('/api/arretes', { method: 'POST', body: { nom, date_arrete: date } })
      }
      texteErreur={texteRefus}
      onSucces={onSucces}
      onAnnuler={onAnnuler}
    >
      <Field
        label={t('Nom')}
        required
        maxLength={100}
        value={nom}
        onChange={(e) => setNom(e.target.value)}
      />
      <ChampDate
        label={t('Date du bilan')}
        required
        min="2000-01-01"
        max={aujourdhui}
        value={date}
        onChange={setDate}
      />
    </FormulaireDialogue>
  );
}

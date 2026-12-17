import { Save, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { api, ApiError } from '../../api';
import { Button } from '../../components/Button';
import { Confirmation } from '../../components/Confirmation';
import { Dialog } from '../../components/Dialog';
import { Chargement, Vide } from '../../components/Etat';
import { Field } from '../../components/Field';
import { LienTelechargement } from '../../components/LienTelechargement';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import { aujourdhuiLocal } from '../../imputations/logique';
import { FormulaireDialogue } from '../projet/commun';
import type { ResumeArrete } from '../../../../api/src/charge/arrete-entrees';

const ID_SUPPRIMER = 'supprimer-arrete';

const jourLocal = (jour: string): string => jour.split('-').reverse().join('/');
const deux = (n: number): string => String(n).padStart(2, '0');

/** « <nom> (JJ/MM/AAAA date d'arrêté) » (SPEC §12.7 point 13). */
export const libelleArrete = (a: ResumeArrete): string => `${a.nom} (${jourLocal(a.date_arrete)})`;

/** « Arrêté au JJ/MM/AAAA, enregistré le JJ/MM/AAAA à HH:MM par <auteur> » (date et heure locales du navigateur). */
export function enteteArrete(a: ResumeArrete): string {
  const d = new Date(a.cree_le);
  const jour = `${deux(d.getDate())}/${deux(d.getMonth() + 1)}/${d.getFullYear()}`;
  return `Bilan au ${jourLocal(a.date_arrete)}, enregistré le ${jour} à ${deux(d.getHours())}:${deux(d.getMinutes())} par ${a.auteur.nom}`;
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
    return <Notification type="erreur">Impossible de charger les bilans.</Notification>;
  }
  return (
    <div className="flex flex-col gap-3 rounded-ui border border-bordure bg-surface p-3 shadow-ui">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        {liste.length > 0 && (
          <Select
            label="Bilan"
            className="min-w-64"
            value={courant ? String(courant.id) : ''}
            onChange={(e) => onChoisir(Number(e.target.value))}
            options={liste.map((a) => ({ value: String(a.id), label: libelleArrete(a) }))}
          />
        )}
        {peutEnregistrer && (
          <Button variante="secondaire" onClick={() => setEnregistrement(true)}>
            <Save aria-hidden className="size-4" />
            Enregistrer un bilan
          </Button>
        )}
        {administrateur && courant && (
          <Button id={ID_SUPPRIMER} variante="secondaire" onClick={() => setSuppression(true)}>
            <Trash2 aria-hidden className="size-4" />
            Supprimer le bilan {courant.nom}
          </Button>
        )}
        {courant && (
          <LienTelechargement href={`/api/arretes/${courant.id}/export`}>
            Exporter le bilan (CSV)
          </LienTelechargement>
        )}
        {aide}
      </div>
      {courant ? (
        <p className="text-texte-fort">{enteteArrete(courant)}</p>
      ) : (
        <Vide>Aucun bilan.</Vide>
      )}

      <Dialog
        ouvert={enregistrement}
        onOuvertChange={setEnregistrement}
        titre="Enregistrer un bilan"
        description={
          administrateur
            ? 'Tous les projets.'
            : controleur
              ? 'Les projets de votre périmètre.'
              : 'Les projets dont vous êtes chef.'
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
          titre="Supprimer le bilan ?"
          description={`Le bilan ${courant.nom} sera supprimé définitivement.`}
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
    if (err.code === 'nom_existant') return 'Vous avez déjà un bilan de ce nom.';
    if (err.code === 'date_future') return 'La date du bilan ne peut pas dépasser la date du jour.';
    if (err.code === 'aucun_projet') return 'Aucun projet pour ce bilan.';
  }
  return 'Enregistrement impossible pour le moment. Réessayez.';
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
      libelle="Enregistrer"
      inactif={nom.trim() === '' || date === '' || date > aujourdhui}
      envoyer={() =>
        api<ResumeArrete>('/api/arretes', { method: 'POST', body: { nom, date_arrete: date } })
      }
      texteErreur={texteRefus}
      onSucces={onSucces}
      onAnnuler={onAnnuler}
    >
      <Field
        label="Nom"
        required
        maxLength={100}
        value={nom}
        onChange={(e) => setNom(e.target.value)}
      />
      <Field
        label="Date du bilan"
        type="date"
        required
        min="2000-01-01"
        max={aujourdhui}
        value={date}
        onChange={(e) => setDate(e.target.value)}
      />
    </FormulaireDialogue>
  );
}

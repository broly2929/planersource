import { Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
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
  return `Arrêté au ${jourLocal(a.date_arrete)}, enregistré le ${jour} à ${deux(d.getHours())}:${deux(d.getMinutes())} par ${a.auteur.nom}`;
}

/**
 * Barre de l'onglet « Arrêtés » (SPEC §12.7 point 13) : liste « Arrêté », en-tête, « Enregistrer un arrêté »,
 * suppression (administrateur seul), export de l'arrêté. Le tableau et ses filtres sont ceux du Pilotage.
 */
export function BarreArretes({
  liste,
  courant,
  administrateur,
  onChoisir,
  onEnregistre,
  onSupprime,
}: {
  liste: ResumeArrete[] | null | 'erreur';
  courant: ResumeArrete | null;
  administrateur: boolean;
  onChoisir: (id: number) => void;
  onEnregistre: (a: ResumeArrete) => void;
  onSupprime: () => void;
}) {
  const [enregistrement, setEnregistrement] = useState(false);
  const [suppression, setSuppression] = useState(false);

  if (liste === null) return <Chargement />;
  if (liste === 'erreur') {
    return <Notification type="erreur">Impossible de charger les arrêtés.</Notification>;
  }
  return (
    <div className="flex flex-col gap-3 rounded-ui border border-gray-200 bg-white p-3 shadow-ui">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        {liste.length > 0 && (
          <Select
            label="Arrêté"
            className="min-w-64"
            value={courant ? String(courant.id) : ''}
            onChange={(e) => onChoisir(Number(e.target.value))}
            options={liste.map((a) => ({ value: String(a.id), label: libelleArrete(a) }))}
          />
        )}
        <Button variante="secondaire" onClick={() => setEnregistrement(true)}>
          <Save aria-hidden className="size-4" />
          Enregistrer un arrêté
        </Button>
        {administrateur && courant && (
          <Button id={ID_SUPPRIMER} variante="secondaire" onClick={() => setSuppression(true)}>
            <Trash2 aria-hidden className="size-4" />
            Supprimer l'arrêté {courant.nom}
          </Button>
        )}
        {courant && (
          <LienTelechargement href={`/api/arretes/${courant.id}/export`}>
            Exporter l'arrêté (CSV)
          </LienTelechargement>
        )}
      </div>
      {courant ? (
        <p className="text-gray-800">{enteteArrete(courant)}</p>
      ) : (
        <Vide>Aucun arrêté.</Vide>
      )}

      <Dialog
        ouvert={enregistrement}
        onOuvertChange={setEnregistrement}
        titre="Enregistrer un arrêté"
        description={administrateur ? 'Tous les projets.' : 'Les projets dont vous êtes chef.'}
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
          titre="Supprimer l'arrêté ?"
          description={`L'arrêté ${courant.nom} sera supprimé définitivement.`}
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
    if (err.code === 'nom_existant') return 'Vous avez déjà un arrêté de ce nom.';
    if (err.code === 'date_future') return "La date d'arrêté ne peut pas dépasser la date du jour.";
    if (err.code === 'aucun_projet') return 'Aucun projet à arrêter.';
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
        label="Date d'arrêté"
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

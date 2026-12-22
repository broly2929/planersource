import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { api } from '../api';
import {
  corpsValeurs,
  texteRefusChamp,
  texteSuppressionChamp,
  type ChampLibre,
  type ValeurChamp,
} from '../champsLibres';
import { BoutonIcone } from '../components/BoutonIcone';
import { Button } from '../components/Button';
import { Confirmation } from '../components/Confirmation';
import { Dialog } from '../components/Dialog';
import { Chargement, Vide } from '../components/Etat';
import { Field } from '../components/Field';
import { Notification } from '../components/Notification';
import { Table, type Colonne } from '../components/Table';
import { t } from '../langue';
import { FormulaireDialogue, useListe } from './projet/commun';

// Champs libres d'une personne (D-497, SPEC §3 « Champs libres d'une personne » points 5 et 6), administrateur seul :
// la définition des champs (dialogue de l'onglet Utilisateurs) et leurs valeurs (section de « Modifier <nom> »).

function FormulaireChamp({
  champ,
  onSucces,
  onAnnuler,
}: {
  champ: ChampLibre | null;
  onSucces: () => void;
  onAnnuler: () => void;
}) {
  const [nom, setNom] = useState(champ?.nom ?? '');
  return (
    <FormulaireDialogue
      libelle={champ ? t('Enregistrer') : t('Créer')}
      inactif={nom.trim() === ''}
      envoyer={() =>
        api(champ ? `/api/champs-libres/${champ.id}` : '/api/champs-libres', {
          method: champ ? 'PATCH' : 'POST',
          body: { nom },
        })
      }
      texteErreur={texteRefusChamp}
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
    </FormulaireDialogue>
  );
}

/** Dialogue « Champs libres » : les champs définis pour toutes les personnes. */
export function DialogueChampsLibres({ onFermer }: { onFermer: () => void }) {
  const [liste, recharger] = useListe<ChampLibre[]>('/api/champs-libres');
  const [edition, setEdition] = useState<ChampLibre | 'ajout' | null>(null);
  const [suppression, setSuppression] = useState<ChampLibre | null>(null);
  const colonnes: Colonne<ChampLibre>[] = [
    { titre: t('Nom'), cellule: (c) => <span className="break-words">{c.nom}</span> },
    {
      titre: t('Personnes renseignées'),
      classeEntete: 'text-right',
      classeCellule: 'text-right tabular-nums',
      cellule: (c) => c.valeurs,
    },
    {
      titre: t('Actions'),
      cellule: (c) => (
        <div className="flex gap-2">
          <BoutonIcone
            libelle={t('Renommer {0}', c.nom)}
            icone={Pencil}
            onClick={() => setEdition(c)}
          />
          <BoutonIcone
            libelle={t('Supprimer {0}', c.nom)}
            icone={Trash2}
            onClick={() => setSuppression(c)}
          />
        </div>
      ),
    },
  ];
  return (
    <>
      <Dialog
        ouvert
        onOuvertChange={(o) => !o && onFermer()}
        titre={t('Champs libres')}
        description={t(
          'Champs proposés pour chaque personne, visibles de l’administrateur seul. Les valeurs se remplissent dans « Modifier » une personne.',
        )}
      >
        <div className="flex flex-col gap-4">
          {liste.statut === 'chargement' && <Chargement libelle={t('Chargement des champs…')} />}
          {liste.statut === 'erreur' && (
            <Notification type="erreur">{t('Impossible de charger les champs.')}</Notification>
          )}
          {liste.statut === 'ok' && liste.donnees.length === 0 && (
            <Vide>{t('Aucun champ pour le moment.')}</Vide>
          )}
          {liste.statut === 'ok' && liste.donnees.length > 0 && (
            <Table
              legende={t('Liste des champs libres')}
              colonnes={colonnes}
              lignes={liste.donnees}
              cle={(c) => c.id}
            />
          )}
          <div>
            <Button
              variante="secondaire"
              onClick={() => setEdition('ajout')}
              disabled={liste.statut !== 'ok'}
            >
              <Plus aria-hidden className="size-4" />
              {t('Nouveau champ')}
            </Button>
          </div>
        </div>
      </Dialog>
      {edition && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && setEdition(null)}
          titre={edition === 'ajout' ? t('Nouveau champ') : t('Renommer {0}', edition.nom)}
          description={t('Le champ est proposé pour toutes les personnes.')}
        >
          <FormulaireChamp
            champ={edition === 'ajout' ? null : edition}
            onAnnuler={() => setEdition(null)}
            onSucces={() => {
              setEdition(null);
              recharger();
            }}
          />
        </Dialog>
      )}
      {suppression && (
        <Confirmation
          nom={suppression.nom}
          description={texteSuppressionChamp(suppression.valeurs)}
          action={() => api(`/api/champs-libres/${suppression.id}`, { method: 'DELETE' })}
          onSucces={() => {
            setSuppression(null);
            recharger();
          }}
          onAnnuler={() => setSuppression(null)}
        />
      )}
    </>
  );
}

export function useChampsPersonne(id: number) {
  const base = `/api/utilisateurs/${id}/champs-libres`;
  const [liste, recharger] = useListe<ValeurChamp[]>(base);
  const [edition, setEdition] = useState(false);
  return { base, liste, recharger, edition, setEdition };
}
export type ChampsPersonneCtl = ReturnType<typeof useChampsPersonne>;

/** Section de « Modifier <nom> » ; absente tant qu'aucun champ n'est défini. */
export function SectionChampsLibres({ ctl }: { ctl: ChampsPersonneCtl }) {
  const idTitre = useId();
  if (ctl.liste.statut === 'erreur') {
    return <Notification type="erreur">{t('Impossible de charger les champs.')}</Notification>;
  }
  if (ctl.liste.statut !== 'ok' || ctl.liste.donnees.length === 0) return null;
  return (
    <section aria-labelledby={idTitre} className="flex flex-col gap-2 border-t border-bordure pt-4">
      <h3 id={idTitre} className="font-semibold text-texte">
        {t('Champs libres')}
      </h3>
      <dl className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-4 gap-y-1">
        {ctl.liste.donnees.map((c) => (
          <div key={c.champ_id} className="contents">
            <dt className="break-words text-texte-second">{c.nom}</dt>
            <dd className="break-words text-texte">{c.valeur ?? '—'}</dd>
          </div>
        ))}
      </dl>
      <div>
        <Button variante="secondaire" onClick={() => ctl.setEdition(true)}>
          {t('Remplir les champs libres')}
        </Button>
      </div>
    </section>
  );
}

function FormulaireValeurs({ ctl, champs }: { ctl: ChampsPersonneCtl; champs: ValeurChamp[] }) {
  const [saisie, setSaisie] = useState<Record<number, string>>({});
  const body = corpsValeurs(champs, saisie);
  return (
    <FormulaireDialogue
      libelle={t('Enregistrer')}
      inactif={body.valeurs.length === 0}
      envoyer={() => api(ctl.base, { method: 'PUT', body })}
      texteErreur={texteRefusChamp}
      onSucces={() => {
        ctl.setEdition(false);
        ctl.recharger();
      }}
      onAnnuler={() => ctl.setEdition(false)}
    >
      {champs.map((c) => (
        <Field
          key={c.champ_id}
          label={c.nom}
          autoComplete="off"
          maxLength={500}
          value={saisie[c.champ_id] ?? c.valeur ?? ''}
          onChange={(e) => setSaisie({ ...saisie, [c.champ_id]: e.target.value })}
        />
      ))}
    </FormulaireDialogue>
  );
}

/** Dialogue de saisie : à placer HORS du formulaire de l'utilisateur. */
export function DialogueChampsPersonne({ ctl, nom }: { ctl: ChampsPersonneCtl; nom: string }) {
  if (!ctl.edition || ctl.liste.statut !== 'ok') return null;
  return (
    <Dialog
      ouvert
      onOuvertChange={(o) => !o && ctl.setEdition(false)}
      titre={t('Champs libres de {0}', nom)}
      description={t('Une valeur vide efface le champ pour cette personne.')}
    >
      <FormulaireValeurs ctl={ctl} champs={ctl.liste.donnees} />
    </Dialog>
  );
}

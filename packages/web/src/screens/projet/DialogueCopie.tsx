import { ChampCodeFacultatif, codeSaisi } from '../../components/ChampCodeFacultatif';
import { NOM_MAX } from '../../champsActivite';
import { t } from '../../langue';
import { useState } from 'react';
import { api } from '../../api';
import { Case } from '../../components/Case';
import { Dialog } from '../../components/Dialog';
import { ChampDate } from '../../components/ChampDate';
import { Field } from '../../components/Field';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import { optionsProjetParent, type ProjetArbre } from '../../projets/arbre';
import { navigate } from '../../router';
import { CODE_UTILISE, FormulaireDialogue, useListe } from './commun';

export interface SourceCopie {
  id: number;
  nom: string;
  date_debut: string;
}

/**
 * Avis de la copie en cours d'affichage : nombre de liens vers un autre projet non copiés, pour le projet copié
 * (D-305). Lu par la fiche du projet après la navigation, effacé à son démontage.
 */
const avisCopie: { projetId: number; liensNonCopies: number } = { projetId: 0, liensNonCopies: 0 };
export const liensNonCopies = (projetId: number): number =>
  avisCopie.projetId === projetId ? avisCopie.liensNonCopies : 0;
export const effacerAvisCopie = () => {
  avisCopie.projetId = 0;
  avisCopie.liensNonCopies = 0;
};

/** « Projet parent » d'une création depuis un modèle (§11.3, D-490) : les choix arrivent sans retarder le formulaire. */
function ChampProjetParent({
  valeur,
  onChange,
}: {
  valeur: string;
  onChange: (valeur: string) => void;
}) {
  const [liste] = useListe<ProjetArbre[]>('/api/projets');
  return (
    <>
      {liste.statut === 'erreur' && (
        <Notification type="erreur">{t('Impossible de charger les projets.')}</Notification>
      )}
      <Select
        label={t('Projet parent')}
        value={valeur}
        disabled={liste.statut === 'chargement'}
        onChange={(e) => onChange(e.target.value)}
        options={[
          {
            value: '',
            label:
              liste.statut === 'chargement'
                ? t('Chargement des projets…')
                : t('Aucun (projet racine)'),
          },
          ...optionsProjetParent(liste.statut === 'ok' ? liste.donnees : []),
        ]}
      />
    </>
  );
}

function FormulaireCopie({
  source,
  depuisModele,
  admin,
  onAnnuler,
}: {
  source: SourceCopie;
  depuisModele: boolean;
  admin: boolean;
  onAnnuler: () => void;
}) {
  const [nom, setNom] = useState(t('Copie de {0}', source.nom));
  const [code, setCode] = useState('');
  const [debut, setDebut] = useState(source.date_debut);
  const [sousProjets, setSousProjets] = useState(true);
  const [affectations, setAffectations] = useState(true);
  const [modele, setModele] = useState(false);
  const [parent, setParent] = useState('');
  return (
    <FormulaireDialogue
      libelle={depuisModele ? t('Créer') : t('Copier')}
      envoyer={() =>
        api<{ id: number; liens_externes_non_copies?: number }>(`/api/projets/${source.id}/copie`, {
          method: 'POST',
          body: {
            nom,
            ...codeSaisi(code),
            date_debut: debut,
            sous_projets: sousProjets,
            affectations,
            est_modele: modele,
            ...(parent === '' ? {} : { parent_id: Number(parent) }),
          },
        })
      }
      onSucces={(projet: { id: number; liens_externes_non_copies?: number }) => {
        avisCopie.projetId = projet.id;
        avisCopie.liensNonCopies = projet.liens_externes_non_copies ?? 0;
        navigate(`/projets/${projet.id}`);
      }}
      onAnnuler={onAnnuler}
      conflit={CODE_UTILISE}
      cible="projet"
    >
      <Field
        label={t('Nom')}
        required
        maxLength={NOM_MAX}
        value={nom}
        onChange={(e) => setNom(e.target.value)}
      />
      <ChampCodeFacultatif valeur={code} onChange={setCode} />
      {depuisModele && <ChampProjetParent valeur={parent} onChange={setParent} />}
      <ChampDate label={t('Date de début')} required value={debut} onChange={setDebut} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold text-texte-fort">{t('Options')}</legend>
        <Case
          label={t('Inclure les sous-projets')}
          checked={sousProjets}
          onChange={(e) => setSousProjets(e.target.checked)}
        />
        <Case
          label={t('Copier les affectations et assignations')}
          checked={affectations}
          onChange={(e) => setAffectations(e.target.checked)}
        />
        {admin && !depuisModele && (
          <Case
            label={t('Enregistrer comme modèle')}
            checked={modele}
            onChange={(e) => setModele(e.target.checked)}
          />
        )}
      </fieldset>
    </FormulaireDialogue>
  );
}

/** Dialogue de copie unique, ouvert depuis « Projets » (Copier) ou « Modèles » (Créer). */
export function DialogueCopie({
  source,
  depuisModele,
  admin,
  onFermer,
}: {
  source: SourceCopie;
  depuisModele: boolean;
  admin: boolean;
  onFermer: () => void;
}) {
  return (
    <Dialog
      ouvert
      onOuvertChange={(o) => !o && onFermer()}
      titre={
        depuisModele ? t('Créer un projet depuis {0}', source.nom) : t('Copier {0}', source.nom)
      }
      description={t('Renseignez le nom, le code et la date de début de la copie.')}
    >
      <FormulaireCopie
        source={source}
        depuisModele={depuisModele}
        admin={admin}
        onAnnuler={onFermer}
      />
    </Dialog>
  );
}

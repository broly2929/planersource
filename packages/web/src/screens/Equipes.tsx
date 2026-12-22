import { t } from '../langue';
import { Coins, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, type Utilisateur } from '../api';
import { BoutonIcone } from '../components/BoutonIcone';
import { Button } from '../components/Button';
import { Confirmation } from '../components/Confirmation';
import { Dialog } from '../components/Dialog';
import { Chargement, Vide } from '../components/Etat';
import { Field } from '../components/Field';
import { Notification } from '../components/Notification';
import { Table, type Colonne } from '../components/Table';
import { AIDE_TAUX_EQUIPE } from '../aidesTaux';
import { aujourdhui, type PeriodeTaux } from '../couts';
import { texteTauxEquipe } from '../tauxEquipe';
import { DialogueTaux } from './TauxJournaliers';
import { FormulaireDialogue } from './projet/commun';

/** Équipe (lot 6a, D-147) : regroupement d'utilisateurs pour l'affichage et les filtres. */
export interface Equipe {
  id: number;
  nom: string;
}

const DOUBLON = t('Cette équipe existe déjà.');
const UTILISEE = t("Cette équipe a des membres : retirez-les d'abord.");
const DANS_SITUATION = t(
  "Cette équipe figure dans la situation d'une personne : modifiez-la d'abord.",
);
const A_DES_TAUX = t("Cette équipe a des taux : supprimez-les d'abord.");

type Liste =
  | { statut: 'chargement' }
  | { statut: 'erreur'; message: string }
  | { statut: 'ok'; equipes: Equipe[]; membres: Map<number, number>; taux: Map<number, string> };

/** Texte du refus d'une suppression : 409 = équipe portée par au moins un utilisateur. */
function messageSuppression(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 409 && err.erreur === 'Équipe utilisée dans une situation') {
      return DANS_SITUATION;
    }
    if (err.status === 409) return err.erreur === 'Équipe avec des taux' ? A_DES_TAUX : UTILISEE;
    if (err.status === 404) return t('Cette équipe n’existe plus.');
    if (err.status === 403) return t('Vous n’avez pas le droit d’effectuer cette suppression.');
  }
  return t('Suppression impossible pour le moment. Réessayez.');
}

/** Création (sans `equipe`) ou renommage d'une équipe. */
function FormulaireEquipe({
  equipe,
  onSucces,
  onAnnuler,
}: {
  equipe?: Equipe;
  onSucces: () => void;
  onAnnuler: () => void;
}) {
  const [nom, setNom] = useState(equipe?.nom ?? '');
  return (
    <FormulaireDialogue
      libelle={equipe ? t('Enregistrer') : t('Créer')}
      envoyer={() =>
        api(equipe ? `/api/equipes/${equipe.id}` : '/api/equipes', {
          method: equipe ? 'PATCH' : 'POST',
          body: { nom },
        })
      }
      onSucces={onSucces}
      onAnnuler={onAnnuler}
      conflit={DOUBLON}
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

/** Onglet « Équipes » de l'écran Utilisateurs (REX-5, D-165). */
export function OngletEquipes() {
  const [liste, setListe] = useState<Liste>({ statut: 'chargement' });
  const [creation, setCreation] = useState(false);
  const [aRenommer, setARenommer] = useState<Equipe | null>(null);
  const [aSupprimer, setASupprimer] = useState<Equipe | null>(null);
  const [tauxDe, setTauxDe] = useState<Equipe | null>(null);

  const charger = useCallback(() => {
    const jour = aujourdhui();
    const tauxDe = (e: Equipe) =>
      api<PeriodeTaux[]>(`/api/equipes/${e.id}/taux`)
        .then((periodes) => texteTauxEquipe(periodes, jour))
        .catch(() => '—');
    Promise.all([api<Equipe[]>('/api/equipes'), api<Utilisateur[]>('/api/utilisateurs')])
      .then(async ([equipes, utilisateurs]) => {
        const textes = await Promise.all(equipes.map(tauxDe));
        const taux = new Map(equipes.map((e, i) => [e.id, textes[i]!]));
        const membres = new Map<number, number>();
        for (const u of utilisateurs) {
          if (u.equipe_id !== null) membres.set(u.equipe_id, (membres.get(u.equipe_id) ?? 0) + 1);
        }
        setListe({ statut: 'ok', equipes, membres, taux });
      })
      .catch((err) =>
        setListe({
          statut: 'erreur',
          message:
            err instanceof ApiError && err.status === 403
              ? t('Accès réservé aux administrateurs.')
              : t('Impossible de charger les équipes.'),
        }),
      );
  }, []);

  useEffect(charger, [charger]);

  const membres = liste.statut === 'ok' ? liste.membres : new Map<number, number>();
  const tauxDuJour = liste.statut === 'ok' ? liste.taux : new Map<number, string>();
  const colonnes: Colonne<Equipe>[] = [
    { titre: t('Nom'), cellule: (e) => e.nom },
    { titre: t('Membres'), cellule: (e) => membres.get(e.id) ?? 0 },
    {
      titre: t('Taux du jour'),
      classeEntete: 'text-right',
      classeCellule: 'text-right tabular-nums',
      cellule: (e) => tauxDuJour.get(e.id) ?? '—',
    },
    {
      titre: t('Actions'),
      cellule: (e) => (
        <div className="flex gap-2">
          <BoutonIcone
            libelle={t('Renommer {0}', e.nom)}
            icone={Pencil}
            onClick={() => setARenommer(e)}
          />
          <BoutonIcone
            libelle={t('Taux de {0}', e.nom)}
            icone={Coins}
            onClick={() => setTauxDe(e)}
          />
          <BoutonIcone
            libelle={t('Supprimer {0}', e.nom)}
            icone={Trash2}
            onClick={() => setASupprimer(e)}
          />
        </div>
      ),
    },
  ];

  const apres = (fermer: () => void) => () => {
    fermer();
    charger();
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setCreation(true)} disabled={liste.statut !== 'ok'}>
          <Plus aria-hidden className="size-4" />
          {t('Nouvelle équipe')}
        </Button>
      </div>
      {liste.statut === 'chargement' && <Chargement libelle={t('Chargement des équipes…')} />}
      {liste.statut === 'erreur' && <Notification type="erreur">{liste.message}</Notification>}
      {liste.statut === 'ok' && liste.equipes.length === 0 && (
        <Vide>{t('Aucune équipe pour le moment.')}</Vide>
      )}
      {liste.statut === 'ok' && liste.equipes.length > 0 && (
        <Table
          legende={t('Liste des équipes')}
          colonnes={colonnes}
          lignes={liste.equipes}
          cle={(e) => e.id}
        />
      )}
      <Dialog
        ouvert={creation}
        onOuvertChange={setCreation}
        titre={t('Nouvelle équipe')}
        description={t('Nommez l’équipe à créer.')}
      >
        <FormulaireEquipe
          onAnnuler={() => setCreation(false)}
          onSucces={apres(() => setCreation(false))}
        />
      </Dialog>
      <Dialog
        ouvert={aRenommer !== null}
        onOuvertChange={(ouvert) => !ouvert && setARenommer(null)}
        titre={aRenommer ? t('Renommer {0}', aRenommer.nom) : t('Renommer l’équipe')}
        description={t('Modifiez le nom de l’équipe.')}
      >
        {aRenommer && (
          <FormulaireEquipe
            equipe={aRenommer}
            onAnnuler={() => setARenommer(null)}
            onSucces={apres(() => setARenommer(null))}
          />
        )}
      </Dialog>
      {tauxDe && (
        <DialogueTaux
          titre={t("Taux de l'équipe {0}", tauxDe.nom)}
          aide={AIDE_TAUX_EQUIPE}
          cible="equipe"
          id={tauxDe.id}
          onFermer={apres(() => setTauxDe(null))}
        />
      )}
      {aSupprimer && (
        <Confirmation
          nom={aSupprimer.nom}
          action={() => api(`/api/equipes/${aSupprimer.id}`, { method: 'DELETE' })}
          messageErreur={messageSuppression}
          onSucces={apres(() => setASupprimer(null))}
          onAnnuler={() => setASupprimer(null)}
        />
      )}
    </div>
  );
}

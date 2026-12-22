import { formaterDate } from '../../gantt/libelles';
import { t } from '../../langue';
import { Coins, Gauge, Pencil, Plus, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { api } from '../../api';
import { useAnnuaire, useNomsUtilisateurs } from '../../annuaire';
import { BoutonIcone } from '../../components/BoutonIcone';
import { Button } from '../../components/Button';
import { Confirmation } from '../../components/Confirmation';
import { Dialog } from '../../components/Dialog';
import { Chargement, Vide } from '../../components/Etat';
import { ChampDate } from '../../components/ChampDate';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import { Table } from '../../components/Table';
import { FormulaireDialogue, useListe, type Affectation } from './commun';
import { ChampTaux } from '../../components/ChampTaux';
import { AIDE_TAUX_AFFECTATION, AIDE_TAUX_RESSOURCE } from '../../aidesTaux';
import { useIdNonAdmin, useVoitMontants } from '../../droits';
import { useTauxDuJour } from '../../tauxDuJour';
import { DialogueTaux } from '../TauxJournaliers';
import { DialogueEfficacite } from '../Efficacites';
import { texteSuccesMasse } from '../../affectationMasse';
import { DialogueAffectationMasse } from './DialogueAffectationMasse';

function FormulaireAffectation({
  affectation,
  onSucces,
  onAnnuler,
}: {
  affectation: Affectation;
  onSucces: () => void;
  onAnnuler: () => void;
}) {
  const [taux, setTaux] = useState(String(affectation.taux));
  const [debut, setDebut] = useState(affectation.date_debut ?? '');
  const [fin, setFin] = useState(affectation.date_fin ?? '');
  return (
    <FormulaireDialogue
      libelle={t('Enregistrer')}
      envoyer={() =>
        api(`/api/affectations/${affectation.id}`, {
          method: 'PATCH',
          body: { taux: Number(taux), date_debut: debut || null, date_fin: fin || null },
        })
      }
      onSucces={onSucces}
      onAnnuler={onAnnuler}
    >
      <ChampTaux valeur={taux} onChange={setTaux} aide={AIDE_TAUX_AFFECTATION} />
      <ChampDate label={t('Date de début')} value={debut} onChange={setDebut} />
      <ChampDate label={t('Date de fin')} value={fin} onChange={setFin} />
    </FormulaireDialogue>
  );
}

/** Onglet « Affectations » : ressources affectées au projet et leur taux. */
export function AffectationsProjet({
  projetId,
  peutEcrire,
}: {
  projetId: number;
  peutEcrire: boolean;
}) {
  const annuaire = useAnnuaire();
  const nom = useNomsUtilisateurs();
  const [etat, charger] = useListe<Affectation[]>(`/api/projets/${projetId}/affectations`);
  const [dialogue, setDialogue] = useState(false);
  const [ressource, setRessource] = useState('');
  const [taux, setTaux] = useState('100');
  const [edition, setEdition] = useState<Affectation | null>(null);
  const [suppression, setSuppression] = useState<Affectation | null>(null);
  // D-450 : affectation en masse, résultat affiché après la fermeture du dialogue
  const [masse, setMasse] = useState(false);
  const [succesMasse, setSuccesMasse] = useState<string | null>(null);

  const affectees = etat.statut === 'ok' ? etat.donnees.map((a) => a.ressource_id) : [];
  const [tauxRessource, setTauxRessource] = useState<Affectation | null>(null);
  const [efficaciteRessource, setEfficaciteRessource] = useState<Affectation | null>(null);
  const montants = useVoitMontants();
  const moi = useIdNonAdmin();
  const voitTaux = peutEcrire && montants;
  const duJour = useTauxDuJour(voitTaux);
  const candidates = (annuaire ?? []).filter(
    (u) => u.est_ressource && u.actif && !affectees.includes(u.id),
  );
  const options = [
    { value: '', label: t('Choisir une ressource') },
    ...candidates.map((u) => ({ value: String(u.id), label: u.nom })),
  ];
  const ouvrir = () => {
    setRessource('');
    setTaux('100');
    setDialogue(true);
  };

  return (
    <div className="flex flex-col gap-4">
      {peutEcrire && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={ouvrir}>
            <Plus aria-hidden className="size-4" />
            {t('Affecter une ressource')}
          </Button>
          <Button
            variante="secondaire"
            onClick={() => {
              setSuccesMasse(null);
              setMasse(true);
            }}
          >
            <Users aria-hidden className="size-4" />
            {t('Affecter plusieurs ressources')}
          </Button>
        </div>
      )}
      {/* D-450 : `Notification` porte déjà `role="status"` (pas de zone annoncée imbriquée, @reviewer) */}
      {succesMasse && <Notification type="succes">{succesMasse}</Notification>}
      {masse && (
        <DialogueAffectationMasse
          projetId={projetId}
          affectees={affectees}
          onSucces={(r) => {
            setMasse(false);
            setSuccesMasse(texteSuccesMasse(r));
            charger();
          }}
          onFermer={() => setMasse(false)}
        />
      )}
      {etat.statut === 'chargement' && <Chargement libelle={t('Chargement des affectations…')} />}
      {etat.statut === 'erreur' && (
        <Notification type="erreur">{t('Impossible de charger les affectations.')}</Notification>
      )}
      {etat.statut === 'ok' && etat.donnees.length === 0 && (
        <Vide>{t('Aucune ressource affectée à ce projet.')}</Vide>
      )}
      {etat.statut === 'ok' && etat.donnees.length > 0 && (
        <Table
          legende={t('Affectations du projet')}
          colonnes={[
            { titre: t('Ressource'), cellule: (a) => nom(a.ressource_id) },
            { titre: t('Taux (%)'), cellule: (a) => a.taux },
            { titre: t('Début'), cellule: (a) => formaterDate(a.date_debut) },
            { titre: t('Fin'), cellule: (a) => formaterDate(a.date_fin) },
            ...(voitTaux
              ? [
                  {
                    titre: t('Taux du jour'),
                    classeEntete: 'text-right',
                    classeCellule: 'text-right tabular-nums',
                    cellule: (a: Affectation) => duJour.texte(a.ressource_id),
                  },
                ]
              : []),
            ...(peutEcrire
              ? [
                  {
                    titre: t('Actions'),
                    cellule: (a: Affectation) => (
                      <div className="flex gap-1">
                        {voitTaux && a.ressource_id !== moi && (
                          <BoutonIcone
                            libelle={t('Modifier les taux de {0}', nom(a.ressource_id))}
                            icone={Coins}
                            onClick={() => setTauxRessource(a)}
                          />
                        )}
                        {/* D-447 point 4 : mêmes rôles que les taux (administrateur, chef de projet), jamais sa ligne */}
                        {voitTaux && a.ressource_id !== moi && (
                          <BoutonIcone
                            libelle={t(
                              'Modifier la montée en compétence de {0}',
                              nom(a.ressource_id),
                            )}
                            icone={Gauge}
                            onClick={() => setEfficaciteRessource(a)}
                          />
                        )}
                        <BoutonIcone
                          libelle={t("Modifier l'affectation de {0}", nom(a.ressource_id))}
                          icone={Pencil}
                          onClick={() => setEdition(a)}
                        />
                        <BoutonIcone
                          libelle={t("Supprimer l'affectation de {0}", nom(a.ressource_id))}
                          icone={Trash2}
                          onClick={() => setSuppression(a)}
                        />
                      </div>
                    ),
                  },
                ]
              : []),
          ]}
          lignes={etat.donnees}
          cle={(a) => a.id}
        />
      )}
      <Dialog
        ouvert={dialogue}
        onOuvertChange={setDialogue}
        titre={t('Affecter une ressource')}
        description={t('Choisissez une ressource active et son taux d’affectation.')}
      >
        <FormulaireDialogue
          libelle={t('Affecter')}
          envoyer={() => {
            if (!ressource) return Promise.reject(new Error('ressource'));
            return api(`/api/projets/${projetId}/affectations`, {
              method: 'POST',
              body: { ressource_id: Number(ressource), taux: Number(taux) },
            });
          }}
          onSucces={() => {
            setDialogue(false);
            charger();
          }}
          onAnnuler={() => setDialogue(false)}
        >
          <Select
            label={t('Ressource')}
            required
            value={ressource}
            onChange={(e) => setRessource(e.target.value)}
            options={options}
          />
          <ChampTaux valeur={taux} onChange={setTaux} aide={AIDE_TAUX_AFFECTATION} />
        </FormulaireDialogue>
      </Dialog>
      {edition && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && setEdition(null)}
          titre={t('Modifier l’affectation')}
          description={t(
            'Modifiez le taux et la période d’affectation de {0}.',
            nom(edition.ressource_id),
          )}
        >
          <FormulaireAffectation
            affectation={edition}
            onSucces={() => {
              setEdition(null);
              charger();
            }}
            onAnnuler={() => setEdition(null)}
          />
        </Dialog>
      )}
      {efficaciteRessource && (
        <DialogueEfficacite
          nom={nom(efficaciteRessource.ressource_id)}
          id={efficaciteRessource.ressource_id}
          onFermer={() => setEfficaciteRessource(null)}
        />
      )}
      {tauxRessource && (
        <DialogueTaux
          titre={t('Taux de {0}', nom(tauxRessource.ressource_id))}
          aide={AIDE_TAUX_RESSOURCE}
          cible="ressource"
          id={tauxRessource.ressource_id}
          onFermer={() => {
            setTauxRessource(null);
            duJour.recharger();
          }}
        />
      )}
      {suppression && (
        <Confirmation
          nom={t('l’affectation de {0}', nom(suppression.ressource_id))}
          action={() => api(`/api/affectations/${suppression.id}`, { method: 'DELETE' })}
          onSucces={() => {
            setSuppression(null);
            charger();
          }}
          onAnnuler={() => setSuppression(null)}
        />
      )}
    </div>
  );
}

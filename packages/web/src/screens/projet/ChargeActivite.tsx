import { t } from '../../langue';
import { CircleCheck, Pencil, UserMinus, UserPlus } from 'lucide-react';
import { useId, useState } from 'react';
import { useAnnuaire, useNomsUtilisateurs } from '../../annuaire';
import { api, ApiError } from '../../api';
import { Button } from '../../components/Button';
import { BoutonIcone } from '../../components/BoutonIcone';
import { Confirmation } from '../../components/Confirmation';
import { Dialog } from '../../components/Dialog';
import { Table } from '../../components/Table';
import { Case } from '../../components/Case';
import { ChampTaux } from '../../components/ChampTaux';
import { Field } from '../../components/Field';
import { Select } from '../../components/Select';
import { AIDE_TAUX_ASSIGNATION } from '../../aidesTaux';
import {
  AIDE_CHARGE,
  AIDE_CHARGE_RESTE,
  AIDE_CHARGE_TAUX,
  changerAuto,
  caseChargeTauxVisible,
  choisirModeAuto,
  corpsAutoCreation,
  tempsRestant,
  type ModeAuto,
  CASE_CHARGE_TAUX,
  chargeDepuisTauxPermise,
  imputationAutoPermise,
  texteRefusAssignation,
} from '../../chargeTaux';
import { texteChargeAssignee } from '../../champsActivite';
import {
  candidatsAssignation,
  texteBornesAffectation,
  type CandidatAssignation,
} from '../../bornesAffectation';
import {
  corpsEquipe,
  equipeChoisie,
  optionsEquipes,
  texteRefusEquipe,
  texteSuccesEquipe,
  type ResultatEquipe,
} from '../../assignationEquipe';
import { Notification } from '../../components/Notification';
import { MOTIF_RESTE_EQUIPE, motifResteCalcule } from '../../resteActivite';
import { FormulaireDialogue, messageErreur, useListe, type Affectation } from './commun';
import { CaseImputationAuto } from './CaseImputationAuto';
import { EncartEnveloppe, useEnveloppe } from './Enveloppe';
import type { Enveloppe } from '../../enveloppe';
import { DialogueModifAssignation } from './DialogueModifAssignation';
import { resteAFaire, useLibelles } from '../../libelles';

/** Assignation d'une activité, telle que la liste `GET /api/projets/:id/assignations`. */
export interface AssignationActivite {
  id: number;
  activite_id: number;
  ressource_id: number;
  taux: number;
  charge_assignee: number;
  charge_reelle?: number;
  reste_a_faire?: number;
  charge_depuis_taux?: boolean;
  imputation_auto?: boolean;
  imputation_auto_mode?: ModeAuto;
}

type Dialogue =
  | { kind: 'assigner' }
  | { kind: 'edition'; assignation: AssignationActivite }
  | { kind: 'retrait'; assignation: AssignationActivite }
  | { kind: 'finir' };

/** Confirmation de « Activité finie » (D-324, SPEC §6 « Reste à faire par assignation » point 8). */
export const TITRE_FINIR = t("Terminer l'activité ?");
export const TEXTE_FINIR = t("Les restes à faire passent à 0 et l'activité est close.");

/** Texte d'un refus de « Activité finie ». */
function texteRefusFinir(err: unknown): string {
  if (err instanceof ApiError && err.status === 422) {
    if (err.code === 'activite_close') return t("L'activité est déjà close.");
    if (err.code === 'parent_clos') return t("Le projet ou l'activité parente est clos.");
  }
  return messageErreur(err);
}

/**
 * Assignations de l'activité modifiée, onglet « Charge » du dialogue (D-323). Les gestes passent par les dialogues
 * et les routes de l'onglet Planning (SPEC §6, point 4) ; chacun est enregistré tout de suite (comme les
 * dépendances) : `rafraichir` relit les sommes de l'en-tête, `onChangement` recharge l'écran appelant.
 * Comme les dépendances, les dialogues (`DialoguesCharge`) se rendent hors du formulaire.
 */
export function useChargeActivite({
  projetId,
  activiteId,
  nomActivite,
  mode,
  close,
  parente = false,
  onChangement,
  rafraichir,
  onFinie,
}: {
  projetId: number;
  activiteId: number;
  nomActivite: string;
  mode: string;
  /** état lu (en-tête) : « Activité finie » seulement sur une activité ouverte (D-324) */
  close: boolean;
  /** activité parente « Charge d'équipe » (enveloppe, D-518) : ses assignations, sans « Activité finie » */
  parente?: boolean;
  onChangement: () => void;
  rafraichir: () => void;
  /** « Activité finie » enregistrée : le formulaire coche « Close » (D-324 (xii)) */
  onFinie: () => void;
}) {
  const nomRessource = useNomsUtilisateurs();
  const annuaire = useAnnuaire();
  const [liste, recharger] = useListe<AssignationActivite[]>(
    `/api/projets/${projetId}/assignations`,
  );
  const [affectations, rechargerAffectations] = useListe<Affectation[]>(
    `/api/projets/${projetId}/affectations`,
  );
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const enveloppe = useEnveloppe(projetId, dialogue !== null);
  // D-494 : résultat de l'assignation d'une équipe, effacé au geste suivant
  const [succes, setSucces] = useState<string | null>(null);
  const lignes = (liste.statut === 'ok' ? liste.donnees : []).filter(
    (a) => a.activite_id === activiteId,
  );
  // un utilisateur supprimé n'est plus proposé (D-326) ; bornes de l'affectation portées (D-449)
  const candidats = candidatsAssignation(
    affectations.statut === 'ok' ? affectations.donnees : [],
    lignes.map((l) => l.ressource_id),
    annuaire,
    nomRessource,
  );
  const apres = () => {
    setSucces(null);
    setDialogue(null);
    recharger();
    rechargerAffectations();
    rafraichir();
    onChangement();
  };
  return {
    lignes,
    nomActivite,
    nomRessource,
    ouvrir: (d: Dialogue) => {
      setSucces(null);
      setDialogue(d);
    },
    dialogue,
    fermer: () => setDialogue(null),
    apres,
    succes,
    assignee: (message: string | null) => {
      apres();
      setSucces(message);
    },
    candidats,
    regul: chargeDepuisTauxPermise(mode),
    autoPermise: imputationAutoPermise(mode),
    equipe: mode === 'EQUIPE',
    activiteId,
    mode,
    close,
    parente,
    enveloppe: enveloppe.auDessus(activiteId),
    finie: () => {
      onFinie();
      apres();
    },
  };
}
export type ChargeActiviteCtl = ReturnType<typeof useChargeActivite>;

/** Colonnes numériques du tableau des assignations : alignées à droite, chiffres de même largeur (comme D-120). */
const NUMERIQUE = { classeEntete: 'text-right', classeCellule: 'text-right tabular-nums' };

const jours = (n: number | undefined): string => (n === undefined ? '—' : texteChargeAssignee(n));

/** Liste des assignations et bouton « Assigner une ressource », dans l'onglet « Charge » (activité feuille). */
export function SectionAssignations({ ctl }: { ctl: ChargeActiviteCtl }) {
  const libelles = useLibelles();
  const { lignes, nomActivite, nomRessource } = ctl;
  return (
    <section className="flex flex-col gap-2">
      {ctl.succes && <Notification type="succes">{ctl.succes}</Notification>}
      <Table<AssignationActivite>
        legende={t('Assignations de l’activité')}
        cle={(a) => a.id}
        lignes={lignes}
        colonnes={[
          { titre: t('Ressource'), cellule: (a) => nomRessource(a.ressource_id) },
          { titre: t('Taux'), cellule: (a) => `${a.taux} %`, ...NUMERIQUE },
          { titre: t('Charge assignée'), cellule: (a) => jours(a.charge_assignee), ...NUMERIQUE },
          { titre: t('Réel'), cellule: (a) => jours(a.charge_reelle), ...NUMERIQUE },
          {
            titre: resteAFaire(libelles),
            cellule: (a) => jours(a.reste_a_faire),
            ...NUMERIQUE,
          },
          {
            titre: t('Actions'),
            classeEntete: 'w-24',
            cellule: (a) => (
              <span className="flex gap-1">
                <BoutonIcone
                  libelle={t(
                    "Modifier l'assignation de {0} à {1}",
                    nomRessource(a.ressource_id),
                    nomActivite,
                  )}
                  icone={Pencil}
                  onClick={() => ctl.ouvrir({ kind: 'edition', assignation: a })}
                />
                <BoutonIcone
                  libelle={t('Retirer {0} de {1}', nomRessource(a.ressource_id), nomActivite)}
                  icone={UserMinus}
                  onClick={() => ctl.ouvrir({ kind: 'retrait', assignation: a })}
                />
              </span>
            ),
          },
        ]}
      />
      {lignes.length === 0 && (
        <p className="text-petit text-texte-aide">{t('Aucune ressource assignée.')}</p>
      )}
      <div className="flex items-center justify-between gap-2">
        <BoutonIcone
          libelle={t('Assigner une ressource à {0}', nomActivite)}
          icone={UserPlus}
          onClick={() => ctl.ouvrir({ kind: 'assigner' })}
        />
        {!ctl.close && !ctl.parente && (
          <Button variante="secondaire" onClick={() => ctl.ouvrir({ kind: 'finir' })}>
            <CircleCheck aria-hidden className="size-4" />
            {t('Activité finie')}
          </Button>
        )}
      </div>
    </section>
  );
}

/** Dialogues d'assignation de l'onglet « Charge » ; rendus hors du formulaire de l'activité (les `submit` remontent). */
export function DialoguesCharge({ ctl }: { ctl: ChargeActiviteCtl }) {
  const { dialogue, nomActivite, nomRessource } = ctl;
  if (dialogue === null) return null;
  if (dialogue.kind === 'assigner') {
    return (
      <Dialog
        ouvert
        onOuvertChange={(o) => !o && ctl.fermer()}
        titre={t('Assigner une ressource')}
        description={t('Assignez une ressource affectée au projet à {0}.', nomActivite)}
      >
        <FormulaireAssignation
          activiteId={ctl.activiteId}
          regul={ctl.regul}
          autoPermise={ctl.autoPermise}
          equipe={ctl.equipe}
          candidats={ctl.candidats}
          enveloppe={ctl.enveloppe}
          onSucces={ctl.assignee}
          onAnnuler={ctl.fermer}
        />
      </Dialog>
    );
  }
  if (dialogue.kind === 'finir') {
    return (
      <Confirmation
        titre={TITRE_FINIR}
        description={TEXTE_FINIR}
        libelleConfirmer={t('Activité finie')}
        variante="primaire"
        action={() => api(`/api/activites/${ctl.activiteId}/finir`, { method: 'POST', body: {} })}
        messageErreur={texteRefusFinir}
        onSucces={ctl.finie}
        onAnnuler={ctl.fermer}
      />
    );
  }
  const a = dialogue.assignation;
  if (dialogue.kind === 'edition') {
    return (
      <DialogueModifAssignation
        id={a.id}
        charge={a.charge_assignee}
        taux={a.taux}
        regul={ctl.regul}
        autoPermise={ctl.autoPermise}
        equipe={ctl.equipe}
        enveloppe={ctl.enveloppe}
        depuisTaux={a.charge_depuis_taux ?? false}
        auto={a.imputation_auto ?? false}
        modeAuto={a.imputation_auto_mode ?? 'taux'}
        reste={{
          reel: a.charge_reelle ?? 0,
          reste: a.reste_a_faire ?? a.charge_assignee,
          motif: motifResteCalcule(ctl.mode, a.charge_depuis_taux ?? false),
        }}
        nomRessource={nomRessource(a.ressource_id)}
        nomActivite={nomActivite}
        onSucces={ctl.apres}
        onFermer={ctl.fermer}
      />
    );
  }
  return (
    <Confirmation
      nom={t('l’assignation de {0} à {1}', nomRessource(a.ressource_id), nomActivite)}
      action={() => api(`/api/assignations/${a.id}`, { method: 'DELETE' })}
      onSucces={ctl.apres}
      onAnnuler={ctl.fermer}
    />
  );
}

/** Formulaire « Assigner une ressource », commun à l'onglet Planning et à l'onglet « Charge » du dialogue d'activité. */
export function FormulaireAssignation({
  activiteId,
  regul,
  autoPermise,
  candidats,
  equipe = false,
  enveloppe = null,
  onSucces,
  onAnnuler,
}: {
  activiteId: number;
  /** activité en mode REGUL : case « Charge depuis le taux » (D-276) */
  regul: boolean;
  autoPermise: boolean;
  candidats: CandidatAssignation[];
  /** activité « Charge d'équipe » (D-447 point 3) : pas de champ de charge, 0 envoyé */
  equipe?: boolean;
  /** enveloppe au-dessus de l'activité (D-518 point 4) */
  enveloppe?: Enveloppe | null;
  /** texte à notifier quand une équipe a été assignée (D-494), sinon null */
  onSucces: (message: string | null) => void;
  onAnnuler: () => void;
}) {
  const [ressource, setRessource] = useState('');
  // D-449 : bornes de l'affectation de la ressource choisie, sous la liste
  const idBornes = useId();
  const bornes = texteBornesAffectation(candidats.find((c) => c.value === ressource)?.bornes);
  const [charge, setCharge] = useState('');
  const [taux, setTaux] = useState('100');
  const [depuisTaux, setDepuisTaux] = useState(false);
  const [auto, setAuto] = useState(false);
  const [mode, setMode] = useState<ModeAuto>('taux');
  // D-494 : une équipe choisie dans la liste, tous ses membres assignés d'un coup
  const [equipes] = useListe<{ id: number; nom: string }[]>('/api/equipes');
  const equipeId = equipeChoisie(ressource);
  const [affecter, setAffecter] = useState(true);
  // D-423 point 52 : « Temps restant » décoche et masque la charge depuis le taux ; charge calculée
  const etat = { depuisTaux, auto, mode };
  const reste = tempsRestant(etat);
  const calculee = depuisTaux || reste;
  return (
    <FormulaireDialogue<unknown>
      libelle={t('Assigner')}
      envoyer={() => {
        if (equipeId !== null) {
          return api<ResultatEquipe>(`/api/activites/${activiteId}/assignations/lot`, {
            method: 'POST',
            body: corpsEquipe({ equipeId, charge, taux, depuisTaux, affecter }, equipe),
          });
        }
        return api(`/api/activites/${activiteId}/assignations`, {
          method: 'POST',
          body: {
            ressource_id: Number(ressource),
            charge_assignee: equipe ? 0 : Number(charge) || 0,
            taux: Number(taux),
            ...(depuisTaux ? { charge_depuis_taux: true } : {}),
            // D-418 point 41, D-423 point 52 : envoyée si cochée, avec son mode
            ...corpsAutoCreation(etat),
          },
        });
      }}
      texteErreur={equipeId === null ? texteRefusAssignation : texteRefusEquipe}
      onSucces={(r) => onSucces(equipeId === null ? null : texteSuccesEquipe(r as ResultatEquipe))}
      onAnnuler={onAnnuler}
    >
      <Select
        label={t('Ressource')}
        required
        value={ressource}
        onChange={(e) => {
          setRessource(e.target.value);
          // pas d'imputation automatique pour une équipe (D-494)
          if (equipeChoisie(e.target.value) !== null) {
            setAuto(false);
            setMode('taux');
          }
        }}
        options={[
          { value: '', label: t('Choisir une ressource') },
          ...candidats.map(({ value, label }) => ({ value, label })),
          ...optionsEquipes(equipes.statut === 'ok' ? equipes.donnees : []),
        ]}
        aria-describedby={bornes ? idBornes : undefined}
      />
      {bornes && (
        <p id={idBornes} className="text-petit text-texte-aide">
          {bornes}
        </p>
      )}
      {equipeId !== null && (
        <Case
          label={t('Affecter aussi au projet les membres qui n’y sont pas')}
          checked={affecter}
          onChange={(e) => setAffecter(e.target.checked)}
        />
      )}
      {regul && caseChargeTauxVisible(etat) && (
        <Case
          label={CASE_CHARGE_TAUX}
          checked={depuisTaux}
          onChange={(e) => {
            setDepuisTaux(e.target.checked);
            if (!e.target.checked) setAuto(false);
          }}
        />
      )}
      {autoPermise && equipeId === null && (
        <CaseImputationAuto
          coche={auto}
          onChange={(c) => {
            const n = changerAuto(etat, c);
            setAuto(n.auto);
            setMode(n.mode);
            setDepuisTaux(n.depuisTaux);
          }}
          mode={mode}
          onMode={(m) => {
            const n = choisirModeAuto(etat, m);
            setMode(n.mode);
            setDepuisTaux(n.depuisTaux);
          }}
        />
      )}
      {equipe ? (
        <p className="text-petit text-texte-aide">{MOTIF_RESTE_EQUIPE}</p>
      ) : (
        <Field
          label={equipeId === null ? t('Charge assignée (j)') : t('Charge par personne (j)')}
          aide={reste ? AIDE_CHARGE_RESTE : depuisTaux ? AIDE_CHARGE_TAUX : AIDE_CHARGE}
          type="number"
          required={!calculee}
          readOnly={calculee}
          min="0.01"
          step="0.01"
          value={charge}
          onChange={(e) => setCharge(e.target.value)}
        />
      )}
      <EncartEnveloppe
        enveloppe={enveloppe}
        ajout={calculee || equipe || equipeId !== null || charge === '' ? null : Number(charge)}
      />
      <ChampTaux valeur={taux} onChange={setTaux} aide={AIDE_TAUX_ASSIGNATION} />
    </FormulaireDialogue>
  );
}

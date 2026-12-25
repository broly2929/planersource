import { nombreAffiche, t } from '../../langue';
import { useId, useState, type ReactNode } from 'react';
import { api } from '../../api';
import { Button } from '../../components/Button';
import { Case } from '../../components/Case';
import { CaseImputationAuto } from './CaseImputationAuto';
import { ChampDate } from '../../components/ChampDate';
import { Field } from '../../components/Field';
import { useAccepterChamp } from '../../components/Dialog';
import { Select } from '../../components/Select';
import { aideMode, MODES_PLANIFICATION } from '../../modes';
import {
  AIDE_CHARGE_COMMUNE,
  CHARGE_COMMUNE_INVALIDE,
  analyserChargeCommune,
  corpsChargeCommune,
} from '../../chargeEquipe';
import { SelectTypeDependance } from '../../typesDependance';
import {
  NOM_MAX,
  aideDureeDuMode,
  avertissementAvantProjet,
  champsDuMode,
  texteChargeAssignee,
  texteMarge,
} from '../../champsActivite';
import { formaterDate } from '../../gantt/libelles';
import { useVoitMontants } from '../../droits';
import { analyserChargeVendue } from '../../gantt/vendu';
import { FormulaireDialogue, messageErreur, useListe } from './commun';
import { ChampParent, useParentModif } from './ChampParent';
import {
  bornesApresParent,
  bornesCompletes,
  bornesVisibles,
  candidatsBornes,
  corpsBornes,
  texteBornesRetirees,
  texteRefusBornes,
} from './bornes';
import {
  DialoguesDependances,
  SectionsDependances,
  useDependancesActivite,
} from './DependancesActivite';
import { champsActivite } from '../../saisieActivites';
import { ChampTaux } from '../../components/ChampTaux';
import { AIDE_TAUX_ASSIGNATION } from '../../aidesTaux';
import {
  AIDE_CHARGE,
  AIDE_CHARGE_RESTE,
  AIDE_CHARGE_TAUX,
  changerAuto,
  caseChargeTauxVisible,
  choisirModeAuto,
  corpsAutoModification,
  tempsRestant,
  type ModeAuto,
  CASE_CHARGE_TAUX,
  texteRefusAssignation,
} from '../../chargeTaux';
import { ChampOtp } from '../../components/ChampOtp';
import { ChampNotes, notesEnvoyees } from '../../components/ChampNotes';
import { aideOtp, heriteDe, otpSaisi, type OtpLecture } from '../../couts';
import { OngletsDialogue } from '../../components/OngletsDialogue';
import { BandeauEnveloppe, EncartEnveloppe } from './Enveloppe';
import type { Enveloppe } from '../../enveloppe';
import { DialoguesCharge, SectionAssignations, useChargeActivite } from './ChargeActivite';
import {
  DialogueLienDistant,
  SectionJalonsDistants,
  SectionProjetDistant,
  useLiensDistants,
} from './LiensDistants';
import type { LigneArbo } from '../../saisieActivites';
import {
  MOTIF_RESTE_TAUX,
  MOTIF_RESTE_EQUIPE,
  MOTIF_RESTE_TEMPS_RESTANT,
  corpsModifAssignation,
  lierCharge,
  lierReste,
  texteRefusReste,
} from '../../resteActivite';
import { resteAFaire, useLibelles } from '../../libelles';

export interface ActiviteDetail {
  id: number;
  parent_id: number | null;
  nom: string;
  mode: string;
  priorite: number;
  debut_valide: string | null;
  fin_valide: string | null;
  /** Dates du dernier calcul, lecture seule dans le dialogue (D-218 (3)). */
  debut_planifie?: string | null;
  fin_planifiee?: string | null;
  duree_validee: number | null;
  close: boolean;
  /** Champs de 6c, présents pour qui écrit sur le projet (D-149 (4)). */
  charge_vendue?: number | null;
  /** Vrai si le vendu est la somme de ceux des sous-activités : rien à saisir ici (D-523). */
  vendu_des_enfants?: boolean;
  /** Lues dans l'API pour qui écrit sur le projet (D-220 (6), D-323), jamais calculées côté web. */
  charge_assignee?: number;
  charge_reelle?: number;
  reste_a_faire?: number;
  marge?: number | null;
  est_parent?: boolean;
  /** OTP propre et hérité (D-225, SPEC §12.2). */
  otp?: string | null;
  otp_effectif?: string | null;
  otp_source?: OtpLecture['otp_source'];
  /** Note d'activité (D-270) ; absente pour le rôle ressource. */
  notes?: string | null;
  /** Charge commune d'une activité « Charge d'équipe » (D-446, D-447) ; null : non saisie. */
  charge_commune?: number | null;
  /** Activité parente qui porte la charge globale de son détail (D-517). */
  enveloppe?: Enveloppe;
  /** Bornes d'une activité ETAL (D-299) ; null hors ETAL. */
  borne_apres_id?: number | null;
  borne_avant_id?: number | null;
}
export interface JalonDetail {
  id: number;
  nom: string;
  type: string;
  date_validee: string | null;
  date_client?: string | null;
}

interface Commun {
  onSucces: () => void;
  onAnnuler: () => void;
}

const vide = (v: string): string | null => (v === '' ? null : v);

/** Valeur numérique à la virgule décimale, telle qu'affichée dans le champ de saisie. */
const texteCharge = (n: number | null | undefined): string =>
  n === null || n === undefined ? '' : nombreAffiche(n);

/** Champ « Charge vendue (j) » (D-149 (7)) : texte libre, invalide → aria-invalid et message. */
/**
 * État du champ « Charge commune (j) » (D-447 point 2) : identifiant fixe (le champ masqué hors « Charge d'équipe »
 * garde sa clé dans l'instantané de la garde, D-188, D-220), texte, validité et corps à envoyer.
 */
export function useChargeCommune(initiale: number | null | undefined) {
  const id = useId();
  const [texte, setTexte] = useState(initiale == null ? '' : nombreAffiche(initiale));
  return {
    id,
    texte,
    setTexte,
    /** saisie invalide en « Charge d'équipe » : « Enregistrer » inactif */
    invalide: (mode: string) => mode === 'EQUIPE' && !analyserChargeCommune(texte).ok,
    corps: (mode: string) => corpsChargeCommune(mode, texte, initiale),
  };
}
export type ChargeCommune = ReturnType<typeof useChargeCommune>;

/** Champ « Charge commune (j) », sous l'aide du mode, en « Charge d'équipe » seulement (D-447 point 2). */
export function ChampChargeCommune({ mode, cc }: { mode: string; cc: ChargeCommune }) {
  if (mode !== 'EQUIPE') return null;
  return (
    <Field
      id={cc.id}
      label={t('Charge commune (j)')}
      aide={AIDE_CHARGE_COMMUNE}
      inputMode="decimal"
      value={cc.texte}
      onChange={(e) => cc.setTexte(e.target.value)}
      {...(analyserChargeCommune(cc.texte).ok ? {} : { erreur: CHARGE_COMMUNE_INVALIDE })}
    />
  );
}

/** Case « Enveloppe de charge » d'une activité parente (D-518 point 2) : le mode « Charge d'équipe ». */
function CaseEnveloppe({
  coche,
  onChange,
}: {
  coche: boolean;
  onChange: (coche: boolean) => void;
}) {
  const idAide = useId();
  return (
    <div className="flex flex-col gap-1">
      <Case
        label={t('Enveloppe de charge')}
        checked={coche}
        onChange={(e) => onChange(e.target.checked)}
        aria-describedby={idAide}
      />
      <p id={idAide} className="text-petit text-texte-aide">
        {t(
          'Charge globale et équipe portées par cette activité ; la charge des sous-activités est prise dessus.',
        )}
      </p>
    </div>
  );
}

export function ChampChargeVendue({
  valeur,
  onChange,
}: {
  valeur: string;
  onChange: (texte: string) => void;
}) {
  return (
    <Field
      label={t('Charge vendue (j)')}
      aide={t('Effet sur le planning : non (sert à la marge).')}
      inputMode="decimal"
      value={valeur}
      onChange={(e) => onChange(e.target.value)}
      {...(analyserChargeVendue(valeur).ok ? {} : { erreur: t('Charge vendue invalide.') })}
    />
  );
}

/** État du champ « Charge vendue (j) » : texte, analyse, et valeur à envoyer. */
export function useChargeVendue(initiale: number | null | undefined) {
  const [texte, setTexte] = useState(texteCharge(initiale));
  const analyse = analyserChargeVendue(texte);
  return { texte, setTexte, analyse, valide: analyse.ok };
}

/** En-tête du dialogue d'activité (D-323) : libellé `text-petit text-texte-aide`, valeur `font-semibold text-texte`. */
const CLASSE_LIBELLE_ENTETE = 'text-petit text-texte-aide';
const CLASSE_VALEUR_ENTETE = 'font-semibold text-texte tabular-nums';

/** Date planifiée en lecture seule : texte AAAA/MM/JJ, « — » avant tout calcul (D-218 (3)). */
function DatePlanifiee({
  libelle,
  cle,
  date,
  onglet = false,
  entete = false,
}: {
  libelle: string;
  cle: string;
  date: string | null;
  /** Présentation dense de l'en-tête du dialogue d'activité (D-323) : libellé discret, valeur en gras, sans hauteur de champ. */
  entete?: boolean;
  /** Copie de l'onglet « Planification » : l'attribut `data-planifie` reste à l'en-tête, unique. */
  onglet?: boolean;
}) {
  const attribut = onglet ? { 'data-planifie-onglet': cle } : { 'data-planifie': cle };
  return (
    <div className="flex flex-col gap-1">
      <span className={entete ? CLASSE_LIBELLE_ENTETE : 'font-semibold text-texte-fort'}>
        {libelle}
      </span>
      <span
        {...attribut}
        className={entete ? CLASSE_VALEUR_ENTETE : 'flex h-8 items-center text-texte'}
      >
        {formaterDate(date)}
      </span>
    </div>
  );
}

/** Valeur en lecture seule : libellé et texte, pas de champ (D-220). */
function ValeurLecture({
  libelle,
  cle,
  className = '',
  entete = false,
  children,
}: {
  libelle: string;
  cle: string;
  className?: string;
  entete?: boolean;
  children: string;
}) {
  return (
    <div className="flex flex-col gap-1">
      <span className={entete ? CLASSE_LIBELLE_ENTETE : 'font-semibold text-texte-fort'}>
        {libelle}
      </span>
      <span
        data-lecture={cle}
        className={`${entete ? CLASSE_VALEUR_ENTETE : 'flex h-8 items-center text-texte'} ${className}`}
      >
        {children}
      </span>
    </div>
  );
}

/** État du mode et des champs qu'il commande ; les valeurs des champs masqués sont gardées (D-220). */
export function usePlanification(initial: {
  mode: string;
  debut: string | null;
  fin: string | null;
  duree: number | null;
}) {
  const [mode, setMode] = useState(initial.mode);
  const [debut, setDebut] = useState(initial.debut ?? '');
  const [fin, setFin] = useState(initial.fin ?? '');
  const [duree, setDuree] = useState(initial.duree === null ? '' : String(initial.duree));
  const champs = champsDuMode(mode);
  // Identifiants fixes : un champ masqué puis réaffiché garde sa clé dans l'instantané de la garde (D-188, D-220).
  const base = useId();
  const ids = { debut: `${base}-debut`, fin: `${base}-fin`, duree: `${base}-duree` };
  return { mode, setMode, debut, setDebut, fin, setFin, duree, setDuree, champs, ids };
}
export type Planification = ReturnType<typeof usePlanification>;

/** Mode de planification seul : la liste et l'aide du mode choisi. */
export function ChampMode({
  p,
  aideBornes = null,
}: {
  p: Planification;
  aideBornes?: string | null;
}) {
  const idAide = useId();
  const idBornes = useId();
  return (
    <div className="flex flex-col gap-1">
      <Select
        label={t('Mode de planification')}
        value={p.mode}
        onChange={(e) => p.setMode(e.target.value)}
        aria-describedby={aideBornes === null ? idAide : `${idAide} ${idBornes}`}
        options={MODES_PLANIFICATION.map((m) => ({ value: m.code, label: m.libelle }))}
      />
      <p id={idAide} className="text-petit text-texte-aide">
        {aideMode(p.mode)}
      </p>
      {aideBornes !== null && (
        <p id={idBornes} className="text-petit text-texte-aide">
          {aideBornes}
        </p>
      )}
    </div>
  );
}

/**
 * État des listes « Après » et « Avant » (SPEC §6 Affichage 17, D-299). Les valeurs de départ sont gardées
 * quand le mode change : revenir à Étalé les rétablit. `id` : activité modifiée, null à la création ; `parent` :
 * valeur de la liste « Activité parente » ('' : racine), qui restreint les candidats (D-301) ; en modification,
 * undefined tant qu'elle n'a pas changé (D-311).
 */
export function useBornes(
  p: Planification,
  lignes: LigneArbo[] | null,
  id: number | null,
  initial: { mode: string; apres: number | null; avant: number | null },
  parent: string | undefined = '',
) {
  const [apres, setApres] = useState(initial.apres === null ? '' : String(initial.apres));
  const [avant, setAvant] = useState(initial.avant === null ? '' : String(initial.avant));
  const parentId = parent === undefined ? undefined : parent === '' ? null : Number(parent);
  return {
    apres,
    avant,
    setApres,
    setAvant,
    lignes,
    id,
    parent: parentId,
    /** Changement du parent (création, D-301 ; modification, D-311) : une borne devenue interdite est vidée. */
    changerParent: (valeur: string) => {
      if (lignes === null) return;
      const r = bornesApresParent(lignes, valeur === '' ? null : Number(valeur), apres, avant, id);
      setApres(r.apres);
      setAvant(r.avant);
    },
    mode: p.mode,
    complet: bornesCompletes(p.mode, apres, avant),
    corps: corpsBornes(p.mode, apres, avant),
    /** Texte d'aide en quittant le mode Étalé (bornes enregistrées retirées à l'enregistrement). */
    aideRetrait:
      lignes === null
        ? null
        : texteBornesRetirees(initial.mode, p.mode, initial.apres, initial.avant, lignes),
    /** Message d'un refus 422 des bornes, sinon null. */
    refus: (err: unknown) => texteRefusBornes(err, p.mode === 'ETAL'),
  };
}
export type Bornes = ReturnType<typeof useBornes>;

/** Listes obligatoires « Après » et « Avant », sous l'aide du mode, en mode Étalé seulement. */
export function ChampsBornes({ b }: { b: Bornes }): ReactNode {
  if (!bornesVisibles(b.mode) || b.lignes === null) return null;
  const options = candidatsBornes(b.lignes, b.id, b.parent);
  return (
    <>
      <Select
        label={t('Après')}
        required
        value={b.apres}
        onChange={(e) => b.setApres(e.target.value)}
        options={options}
      />
      <Select
        label={t('Avant')}
        required
        value={b.avant}
        onChange={(e) => b.setAvant(e.target.value)}
        options={options}
      />
    </>
  );
}

/** Début et fin validés, selon le mode (SPEC §6 « Charge lisible » 1). */
export function ChampsDates({
  p,
  avertissement = null,
}: {
  p: Planification;
  /** D-421 : texte sous « Début validé », relié au champ (`aria-describedby`) ; jamais bloquant */
  avertissement?: string | null;
}) {
  return (
    <>
      {p.champs.debut && (
        <ChampDate
          id={p.ids.debut}
          label={t('Début validé')}
          value={p.debut}
          onChange={p.setDebut}
          {...(avertissement ? { aide: avertissement } : {})}
        />
      )}
      {p.champs.fin && (
        <ChampDate id={p.ids.fin} label={t('Fin validée')} value={p.fin} onChange={p.setFin} />
      )}
    </>
  );
}

/** Durée validée (j), selon le mode, avec l'aide « Effet sur le planning » du mode. */
export function ChampDuree({ p }: { p: Planification }) {
  if (!p.champs.duree) return null;
  const aide = aideDureeDuMode(p.mode);
  return (
    <Field
      id={p.ids.duree}
      label={t('Durée validée (j)')}
      type="number"
      step="1"
      value={p.duree}
      onChange={(e) => p.setDuree(e.target.value)}
      {...(aide ? { aide } : {})}
    />
  );
}

export function FormulaireActivite({
  activite,
  projetId,
  onChangement = () => undefined,
  ciblePriorite = false,
  ...commun
}: {
  activite: ActiviteDetail;
  projetId: number;
  /** D-426 : ouverture sur l'onglet « Planification », champ « Priorité » focalisé (lien de l'onglet Priorités). */
  ciblePriorite?: boolean;
  /** Appelé après une action enregistrée tout de suite (déplacement, dépendance) : l'écran appelant se recharge. */
  onChangement?: () => void;
} & Commun) {
  const [nom, setNom] = useState(activite.nom);
  const notesInitiales = activite.notes ?? '';
  const [notes, setNotes] = useState(notesInitiales);
  const parent = useParentModif(projetId, activite.id);
  // D-311 : candidats des dépendances et des bornes relus pour le parent choisi, avant l'enregistrement
  const dependances = useDependancesActivite(
    projetId,
    activite.id,
    parent.lignes,
    onChangement,
    parent.choisi,
  );
  const distants = useLiensDistants(projetId, activite.id, onChangement);
  const estParent = activite.est_parent === true;
  // D-323 : valeurs de l'en-tête relues après une assignation faite dans l'onglet « Charge » (jamais calculées côté web).
  const [vue, rafraichirVue] = useVueActivite(projetId, activite);
  const [close, setClose] = useState(activite.close);
  const idClose = useId();
  const accepterChamp = useAccepterChamp();
  const charge = useChargeActivite({
    projetId,
    activiteId: activite.id,
    nomActivite: activite.nom,
    mode: activite.mode,
    close: vue.close,
    parente: estParent,
    onChangement,
    rafraichir: rafraichirVue,
    // D-324 (xii) : « Close » cochée, sinon un « Enregistrer » rouvrirait l'activité ; pas une modification à abandonner
    onFinie: () => {
      setClose(true);
      accepterChamp(idClose, true);
    },
  });
  const p = usePlanification({
    mode: activite.mode,
    debut: activite.debut_valide,
    fin: activite.fin_valide,
    duree: activite.duree_validee,
  });
  const bornes = useBornes(
    p,
    parent.lignes,
    activite.id,
    {
      mode: activite.mode,
      apres: activite.borne_apres_id ?? null,
      avant: activite.borne_avant_id ?? null,
    },
    parent.choisi === undefined ? undefined : parent.valeur,
  );
  const [priorite, setPriorite] = useState(String(activite.priorite));
  const idPriorite = useId();
  const vendue = useChargeVendue(activite.charge_vendue);
  const cc = useChargeCommune(activite.charge_commune);
  const otpInitial = activite.otp ?? null;
  const [otp, setOtp] = useState(otpInitial ?? '');
  // D-225 : aide de la valeur héritée, sans valeur propre et champ vide.
  const aideHeritage =
    otp.trim() === '' && otpInitial === null
      ? aideOtp({
          otp: null,
          otp_effectif: activite.otp_effectif ?? null,
          otp_source: activite.otp_source ?? null,
        })
      : null;
  const montants = useVoitMontants();
  const avecVendue =
    montants && activite.vendu_des_enfants !== true && activite.charge_vendue !== undefined;
  // D-149 (7) : la charge vendue n'est envoyée que si elle a changé.
  const vendueChangee =
    avecVendue && vendue.analyse.ok && vendue.analyse.valeur !== (activite.charge_vendue ?? null);
  const marge = texteMarge(vue.marge ?? null);
  // D-222 (3) : une activité parente n'affiche ni mode, ni dates validées, ni durée ; rien n'en est envoyé.
  const champs = champsActivite(p.mode, estParent);
  const pc = { ...p, champs };
  // D-421 : début du projet lu à l'ouverture ; l'avertissement suit le mode et le début validé saisis
  const [projet] = useListe<{ date_debut: string | null }>(`/api/projets/${projetId}`);
  const avertissement = avertissementAvantProjet(
    p.mode,
    p.debut,
    projet.statut === 'ok' ? projet.donnees.date_debut : null,
  );
  return (
    <>
      <FormulaireDialogue
        libelle={t('Enregistrer')}
        inactif={
          (avecVendue && !vendue.valide) || (champs.mode && !bornes.complet) || cc.invalide(p.mode)
        }
        envoyer={() =>
          api(`/api/activites/${activite.id}`, {
            method: 'PATCH',
            body: {
              ...parent.corps,
              nom,
              // D-270 : les notes ne sont envoyées que si elles ont changé.
              ...(notes !== notesInitiales ? { notes: notesEnvoyees(notes) } : {}),
              ...(champs.mode ? { mode: p.mode, ...bornes.corps } : {}),
              // D-518 point 2 : d'une activité parente, seule la case « Enveloppe de charge » change le mode
              ...(estParent && p.mode !== activite.mode ? { mode: p.mode } : {}),
              ...cc.corps(p.mode),
              priorite: Number(priorite),
              // D-220 : un champ masqué n'est pas envoyé, sa valeur reste en base.
              ...(champs.debut ? { debut_valide: vide(p.debut) } : {}),
              ...(champs.fin ? { fin_valide: vide(p.fin) } : {}),
              ...(champs.duree ? { duree_validee: p.duree === '' ? null : Number(p.duree) } : {}),
              close,
              ...(vendueChangee && vendue.analyse.ok
                ? { charge_vendue: vendue.analyse.valeur }
                : {}),
              ...(otpSaisi(otp) !== otpInitial ? { otp: otpSaisi(otp) } : {}),
            },
          })
        }
        texteErreur={(err) => bornes.refus(err) ?? messageErreur(err, undefined, 'element')}
        {...commun}
      >
        <OngletsDialogue
          libelle={t('Sections de l’activité')}
          resume={<ResumeActivite vue={vue} />}
          {...(ciblePriorite ? { ongletInitial: 'planification', champInitial: idPriorite } : {})}
          onglets={[
            {
              valeur: 'general',
              titre: t('Général'),
              contenu: (
                <>
                  <Field
                    label={t('Nom')}
                    required
                    maxLength={NOM_MAX}
                    value={nom}
                    onChange={(e) => setNom(e.target.value)}
                  />
                  <ChampNotes valeur={notes} onChange={setNotes} />
                  <ChampParent
                    lignes={parent.lignes}
                    id={activite.id}
                    valeur={parent.valeur}
                    onChange={(v) => {
                      parent.choisir(v);
                      bornes.changerParent(v);
                    }}
                  />
                  <ChampOtp valeur={otp} onChange={setOtp} aide={aideHeritage} />
                  <Case
                    id={idClose}
                    label={t('Close')}
                    checked={close}
                    onChange={(e) => setClose(e.target.checked)}
                  />
                </>
              ),
            },
            {
              valeur: 'planification',
              titre: t('Planification'),
              contenu: (
                <>
                  {champs.mode && <ChampMode p={p} aideBornes={bornes.aideRetrait} />}
                  {estParent && (
                    <CaseEnveloppe
                      coche={p.mode === 'EQUIPE'}
                      onChange={(c) =>
                        p.setMode(
                          c ? 'EQUIPE' : activite.mode === 'EQUIPE' ? 'ASAP' : activite.mode,
                        )
                      }
                    />
                  )}
                  <ChampChargeCommune mode={p.mode} cc={cc} />
                  <div className="grid grid-cols-2 items-start gap-4 empty:hidden">
                    {champs.mode && <ChampsBornes b={bornes} />}
                  </div>
                  <div className="grid grid-cols-2 items-start gap-4">
                    <Field
                      id={idPriorite}
                      label={t('Priorité')}
                      type="number"
                      required
                      min="0"
                      max="1000"
                      step="1"
                      value={priorite}
                      onChange={(e) => setPriorite(e.target.value)}
                    />
                    <ChampDuree p={pc} />
                  </div>
                  <div className="grid grid-cols-2 items-start gap-4 empty:hidden">
                    <ChampsDates p={pc} avertissement={avertissement} />
                  </div>
                  <div className="grid grid-cols-2 items-start gap-4">
                    <DatePlanifiee
                      libelle={t('Début planifié')}
                      cle="debut"
                      date={activite.debut_planifie ?? null}
                      onglet
                    />
                    <DatePlanifiee
                      libelle={t('Fin planifiée')}
                      cle="fin"
                      date={activite.fin_planifiee ?? null}
                      onglet
                    />
                  </div>
                  <SectionsDependances ctl={dependances} />
                  <SectionJalonsDistants ctl={distants} />
                </>
              ),
            },
            {
              valeur: 'charge',
              titre: t('Charge'),
              contenu: (
                <>
                  <BandeauEnveloppe enveloppe={vue.enveloppe} reel={vue.charge_reelle ?? 0} />
                  {estParent && activite.mode !== 'EQUIPE' ? (
                    <p className="text-texte-second">
                      {t('Une activité parente ne porte pas d’assignation.')}
                    </p>
                  ) : (
                    <SectionAssignations ctl={charge} />
                  )}
                  <SectionProjetDistant ctl={distants} equipe={activite.mode === 'EQUIPE'} />
                  {avecVendue && (
                    <div className="grid grid-cols-2 items-start gap-4">
                      <ChampChargeVendue valeur={vendue.texte} onChange={vendue.setTexte} />
                      <ValeurLecture
                        libelle={t('Marge')}
                        cle="marge"
                        className={marge.negative ? 'text-flag' : ''}
                      >
                        {marge.texte}
                      </ValeurLecture>
                    </div>
                  )}
                </>
              ),
            },
          ]}
        />
      </FormulaireDialogue>
      <DialoguesDependances ctl={dependances} />
      <DialoguesCharge ctl={charge} />
      <DialogueLienDistant ctl={distants} />
    </>
  );
}

/**
 * Valeurs de l'activité relues dans l'API après une assignation (en-tête et marge du dialogue) ; départ : celles
 * reçues à l'ouverture. Seules les valeurs lues changent : les champs saisis ne sont jamais touchés (D-323).
 */
function useVueActivite(projetId: number, initiale: ActiviteDetail) {
  const [vue, setVue] = useState(initiale);
  const rafraichir = () => {
    api<ActiviteDetail[]>(`/api/projets/${projetId}/activites`)
      .then((liste) => {
        const a = liste.find((x) => x.id === initiale.id);
        if (a) setVue(a);
      })
      .catch(() => undefined);
  };
  return [vue, rafraichir] as const;
}

/** En-tête en lecture seule du dialogue d'activité (D-323) : dates planifiées, charges et état. */
function ResumeActivite({ vue }: { vue: ActiviteDetail }) {
  const libelles = useLibelles();
  return (
    <div
      role="group"
      aria-label={t('Résumé de l’activité')}
      className="grid grid-cols-3 gap-x-4 gap-y-2 rounded-ui border border-bordure bg-surface-alt px-3 py-2 sm:grid-cols-6"
    >
      <DatePlanifiee
        entete
        libelle={t('Début planifié')}
        cle="debut"
        date={vue.debut_planifie ?? null}
      />
      <DatePlanifiee
        entete
        libelle={t('Fin planifiée')}
        cle="fin"
        date={vue.fin_planifiee ?? null}
      />
      {vue.charge_assignee !== undefined && (
        <ValeurLecture entete libelle={t('Charge assignée')} cle="charge-assignee">
          {texteChargeAssignee(vue.charge_assignee)}
        </ValeurLecture>
      )}
      {vue.charge_reelle !== undefined && (
        <ValeurLecture entete libelle={t('Réel')} cle="charge-reelle">
          {texteChargeAssignee(vue.charge_reelle)}
        </ValeurLecture>
      )}
      {vue.reste_a_faire !== undefined && (
        <ValeurLecture entete libelle={resteAFaire(libelles)} cle="reste-a-faire">
          {texteChargeAssignee(vue.reste_a_faire)}
        </ValeurLecture>
      )}
      <ValeurLecture entete libelle={t('État')} cle="etat">
        {vue.close ? t('Close') : t('Ouverte')}
      </ValeurLecture>
    </div>
  );
}

export function FormulaireJalon({
  jalon,
  projetId,
  onChangement,
  ...commun
}: {
  jalon: JalonDetail;
  projetId: number;
  /** Appelé après un lien posé ou retiré, enregistré tout de suite. */
  onChangement?: () => void;
} & Commun) {
  const distants = useLiensDistants(projetId, jalon.id, onChangement);
  const [nom, setNom] = useState(jalon.nom);
  const parent = useParentModif(projetId, jalon.id);
  const [type, setType] = useState(jalon.type);
  const [date, setDate] = useState(jalon.date_validee ?? '');
  const [dateClient, setDateClient] = useState(jalon.date_client ?? '');
  const avecClient = jalon.date_client !== undefined;
  return (
    <>
      <FormulaireDialogue
        libelle={t('Enregistrer')}
        envoyer={() =>
          api(`/api/jalons/${jalon.id}`, {
            method: 'PATCH',
            body: {
              ...parent.corps,
              nom,
              type,
              date_validee: vide(date),
              // D-149 (7) : la date client n'est envoyée que si elle a changé.
              ...(avecClient && dateClient !== (jalon.date_client ?? '')
                ? { date_client: vide(dateClient) }
                : {}),
            },
          })
        }
        cible="element"
        {...commun}
      >
        <Field
          label={t('Nom')}
          required
          maxLength={NOM_MAX}
          value={nom}
          onChange={(e) => setNom(e.target.value)}
        />
        {parent.champ}
        <Select
          label={t('Type')}
          value={type}
          onChange={(e) => setType(e.target.value)}
          options={[
            { value: 'flottant', label: t('Flottant') },
            { value: 'fixe', label: t('Fixe') },
          ]}
        />
        <ChampDate label={t('Date validée')} value={date} onChange={setDate} />
        {avecClient && (
          <ChampDate label={t('Date client')} value={dateClient} onChange={setDateClient} />
        )}
        <SectionJalonsDistants ctl={distants} />
      </FormulaireDialogue>
      <DialogueLienDistant ctl={distants} />
    </>
  );
}

/** Reste à faire de l'assignation, saisi depuis l'onglet « Charge » du dialogue d'activité (D-324). */
export interface ResteAssignation {
  reel: number;
  reste: number;
  /** Motif du reste calculé (charge depuis le taux, MAN) : champ désactivé ; null : saisissable. */
  motif: string | null;
}

export function FormulaireModifAssignation({
  id,
  charge: chargeInitiale,
  taux: tauxInitial,
  regul = false,
  autoPermise = false,
  depuisTaux: depuisTauxInitial = false,
  auto: autoInitial = false,
  modeAuto: modeInitial = 'taux',
  reste: resteInfo,
  equipe = false,
  enveloppe = null,
  ...commun
}: {
  id: number;
  charge: number;
  taux: number;
  /** activité en mode REGUL : case « Charge depuis le taux » (D-276) */
  regul?: boolean;
  /** activité en mode REGUL : case « Imputation automatique » (D-419) */
  autoPermise?: boolean;
  depuisTaux?: boolean;
  /** champ `imputation_auto` de l'assignation (D-418) */
  auto?: boolean;
  /** champ `imputation_auto_mode` de l'assignation (D-423) */
  modeAuto?: ModeAuto;
  /** onglet « Charge » : réel et champ « Reste à faire (j) » liés à la charge (D-324) */
  reste?: ResteAssignation | undefined;
  /** activité « Charge d'équipe » (D-447 point 3) : charge et reste calculés, seul le taux se saisit */
  equipe?: boolean;
  /** enveloppe au-dessus de l'activité (D-518 point 4) */
  enveloppe?: Enveloppe | null | undefined;
} & Commun) {
  const [charge, setCharge] = useState(String(chargeInitiale));
  const [taux, setTaux] = useState(String(tauxInitial));
  const [depuisTaux, setDepuisTaux] = useState(depuisTauxInitial);
  const [auto, setAuto] = useState(autoInitial);
  const [mode, setMode] = useState<ModeAuto>(modeInitial);
  // D-423 point 52 : « Temps restant » décoche et masque la charge depuis le taux ; charge et reste calculés
  const etat = { depuisTaux, auto, mode };
  const initial = { depuisTaux: depuisTauxInitial, auto: autoInitial, mode: modeInitial };
  const tr = tempsRestant(etat);
  const calculee = depuisTaux || tr;
  const libelles = useLibelles();
  const [reste, setReste] = useState(resteInfo ? String(resteInfo.reste) : '');
  const [dernier, setDernier] = useState<'charge' | 'reste'>('charge');
  const motif = resteInfo
    ? tr
      ? MOTIF_RESTE_TEMPS_RESTANT
      : depuisTaux
        ? MOTIF_RESTE_TAUX
        : resteInfo.motif
    : null;
  return (
    <FormulaireDialogue
      libelle={t('Enregistrer')}
      envoyer={() =>
        api(`/api/assignations/${id}`, {
          method: 'PATCH',
          body: {
            // charge calculée : jamais envoyée (refus `charge_calculee`, D-276 point 14)
            ...(calculee || equipe
              ? { taux: Number(taux) }
              : resteInfo
                ? // D-324 : seul le dernier champ saisi (charge ou reste) est envoyé
                  corpsModifAssignation({ dernier, charge, reste, taux })
                : { charge_assignee: Number(charge), taux: Number(taux) }),
            ...(depuisTaux !== depuisTauxInitial ? { charge_depuis_taux: depuisTaux } : {}),
            // D-418 point 41, D-423 point 52 : envoyés s'ils ont changé
            ...corpsAutoModification(initial, etat),
          },
        })
      }
      texteErreur={(err) => texteRefusReste(err) ?? texteRefusAssignation(err)}
      {...commun}
    >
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
      {autoPermise && (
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
      {/* D-447 point 3 : en « Charge d'équipe », charge en lecture seule (le calcul l'écrit), motif en aide */}
      <Field
        label={t('Charge assignée (j)')}
        aide={
          equipe
            ? MOTIF_RESTE_EQUIPE
            : tr
              ? AIDE_CHARGE_RESTE
              : depuisTaux
                ? AIDE_CHARGE_TAUX
                : AIDE_CHARGE
        }
        type="number"
        required={!calculee && !equipe}
        readOnly={calculee || equipe}
        // charge laissée par le calcul (D-276) : 0 possible, rien n'impose 0,01 après décochage
        // onglet Charge (D-324) : charge = réel + reste, 0 possible ; ailleurs, inchangé
        min={depuisTauxInitial || resteInfo ? '0' : '0.01'}
        step="0.01"
        value={charge}
        onChange={(e) => {
          setCharge(e.target.value);
          if (resteInfo) {
            setDernier('charge');
            setReste(lierReste(resteInfo.reel, e.target.value));
          }
        }}
      />
      {resteInfo && (
        <div className="grid grid-cols-2 items-start gap-4">
          <ValeurLecture libelle={t('Réel')} cle="reel-assignation">
            {texteChargeAssignee(resteInfo.reel)}
          </ValeurLecture>
          <Field
            label={resteAFaire(libelles, true)}
            type="number"
            min="0"
            step="0.01"
            value={reste}
            disabled={motif !== null}
            title={motif ?? undefined}
            {...(motif ? { aide: motif } : {})}
            onChange={(e) => {
              setReste(e.target.value);
              setDernier('reste');
              setCharge(lierCharge(resteInfo.reel, e.target.value));
            }}
          />
        </div>
      )}
      <EncartEnveloppe
        enveloppe={enveloppe}
        ajout={calculee || equipe || charge === '' ? null : Number(charge) - chargeInitiale}
      />
      <ChampTaux valeur={taux} onChange={setTaux} aide={AIDE_TAUX_ASSIGNATION} />
    </FormulaireDialogue>
  );
}

export function FormulaireModifDependance({
  id,
  type: typeInitial,
  delai: delaiInitial,
  onSupprimer,
  ...commun
}: {
  id: number;
  type: string;
  delai: number;
  /** Bouton « Supprimer » du dialogue (Gantt, 3e) ; la confirmation est tenue par l'appelant. */
  onSupprimer?: () => void;
} & Commun) {
  const [type, setType] = useState(typeInitial);
  const [delai, setDelai] = useState(String(delaiInitial));
  return (
    <FormulaireDialogue
      libelle={t('Enregistrer')}
      envoyer={() =>
        api(`/api/dependances/${id}`, { method: 'PATCH', body: { type, delai: Number(delai) } })
      }
      {...commun}
    >
      <SelectTypeDependance valeur={type} onChange={setType} />
      <Field
        label={t('Délai (j)')}
        aide={t('Effet sur le planning : oui (jours ouvrés).')}
        type="number"
        step="1"
        required
        value={delai}
        onChange={(e) => setDelai(e.target.value)}
      />
      {onSupprimer && (
        <div>
          <Button variante="danger" onClick={onSupprimer}>
            {t('Supprimer')}
          </Button>
        </div>
      )}
    </FormulaireDialogue>
  );
}

/**
 * Aide de l'OTP à la création d'une activité (D-225, SPEC §12.2 point 7) : valeur effective du parent choisi
 * (activité parente, sinon le projet). `parent` = '' pour la racine.
 */
export function useAideOtpCreation(
  projetId: number,
  lignes: LigneArbo[] | null,
  parent: string,
): string | null {
  const [projet] = useListe<OtpLecture & { id: number; code: string }>(`/api/projets/${projetId}`);
  const [activites] = useListe<(OtpLecture & { id: number; nom: string })[]>(
    `/api/projets/${projetId}/activites`,
  );
  if (parent === '') {
    return projet.statut === 'ok'
      ? aideOtp(heriteDe(projet.donnees, 'projet', projet.donnees.code))
      : null;
  }
  const a =
    activites.statut === 'ok' ? activites.donnees.find((x) => String(x.id) === parent) : null;
  const wbs = lignes?.find((l) => String(l.id) === parent)?.wbs;
  return a && wbs ? aideOtp(heriteDe(a, 'activite', `${wbs} ${a.nom}`)) : null;
}

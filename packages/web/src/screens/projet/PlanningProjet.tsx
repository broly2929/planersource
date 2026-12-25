import { NOM_MAX } from '../../champsActivite';
import { t } from '../../langue';
import {
  ArrowDown,
  CalendarDays,
  ArrowUp,
  CornerDownRight,
  FolderInput,
  Pencil,
  Plus,
  Trash2,
  UserMinus,
  UserPlus,
} from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { api, ApiError } from '../../api';
import { deplaceEntreTemps, TEXTE_DEPLACE } from '../../elementDeplace';
import { useAnnuaire, useNomsUtilisateurs } from '../../annuaire';
import { BoutonIcone } from '../../components/BoutonIcone';
import { Button } from '../../components/Button';
import { Confirmation } from '../../components/Confirmation';
import { chargeDepuisTauxPermise, imputationAutoPermise } from '../../chargeTaux';
import { Dialog } from '../../components/Dialog';
import { Chargement, Vide } from '../../components/Etat';
import { Field } from '../../components/Field';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import { Table } from '../../components/Table';
import { Link, navigate } from '../../router';
import { libelleType, SelectTypeDependance } from '../../typesDependance';
import {
  FormulaireDialogue,
  messageErreur,
  texteRefusCode,
  useListe,
  type Affectation,
} from './commun';
import { messagePosition, wbsDe } from './deplacement';
import { ChampParent, useArbo } from './ChampParent';
import { parentChange } from '../../saisieActivites';
import { EncartEnveloppe, enveloppeAuDessus, useEnveloppe } from './Enveloppe';
import { DialogueModifAssignation } from './DialogueModifAssignation';
import { candidatsAssignation } from '../../bornesAffectation';
import { FormulaireAssignation } from './ChargeActivite';
import { FormulaireDeplacement, type ProjetArrivee } from './FormulaireDeplacement';
import { inverseLigne } from '../../gantt/annulation';
import type { PileAnnulation } from './annulation';
import { useMenuControleur, useVoitMontants } from '../../droits';
import {
  ChampChargeVendue,
  ChampDuree,
  ChampChargeCommune,
  ChampMode,
  useChargeCommune,
  ChampsBornes,
  ChampsDates,
  FormulaireActivite,
  FormulaireJalon,
  FormulaireModifDependance,
  type ActiviteDetail,
  type JalonDetail,
  useAideOtpCreation,
  useBornes,
  useChargeVendue,
  usePlanification,
} from './FormulairesEdition';
import { ChampOtp } from '../../components/ChampOtp';
import { ChampNotes } from '../../components/ChampNotes';
import { otpSaisi } from '../../couts';

interface Ligne {
  id: number;
  type: 'activite' | 'jalon';
  parent_id: number | null;
  rang: number;
  wbs: string;
  nom: string;
  /** Activité sans assignation (D-316) ; jamais pour un jalon. */
  sans_ressource?: boolean;
}
interface Assignation {
  id: number;
  activite_id: number;
  ressource_id: number;
  taux: number;
  charge_assignee: number;
  charge_depuis_taux?: boolean;
  imputation_auto?: boolean;
  imputation_auto_mode?: 'taux' | 'reste';
}
interface Dependance {
  id: number;
  predecesseur_id: number;
  successeur_id: number;
  type: string;
  delai: number;
}

type Dialogue =
  | { kind: 'activite' }
  | { kind: 'jalon' }
  | { kind: 'sous'; ligne: Ligne }
  | { kind: 'deplacer'; ligne: Ligne }
  | { kind: 'assigner'; ligne: Ligne }
  | { kind: 'dependance' }
  | { kind: 'activite-edition'; activite: ActiviteDetail }
  | { kind: 'jalon-edition'; jalon: JalonDetail }
  | { kind: 'assignation-edition'; assignation: Assignation; ligne: Ligne }
  | { kind: 'dependance-edition'; dependance: Dependance };

interface Suppression {
  nom: string;
  chemin: string;
}

export function FormulaireNom({
  libelle,
  projetId,
  chemin,
  corps,
  onSucces,
  onAnnuler,
  avecChargeVendue = false,
}: {
  libelle: string;
  projetId: number;
  chemin: string;
  corps: Record<string, unknown>;
  onSucces: () => void;
  onAnnuler: () => void;
  /** Champs propres à la création d'une activité : « Charge vendue (j) » (D-149 (7)), mode, dates, OTP et « Notes » (D-270). */
  avecChargeVendue?: boolean;
}) {
  const [nom, setNom] = useState('');
  const voitFinances = useVoitMontants();
  const vendue = useChargeVendue(null);
  const p = usePlanification({ mode: 'ASAP', debut: null, fin: null, duree: null });
  const cc = useChargeCommune(undefined);
  // D-222 (1) : parent préchoisi par `corps` (sous-activité, menu) ; changé, il remplace le rang (dernier de sa fratrie).
  const { lignes } = useArbo(projetId);
  const parentInitial = typeof corps.parent_id === 'number' ? corps.parent_id : null;
  const [parent, setParent] = useState(parentInitial === null ? '' : String(parentInitial));
  const [otp, setOtp] = useState('');
  const [notes, setNotes] = useState('');
  const bornes = useBornes(p, lignes, null, { mode: 'ASAP', apres: null, avant: null }, parent);
  const aideHeritage = useAideOtpCreation(projetId, lignes, parent);
  const enveloppe = useEnveloppe(projetId);
  const parentChoisi = parentChange(parentInitial, parent)
    ? { parent_id: parent === '' ? null : Number(parent), rang: undefined }
    : {};
  return (
    <FormulaireDialogue
      libelle={libelle}
      envoyer={() =>
        api(chemin, {
          method: 'POST',
          body: {
            nom,
            ...corps,
            ...parentChoisi,
            // D-220 : mode et champs visibles seulement ; durée par défaut : celle de l'API.
            ...(avecChargeVendue
              ? {
                  mode: p.mode,
                  ...bornes.corps,
                  ...cc.corps(p.mode),
                  ...(p.champs.debut && p.debut !== '' ? { debut_valide: p.debut } : {}),
                  ...(p.champs.fin && p.fin !== '' ? { fin_valide: p.fin } : {}),
                  ...(p.champs.duree && p.duree !== '' ? { duree_validee: Number(p.duree) } : {}),
                }
              : {}),
            ...(avecChargeVendue &&
            voitFinances &&
            vendue.analyse.ok &&
            vendue.analyse.valeur !== null
              ? { charge_vendue: vendue.analyse.valeur }
              : {}),
            ...(avecChargeVendue && otpSaisi(otp) ? { otp: otpSaisi(otp) } : {}),
            ...(avecChargeVendue && notes !== '' ? { notes } : {}),
          },
        })
      }
      inactif={
        (avecChargeVendue && voitFinances && !vendue.valide) ||
        (avecChargeVendue && (!bornes.complet || cc.invalide(p.mode)))
      }
      cible="element"
      texteErreur={(err) => bornes.refus(err) ?? messageErreur(err, undefined, 'element')}
      onSucces={onSucces}
      onAnnuler={onAnnuler}
    >
      <Field
        label={t('Nom')}
        required
        maxLength={NOM_MAX}
        value={nom}
        onChange={(e) => setNom(e.target.value)}
      />
      {avecChargeVendue && <ChampNotes valeur={notes} onChange={setNotes} />}
      <ChampParent
        lignes={lignes}
        id={null}
        valeur={parent}
        onChange={(v) => {
          setParent(v);
          // D-301 : listes « Après » et « Avant » recalculées ; borne devenue interdite vidée.
          bornes.changerParent(v);
        }}
      />
      {avecChargeVendue && (
        <>
          <EncartEnveloppe enveloppe={enveloppe.sous(parent === '' ? null : Number(parent))} />
          <ChampMode p={p} />
          <ChampChargeCommune mode={p.mode} cc={cc} />
          <ChampsBornes b={bornes} />
          <ChampsDates p={p} />
          <ChampDuree p={p} />
          {voitFinances && <ChampChargeVendue valeur={vendue.texte} onChange={vendue.setTexte} />}
          <ChampOtp valeur={otp} onChange={setOtp} aide={otp.trim() === '' ? aideHeritage : null} />
        </>
      )}
    </FormulaireDialogue>
  );
}

function FormulaireDependance({
  projetId,
  elements,
  onSucces,
  onAnnuler,
}: {
  projetId: number;
  elements: Ligne[];
  onSucces: () => void;
  onAnnuler: () => void;
}) {
  const [pred, setPred] = useState('');
  const [succ, setSucc] = useState('');
  const [type, setType] = useState('FD');
  const [delai, setDelai] = useState('0');
  const options = [
    { value: '', label: t('Choisir un élément') },
    ...elements.map((e) => ({ value: String(e.id), label: e.nom })),
  ];
  return (
    <FormulaireDialogue
      libelle={t('Créer')}
      envoyer={() =>
        api(`/api/projets/${projetId}/dependances`, {
          method: 'POST',
          body: {
            predecesseur_id: Number(pred),
            successeur_id: Number(succ),
            type,
            delai: Number(delai),
          },
        })
      }
      onSucces={onSucces}
      onAnnuler={onAnnuler}
    >
      <Select
        label={t('Prédécesseur')}
        required
        value={pred}
        onChange={(e) => setPred(e.target.value)}
        options={options}
      />
      <Select
        label={t('Successeur')}
        required
        value={succ}
        onChange={(e) => setSucc(e.target.value)}
        options={options}
      />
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
    </FormulaireDialogue>
  );
}

/** Onglet « Planning » : éléments en ordre WBS, assignations et dépendances. */
export function PlanningProjet({
  projetId,
  peutEcrire,
  pile,
}: {
  projetId: number;
  peutEcrire: boolean;
  /** Pile d'annulation du Gantt : « Déplacer » y empile son inverse (D-127 (3)). */
  pile: PileAnnulation;
}) {
  const titreDependances = useId();
  const nomRessource = useNomsUtilisateurs();
  const annuaire = useAnnuaire();
  const base = `/api/projets/${projetId}`;
  const [planning, chargerPlanning, modifierPlanning] = useListe<Ligne[]>(`${base}/planning`);
  const [assignations, chargerAssignations] = useListe<Assignation[]>(`${base}/assignations`);
  const [dependances, chargerDependances] = useListe<Dependance[]>(`${base}/dependances`);
  const [affectations, chargerAffectations] = useListe<Affectation[]>(`${base}/affectations`);
  const [activites, chargerActivites] = useListe<ActiviteDetail[]>(`${base}/activites`);
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [suppression, setSuppression] = useState<Suppression | null>(null);
  const [erreurAction, setErreurAction] = useState<string | null>(null);
  // D-494 : résultat de l'assignation d'une équipe, effacé au geste suivant
  const [succesEquipe, setSuccesEquipe] = useState<string | null>(null);
  // D-503 : élément passé dans un autre projet ; annoncé dans le projet quitté seulement, jusqu'au geste suivant
  const [parti, setParti] = useState<{ depuis: number; nom: string; vers: ProjetArrivee } | null>(
    null,
  );
  // Focus à la fermeture du dialogue « Déplacer » : le lien si l'élément est parti, sinon son bouton.
  const lienParti = useRef<HTMLSpanElement>(null);
  const vientDePartir = useRef(false);
  // Après Monter ou Descendre (D-123 (2)) : ligne repérée 2 s, annonce, bouton à refocaliser.
  const [deplacee, setDeplacee] = useState<number | null>(null);
  const [annonce, setAnnonce] = useState('');
  const [focusBouton, setFocusBouton] = useState<string | null>(null);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => void (minuterie.current && clearTimeout(minuterie.current)), []);
  useEffect(() => {
    if (focusBouton === null) return;
    document.querySelector<HTMLElement>(`[data-bouton="${focusBouton}"]`)?.focus();
    setFocusBouton(null);
  }, [focusBouton, planning]);

  const controleur = useMenuControleur();
  const lignes = planning.statut === 'ok' ? planning.donnees : [];
  const nomElement = (id: number) => lignes.find((l) => l.id === id)?.nom ?? '…';
  // Activités MAN sans enfant : accès au planning manuel, pour tout lecteur sauf le contrôleur, à qui la page est fermée.
  const estManuelFeuille = (l: Ligne) =>
    !controleur &&
    l.type === 'activite' &&
    !lignes.some((e) => e.parent_id === l.id) &&
    activites.statut === 'ok' &&
    activites.donnees.some((a) => a.id === l.id && a.mode === 'MAN');
  // Activité en mode REGUL : case « Charge depuis le taux » des dialogues d'assignation (D-276).
  const estRegul = (l: Ligne) =>
    activites.statut === 'ok' &&
    activites.donnees.some((a) => a.id === l.id && chargeDepuisTauxPermise(a.mode));
  // Activité « Charge d'équipe » : charge et reste calculés, pas de champ de charge (D-447 point 3).
  const estEquipe = (l: Ligne) =>
    activites.statut === 'ok' &&
    activites.donnees.some((a) => a.id === l.id && a.mode === 'EQUIPE');
  /** Enveloppe où est prise la charge de l'activité (D-518 point 4). */
  const enveloppeDe = (l: Ligne) =>
    activites.statut === 'ok' ? enveloppeAuDessus(activites.donnees, l.id) : null;
  // Activité en mode REGUL : case « Imputation automatique » (D-419).
  const estAutoPermise = (l: Ligne) =>
    activites.statut === 'ok' &&
    activites.donnees.some((a) => a.id === l.id && imputationAutoPermise(a.mode));
  const listeAssignations = assignations.statut === 'ok' ? assignations.donnees : [];

  const fermer = () => setDialogue(null);
  const rechargerTout = () => {
    chargerPlanning();
    chargerActivites();
    chargerAssignations();
    chargerAffectations();
    chargerDependances();
  };
  const apres = () => {
    setSuccesEquipe(null);
    setParti(null);
    fermer();
    rechargerTout();
  };

  const supprimerAvecConfirmation = (nom: string, chemin: string) =>
    setSuppression({ nom, chemin });

  // Valeurs d'édition lues au moment du clic (GET activités / jalons), jamais d'une copie périmée.
  const modifier = async (ligne: Ligne) => {
    setErreurAction(null);
    try {
      if (ligne.type === 'activite') {
        const liste = await api<ActiviteDetail[]>(`${base}/activites`);
        const activite = liste.find((a) => a.id === ligne.id);
        if (activite) setDialogue({ kind: 'activite-edition', activite });
      } else {
        const liste = await api<JalonDetail[]>(`${base}/jalons`);
        const jalon = liste.find((j) => j.id === ligne.id);
        if (jalon) setDialogue({ kind: 'jalon-edition', jalon });
      }
    } catch {
      setErreurAction(t('Impossible de charger l’élément à modifier.'));
    }
  };

  // Rang ± 1 parmi les frères (D-040) ; `rang` est la position finale (D-041).
  const deplacer = async (ligne: Ligne, sens: -1 | 1) => {
    setErreurAction(null);
    const freres = lignes.filter((l) => l.parent_id === ligne.parent_id);
    const position = freres.findIndex((l) => l.id === ligne.id) + 1;
    try {
      await api(`/api/elements/${ligne.id}/deplacer`, {
        method: 'POST',
        body: { rang: position + sens },
      });
      const maj = await api<Ligne[]>(`${base}/planning`);
      modifierPlanning(() => maj);
      const nouveaux = maj.filter((l) => l.parent_id === ligne.parent_id);
      const rang = nouveaux.findIndex((l) => l.id === ligne.id);
      const bloque = sens === -1 ? rang === 0 : rang === nouveaux.length - 1;
      setFocusBouton(`${bloque === (sens === -1) ? 'descendre' : 'monter'}-${ligne.id}`);
      setDeplacee(ligne.id);
      setAnnonce(messagePosition(ligne.nom, wbsDe(maj, ligne.id) ?? ''));
      if (minuterie.current) clearTimeout(minuterie.current);
      minuterie.current = setTimeout(() => setDeplacee(null), 2000);
    } catch (err) {
      setErreurAction(
        (deplaceEntreTemps(err) && TEXTE_DEPLACE) ||
          (err instanceof ApiError && err.status === 422 && texteRefusCode(err, 'element')) ||
          t('Déplacement impossible pour le moment. Réessayez.'),
      );
    }
  };

  const candidats = (ligne: Ligne) => {
    const deja = listeAssignations
      .filter((a) => a.activite_id === ligne.id)
      .map((a) => a.ressource_id);
    // un utilisateur supprimé n'est plus proposé (D-326) ; bornes de l'affectation portées (D-449)
    return candidatsAssignation(
      affectations.statut === 'ok' ? affectations.donnees : [],
      deja,
      annuaire,
      nomRessource,
    );
  };

  const colonnes = [
    { titre: t('Numéro WBS'), cellule: (l: Ligne) => l.wbs },
    {
      titre: t('Nom'),
      cellule: (l: Ligne) =>
        peutEcrire ? (
          <button
            type="button"
            className="cursor-pointer text-left text-accent underline focus-visible:rounded-ui"
            onClick={() => void modifier(l)}
          >
            {l.nom}
          </button>
        ) : (
          l.nom
        ),
    },
    {
      titre: t('Type'),
      cellule: (l: Ligne) => (l.type === 'activite' ? t('Activité') : t('Jalon')),
    },
    {
      titre: t('Ressources'),
      cellule: (l: Ligne) => (
        <div className="flex flex-col gap-1">
          <ul className="flex flex-col gap-1 empty:hidden">
            {listeAssignations
              .filter((a) => a.activite_id === l.id)
              .map((a) => (
                <li key={a.id} className="flex items-center gap-2">
                  <span className="whitespace-nowrap">{nomRessource(a.ressource_id)}</span>
                  {peutEcrire && (
                    <span className="flex gap-1">
                      <BoutonIcone
                        libelle={t(
                          "Modifier l'assignation de {0} à {1}",
                          nomRessource(a.ressource_id),
                          l.nom,
                        )}
                        icone={Pencil}
                        onClick={() =>
                          setDialogue({ kind: 'assignation-edition', assignation: a, ligne: l })
                        }
                      />
                      <BoutonIcone
                        libelle={t('Retirer {0} de {1}', nomRessource(a.ressource_id), l.nom)}
                        icone={UserMinus}
                        onClick={() =>
                          supprimerAvecConfirmation(
                            t('l’assignation de {0} à {1}', nomRessource(a.ressource_id), l.nom),
                            `/api/assignations/${a.id}`,
                          )
                        }
                      />
                    </span>
                  )}
                </li>
              ))}
          </ul>
          {/* D-518 point 5 : une activité parente porte des assignations en « Charge d'équipe » */}
          {peutEcrire &&
            l.type === 'activite' &&
            (estEquipe(l) || !lignes.some((e) => e.parent_id === l.id)) && (
              <div>
                <BoutonIcone
                  libelle={t('Assigner une ressource à {0}', l.nom)}
                  icone={UserPlus}
                  onClick={() => setDialogue({ kind: 'assigner', ligne: l })}
                />
              </div>
            )}
        </div>
      ),
    },
    ...(peutEcrire || lignes.some(estManuelFeuille)
      ? [
          {
            titre: t('Actions'),
            cellule: (l: Ligne) => {
              const freres = lignes.filter((e) => e.parent_id === l.parent_id);
              const position = freres.findIndex((e) => e.id === l.id);
              return (
                <div className="flex gap-1">
                  {peutEcrire && (
                    <BoutonIcone
                      libelle={t('Modifier {0}', l.nom)}
                      icone={Pencil}
                      onClick={() => void modifier(l)}
                    />
                  )}
                  {estManuelFeuille(l) && (
                    <BoutonIcone
                      libelle={t('Planning manuel')}
                      icone={CalendarDays}
                      onClick={() => navigate(`/projets/${projetId}/planning-manuel/${l.id}`)}
                    />
                  )}
                  {peutEcrire && (
                    <>
                      <BoutonIcone
                        libelle={t('Monter {0}', l.nom)}
                        icone={ArrowUp}
                        data-bouton={`monter-${l.id}`}
                        disabled={position === 0}
                        onClick={() => void deplacer(l, -1)}
                      />
                      <BoutonIcone
                        libelle={t('Descendre {0}', l.nom)}
                        icone={ArrowDown}
                        data-bouton={`descendre-${l.id}`}
                        disabled={position === freres.length - 1}
                        onClick={() => void deplacer(l, 1)}
                      />
                      <BoutonIcone
                        libelle={t('Déplacer {0}', l.nom)}
                        icone={FolderInput}
                        data-bouton={`deplacer-${l.id}`}
                        onClick={() => {
                          vientDePartir.current = false;
                          setDialogue({ kind: 'deplacer', ligne: l });
                        }}
                      />
                      {l.type === 'activite' && (
                        <BoutonIcone
                          libelle={t('Ajouter une sous-activité à {0}', l.nom)}
                          icone={CornerDownRight}
                          onClick={() => setDialogue({ kind: 'sous', ligne: l })}
                        />
                      )}
                      <BoutonIcone
                        libelle={t('Supprimer {0}', l.nom)}
                        icone={Trash2}
                        onClick={() =>
                          supprimerAvecConfirmation(
                            l.nom,
                            `/api/${l.type === 'activite' ? 'activites' : 'jalons'}/${l.id}`,
                          )
                        }
                      />
                    </>
                  )}
                </div>
              );
            },
          },
        ]
      : []),
  ];

  const enCours = planning.statut === 'chargement';
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        {peutEcrire && (
          <div className="flex gap-2">
            <Button onClick={() => setDialogue({ kind: 'activite' })}>
              <Plus aria-hidden className="size-4" />
              {t('Nouvelle activité')}
            </Button>
            <Button variante="secondaire" onClick={() => setDialogue({ kind: 'jalon' })}>
              <Plus aria-hidden className="size-4" />
              {t('Nouveau jalon')}
            </Button>
          </div>
        )}
        {enCours && <Chargement libelle={t('Chargement du planning…')} />}
        {planning.statut === 'erreur' && (
          <Notification type="erreur">{t('Impossible de charger le planning.')}</Notification>
        )}
        {succesEquipe && <Notification type="succes">{succesEquipe}</Notification>}
        {parti?.depuis === projetId && (
          <Notification type="succes">
            {t('{0} est maintenant dans {1}.', parti.nom, parti.vers.libelle)}{' '}
            <span ref={lienParti}>
              <Link to={`/projets/${parti.vers.id}`} className="underline">
                {t('Ouvrir ce projet')}
              </Link>
            </span>
          </Notification>
        )}
        {erreurAction && <Notification type="erreur">{erreurAction}</Notification>}
        {assignations.statut === 'erreur' && (
          <Notification type="erreur">{t('Impossible de charger les assignations.')}</Notification>
        )}
        {planning.statut === 'ok' && lignes.length === 0 && (
          <Vide>{t('Ce projet ne contient encore aucun élément.')}</Vide>
        )}
        {lignes.length > 0 && (
          <Table
            legende={t('Planning du projet')}
            colonnes={colonnes}
            lignes={lignes}
            cle={(l) => l.id}
            attributsLigne={(l) => ({ 'data-deplacee': l.id === deplacee ? '' : undefined })}
            sansRessource={(l) => l.type === 'activite' && l.sans_ressource === true}
          />
        )}
        <p role="status" className="sr-only">
          {annonce}
        </p>
      </div>

      <section aria-labelledby={titreDependances} className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-4">
          <h2 id={titreDependances} className="text-titre font-semibold">
            {t('Dépendances')}
          </h2>
          {peutEcrire && (
            <Button variante="secondaire" onClick={() => setDialogue({ kind: 'dependance' })}>
              <Plus aria-hidden className="size-4" />
              {t('Nouvelle dépendance')}
            </Button>
          )}
        </div>
        {dependances.statut === 'chargement' && (
          <Chargement libelle={t('Chargement des dépendances…')} />
        )}
        {dependances.statut === 'erreur' && (
          <Notification type="erreur">{t('Impossible de charger les dépendances.')}</Notification>
        )}
        {dependances.statut === 'ok' && dependances.donnees.length === 0 && (
          <Vide>{t('Aucune dépendance définie.')}</Vide>
        )}
        {dependances.statut === 'ok' && dependances.donnees.length > 0 && (
          <Table
            legende={t('Dépendances du projet')}
            colonnes={[
              { titre: t('Prédécesseur'), cellule: (d) => nomElement(d.predecesseur_id) },
              { titre: t('Successeur'), cellule: (d) => nomElement(d.successeur_id) },
              { titre: t('Type'), cellule: (d) => libelleType(d.type) },
              { titre: t('Délai'), cellule: (d) => d.delai },
              ...(peutEcrire
                ? [
                    {
                      titre: t('Actions'),
                      cellule: (d: Dependance) => {
                        const nom = t(
                          'la dépendance {0} → {1}',
                          nomElement(d.predecesseur_id),
                          nomElement(d.successeur_id),
                        );
                        return (
                          <div className="flex gap-1">
                            <BoutonIcone
                              libelle={t('Modifier {0}', nom)}
                              icone={Pencil}
                              onClick={() =>
                                setDialogue({ kind: 'dependance-edition', dependance: d })
                              }
                            />
                            <BoutonIcone
                              libelle={t('Supprimer {0}', nom)}
                              icone={Trash2}
                              onClick={() =>
                                supprimerAvecConfirmation(nom, `/api/dependances/${d.id}`)
                              }
                            />
                          </div>
                        );
                      },
                    },
                  ]
                : []),
            ]}
            lignes={dependances.donnees}
            cle={(d) => d.id}
          />
        )}
      </section>

      <Dialog
        ouvert={dialogue?.kind === 'activite'}
        onOuvertChange={(o) => !o && fermer()}
        titre={t('Nouvelle activité')}
        description={t('Saisissez le nom de l’activité.')}
      >
        <FormulaireNom
          libelle={t('Créer')}
          projetId={projetId}
          chemin={`${base}/activites`}
          corps={{}}
          avecChargeVendue
          onSucces={apres}
          onAnnuler={fermer}
        />
      </Dialog>
      <Dialog
        ouvert={dialogue?.kind === 'jalon'}
        onOuvertChange={(o) => !o && fermer()}
        titre={t('Nouveau jalon')}
        description={t('Saisissez le nom du jalon.')}
      >
        <FormulaireNom
          libelle={t('Créer')}
          projetId={projetId}
          chemin={`${base}/jalons`}
          corps={{}}
          onSucces={apres}
          onAnnuler={fermer}
        />
      </Dialog>
      {dialogue?.kind === 'deplacer' && (
        <Dialog
          sansGarde
          ouvert
          focusRetour={() =>
            vientDePartir.current
              ? (lienParti.current?.querySelector('a') ?? null)
              : document.querySelector<HTMLElement>(`[data-bouton="deplacer-${dialogue.ligne.id}"]`)
          }
          onOuvertChange={(o) => !o && fermer()}
          titre={t('Déplacer {0}', dialogue.ligne.nom)}
          description={t('Choisissez le projet et l’activité parente de {0}.', dialogue.ligne.nom)}
        >
          <FormulaireDeplacement
            projetId={projetId}
            ligne={dialogue.ligne}
            lignes={lignes}
            onSucces={(arrivee) => {
              if (arrivee) {
                // un geste antérieur peut porter sur un élément parti : la pile est vidée
                pile.vider();
                vientDePartir.current = true;
                apres();
                setParti({ depuis: projetId, nom: dialogue.ligne.nom, vers: arrivee });
                return;
              }
              pile.empiler(inverseLigne(dialogue.ligne));
              setParti(null);
              fermer();
              chargerPlanning();
            }}
            onAnnuler={fermer}
          />
        </Dialog>
      )}
      {dialogue?.kind === 'sous' && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && fermer()}
          titre={t('Nouvelle sous-activité')}
          description={t('Saisissez le nom de la sous-activité de {0}.', dialogue.ligne.nom)}
        >
          <FormulaireNom
            libelle={t('Créer')}
            projetId={projetId}
            chemin={`${base}/activites`}
            corps={{ parent_id: dialogue.ligne.id }}
            avecChargeVendue
            onSucces={apres}
            onAnnuler={fermer}
          />
        </Dialog>
      )}
      {dialogue?.kind === 'assigner' && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && fermer()}
          titre={t('Assigner une ressource')}
          description={t('Assignez une ressource affectée au projet à {0}.', dialogue.ligne.nom)}
        >
          <FormulaireAssignation
            activiteId={dialogue.ligne.id}
            regul={estRegul(dialogue.ligne)}
            autoPermise={estAutoPermise(dialogue.ligne)}
            equipe={estEquipe(dialogue.ligne)}
            enveloppe={enveloppeDe(dialogue.ligne)}
            candidats={candidats(dialogue.ligne)}
            onSucces={(message) => {
              apres();
              setSuccesEquipe(message);
            }}
            onAnnuler={fermer}
          />
        </Dialog>
      )}
      {dialogue?.kind === 'dependance' && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && fermer()}
          titre={t('Nouvelle dépendance')}
          description={t('Choisissez le prédécesseur, le successeur, le type et le délai.')}
        >
          <FormulaireDependance
            projetId={projetId}
            elements={lignes}
            onSucces={apres}
            onAnnuler={fermer}
          />
        </Dialog>
      )}
      {dialogue?.kind === 'activite-edition' && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && fermer()}
          titre={t('Modifier l’activité')}
          ample
          description={t('Modifiez {0}.', dialogue.activite.nom)}
        >
          <FormulaireActivite
            activite={dialogue.activite}
            projetId={projetId}
            onChangement={rechargerTout}
            onSucces={apres}
            onAnnuler={fermer}
          />
        </Dialog>
      )}
      {dialogue?.kind === 'jalon-edition' && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && fermer()}
          titre={t('Modifier le jalon')}
          description={t('Modifiez {0}.', dialogue.jalon.nom)}
        >
          <FormulaireJalon
            jalon={dialogue.jalon}
            projetId={projetId}
            onChangement={rechargerTout}
            onSucces={apres}
            onAnnuler={fermer}
          />
        </Dialog>
      )}
      {dialogue?.kind === 'assignation-edition' && (
        <DialogueModifAssignation
          id={dialogue.assignation.id}
          charge={dialogue.assignation.charge_assignee}
          taux={dialogue.assignation.taux}
          regul={estRegul(dialogue.ligne)}
          autoPermise={estAutoPermise(dialogue.ligne)}
          equipe={estEquipe(dialogue.ligne)}
          depuisTaux={dialogue.assignation.charge_depuis_taux ?? false}
          auto={dialogue.assignation.imputation_auto ?? false}
          modeAuto={dialogue.assignation.imputation_auto_mode ?? 'taux'}
          nomRessource={nomRessource(dialogue.assignation.ressource_id)}
          nomActivite={dialogue.ligne.nom}
          enveloppe={enveloppeDe(dialogue.ligne)}
          onSucces={apres}
          onFermer={fermer}
        />
      )}
      {dialogue?.kind === 'dependance-edition' && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && fermer()}
          titre={t('Modifier la dépendance')}
          description={t('Modifiez le type et le délai.')}
        >
          <FormulaireModifDependance
            id={dialogue.dependance.id}
            type={dialogue.dependance.type}
            delai={dialogue.dependance.delai}
            onSucces={apres}
            onAnnuler={fermer}
          />
        </Dialog>
      )}
      {suppression && (
        <Confirmation
          nom={suppression.nom}
          action={() => api(suppression.chemin, { method: 'DELETE' })}
          onSucces={() => {
            setSuppression(null);
            apres();
          }}
          onAnnuler={() => setSuppression(null)}
        />
      )}
    </div>
  );
}

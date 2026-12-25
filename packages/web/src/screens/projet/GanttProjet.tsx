import { nomUtilisateur, t } from '../../langue';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as EvenementSouris,
  type ReactNode,
} from 'react';
import { chargeDepuisTauxPermise, imputationAutoPermise } from '../../chargeTaux';
import * as ContextMenu from '@radix-ui/react-context-menu';
import { ChevronDown, ChevronRight, Copy, GripVertical, Pencil, Undo2 } from 'lucide-react';
import { useAuth } from '../../auth';
import { menuControleur, montantsProjet } from '../../droits';
import { api } from '../../api';
import { DialogueCalcul, type ReponseCalcul } from '../../calcul/DialogueCalcul';
import { supprimerPreferenceRecalculAuto } from '../../calcul/auto';
import { peutCalculer as roleCalcule } from '../../calcul/dernier';
import { lignesAvertissements } from '../../calcul/logique';
import { MentionDernierCalcul, useDernierCalcul } from '../../calcul/MentionDernierCalcul';
import { BoutonIcone } from '../../components/BoutonIcone';
import { Badge } from '../../components/Badge';
import { nomsAssignations } from '../../calcul/noms';
import { Button } from '../../components/Button';
import { Dialog } from '../../components/Dialog';
import { Chargement, Vide } from '../../components/Etat';
import { Notification } from '../../components/Notification';
import { Table, type Colonne } from '../../components/Table';
import { BoutonsZoom } from '../../gantt/BoutonsZoom';
import { barresParcourables, barreSuivante, nomAccessible } from '../../gantt/clavier';
import { nomsDuProjet } from '../../gantt/bornes';
import { texteSurcharge } from '../../gantt/surcharge';
import { useJoursRouges } from '../../gantt/useJoursRouges';
import { CaseInitiales } from '../../gantt/CaseInitiales';
import type { Destination } from '../../gantt/arborescence';
import { corpsCreation, entreesMenu, libelleEntree, type EntreeMenu } from '../../gantt/menu';
import {
  depiler,
  inverseBarre,
  inverseLienCree,
  inverseLienSupprime,
  inverseLigne,
  renumeroterLien,
  requeteInverse,
} from '../../gantt/annulation';
import { verrou } from '../../gantt/verrou';
import { useGlisserLigne } from '../../gantt/useGlisserLigne';
import { CelluleNotes } from '../../gantt/CelluleNotes';
import { Drapeaux } from '../../gantt/Drapeaux';
import {
  CLASSE_CELLULE_DRAPEAUX,
  CLASSE_ENTETE_DRAPEAUX,
  CLASSE_NOM_MAX,
  CLASSE_NOM_MAX_CLIENT,
} from '../../gantt/largeurs';
import { dateLocale, lireInitiales, lireZoom, numeroJour } from '../../gantt/echelle';
import {
  corpsPatchGeste,
  datesApresGeste,
  type CalendrierGeste,
  type Geste,
} from '../../gantt/gestes';
import {
  GanttSvg,
  cleLigne,
  datesLigne,
  ligneDeGroupe,
  type DependanceGantt,
  type AssignationGantt,
  type ElementGantt,
  type LigneGantt,
  type SousProjetGantt,
} from '../../gantt/GanttSvg';
import {
  VIDE,
  formaterAvancement,
  formaterDate,
  formaterNombre,
  libelleMode,
  avancementPart,
  nomPart,
} from '../../gantt/libelles';
import { calculerPlage, etendrePlage, joursClient, joursConnus } from '../../gantt/plage';
import { formaterJours, texteTotaux, type TotauxProjet } from '../../gantt/vendu';
import type { Enveloppe } from '../../enveloppe';
import { LienTelechargement } from '../../components/LienTelechargement';
import { CelluleCout, MarqueIncomplet } from '../../gantt/CelluleCout';
import {
  ancetres,
  elementsVisibles,
  lignesRepliables,
  parentes,
  toutDeplie,
} from '../../gantt/repli';
import { retrait } from '../../gantt/retraits';
import { useLargeur } from '../../gantt/useLargeur';
import {
  DispositionGantt,
  MenuColonnes,
  poigneeColonne,
  useDispositionGantt,
} from '../../gantt/DispositionGantt';
import {
  FormulaireActivite,
  FormulaireJalon,
  FormulaireModifDependance,
  type ActiviteDetail,
  type JalonDetail,
} from './FormulairesEdition';
import { Link, navigate, usePath, useSearch } from '../../router';
import { lireActiviteCible } from '../priorites';
import type { Contours } from './contours';
import type { PileAnnulation } from './annulation';
import { CelluleRessources } from '../../gantt/CelluleRessources';
import { enveloppeAuDessus } from './Enveloppe';
import { DialogueModifAssignation } from './DialogueModifAssignation';
import type { LienExterne } from '../../gantt/reperes';
import { reperesDistants, type LienDistant } from '../../liensDistants';
import { DialogueModifProjet } from './DialogueModifProjet';
import { DialogueCopie } from './DialogueCopie';
import { FormulaireNom } from './PlanningProjet';
import { texteRefusCreationLien, texteRefusDeplacement, texteRefusGeste, useListe } from './commun';
import { Confirmation } from '../../components/Confirmation';
import { useLibelles } from '../../libelles';

interface DonneesGantt {
  projet: { id: number; date_debut: string; peut_ecrire: boolean; totaux?: TotauxProjet };
  elements: ElementGantt[];
  dependances: DependanceGantt[];
  sous_projets: SousProjetGantt[];
  /** Liens vers un autre projet (D-305) ; absent des réponses sans lien. */
  liens_externes?: LienExterne[];
  /** Liens vers une autre instance (SPEC §14 point 5). */
  liens_distants?: LienDistant[];
}

/** Colonnes « Vendu » et « Marge » (D-149 (8b)) : activités seulement, marge négative en couleur flag. */
type ColonneGantt = Colonne<LigneGantt> & { id: string };

const colonnesVendu: ColonneGantt[] = [
  {
    id: 'vendu',
    titre: t('Vendu'),
    cellule: (l) =>
      l.genre === 'element' && l.element.type === 'activite'
        ? formaterJours(l.element.charge_vendue ?? null)
        : '',
  },
  {
    id: 'marge',
    titre: t('Marge'),
    cellule: (l) =>
      l.genre === 'element' && l.element.type === 'activite'
        ? formaterJours(l.element.marge ?? null)
        : '',
    classeCelluleLigne: (l) =>
      l.genre === 'element' && (l.element.marge ?? 0) < 0 ? 'text-flag' : '',
  },
];

/** Colonnes « Coût planifié » et « Coût à terminaison » (D-229) : activités seulement, marque « incomplet » si un taux manque. */
const colonnesCouts: ColonneGantt[] = [
  {
    id: 'cout_planifie',
    titre: t('Coût planifié'),
    cellule: (l) =>
      l.genre === 'element' && l.element.type === 'activite' ? (
        <CelluleCout montant={l.element.cout_planifie} manquant={l.element.taux_manquant} />
      ) : (
        ''
      ),
  },
  {
    id: 'cout_reel',
    titre: t('Coût à terminaison'),
    cellule: (l) =>
      l.genre === 'element' && l.element.type === 'activite' ? (
        <CelluleCout montant={l.element.cout_reel} manquant={l.element.taux_manquant} />
      ) : (
        ''
      ),
  },
];

/** Région « Totaux du projet » (D-149 (8a)) : marge négative en couleur flag. */
function TotauxProjetRegion({
  totaux,
  hrefCouts,
}: {
  totaux: TotauxProjet;
  hrefCouts?: string | undefined;
}) {
  const parties = texteTotaux(totaux).split(' · ');
  return (
    <div
      role="region"
      aria-label={t('Totaux du projet')}
      className="flex flex-wrap items-baseline gap-x-1 rounded-ui border border-bordure bg-surface px-3 py-2 shadow-ui"
    >
      {parties.map((p, i) => (
        <span
          key={p}
          className={i === 2 && totaux.marge !== null && totaux.marge < 0 ? 'text-flag' : ''}
        >
          {p}
          {i < parties.length - 1 ? ' · ' : ''}
        </span>
      ))}
      {totaux.taux_manquant && <MarqueIncomplet />}
      {hrefCouts && (
        <span className="ml-3">
          <LienTelechargement href={hrefCouts}>{t('Exporter les coûts')}</LienTelechargement>
        </span>
      )}
    </div>
  );
}

/**
 * Largeur du tableau avec les colonnes de 6c (D-149 (8)) : marges internes d'un pas (`px-1`) sur toutes les colonnes
 * sauf Drapeaux, et nom limité à `CLASSE_NOM_MAX_CLIENT`, pour tenir dans les 4/5 de l'écran à 1440 px.
 */
function resserrer(client: boolean, cols: ColonneGantt[]): ColonneGantt[] {
  if (!client) return cols;
  return cols.map((c) => (c.id === 'drapeaux' ? c : { ...c, serree: true }));
}

/** Colonnes du tableau ; `poignee` rend la poignée de glisser d'une ligne d'élément (D-108 (5)). */
const colonnes = (
  poignee: ((element: ElementGantt) => ReactNode) | null,
  /** Rend le bouton de repli d'une activité parente, ou son espace vide (D-504) ; null : projet sans parente. */
  chevron: ((element: ElementGantt) => ReactNode) | null,
  /** Ouvre le dialogue de modification d'un élément ; null : le nom reste un texte (D-127 (6)). */
  modifierElement: ((element: ElementGantt) => void) | null,
  /** Ouvre « Modifier le projet » d'un sous-projet que l'utilisateur écrit ; null : pas de crayon. */
  modifierSousProjet: (sousProjet: SousProjetGantt) => (() => void) | null,
  /** Badge « Client » : seulement si l'utilisateur écrit (D-149 (8)). */
  client: boolean,
  /** Colonnes « Vendu », « Marge » et de coût : `voit_finances` (D-265 (3), D-268). */
  finances: boolean,
  /** Ouvre « Modifier l'assignation » depuis la colonne Ressources ; null : texte avec infobulle (D-238 (4)). */
  modifierAssignation: ((element: ElementGantt, assignation: AssignationGantt) => void) | null,
  /** Libellé renommable de la colonne `otp` (« Code d'imputation » par défaut, D-400). */
  titreCodeImputation: string,
): ColonneGantt[] => {
  const nomMax = client ? CLASSE_NOM_MAX_CLIENT : CLASSE_NOM_MAX;
  return resserrer(client, [
    {
      id: 'wbs',
      titre: 'WBS',
      cellule: (l) => (l.genre === 'element' ? l.element.wbs : VIDE),
    },
    {
      id: 'nom',
      titre: t('Nom'),
      cellule: (l) =>
        l.genre === 'sous-projet' ? (
          <div className="flex items-center gap-2">
            <Link
              to={`/projets/${l.sousProjet.id}`}
              title={`${l.sousProjet.code} · ${l.sousProjet.nom}`}
              className={`block min-w-0 ${nomMax} truncate text-accent underline`}
            >
              {`${l.sousProjet.code} · ${l.sousProjet.nom}`}
            </Link>
            {modifierSousProjet(l.sousProjet) && (
              <BoutonIcone
                serre
                libelle={t('Modifier le projet {0}', l.sousProjet.nom)}
                icone={Pencil}
                className="shrink-0"
                onClick={modifierSousProjet(l.sousProjet)!}
              />
            )}
          </div>
        ) : l.genre === 'part' ? (
          // D-518 : place de la poignée et du chevron gardée, nom aligné sur ceux du détail
          <div className="flex items-center gap-1">
            {poignee && <span aria-hidden className="size-4 shrink-0" />}
            <div className={`flex min-w-0 items-center gap-1 ${retrait(`${l.element.wbs}.1`)}`}>
              <span aria-hidden className="size-6 shrink-0" />
              <span
                title={nomPart(l.element.nom)}
                className={`block min-w-0 ${nomMax} truncate text-texte-second italic`}
              >
                {t('Part non détaillée')}
              </span>
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-1">
            {poignee?.(l.element)}
            <div className={`flex min-w-0 items-center gap-1 ${retrait(l.element.wbs)}`}>
              {chevron?.(l.element)}
              {modifierElement ? (
                <button
                  type="button"
                  title={l.element.nom}
                  onClick={() => modifierElement(l.element)}
                  className={`block min-w-0 ${nomMax} cursor-pointer truncate text-left text-accent underline focus-visible:rounded-ui ${l.element.est_parent ? 'font-semibold' : ''}`}
                >
                  {l.element.nom}
                </button>
              ) : (
                <span
                  title={l.element.nom}
                  className={`block min-w-0 ${nomMax} truncate ${l.element.est_parent ? 'font-semibold' : ''}`}
                >
                  {l.element.nom}
                </span>
              )}
            </div>
          </div>
        ),
    },
    {
      id: 'planification',
      titre: t('Planification'),
      cellule: (l) =>
        l.genre === 'sous-projet' ? (
          <Badge statut="neutre">{t('Sous-projet')}</Badge>
        ) : l.genre === 'element' && l.element.mode ? (
          libelleMode(l.element.mode)
        ) : (
          VIDE
        ),
    },
    { id: 'debut', titre: t('Début'), cellule: (l) => formaterDate(datesLigne(l)?.debut ?? null) },
    { id: 'fin', titre: t('Fin'), cellule: (l) => formaterDate(datesLigne(l)?.fin ?? null) },
    {
      id: 'ressources',
      titre: t('Ressources'),
      cellule: (l) =>
        l.genre === 'element' && l.element.type === 'activite' ? (
          <CelluleRessources
            assignations={l.element.assignations}
            nomActivite={l.element.nom}
            modifier={modifierAssignation ? (a) => modifierAssignation(l.element, a) : null}
          />
        ) : null,
    },
    {
      id: 'charge',
      titre: t('Charge'),
      cellule: (l) =>
        l.genre === 'element' && l.element.type === 'activite'
          ? formaterNombre(l.element.charge_assignee ?? null)
          : l.genre === 'part'
            ? formaterNombre(l.element.enveloppe?.charge_propre ?? null)
            : VIDE,
    },
    ...(finances ? colonnesVendu : []),
    {
      id: 'avancement',
      titre: t('Avancement'),
      cellule: (l) =>
        l.genre === 'element' && l.element.type === 'activite'
          ? formaterAvancement(l.element.avancement ?? null)
          : l.genre === 'part' && l.element.enveloppe
            ? formaterAvancement(
                avancementPart(
                  l.element.enveloppe.charge_reelle,
                  l.element.enveloppe.reste_a_faire,
                ),
              )
            : VIDE,
    },
    {
      id: 'otp',
      titre: titreCodeImputation,
      cellule: (l) =>
        l.genre === 'element' && l.element.type === 'activite'
          ? (l.element.otp_effectif ?? VIDE)
          : VIDE,
    },
    ...(finances ? colonnesCouts : []),
    {
      id: 'notes',
      titre: t('Notes'),
      titreCellule: (l) => (l.genre === 'element' ? (l.element.notes ?? undefined) : undefined),
      cellule: (l) => (l.genre === 'element' ? <CelluleNotes notes={l.element.notes} /> : null),
    },
    {
      id: 'drapeaux',
      titre: t('Drapeaux'),
      classeEntete: CLASSE_ENTETE_DRAPEAUX,
      classeCellule: CLASSE_CELLULE_DRAPEAUX,
      cellule: (l) =>
        l.genre === 'element' ? (
          <Drapeaux
            drapeaux={l.element.drapeaux}
            engagementClient={client && l.element.engagement_depasse === true}
          />
        ) : (
          VIDE
        ),
    },
  ]);
};

type DialogueEdition =
  | { kind: 'activite'; activite: ActiviteDetail; ciblePriorite?: boolean }
  | { kind: 'jalon'; jalon: JalonDetail }
  | { kind: 'dependance'; dependance: DependanceGantt; externe?: LienExterne }
  | { kind: 'projet'; id: number }
  | {
      kind: 'assignation';
      assignation: AssignationGantt;
      activite: string;
      /** mode REGUL et projet : case « Charge depuis le taux » (D-278) */
      regul: boolean;
      /** mode REGUL : case « Imputation automatique » (D-419) */
      autoPermise: boolean;
      /** activité « Charge d'équipe » (D-447 point 3) */
      equipe: boolean;
      /** enveloppe au-dessus de l'activité (D-518 point 4) */
      enveloppe: Enveloppe | null;
      projetId: number;
    };

const TEXTE_ECHEC_ANNULATION = t(
  'Impossible d’annuler ce geste ; les annulations précédentes ne sont plus possibles.',
);

interface CalendrierApi extends CalendrierGeste {
  est_defaut: boolean;
}

/** Description du dialogue d'un lien vers un autre projet : l'autre extrémité et le sens (D-305). */
function descriptionLienExterne(lien: LienExterne, nomElement: string): string {
  if (!lien.autre) return t('Dépendance avec un autre projet.');
  const { nom, projet_code: code } = lien.autre;
  const mot = lien.sens === 'apres' ? t('après') : t('avant');
  return t('Dépendance avec {0} ({1}) : {2} {3} {4}.', nom, code, nomElement, mot, nom);
}

export function GanttProjet({
  projetId,
  nom,
  contours,
  pile,
  estModele = false,
}: {
  projetId: number;
  /** Nom du projet affiché, pour le dialogue « Copier » (D-111 (5)). */
  nom: string;
  /** Contours des gestes et bandeau « Planning à recalculer », tenus par la fiche (D-095 (1)). */
  contours: Contours;
  /** Pile d'annulation des gestes, tenue par la fiche (D-127 (3)). */
  pile: PileAnnulation;
  estModele?: boolean;
}) {
  const [etat, recharger, modifier] = useListe<DonneesGantt>(`/api/projets/${projetId}/gantt`);
  // Jours en surcharge (3g, D-114 (3), D-312) : GET /travail après chaque chargement, seulement si une activité
  // feuille porte `surcharge` ; un échec n'affiche rien. Code partagé avec l'Accueil (useJoursRouges).
  const sourcesTravail = useMemo(
    () => new Map(etat.statut === 'ok' ? [[projetId, etat.donnees.elements] as const] : []),
    [etat, projetId],
  );
  const joursRouges = useJoursRouges(sourcesTravail);
  const [alerte, setAlerte] = useState<string | null>(null);
  // Sous-projets que l'utilisateur écrit (crayon « Modifier le projet », D-127 (6)) : GET /api/projets.
  const [projets, rechargerProjets] =
    useListe<{ id: number; peut_ecrire: boolean }[]>('/api/projets');
  const sousProjetsEcrits = useMemo(
    () =>
      new Set(
        projets.statut === 'ok'
          ? projets.donnees.filter((p) => p.peut_ecrire).map((p) => p.id)
          : [],
      ),
    [projets],
  );
  // Annulation (D-127 (4), (5)) : « Geste annulé. » affiché jusqu'au geste suivant.
  const [annule, setAnnule] = useState(false);
  const [annulation, setAnnulation] = useState(false);
  // D-207 (1) : un geste qui enregistre dure jusqu'à la réponse de son enregistrement ; tant qu'il y en a un
  // en cours (barre, lien ou ligne), l'annulation est ignorée et le bouton désactivé.
  const enregistrements = useRef(0);
  const [enregistrement, setEnregistrement] = useState(false);
  const enregistrer = async (envoi: () => Promise<void>) => {
    enregistrements.current++;
    setEnregistrement(true);
    try {
      await envoi();
    } finally {
      enregistrements.current--;
      setEnregistrement(enregistrements.current > 0);
    }
  };
  const elementsCourants = etat.statut === 'ok' ? etat.donnees.elements : [];
  const calendrierDefaut = useRef<Promise<CalendrierGeste> | null>(null);
  const [calcul, setCalcul] = useState(false);
  const [succes, setSucces] = useState(false);
  const [avertissements, setAvertissements] = useState<string[]>([]);
  const [aujourdhui] = useState(() => dateLocale(new Date()));
  const chemin = usePath();
  const recherche = useSearch();
  const zoom = lireZoom(recherche.get('zoom'));
  const initiales = lireInitiales(recherche.get('initiales'));
  const [largeurSvg, zoneSvg] = useLargeur();
  const [active, setActive] = useState<number | null>(null);
  const [edition, setEdition] = useState<DialogueEdition | null>(null);
  // Activités dépliées (D-504) : aucune à l'ouverture de l'onglet, choix non mémorisé.
  const [deplies, setDeplies] = useState<ReadonlySet<number>>(new Set());
  const deplier = (ids: number[]) => setDeplies((d) => new Set([...d, ...ids]));
  /** Replie : une barre active masquée n'est plus active, sinon la redéplier ramènerait le calendrier dessus. */
  const replier = (suite: ReadonlySet<number>) => {
    setDeplies(suite);
    if (active !== null && !elementsVisibles(elementsCourants, suite).some((e) => e.id === active))
      setActive(null);
  };
  const basculerRepli = (id: number) => {
    if (deplies.has(id)) replier(new Set([...deplies].filter((d) => d !== id)));
    else deplier([id]);
  };
  const [suppression, setSuppression] = useState<{
    nom: string;
    dependance: DependanceGantt;
    externe?: LienExterne | undefined;
  } | null>(null);
  const { etat: auth } = useAuth();
  const admin = auth.statut === 'connecte' && auth.user.role === 'administrateur';
  const calculPermis = roleCalcule(auth.statut === 'connecte' ? auth.user.role : undefined);
  const dernierCalcul = useDernierCalcul(calculPermis && !estModele);
  const [menu, setMenu] = useState<{ id: number; type: 'activite' | 'jalon' } | null>(null);
  const [creation, setCreation] = useState<{
    entree: EntreeMenu;
    parent: string;
    corps: Record<string, unknown>;
  } | null>(null);
  const [copie, setCopie] = useState(false);
  const origine = useRef<'tableau' | 'calendrier'>('calendrier');
  const zoneTableau = useRef<HTMLDivElement | null>(null);
  const declencheur = useRef<HTMLSpanElement | null>(null);
  const creationPrevue = useRef(false);
  // Le `contextmenu` synthétique qui ouvre le menu (D-112 (5)) a déjà servi à Radix, au niveau de la racine
  // React : il ne doit pas remonter plus haut, où il serait pris pour un second clic droit.
  useEffect(() => {
    const arreter = (e: Event) => {
      if (!e.isTrusted) e.stopPropagation();
    };
    document.body.addEventListener('contextmenu', arreter);
    return () => document.body.removeEventListener('contextmenu', arreter);
  }, []);
  const zone = useRef<HTMLDivElement | null>(null);
  const refZone = useCallback(
    (noeud: HTMLDivElement | null) => {
      zone.current = noeud;
      return zoneSvg(noeud);
    },
    [zoneSvg],
  );

  /** Calendrier par défaut, lu une fois (GET /api/calendriers, fériés compris). */
  const lireCalendrierDefaut = () => {
    calendrierDefaut.current ??= api<CalendrierApi[]>('/api/calendriers')
      .then((liste) => {
        const c = liste.find((x) => x.est_defaut);
        if (!c) throw new Error(t('Pas de calendrier par défaut'));
        return c;
      })
      .catch((err: unknown) => {
        calendrierDefaut.current = null;
        throw err;
      });
    return calendrierDefaut.current;
  };

  // Recalcul automatique retiré (D-318 point 8) : la préférence de D-101 est supprimée si elle est présente.
  useEffect(() => {
    try {
      supprimerPreferenceRecalculAuto(localStorage);
    } catch {
      /* stockage indisponible */
    }
  }, []);

  /** Envoie un geste : réponse appliquée à l'élément local, contour posé ; refus : alerte (D-094 (9), (10)). */
  const envoyerGeste = (element: ElementGantt, geste: Geste, decalage: number) =>
    enregistrer(() => envoyerGesteBarre(element, geste, decalage));
  const envoyerGesteBarre = async (element: ElementGantt, geste: Geste, decalage: number) => {
    setAnnule(false);
    const contourAvant = contours.parElement[element.id] ?? null;
    try {
      const droiteDuree =
        geste === 'droite' && (element.mode === 'FDUR' || element.mode === 'DDUR');
      const calendrier = droiteDuree
        ? await lireCalendrierDefaut()
        : { jours_travailles: [], feries: [] };
      const corps = corpsPatchGeste(element, geste, decalage, calendrier);
      if (!corps) return;
      const reponse = await api<{
        debut_valide: string | null;
        fin_valide: string | null;
        duree_validee?: number | null;
      }>(`/api/activites/${element.id}`, { method: 'PATCH', body: corps });
      modifier((d) => ({
        ...d,
        elements: d.elements.map((x) =>
          x.id === element.id
            ? {
                ...x,
                debut_valide: reponse.debut_valide,
                fin_valide: reponse.fin_valide,
                ...(reponse.duree_validee !== undefined
                  ? { duree_validee: reponse.duree_validee }
                  : {}),
              }
            : x,
        ),
      }));
      pile.empiler(inverseBarre(element, corps, contourAvant));
      const dates = datesApresGeste(element, geste, decalage);
      if (dates) contours.poser(element.id, dates);
    } catch (err) {
      setAlerte(texteRefusGeste(err));
    }
  };

  /** Crée un lien FD de délai 0 (D-104 (3)) ; succès : rechargement et bandeau, refus : alerte. */
  const creerLien = (source: number, cible: number) =>
    enregistrer(() => creerLienEnregistre(source, cible));
  const creerLienEnregistre = async (source: number, cible: number) => {
    setAnnule(false);
    try {
      const creee = await api<{ id: number }>(`/api/projets/${projetId}/dependances`, {
        method: 'POST',
        body: { predecesseur_id: source, successeur_id: cible, type: 'FD', delai: 0 },
      });
      pile.empiler(inverseLienCree(creee.id));
      contours.signaler();
      recharger();
    } catch (err) {
      setAlerte(texteRefusCreationLien(err));
    }
  };

  /** Déplace une ligne (D-108 (9), (10)) ; succès : rechargement et bandeau, refus : alerte. */
  const deplacerLigne = (id: number, destination: Destination) =>
    enregistrer(() => deplacerLigneEnregistre(id, destination));
  const deplacerLigneEnregistre = async (id: number, destination: Destination) => {
    setAnnule(false);
    const avant = elementsCourants.find((e) => e.id === id);
    try {
      await api(`/api/elements/${id}/deplacer`, { method: 'POST', body: destination });
      if (avant) pile.empiler(inverseLigne(avant));
      if (destination.parent_id !== null) deplier([destination.parent_id]);
      contours.signaler();
      recharger();
    } catch (err) {
      setAlerte(texteRefusDeplacement(err));
    }
  };
  const glisseLigne = useGlisserLigne(elementsCourants, deplacerLigne);

  /** Rend le focus à la zone du SVG (D-098 (3)). */
  const rendreFocus = () => zone.current?.focus({ preventScroll: true });
  /** Rend le focus à la zone d'où est parti le menu ou le dialogue (D-111 (2), (4)). */
  const rendreFocusOrigine = () =>
    (origine.current === 'tableau' ? zoneTableau : zone).current?.focus({ preventScroll: true });

  const peutMenu = etat.statut === 'ok' && etat.donnees.projet.peut_ecrire && !estModele;
  /** Ouvre le menu de la ligne `id` au point (x, y) par un `contextmenu` synthétique sur le déclencheur Radix. */
  const ouvrirMenu = (id: number, x: number, y: number, depuis: 'tableau' | 'calendrier') => {
    const el = elementsCourants.find((e) => e.id === id);
    if (!peutMenu || !el || !verrou.libre() || edition || creation || copie) return false;
    origine.current = depuis;
    setMenu({ id, type: el.type });
    declencheur.current?.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }),
    );
    return true;
  };
  /** `contextmenu` natif d'une zone : menu sur une ligne ou une barre d'élément, sinon menu du navigateur. */
  const surMenuNavigateur = (depuis: 'tableau' | 'calendrier') => (e: EvenementSouris) => {
    const noeud = (e.target as Element).closest(
      depuis === 'tableau' ? '[data-ligne-element]' : '[data-element-id]',
    );
    const id = Number(
      noeud?.getAttribute(depuis === 'tableau' ? 'data-ligne-element' : 'data-element-id'),
    );
    if (noeud && ouvrirMenu(id, e.clientX, e.clientY, depuis)) e.preventDefault();
    // Maj+F10 et Menu sont traités au keydown (D-112 (5)) : l'événement natif du clavier est avalé.
    else if (depuis === 'calendrier' && e.button === 0 && peutMenu) e.preventDefault();
  };

  const activer = (id: number) => {
    setActive(id);
    rendreFocus();
  };

  /** Ouvre le dialogue d'édition d'une barre ; valeurs lues au moment de l'ouverture (D-098 (3)). */
  const ouvrir = async (
    id: number,
    lignes: LigneGantt[],
    peutEcrire: boolean,
    depuis: 'tableau' | 'calendrier' = 'calendrier',
    ciblePriorite = false,
  ) => {
    const ligne = lignes.find((l) => l.genre === 'element' && l.element.id === id);
    if (!peutEcrire || edition || ligne?.genre !== 'element') return;
    origine.current = depuis;
    try {
      if (ligne.element.type === 'jalon') {
        const liste = await api<JalonDetail[]>(`/api/projets/${projetId}/jalons`);
        const jalon = liste.find((j) => j.id === id);
        if (jalon) setEdition({ kind: 'jalon', jalon });
      } else {
        const liste = await api<ActiviteDetail[]>(`/api/projets/${projetId}/activites`);
        const activite = liste.find((a) => a.id === id);
        if (activite)
          setEdition({ kind: 'activite', activite, ...(ciblePriorite ? { ciblePriorite } : {}) });
      }
    } catch {
      setAlerte(t('Impossible de charger l’élément à modifier.'));
    }
  };

  const fermerEdition = () => setEdition(null);

  // D-426 : `?activite=<id>` (lien de l'onglet Priorités) ouvre le dialogue de l'activité sur sa priorité ; le paramètre
  // est retiré tout de suite (remplacement, aucune entrée d'historique), qu'il soit applicable ou non.
  const cibleActivite = lireActiviteCible(recherche.get('activite'));
  const aCibleActivite = recherche.has('activite');
  useEffect(() => {
    if (!aCibleActivite || etat.statut !== 'ok') return;
    const reste = new URLSearchParams(recherche);
    reste.delete('activite');
    const suite = reste.toString();
    navigate(`${chemin}${suite === '' ? '' : `?${suite}`}`, { replace: true });
    const element = etat.donnees.elements.find((e) => e.id === cibleActivite);
    if (
      cibleActivite === null ||
      !etat.donnees.projet.peut_ecrire ||
      element?.type !== 'activite'
    ) {
      return;
    }
    setActive(cibleActivite);
    deplier(ancetres(etat.donnees.elements, cibleActivite));
    const lignesCible: LigneGantt[] = etat.donnees.elements.map((e) => ({
      genre: 'element',
      element: e,
    }));
    void ouvrir(cibleActivite, lignesCible, true, 'calendrier', true);
    // `ouvrir` est recréée à chaque rendu : l'effet ne dépend que de l'adresse et du chargement
  }, [aCibleActivite, etat.statut]);
  // Focus rendu une fois le dialogue démonté : Radix retient le focus tant qu'il est monté.
  const dialogueOuvert = edition !== null || creation !== null;
  const etaitOuvert = useRef(false);
  useEffect(() => {
    if (dialogueOuvert) {
      etaitOuvert.current = true;
      return;
    }
    if (!etaitOuvert.current) return;
    etaitOuvert.current = false;
    const minuteur = setTimeout(rendreFocusOrigine, 0);
    return () => clearTimeout(minuteur);
  }, [dialogueOuvert]);

  const apresEdition = () => {
    contours.signaler();
    recharger();
    fermerEdition();
  };

  // Action enregistrée tout de suite dans le dialogue (déplacement, dépendance) : même effet qu'un enregistrement, sans fermer.
  const apresChangement = () => {
    contours.signaler();
    recharger();
  };

  const fermerCreation = () => setCreation(null);
  const apresCreation = () => {
    const parent = creation?.corps.parent_id;
    if (typeof parent === 'number') deplier([parent]);
    contours.signaler();
    recharger();
    fermerCreation();
  };

  const apresCalcul = async (reponse: ReponseCalcul) => {
    setCalcul(false);
    dernierCalcul.relire();
    contours.effacer();
    pile.viderParCalcul();
    setSucces(true);
    setAvertissements([]);
    recharger();
    if (reponse.avertissements.some((a) => a.code === 'reste_non_pose')) {
      const noms = await nomsAssignations(reponse.projets);
      setAvertissements(lignesAvertissements(reponse.avertissements, noms));
    }
  };

  const peutAnnuler =
    etat.statut === 'ok' &&
    etat.donnees.projet.peut_ecrire &&
    !estModele &&
    pile.entrees.length > 0 &&
    !annulation &&
    !enregistrement;

  /** Annule le dernier geste par sa requête inverse (D-127 (5)) ; même verrou que les gestes. */
  const annuler = async () => {
    const { inverse, pile: reste } = depiler(pile.entrees);
    if (!peutAnnuler || !inverse || enregistrements.current > 0) return;
    if (edition || creation || copie || calcul || suppression || menu || !verrou.prendre()) return;
    setAnnulation(true);
    try {
      const requete = requeteInverse(inverse);
      const reponse = await api<{ id: number } | undefined>(requete.chemin, {
        method: requete.methode,
        ...(requete.corps ? { body: requete.corps } : {}),
      });
      pile.remplacer(
        inverse.genre === 'recreer-lien' && reponse
          ? renumeroterLien(reste, inverse.ancienId, reponse.id)
          : reste,
      );
      if (inverse.genre === 'barre') contours.remettre(inverse.id, inverse.contour);
      contours.signaler();
      setAlerte(null);
      setAnnule(true);
      recharger();
    } catch {
      pile.vider();
      setAnnule(false);
      setAlerte(TEXTE_ECHEC_ANNULATION);
      // L'état du serveur a pu changer : l'écran est relu (D-131).
      recharger();
    } finally {
      verrou.rendre();
      setAnnulation(false);
    }
  };
  // Ctrl+Z et Cmd+Z (D-127 (4)) : ignorés dans un champ ou un dialogue ouvert ; l'écouteur lit la dernière version.
  const annulerRef = useRef(annuler);
  annulerRef.current = annuler;
  useEffect(() => {
    const surTouche = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'z' || !(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey)
        return;
      const cible = e.target instanceof HTMLElement ? e.target : null;
      if (
        cible?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      e.preventDefault();
      void annulerRef.current();
    };
    document.addEventListener('keydown', surTouche);
    return () => document.removeEventListener('keydown', surTouche);
  }, []);

  // Montants du projet à l'écran : `peut_ecrire` et rôle ; contrôleur : tous les projets (D-513).
  const role = auth.statut === 'connecte' ? auth.user.role : null;
  const montantsIci = (p: { peut_ecrire: boolean }) => montantsProjet(role, p.peut_ecrire);
  const libelles = useLibelles();
  const disposition = useDispositionGantt('projet', {
    vendu: etat.statut === 'ok' && montantsIci(etat.donnees.projet),
  });

  if (etat.statut === 'chargement') return <Chargement libelle={t('Chargement du Gantt…')} />;
  if (etat.statut === 'erreur') {
    return <Notification type="erreur">{t('Impossible de charger le Gantt.')}</Notification>;
  }

  const { projet, elements, dependances, sous_projets: sousProjets } = etat.donnees;
  const liensExternes = [
    ...(etat.donnees.liens_externes ?? []),
    ...reperesDistants(etat.donnees.liens_distants ?? []),
  ];
  // Calcul global (D-318 point 5) : selon le rôle, même sans écriture ; « Copier » garde `peut_ecrire`.
  const peutCalculer = calculPermis && !estModele;
  const peutCopier = projet.peut_ecrire && !estModele;
  const hrefCouts = montantsIci(projet) ? `/api/projets/${projet.id}/couts/export` : undefined;
  const boutonCalculer = (
    <Button variante="secondaire" onClick={() => setCalcul(true)}>
      {t('Calculer')}
    </Button>
  );
  const mention = peutCalculer && <MentionDernierCalcul lu={dernierCalcul.lu} />;
  const aRecalculer = contours.signale || Object.keys(contours.parElement).length > 0;
  const retours = (
    <>
      {alerte && (
        <Notification type="erreur">
          <div className="flex flex-wrap items-center gap-4">
            <span>{alerte}</span>
            <Button variante="secondaire" onClick={() => setAlerte(null)}>
              {t('Fermer')}
            </Button>
          </div>
        </Notification>
      )}
      {aRecalculer && (
        <Notification type="info">
          <div className="flex flex-wrap items-center gap-4">
            <span>{t('Planning à recalculer')}</span>
            {peutCalculer && boutonCalculer}
          </div>
        </Notification>
      )}
      {succes && <Notification type="succes">{t('Planning calculé.')}</Notification>}
      {annule && <Notification type="succes">{t('Geste annulé.')}</Notification>}
      {avertissements.length > 0 && (
        <Notification type="avertissement">
          <p className="font-semibold">{t('Une partie de la charge n’a pas pu être posée.')}</p>
          <ul>
            {avertissements.map((ligne) => (
              <li key={ligne}>{ligne}</li>
            ))}
          </ul>
        </Notification>
      )}
    </>
  );
  const dialogue = calcul && (
    <DialogueCalcul projetId={projetId} onSucces={apresCalcul} onFermer={() => setCalcul(false)} />
  );
  if (elements.length === 0 && sousProjets.length === 0) {
    return (
      <section aria-label={t('Gantt')} className="flex flex-col gap-4">
        {retours}
        {montantsIci(projet) && projet.totaux && (
          <TotauxProjetRegion totaux={projet.totaux} hrefCouts={hrefCouts} />
        )}
        <Vide>{t('Ce projet ne contient encore aucun élément.')}</Vide>
        {peutCalculer && (
          <div className="flex items-center justify-end gap-4">
            {boutonCalculer}
            {mention}
          </div>
        )}
        {dialogue}
      </section>
    );
  }

  const peutDeplacer = projet.peut_ecrire && !estModele;
  const poignee = peutDeplacer
    ? (element: ElementGantt) => (
        <span
          data-poignee-ligne={element.id}
          aria-hidden="true"
          className="inline-flex shrink-0 cursor-grab touch-none text-texte-discret opacity-40 select-none group-hover:opacity-100 active:cursor-grabbing"
          {...glisseLigne.evenements(element.id)}
        >
          <GripVertical aria-hidden className="size-4" />
        </span>
      )
    : null;
  const g = glisseLigne.etat?.actif ? glisseLigne.etat : null;
  const attributsLigne = (l: LigneGantt) =>
    l.genre === 'element'
      ? {
          'data-ligne-element': l.element.id,
          'data-ligne-source': g?.id === l.element.id ? l.element.id : undefined,
          'data-insertion-ligne': g?.cible?.id === l.element.id ? l.element.id : undefined,
          'data-insertion': g?.cible?.id === l.element.id ? g.cible.zone : undefined,
        }
      : {};
  const enLignes = (liste: LigneGantt[]): LigneGantt[] => [
    ...liste,
    ...sousProjets.map((sousProjet): LigneGantt => ({ genre: 'sous-projet', sousProjet })),
  ];
  // D-504 : le tableau et le calendrier ne reçoivent que les lignes affichées ; la plage et « Planning non calculé »
  // lisent toutes les lignes, pour ne pas changer au repli.
  const toutesLignes = enLignes(elements.map((element) => ({ genre: 'element', element })));
  const lignes = enLignes(lignesRepliables(elements, deplies));
  const idsParentes = parentes(elements);
  const toutOuvert = toutDeplie(idsParentes, deplies);
  const chevron =
    idsParentes.size === 0
      ? null
      : ({ id, nom: nomElement }: ElementGantt) => {
          if (!idsParentes.has(id)) return <span aria-hidden className="size-6 shrink-0" />;
          const ouvert = deplies.has(id);
          return (
            <BoutonIcone
              serre
              libelle={`${ouvert ? t('Replier') : t('Déplier')} ${nomElement}`}
              icone={ouvert ? ChevronDown : ChevronRight}
              aria-expanded={ouvert}
              className="shrink-0"
              onClick={() => basculerRepli(id)}
            />
          );
        };
  // D-301 : noms des bornes lus dans les éléments du projet, non dans les lignes affichées.
  const noms = nomsDuProjet(elements);
  const parcourables = barresParcourables(lignes);
  const actif = active !== null && parcourables.includes(active) ? active : null;
  const ligneActive =
    actif === null
      ? undefined
      : lignes.find((l) => l.genre === 'element' && l.element.id === actif);
  const surTouche = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const suivante = barreSuivante(parcourables, actif, e.key === 'ArrowDown' ? 'bas' : 'haut');
      if (suivante !== null) setActive(suivante);
    } else if (e.key === 'Escape') {
      setActive(null);
    } else if (((e.key === 'F10' && e.shiftKey) || e.key === 'ContextMenu') && actif !== null) {
      const boite = zone.current
        ?.querySelector(`[data-element-id="${actif}"]`)
        ?.getBoundingClientRect();
      if (boite) {
        const x = boite.left + Math.min(8, boite.width / 2);
        if (ouvrirMenu(actif, x, boite.top + boite.height / 2, 'calendrier')) e.preventDefault();
      }
    } else if (e.key === 'Enter' && actif !== null) {
      e.preventDefault();
      void ouvrir(actif, lignes, projet.peut_ecrire);
    }
  };
  const calcule = toutesLignes.some((l) => datesLigne(l) !== null);
  // Dates client : qui écrit, et le contrôleur de gestion en lecture (D-513).
  const client = projet.peut_ecrire || menuControleur(role);
  const finances = montantsIci(projet);
  const jours = [...joursConnus(toutesLignes), ...(client ? joursClient(toutesLignes) : [])].sort(
    (a, b) => numeroJour(a) - numeroJour(b),
  );
  const plage = etendrePlage(
    calculerPlage({ debutProjet: projet.date_debut, jours, aujourdhui }),
    largeurSvg,
    zoom,
  );

  return (
    <section aria-label={t('Gantt')} className="flex flex-col gap-4">
      {retours}
      {!calcule && (
        <Notification type="info">
          <div className="flex flex-wrap items-center gap-4">
            <span>{t('Planning non calculé : aucune date planifiée pour ce projet.')}</span>
            {peutCalculer && boutonCalculer}
          </div>
        </Notification>
      )}
      <div className="flex flex-wrap items-center gap-4">
        {peutCalculer && boutonCalculer}
        <BoutonsZoom zoom={zoom} chemin={chemin} />
        <CaseInitiales actif={initiales} chemin={chemin} />
        <MenuColonnes etat={disposition} />
        {idsParentes.size > 0 && (
          <Button
            variante="secondaire"
            onClick={() => (toutOuvert ? replier(new Set()) : deplier([...idsParentes]))}
          >
            {toutOuvert ? t('Tout replier') : t('Tout déplier')}
          </Button>
        )}
        {/* Groupe qui passe à la ligne en entier, jamais un bouton seul (D-131). */}
        <div className="flex flex-nowrap items-center gap-4">
          {peutCopier && (
            <Button variante="secondaire" onClick={() => setCopie(true)}>
              <Copy aria-hidden className="size-4" />
              {t('Copier')}
            </Button>
          )}
          <Button
            variante="secondaire"
            title={
              pile.videParCalcul && pile.entrees.length === 0
                ? t('Rien à annuler depuis le dernier calcul')
                : t('Annuler (Ctrl+Z)')
            }
            disabled={!peutAnnuler}
            onClick={() => void annuler()}
          >
            <Undo2 aria-hidden className="size-4" />
            {t('Annuler')}
          </Button>
        </div>
        {mention}
      </div>
      {dialogue}
      {finances && projet.totaux && (
        <TotauxProjetRegion totaux={projet.totaux} hrefCouts={hrefCouts} />
      )}
      <DispositionGantt
        etat={disposition}
        propsTableau={{
          ref: zoneTableau,
          onContextMenu: surMenuNavigateur('tableau'),
          'aria-label': t('Tableau du Gantt'),
          className: g ? 'cursor-grabbing select-none' : '',
        }}
        propsCalendrier={{
          ref: refZone,
          onKeyDown: surTouche,
          onContextMenu: surMenuNavigateur('calendrier'),
          'aria-label': t('Calendrier du Gantt'),
          className: 'pl-2',
        }}
        tableau={
          <Table
            compact
            legende={t('Éléments du projet')}
            poigneeLargeur={poigneeColonne(disposition)}
            colonnes={disposition.colonnes(
              colonnes(
                poignee,
                chevron,
                projet.peut_ecrire
                  ? (element) => void ouvrir(element.id, lignes, projet.peut_ecrire, 'tableau')
                  : null,
                (sp) =>
                  sousProjetsEcrits.has(sp.id)
                    ? () => {
                        if (!edition) {
                          origine.current = 'tableau';
                          setEdition({ kind: 'projet', id: sp.id });
                        }
                      }
                    : null,
                client,
                finances,
                projet.peut_ecrire
                  ? (element, assignation) => {
                      if (edition) return;
                      origine.current = 'tableau';
                      setEdition({
                        kind: 'assignation',
                        assignation,
                        activite: element.nom,
                        regul: chargeDepuisTauxPermise(element.mode ?? ''),
                        autoPermise: imputationAutoPermise(element.mode ?? ''),
                        equipe: element.mode === 'EQUIPE',
                        enveloppe: enveloppeAuDessus(elements, element.id),
                        projetId: projet.id,
                      });
                    }
                  : null,
                libelles.code_imputation,
              ),
            )}
            attributsLigne={attributsLigne}
            sansRessource={(l) =>
              l.genre === 'element'
                ? l.element.type !== 'jalon' && l.element.sans_ressource === true
                : l.genre === 'sous-projet' && l.sousProjet.sans_ressource === true
            }
            groupe={ligneDeGroupe}
            lignes={lignes}
            cle={cleLigne}
          />
        }
        calendrier={
          <GanttSvg
            lignes={lignes}
            dependances={dependances}
            plage={plage}
            zoom={zoom}
            aujourdhui={aujourdhui}
            initiales={initiales}
            joursRouges={joursRouges}
            client={client}
            noms={noms}
            liensExternes={estModele ? undefined : liensExternes}
            onOuvrirLienExterne={(lien) => {
              if (edition || !lien.peut_modifier) return;
              const apres = lien.sens === 'apres';
              origine.current = 'calendrier';
              setEdition({
                kind: 'dependance',
                externe: lien,
                dependance: {
                  id: lien.id,
                  predecesseur_id: apres ? (lien.autre?.element_id ?? 0) : lien.element_id,
                  successeur_id: apres ? lien.element_id : (lien.autre?.element_id ?? 0),
                  type: lien.type,
                  delai: lien.delai,
                  drapeaux: lien.drapeaux,
                },
              });
            }}
            clavier={{
              active: actif,
              onActiver: activer,
              onOuvrir: (id) => void ouvrir(id, lignes, projet.peut_ecrire),
            }}
            gestes={
              estModele
                ? undefined
                : {
                    peutEcrire: projet.peut_ecrire,
                    contours: contours.parElement,
                    onGeste: envoyerGeste,
                    onLien: creerLien,
                    onOuvrirLien: (id) => {
                      const dependance = dependances.find((d) => d.id === id);
                      if (dependance && !edition) {
                        origine.current = 'calendrier';
                        setEdition({ kind: 'dependance', dependance });
                      }
                    },
                  }
            }
          />
        }
      >
        <div data-annonce-gantt aria-live="polite" className="sr-only">
          {ligneActive
            ? `${nomAccessible(ligneActive, client, lignes, noms) ?? ''}${
                ligneActive.genre === 'element'
                  ? texteSurcharge(joursRouges.get(ligneActive.element.id) ?? [])
                  : ''
              }`
            : ''}
        </div>
      </DispositionGantt>
      <ContextMenu.Root onOpenChange={(o) => !o && setMenu(null)}>
        <ContextMenu.Trigger asChild>
          <span ref={declencheur} aria-hidden className="hidden" />
        </ContextMenu.Trigger>
        <ContextMenu.Portal>
          <ContextMenu.Content
            onCloseAutoFocus={(e) => {
              e.preventDefault();
              if (creationPrevue.current) creationPrevue.current = false;
              else rendreFocusOrigine();
            }}
            className="z-50 min-w-56 rounded-ui border border-bordure bg-surface p-1 text-normal text-texte-fort shadow-ui"
          >
            {menu &&
              entreesMenu(menu.type).map((entree) => (
                <ContextMenu.Item
                  key={entree}
                  onSelect={() => {
                    const corps = corpsCreation(elements, menu.id, entree);
                    if (!corps) return;
                    creationPrevue.current = true;
                    setCreation({
                      entree,
                      parent: elements.find((x) => x.id === menu.id)?.nom ?? '',
                      corps,
                    });
                  }}
                  className="flex h-8 cursor-default items-center rounded-ui px-3 whitespace-nowrap select-none focus-visible:outline-offset-[-2px] data-[highlighted]:bg-accent-bg data-[highlighted]:text-texte"
                >
                  {libelleEntree(entree)}
                </ContextMenu.Item>
              ))}
          </ContextMenu.Content>
        </ContextMenu.Portal>
      </ContextMenu.Root>
      {creation && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && fermerCreation()}
          titre={libelleEntree(creation.entree)}
          description={
            creation.entree === 'activite'
              ? t('Saisissez le nom de l’activité.')
              : creation.entree === 'jalon'
                ? t('Saisissez le nom du jalon.')
                : t('Saisissez le nom de la sous-activité de {0}.', creation.parent)
          }
        >
          <FormulaireNom
            libelle={t('Créer')}
            projetId={projetId}
            chemin={`/api/projets/${projetId}/${creation.entree === 'jalon' ? 'jalons' : 'activites'}`}
            corps={creation.corps}
            avecChargeVendue={creation.entree !== 'jalon'}
            onSucces={apresCreation}
            onAnnuler={fermerCreation}
          />
        </Dialog>
      )}
      {copie && (
        <DialogueCopie
          source={{ id: projetId, nom, date_debut: projet.date_debut }}
          depuisModele={false}
          admin={admin}
          onFermer={() => setCopie(false)}
        />
      )}
      {edition?.kind === 'activite' && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && fermerEdition()}
          titre={t('Modifier l’activité')}
          ample
          description={t('Modifiez {0}.', edition.activite.nom)}
        >
          <FormulaireActivite
            activite={edition.activite}
            projetId={projetId}
            ciblePriorite={edition.ciblePriorite === true}
            onChangement={apresChangement}
            onSucces={apresEdition}
            onAnnuler={fermerEdition}
          />
        </Dialog>
      )}
      {edition?.kind === 'assignation' && (
        <DialogueModifAssignation
          id={edition.assignation.id}
          charge={edition.assignation.charge_assignee}
          taux={edition.assignation.taux}
          nomRessource={nomUtilisateur(edition.assignation.nom)}
          nomActivite={edition.activite}
          regul={edition.regul}
          equipe={edition.equipe}
          enveloppe={edition.enveloppe}
          autoPermise={edition.autoPermise}
          projetId={edition.projetId}
          onSucces={apresEdition}
          onFermer={fermerEdition}
        />
      )}
      {edition?.kind === 'dependance' && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && !suppression && fermerEdition()}
          titre={t('Modifier la dépendance')}
          description={
            edition.externe
              ? t(
                  '{0} Modifiez le type et le délai.',
                  descriptionLienExterne(
                    edition.externe,
                    elements.find((e) => e.id === edition.externe!.element_id)?.nom ?? '',
                  ),
                )
              : t('Modifiez le type et le délai.')
          }
        >
          <FormulaireModifDependance
            id={edition.dependance.id}
            type={edition.dependance.type}
            delai={edition.dependance.delai}
            onSucces={apresEdition}
            onAnnuler={fermerEdition}
            onSupprimer={() => {
              const d = edition.dependance;
              const ext = edition.externe;
              const nom = (id: number) =>
                elements.find((e) => e.id === id)?.nom ?? ext?.autre?.nom ?? t('un autre projet');
              setSuppression({
                nom: t('la dépendance {0} → {1}', nom(d.predecesseur_id), nom(d.successeur_id)),
                dependance: d,
                externe: ext,
              });
            }}
          />
        </Dialog>
      )}
      {suppression && (
        <Confirmation
          nom={suppression.nom}
          action={() => api(`/api/dependances/${suppression.dependance.id}`, { method: 'DELETE' })}
          onSucces={() => {
            setAnnule(false);
            // Un lien vers un autre projet ne s'annule pas depuis ce projet : pas d'entrée dans la pile.
            if (!suppression.externe) {
              pile.empiler(inverseLienSupprime(projetId, suppression.dependance));
            }
            setSuppression(null);
            apresEdition();
          }}
          onAnnuler={() => setSuppression(null)}
        />
      )}
      {edition?.kind === 'projet' && (
        <DialogueModifProjet
          projetId={edition.id}
          onFermer={fermerEdition}
          onSucces={() => {
            fermerEdition();
            recharger();
            rechargerProjets();
          }}
        />
      )}
      {edition?.kind === 'jalon' && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && fermerEdition()}
          titre={t('Modifier le jalon')}
          description={t('Modifiez {0}.', edition.jalon.nom)}
        >
          <FormulaireJalon
            jalon={edition.jalon}
            projetId={projetId}
            onChangement={apresChangement}
            onSucces={apresEdition}
            onAnnuler={fermerEdition}
          />
        </Dialog>
      )}
    </section>
  );
}

import { nomUtilisateur, t } from '../langue';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { chargeDepuisTauxPermise, imputationAutoPermise } from '../chargeTaux';
import { CelluleCout } from '../gantt/CelluleCout';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../auth';
import { DialogueCalcul, type ReponseCalcul } from '../calcul/DialogueCalcul';
import { peutCalculer } from '../calcul/dernier';
import { lignesAvertissements } from '../calcul/logique';
import { MentionDernierCalcul, useDernierCalcul } from '../calcul/MentionDernierCalcul';
import { nomsAssignations } from '../calcul/noms';
import { Layout } from '../components/Layout';
import { api } from '../api';
import { Badge } from '../components/Badge';
import { BoutonIcone } from '../components/BoutonIcone';
import { Button } from '../components/Button';
import { Dialog } from '../components/Dialog';
import { Chargement, Vide } from '../components/Etat';
import { Notification } from '../components/Notification';
import { Table, type Colonne } from '../components/Table';
import {
  joursAccueil,
  lignesAccueil,
  nomsElementsCharges,
  optionsRessources,
  parametresRessource,
  projetsVisibles,
  rechercheRessource,
  type ProjetAccueil,
} from '../accueil/logique';
import { BoutonsZoom } from '../gantt/BoutonsZoom';
import { CaseInitiales } from '../gantt/CaseInitiales';
import { CelluleNotes } from '../gantt/CelluleNotes';
import { Drapeaux } from '../gantt/Drapeaux';
import {
  DispositionGantt,
  MenuColonnes,
  poigneeColonne,
  useDispositionGantt,
} from '../gantt/DispositionGantt';
import { CLASSE_CELLULE_DRAPEAUX, CLASSE_ENTETE_DRAPEAUX, CLASSE_NOM_MAX } from '../gantt/largeurs';
import { dateLocale, lireInitiales, lireZoom } from '../gantt/echelle';
import {
  GanttSvg,
  datesLigne,
  type DependanceGantt,
  type AssignationGantt,
  type ElementGantt,
  type LigneSvg,
} from '../gantt/GanttSvg';
import { CelluleRessources } from '../gantt/CelluleRessources';
import { enveloppeAuDessus } from './projet/Enveloppe';
import type { Enveloppe } from '../enveloppe';
import { DialogueModifAssignation } from './projet/DialogueModifAssignation';
import { formaterAvancement, formaterDate, formaterNombre, VIDE } from '../gantt/libelles';
import { montantsProjet } from '../droits';
import { formaterJours } from '../gantt/vendu';
import { calculerPlage, etendrePlage } from '../gantt/plage';
import { useLargeur } from '../gantt/useLargeur';
import { libellesProjets } from '../projets/libelle';
import { useOrdreProjets } from '../projets/OrdreProjets';
import { indentation, sousProjets, type LigneArbre } from '../projets/arbre';
import { useAnnuaire } from '../annuaire';
import { Select } from '../components/Select';
import type { LienExterne } from '../gantt/reperes';
import { useJoursRouges } from '../gantt/useJoursRouges';
import { ligneArbreDeGroupe, sansRessourceDeLigne } from '../gantt/sansRessource';
import { Link, navigate, usePath, useSearch } from '../router';
import { PlanningRessource } from './PlanningRessource';
import { useListe } from './projet/commun';
import {
  FormulaireActivite,
  FormulaireJalon,
  type ActiviteDetail,
  type JalonDetail,
} from './projet/FormulairesEdition';
import { useLibelles } from '../libelles';

/** Dialogue de modification ouvert depuis le tableau (D-127 (6)). */
type Edition =
  | { kind: 'activite'; activite: ActiviteDetail; projetId: number }
  | { kind: 'jalon'; jalon: JalonDetail; projetId: number }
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

type Contenu =
  | { statut: 'chargement' }
  | { statut: 'erreur' }
  | { statut: 'ok'; elements: ElementGantt[]; dependances: DependanceGantt[] };

type LigneEcran =
  | LigneArbre<ProjetAccueil, ElementGantt>
  | { type: 'message'; cle: string; texte: string; profondeur: number };

interface ReponseGantt {
  elements?: ElementGantt[];
  dependances?: DependanceGantt[];
  liens_externes?: LienExterne[];
}

/** Dépendances internes du projet et liens vers un autre projet (flèche ordinaire, sans dialogue, D-305). */
function dependancesDe(g: ReponseGantt): DependanceGantt[] {
  const externes = (g.liens_externes ?? []).flatMap((l): DependanceGantt[] => {
    if (!l.autre) return [];
    const apres = l.sens === 'apres';
    return [
      {
        id: l.id,
        predecesseur_id: apres ? l.autre.element_id : l.element_id,
        successeur_id: apres ? l.element_id : l.autre.element_id,
        type: l.type,
        delai: l.delai,
        drapeaux: l.drapeaux,
      },
    ];
  });
  return [...(g.dependances ?? []), ...externes];
}

const cleLigne = (l: LigneEcran) =>
  l.type === 'projet' ? `p${l.projet.id}` : l.type === 'element' ? `e${l.element.id}` : l.cle;

function ligneSvg(l: LigneEcran): LigneSvg {
  if (l.type === 'projet') {
    const p = l.projet;
    return {
      genre: 'sous-projet',
      sousProjet: {
        id: p.id,
        code: p.code,
        nom: p.nom,
        debut_planifie: p.debut_planifie,
        fin_planifiee: p.fin_planifiee,
        clos: false,
        ...(p.sans_ressource === undefined ? {} : { sans_ressource: p.sans_ressource }),
      },
    };
  }
  if (l.type === 'element') return { genre: 'element', element: l.element };
  return { genre: 'vide', cle: l.cle };
}

const datesElement = (l: LigneEcran) =>
  l.type === 'element' ? datesLigne({ genre: 'element', element: l.element }) : null;

function GanttGlobal() {
  const [etat, rechargerProjets] = useListe<ProjetAccueil[]>('/api/projets');
  const [calcul, setCalcul] = useState(false);
  const [edition, setEdition] = useState<Edition | null>(null);
  const [erreurEdition, setErreurEdition] = useState<'chargement' | 'absent' | null>(null);
  const [chargementEdition, setChargementEdition] = useState(false);
  const [succes, setSucces] = useState(false);
  const [avertissements, setAvertissements] = useState<string[]>([]);
  const [aujourdhui] = useState(() => dateLocale(new Date()));
  const chemin = usePath();
  const recherche = useSearch();
  const zoom = lireZoom(recherche.get('zoom'));
  const initiales = lireInitiales(recherche.get('initiales'));
  const [largeurSvg, zoneSvg] = useLargeur();
  const { etat: auth } = useAuth();
  const role = auth.statut === 'connecte' ? auth.user.role : undefined;
  const disposition = useDispositionGantt('accueil', { vendu: montantsProjet(role, true) });
  const mots = useLibelles();
  // Calcul global (D-318 points 5 et 7) : bouton et mention selon le rôle.
  const calculPermis = peutCalculer(role);
  const dernierCalcul = useDernierCalcul(calculPermis);
  // Projets dépliés : aucun au chargement (D-502).
  const [ouverts, setOuverts] = useState<Set<number>>(new Set());
  const [contenus, setContenus] = useState<Map<number, Contenu>>(new Map());
  const demandes = useRef<Set<number>>(new Set());
  const tous = useMemo(() => (etat.statut === 'ok' ? etat.donnees : []), [etat]);
  const visibles = useMemo(() => projetsVisibles(tous), [tous]);
  const idsVisibles = useMemo(() => new Set(visibles.map((p) => p.id)), [visibles]);
  const ordre = useOrdreProjets(tous, idsVisibles, rechargerProjets, { sansBoutons: true });
  // Un rechargement réussi des projets efface l'erreur d'ouverture d'un élément (D-131).
  useEffect(() => {
    if (etat.statut === 'ok') setErreurEdition(null);
  }, [etat]);

  const chargerContenu = useCallback((id: number) => {
    if (demandes.current.has(id)) return;
    demandes.current.add(id);
    const mettre = (c: Contenu) => setContenus((m) => new Map(m).set(id, c));
    mettre({ statut: 'chargement' });
    api<ReponseGantt>(`/api/projets/${id}/gantt`)
      .then((g) =>
        mettre({ statut: 'ok', elements: g.elements ?? [], dependances: dependancesDe(g) }),
      )
      .catch(() => {
        demandes.current.delete(id);
        mettre({ statut: 'erreur' });
      });
  }, []);

  const basculer = (id: number) => {
    const ouvert = ouverts.has(id);
    setOuverts((o) => {
      const n = new Set(o);
      if (ouvert) n.delete(id);
      else n.add(id);
      return n;
    });
    if (!ouvert) chargerContenu(id);
  };

  const toutOuvert = visibles.length > 0 && visibles.every((p) => ouverts.has(p.id));
  const basculerTout = () => {
    if (toutOuvert) {
      setOuverts(new Set());
      return;
    }
    setOuverts(new Set(visibles.map((p) => p.id)));
    visibles.forEach((p) => chargerContenu(p.id));
  };

  const elementsCharges = useMemo(() => {
    const m = new Map<number, ElementGantt[]>();
    for (const [id, c] of contenus) if (c.statut === 'ok') m.set(id, c.elements);
    return m;
  }, [contenus]);
  // D-312 : jours rouges des projets affichés, comme le Gantt d'un projet (GET /travail par projet en surcharge).
  const joursRouges = useJoursRouges(elementsCharges);

  /** Après un calcul : ancien contenu gardé jusqu'à l'arrivée du nouveau, seuls les dépliés sont relus. */
  const rechargerContenus = () => {
    demandes.current = new Set(ouverts);
    setContenus((m) => new Map([...m].filter(([id]) => ouverts.has(id))));
    for (const id of ouverts) {
      api<ReponseGantt>(`/api/projets/${id}/gantt`)
        .then((g) =>
          setContenus((m) =>
            new Map(m).set(id, {
              statut: 'ok',
              elements: g.elements ?? [],
              dependances: dependancesDe(g),
            }),
          ),
        )
        .catch(() => {
          demandes.current.delete(id);
          setContenus((m) => new Map(m).set(id, { statut: 'erreur' }));
        });
    }
  };

  /** Ouvre le dialogue de modification d'un élément du projet `projetId` (valeurs lues à l'ouverture). */
  const modifierElement = async (projetId: number, element: ElementGantt) => {
    if (edition || chargementEdition) return;
    setErreurEdition(null);
    setChargementEdition(true);
    try {
      if (element.type === 'jalon') {
        const liste = await api<JalonDetail[]>(`/api/projets/${projetId}/jalons`);
        const jalon = liste.find((j) => j.id === element.id);
        if (jalon) setEdition({ kind: 'jalon', jalon, projetId });
        else setErreurEdition('absent');
      } else {
        const liste = await api<ActiviteDetail[]>(`/api/projets/${projetId}/activites`);
        const activite = liste.find((a) => a.id === element.id);
        if (activite) setEdition({ kind: 'activite', activite, projetId });
        else setErreurEdition('absent');
      }
    } catch {
      setErreurEdition('chargement');
    } finally {
      setChargementEdition(false);
    }
  };
  const fermerEdition = () => setEdition(null);
  /** Après enregistrement : projets puis éléments des projets dépliés relus (repli conservé). */
  const apresEdition = () => {
    fermerEdition();
    rechargerProjets();
    rechargerContenus();
  };

  const apresCalcul = async (reponse: ReponseCalcul) => {
    setCalcul(false);
    dernierCalcul.relire();
    setSucces(true);
    setAvertissements([]);
    rechargerProjets();
    rechargerContenus();
    if (reponse.avertissements.some((a) => a.code === 'reste_non_pose')) {
      const noms = await nomsAssignations(reponse.projets);
      setAvertissements(lignesAvertissements(reponse.avertissements, noms));
    }
  };

  const lignes = useMemo(() => {
    const message = (p: ProjetAccueil, profondeur: number): LigneEcran | null => {
      const c = contenus.get(p.id);
      const texte =
        !c || c.statut === 'chargement'
          ? t('Chargement du contenu…')
          : c.statut === 'erreur'
            ? t('Impossible de charger le contenu du projet.')
            : c.elements.length === 0 && sousProjets(visibles, p.id).length === 0
              ? t('Aucune activité ni jalon.')
              : null;
      return texte ? { type: 'message', cle: `m${p.id}`, texte, profondeur: profondeur + 1 } : null;
    };
    return lignesAccueil(tous, ouverts, elementsCharges).flatMap<LigneEcran>((l) => {
      if (l.type !== 'projet' || !ouverts.has(l.projet.id)) return [l];
      const m = message(l.projet, l.profondeur);
      return m ? [l, m] : [l];
    });
  }, [tous, visibles, ouverts, contenus, elementsCharges]);

  const projetDeElement = new Map<number, number>();
  for (const [idProjet, liste] of elementsCharges) {
    for (const e of liste) projetDeElement.set(e.id, idProjet);
  }
  const libelles = libellesProjets(visibles);
  const peutEcrire = new Set(visibles.filter((p) => p.peut_ecrire).map((p) => p.id));

  if (etat.statut === 'chargement') return <Chargement libelle={t('Chargement des projets…')} />;
  if (etat.statut === 'erreur') {
    return <Notification type="erreur">{t('Impossible de charger les projets.')}</Notification>;
  }
  if (visibles.length === 0) return <Vide>{t('Aucun projet à afficher.')}</Vide>;

  /** Valeur d'une colonne ajoutée (D-216 (6)) : lignes d'éléments seulement, lignes de projet vides. */
  const valeurElement =
    <R extends ReactNode = string>(f: (e: ElementGantt) => R) =>
    (l: LigneEcran): R | string =>
      l.type === 'element' ? f(l.element) : '';
  /** Charge, avancement, réel : activité, valeur ; jalon, « — » (3b point 2). */
  const chargeActivite = (f: (e: ElementGantt) => string) =>
    valeurElement((e) => (e.type === 'activite' ? f(e) : VIDE));
  /** Vendu et Marge (D-149 (8b)) : activité d'un projet que l'utilisateur écrit, ou contrôleur ; sinon vide. */
  const vendu = (f: (e: ElementGantt) => number | null | undefined) =>
    valeurElement((e) => {
      const idProjet = projetDeElement.get(e.id);
      return e.type === 'activite' &&
        idProjet !== undefined &&
        montantsProjet(role, peutEcrire.has(idProjet))
        ? formaterJours(f(e) ?? null)
        : '';
    });
  const colonnesAjoutees: (Colonne<LigneEcran> & { id: string })[] = [
    {
      id: 'charge',
      titre: t('Charge'),
      cellule: chargeActivite((e) => formaterNombre(e.charge_assignee ?? null)),
    },
    {
      id: 'avancement',
      titre: t('Avancement'),
      cellule: chargeActivite((e) => formaterAvancement(e.avancement ?? null)),
    },
    {
      id: 'reel',
      titre: t('Réel'),
      cellule: chargeActivite((e) => formaterNombre(e.charge_reelle ?? null)),
    },
    { id: 'vendu', titre: t('Vendu'), cellule: vendu((e) => e.charge_vendue) },
    {
      id: 'marge',
      titre: t('Marge'),
      cellule: vendu((e) => e.marge),
      // Clé absente sur un projet en lecture (D-149 (4)) : jamais en couleur flag.
      classeCelluleLigne: (l) =>
        l.type === 'element' && (l.element.marge ?? 0) < 0 ? 'text-flag' : '',
    },
    {
      id: 'otp',
      titre: mots.code_imputation,
      cellule: valeurElement((e) => (e.type === 'activite' ? (e.otp_effectif ?? VIDE) : '')),
    },
    {
      id: 'cout_planifie',
      titre: t('Coût planifié'),
      cellule: valeurElement((e) =>
        e.type === 'activite' ? (
          <CelluleCout montant={e.cout_planifie} manquant={e.taux_manquant} />
        ) : (
          ''
        ),
      ),
    },
    {
      id: 'cout_reel',
      titre: t('Coût à terminaison'),
      cellule: valeurElement((e) =>
        e.type === 'activite' ? (
          <CelluleCout montant={e.cout_reel} manquant={e.taux_manquant} />
        ) : (
          ''
        ),
      ),
    },
  ];
  const colonnes = disposition.colonnes<LigneEcran>([
    {
      id: 'nom',
      titre: t('Nom'),
      cellule: (l) => {
        if (l.type === 'message') {
          return (
            <span className="text-texte-second" style={indentation(l.profondeur, true, true)}>
              {l.texte}
            </span>
          );
        }
        if (l.type === 'element') {
          const idProjet = projetDeElement.get(l.element.id);
          const modifiable = idProjet !== undefined && peutEcrire.has(idProjet);
          return (
            // Ligne de texte (nom puis badge) ; dans une colonne réglée, rangée flexible pour tronquer le nom.
            <span
              className="in-data-cadre:flex in-data-cadre:items-center"
              style={indentation(l.profondeur, true, true)}
            >
              {modifiable ? (
                <button
                  type="button"
                  title={l.element.nom}
                  disabled={chargementEdition}
                  onClick={() => void modifierElement(idProjet, l.element)}
                  className={`inline-block min-w-0 ${CLASSE_NOM_MAX} cursor-pointer truncate text-left align-middle text-accent underline focus-visible:rounded-ui disabled:cursor-wait disabled:opacity-60`}
                >
                  {l.element.nom}
                </button>
              ) : (
                <span
                  title={l.element.nom}
                  className={`inline-block min-w-0 ${CLASSE_NOM_MAX} truncate align-middle`}
                >
                  {l.element.nom}
                </span>
              )}
              {l.element.type === 'jalon' && (
                <>
                  {' '}
                  <span className="ml-2 shrink-0 align-middle">
                    <Badge statut="neutre">{t('Jalon')}</Badge>
                  </span>
                </>
              )}
            </span>
          );
        }
        const p = l.projet;
        const ouvert = ouverts.has(p.id);
        return (
          <span
            className="flex items-center gap-2"
            style={indentation(l.profondeur)}
            {...ordre.zoneDepot(p.id)}
          >
            {ordre.controles(p, true)}
            <BoutonIcone
              serre
              libelle={`${ouvert ? t('Replier') : t('Déplier')} ${p.nom}`}
              icone={ouvert ? ChevronDown : ChevronRight}
              aria-expanded={ouvert}
              onClick={() => basculer(p.id)}
            />
            <Link
              to={`/projets/${p.id}`}
              title={libelles.get(p.id)?.titre ?? p.code}
              className={`block min-w-0 ${CLASSE_NOM_MAX} truncate text-accent underline`}
            >
              {libelles.get(p.id)?.texte ?? p.nom}
            </Link>
          </span>
        );
      },
    },
    {
      id: 'debut',
      titre: t('Début'),
      cellule: (l) =>
        l.type === 'projet'
          ? formaterDate(l.projet.debut_planifie)
          : l.type === 'element'
            ? formaterDate(datesElement(l)?.debut ?? null)
            : null,
    },
    {
      id: 'fin',
      titre: t('Fin'),
      cellule: (l) =>
        l.type === 'projet'
          ? formaterDate(l.projet.fin_planifiee)
          : l.type === 'element'
            ? formaterDate(datesElement(l)?.fin ?? null)
            : null,
    },
    {
      id: 'ressources',
      titre: t('Ressources'),
      serree: true, // comme le Gantt d'un projet : texte de l'en-tête entier à 96 px (D-385)
      cellule: (l) =>
        l.type === 'element' && l.element.type === 'activite' ? (
          <CelluleRessources
            assignations={l.element.assignations}
            nomActivite={l.element.nom}
            modifier={
              peutEcrire.has(projetDeElement.get(l.element.id) ?? -1)
                ? (a) =>
                    !edition &&
                    setEdition({
                      kind: 'assignation',
                      assignation: a,
                      activite: l.element.nom,
                      regul: chargeDepuisTauxPermise(l.element.mode ?? ''),
                      autoPermise: imputationAutoPermise(l.element.mode ?? ''),
                      equipe: l.element.mode === 'EQUIPE',
                      enveloppe: enveloppeAuDessus(
                        [...elementsCharges.values()].flat(),
                        l.element.id,
                      ),
                      projetId: projetDeElement.get(l.element.id) ?? -1,
                    })
                : null
            }
          />
        ) : null,
    },
    ...colonnesAjoutees,
    {
      id: 'notes',
      titre: t('Notes'),
      titreCellule: (l) => (l.type === 'element' ? (l.element.notes ?? undefined) : undefined),
      cellule: (l) => (l.type === 'element' ? <CelluleNotes notes={l.element.notes} /> : null),
    },
    {
      id: 'drapeaux',
      titre: t('Drapeaux'),
      classeEntete: CLASSE_ENTETE_DRAPEAUX,
      classeCellule: CLASSE_CELLULE_DRAPEAUX,
      cellule: (l) =>
        l.type === 'element' &&
        (l.element.drapeaux.length > 0 || l.element.engagement_depasse === true) ? (
          <Drapeaux
            drapeaux={l.element.drapeaux}
            engagementClient={l.element.engagement_depasse === true}
          />
        ) : null,
    },
  ]);

  const lignesGantt = lignes.map(ligneSvg);
  // Un lien entre deux projets figure dans la réponse des deux : dédoublonné par id (D-305).
  const dependances = [
    ...new Map(
      visibles
        .flatMap((p) => {
          const c = contenus.get(p.id);
          return ouverts.has(p.id) && c?.statut === 'ok' ? c.dependances : [];
        })
        .map((d) => [d.id, d] as const),
    ).values(),
  ];
  const calcule = visibles.some((p) => p.debut_planifie && p.fin_planifiee);
  const plage = etendrePlage(
    calculerPlage({ ...joursAccueil(visibles, elementsCharges), aujourdhui }),
    largeurSvg,
    zoom,
  );

  return (
    <section aria-label={t('Gantt global')} className="flex flex-col gap-4">
      {!calcule && (
        <Notification type="info">
          {t('Planning non calculé : aucune date planifiée pour les projets affichés.')}
        </Notification>
      )}
      {succes && <Notification type="succes">{t('Planning calculé.')}</Notification>}
      {ordre.alerte}
      {ordre.succes}
      {erreurEdition === 'chargement' && (
        <Notification type="erreur">
          {t('Impossible de charger l’élément à modifier.')}
        </Notification>
      )}
      {erreurEdition === 'absent' && (
        <Notification type="erreur">{t('Élément introuvable.')}</Notification>
      )}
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
      {calcul && (
        <DialogueCalcul
          noms={nomsElementsCharges(elementsCharges)}
          onSucces={apresCalcul}
          onFermer={() => setCalcul(false)}
        />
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
            projetId={edition.projetId}
            onChangement={() => {
              rechargerProjets();
              rechargerContenus();
            }}
            onSucces={apresEdition}
            onAnnuler={fermerEdition}
          />
        </Dialog>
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
            projetId={edition.projetId}
            onChangement={() => {
              rechargerProjets();
              rechargerContenus();
            }}
            onSucces={apresEdition}
            onAnnuler={fermerEdition}
          />
        </Dialog>
      )}
      <div className="flex flex-wrap items-center gap-4">
        <BoutonsZoom zoom={zoom} chemin={chemin} />
        <CaseInitiales actif={initiales} chemin={chemin} />
        <MenuColonnes etat={disposition} />
        {calculPermis && (
          <Button variante="secondaire" onClick={() => setCalcul(true)}>
            {t('Calculer')}
          </Button>
        )}
        <Button variante="secondaire" onClick={basculerTout}>
          {toutOuvert ? t('Tout replier') : t('Tout déplier')}
        </Button>
        {calculPermis && <MentionDernierCalcul lu={dernierCalcul.lu} />}
      </div>
      <DispositionGantt
        etat={disposition}
        propsTableau={{ 'aria-label': t('Tableau du Gantt global') }}
        propsCalendrier={{ ref: zoneSvg, 'aria-label': t('Calendrier du Gantt global') }}
        tableau={
          <Table
            compact
            legende={t('Projets')}
            colonnes={colonnes}
            lignes={lignes}
            cle={cleLigne}
            sansRessource={(l) => l.type !== 'message' && sansRessourceDeLigne(l)}
            groupe={(l) => l.type !== 'message' && ligneArbreDeGroupe(l)}
            poigneeLargeur={poigneeColonne(disposition)}
          />
        }
        calendrier={
          <GanttSvg
            lignes={lignesGantt}
            dependances={dependances}
            plage={plage}
            zoom={zoom}
            aujourdhui={aujourdhui}
            initiales={initiales}
            noms={nomsElementsCharges(elementsCharges)}
            joursRouges={joursRouges}
            client
          />
        }
      />
    </section>
  );
}

/** Liste « Planning de » et vue choisie : Gantt global ou planning d'une ressource (D-157 (5)). */
function CorpsAccueil() {
  const annuaire = useAnnuaire();
  const chemin = usePath();
  const recherche = useSearch();
  const options = useMemo(() => optionsRessources(annuaire ?? []), [annuaire]);
  const { ressource, corrige } = parametresRessource(
    recherche,
    options.map((o) => o.id),
  );
  // Adresse corrigée sans rechargement, une fois l'annuaire connu.
  const corrigeEffectif = annuaire !== null && corrige;
  useEffect(() => {
    if (corrigeEffectif)
      navigate(`${chemin}${rechercheRessource(recherche, null)}`, { replace: true });
  }, [corrigeEffectif, chemin, recherche]);

  if (annuaire === null && recherche.has('ressource')) {
    return <Chargement libelle={t('Chargement des projets…')} />;
  }
  return (
    <>
      {annuaire !== null && (
        <div className="flex items-end gap-4">
          <Select
            label={t('Planning de')}
            className="w-56"
            value={ressource === null ? '' : String(ressource)}
            onChange={(e) => {
              const v = e.target.value;
              navigate(`${chemin}${rechercheRessource(recherche, v === '' ? null : Number(v))}`);
            }}
            options={[
              { value: '', label: t('Tous les projets') },
              ...options.map((o) => ({ value: String(o.id), label: o.nom })),
            ]}
          />
        </div>
      )}
      {ressource === null ? <GanttGlobal /> : <PlanningRessource key={ressource} id={ressource} />}
    </>
  );
}

export function Accueil() {
  const { etat } = useAuth();
  const user = etat.statut === 'connecte' ? etat.user : null;
  return (
    <Layout titre={t('Accueil')}>
      <div className="flex flex-col gap-4">{user && <CorpsAccueil />}</div>
    </Layout>
  );
}

import { formaterDate } from '../gantt/libelles';
import { t } from '../langue';
import * as Tabs from '@radix-ui/react-tabs';
import { ChevronDown, ChevronRight, Copy, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { aDroitsDeChef, api, ApiError } from '../api';
import { useAnnuaire, type EntreeAnnuaire } from '../annuaire';
import { useAuth } from '../auth';
import { BoutonIcone } from '../components/BoutonIcone';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Confirmation } from '../components/Confirmation';
import { Dialog, useDialoguePret, useEnvoiEnCours, useFermeture } from '../components/Dialog';
import { Chargement, Vide } from '../components/Etat';
import { ChampDate } from '../components/ChampDate';
import { Field } from '../components/Field';
import { Layout } from '../components/Layout';
import { Notification } from '../components/Notification';
import { Onglets } from '../components/Onglets';
import { Select } from '../components/Select';
import { Table, type Colonne } from '../components/Table';
import { dateLocale } from '../gantt/echelle';
import { ChampOtp } from '../components/ChampOtp';
import { aideOtp, heriteDe, otpSaisi, type OtpLecture } from '../couts';
import { Link, navigate, usePath, useSearch } from '../router';
import {
  aplatir,
  indentation,
  optionsProjetParent,
  sousProjets,
  type ElementArbre,
  type LigneArbre,
} from '../projets/arbre';
import { useOrdreProjets } from '../projets/OrdreProjets';
import { SelecteurProjet } from '../projets/SelecteurProjet';
import { CODE_UTILISE, ONGLET, texteRefusCode } from './projet/commun';
import { DialogueCopie, effacerAvisCopie, liensNonCopies } from './projet/DialogueCopie';
import { DialogueModifProjet } from './projet/DialogueModifProjet';
import { GanttProjet } from './projet/GanttProjet';
import { useContours } from './projet/contours';
import { usePileAnnulation } from './projet/annulation';
import { AffectationsProjet } from './projet/AffectationsProjet';
import { HistoriqueProjet } from './projet/HistoriqueProjet';
import { PlanningProjet } from './projet/PlanningProjet';
import { sansRessourceDeLigne } from '../gantt/sansRessource';
import { useMenuControleur } from '../droits';
import { useMonPerimetre } from '../monPerimetre';

export interface Projet {
  id: number;
  code: string;
  nom: string;
  chef_id: number;
  parent_id: number | null;
  rang?: number;
  date_debut: string;
  debut_planifie?: string | null;
  est_modele: boolean;
  peut_ecrire: boolean;
  otp: string | null;
  otp_effectif: string | null;
  otp_source: OtpLecture['otp_source'];
  /** Toujours vrai pour un projet (D-320). */
  sans_ressource?: boolean;
}

type Etat<T> =
  { statut: 'chargement' } | { statut: 'erreur'; message: string } | { statut: 'ok'; donnees: T };

function useChargement<T>(chemin: string, message: string) {
  const [etat, setEtat] = useState<Etat<T>>({ statut: 'chargement' });
  const charger = useCallback(() => {
    api<T>(chemin)
      .then((donnees) => setEtat({ statut: 'ok', donnees }))
      .catch((err) =>
        setEtat({
          statut: 'erreur',
          message:
            err instanceof ApiError && err.status === 404 ? t('Projet introuvable.') : message,
        }),
      );
  }, [chemin, message]);
  useEffect(charger, [charger]);
  return [etat, charger] as const;
}

function Actions({
  onAnnuler,
  enCours,
  libelle,
}: {
  onAnnuler: () => void;
  enCours: boolean;
  libelle: string;
}) {
  useEnvoiEnCours(enCours);
  const fermer = useFermeture(onAnnuler);
  return (
    <div className="flex justify-end gap-2">
      <Button variante="secondaire" onClick={fermer}>
        {t('Annuler')}
      </Button>
      <Button type="submit" enCours={enCours}>
        {libelle}
      </Button>
    </div>
  );
}

function nomDe(annuaire: EntreeAnnuaire[] | null, id: number): string {
  return annuaire?.find((u) => u.id === id)?.nom ?? '…';
}

function FormulaireProjet({
  annuaire,
  projets,
  onCree,
  onAnnuler,
}: {
  annuaire: EntreeAnnuaire[] | null;
  projets: Projet[];
  onCree: () => void;
  onAnnuler: () => void;
}) {
  const { etat } = useAuth();
  const user = etat.statut === 'connecte' ? etat.user : null;
  const admin = user?.role === 'administrateur';
  useDialoguePret(annuaire !== null);
  const [code, setCode] = useState('');
  const [nom, setNom] = useState('');
  const [chef, setChef] = useState(admin ? '' : String(user?.id ?? ''));
  const [debut, setDebut] = useState(() => dateLocale(new Date()));
  const [parent, setParent] = useState('');
  const [otp, setOtp] = useState('');
  // D-225 : aide de la valeur héritée du projet parent choisi.
  const projetParent = projets.find((x) => String(x.id) === parent);
  const aide =
    otp.trim() === '' && projetParent
      ? aideOtp(heriteDe(projetParent, 'projet', projetParent.code))
      : null;
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const optionsParent = [
    { value: '', label: t('Aucun (projet racine)') },
    ...optionsProjetParent(projets),
  ];

  // D-028 : l'administrateur choisit parmi les chefs et administrateurs actifs ; un chef, lui seul.
  const candidats = (annuaire ?? []).filter((u) =>
    admin
      ? u.actif && (u.role === 'administrateur' || aDroitsDeChef(u.role))
      : String(u.id) === String(user?.id),
  );
  const options = [
    ...(admin ? [{ value: '', label: t('Moi (par défaut)') }] : []),
    ...candidats.map((u) => ({ value: String(u.id), label: u.nom })),
  ];

  const soumettre = async (event: FormEvent) => {
    event.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      await api('/api/projets', {
        method: 'POST',
        body: {
          code,
          nom,
          ...(chef ? { chef_id: Number(chef) } : {}),
          date_debut: debut,
          ...(parent ? { parent_id: Number(parent) } : {}),
          ...(otpSaisi(otp) ? { otp: otpSaisi(otp) } : {}),
        },
      });
      onCree();
    } catch (err) {
      // D-083 (9), (14) : texte d'un 422 d'après son seul code.
      const parCode =
        err instanceof ApiError && err.status === 422 ? texteRefusCode(err, 'projet') : null;
      setErreur(
        err instanceof ApiError && err.status === 409
          ? CODE_UTILISE
          : parCode
            ? parCode
            : err instanceof ApiError && (err.status === 400 || err.status === 422)
              ? t('Données invalides : vérifiez le code, le nom, le chef et la date.')
              : err instanceof ApiError && err.status === 403
                ? t('Vous n’avez pas le droit de créer ce projet.')
                : t('Création impossible pour le moment. Réessayez.'),
      );
      setEnCours(false);
    }
  };

  return (
    <form onSubmit={soumettre} className="flex flex-col gap-4">
      {erreur && <Notification type="erreur">{erreur}</Notification>}
      <Field label={t('Code')} required value={code} onChange={(e) => setCode(e.target.value)} />
      <Field label={t('Nom')} required value={nom} onChange={(e) => setNom(e.target.value)} />
      <Select
        label={t('Chef de projet')}
        value={chef}
        onChange={(e) => setChef(e.target.value)}
        options={options}
      />
      <Select
        label={t('Projet parent')}
        value={parent}
        onChange={(e) => setParent(e.target.value)}
        options={optionsParent}
      />
      <ChampDate label={t('Pas avant le')} required value={debut} onChange={setDebut} />
      <ChampOtp valeur={otp} onChange={setOtp} aide={aide} />
      <Actions onAnnuler={onAnnuler} enCours={enCours} libelle={t('Créer')} />
    </form>
  );
}

interface ElementProjet extends ElementArbre {
  debut_planifie?: string | null;
  date_planifiee?: string | null;
}

type Contenu =
  { statut: 'chargement' } | { statut: 'erreur' } | { statut: 'ok'; elements: ElementProjet[] };

type LigneEcran =
  | LigneArbre<Projet, ElementProjet>
  | { type: 'message'; cle: string; texte: string; profondeur: number };

/** Contenu de l'onglet « Projets » (D-247, voir EcranProjets). */
export function ListeProjets() {
  const { etat: auth } = useAuth();
  const peutCreer =
    auth.statut === 'connecte' &&
    (auth.user.role === 'administrateur' || aDroitsDeChef(auth.user.role));
  const annuaire = useAnnuaire();
  const [etat, charger] = useChargement<Projet[]>(
    '/api/projets',
    t('Impossible de charger les projets.'),
  );
  const [dialogue, setDialogue] = useState(false);
  const [aCopier, setACopier] = useState<Projet | null>(null);
  const [aModifier, setAModifier] = useState<Projet | null>(null);
  const [ouverts, setOuverts] = useState<Set<number>>(new Set());
  const [contenus, setContenus] = useState<Map<number, Contenu>>(new Map());
  const demandes = useRef<Set<number>>(new Set());
  const admin = auth.statut === 'connecte' && auth.user.role === 'administrateur';
  const projets = useMemo(() => (etat.statut === 'ok' ? etat.donnees : []), [etat]);
  const visiblesOrdre = useMemo(() => new Set(projets.map((p) => p.id)), [projets]);
  const ordre = useOrdreProjets(projets, visiblesOrdre, charger);

  const chargerContenu = useCallback((id: number) => {
    if (demandes.current.has(id)) return;
    demandes.current.add(id);
    const mettre = (c: Contenu) => setContenus((m) => new Map(m).set(id, c));
    mettre({ statut: 'chargement' });
    api<{ elements: ElementProjet[] }>(`/api/projets/${id}/gantt`)
      .then((g) => mettre({ statut: 'ok', elements: g.elements ?? [] }))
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

  const toutOuvert = projets.length > 0 && projets.every((p) => ouverts.has(p.id));
  const basculerTout = () => {
    if (toutOuvert) {
      setOuverts(new Set());
      return;
    }
    setOuverts(new Set(projets.map((p) => p.id)));
    projets.forEach((p) => chargerContenu(p.id));
  };

  const lignes = useMemo(() => {
    const elements = new Map<number, ElementProjet[]>();
    for (const [id, c] of contenus) if (c.statut === 'ok') elements.set(id, c.elements);
    const message = (p: Projet, profondeur: number): LigneEcran | null => {
      const c = contenus.get(p.id);
      const texte =
        !c || c.statut === 'chargement'
          ? t('Chargement du contenu…')
          : c.statut === 'erreur'
            ? t('Impossible de charger le contenu du projet.')
            : c.elements.length === 0 && sousProjets(projets, p.id).length === 0
              ? t('Aucune activité ni jalon.')
              : null;
      return texte ? { type: 'message', cle: `m${p.id}`, texte, profondeur: profondeur + 1 } : null;
    };
    return aplatir(projets, ouverts, elements).flatMap<LigneEcran>((l) => {
      if (l.type !== 'projet' || !ouverts.has(l.projet.id)) return [l];
      const m = message(l.projet, l.profondeur);
      return m ? [l, m] : [l];
    });
  }, [projets, ouverts, contenus]);

  const colonnes: Colonne<LigneEcran>[] = [
    {
      titre: t('Code'),
      cellule: (l) =>
        l.type === 'projet' ? l.projet.code : l.type === 'element' ? l.element.wbs : null,
    },
    {
      titre: t('Nom'),
      cellule: (l) => {
        if (l.type === 'message') {
          return (
            <span className="text-texte-second" style={indentation(l.profondeur, true)}>
              {l.texte}
            </span>
          );
        }
        if (l.type === 'element') {
          return (
            <span className="flex items-center gap-2" style={indentation(l.profondeur, true)}>
              <span>{l.element.nom}</span>
              {l.element.type === 'jalon' && <Badge statut="neutre">{t('Jalon')}</Badge>}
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
            {ordre.controles(p)}
            <BoutonIcone
              libelle={`${ouvert ? t('Replier') : t('Déplier')} ${p.nom}`}
              icone={ouvert ? ChevronDown : ChevronRight}
              aria-expanded={ouvert}
              onClick={() => basculer(p.id)}
            />
            <Link to={`/projets/${p.id}`} className="text-accent underline hover:text-accent-hover">
              {p.nom}
            </Link>
            {!p.peut_ecrire && <Badge statut="neutre">{t('Lecture seule')}</Badge>}
          </span>
        );
      },
    },
    {
      titre: t('Chef de projet'),
      cellule: (l) => (l.type === 'projet' ? nomDe(annuaire, l.projet.chef_id) : null),
    },
    {
      titre: t('Début'),
      cellule: (l) =>
        l.type === 'projet'
          ? formaterDate(l.projet.debut_planifie ?? null)
          : l.type === 'element'
            ? formaterDate(l.element.debut_planifie ?? l.element.date_planifiee ?? null)
            : null,
    },
    ...(projets.some((p) => p.peut_ecrire)
      ? [
          {
            titre: t('Actions'),
            cellule: (l: LigneEcran) =>
              l.type === 'projet' && l.projet.peut_ecrire ? (
                <span className="inline-flex gap-1">
                  <BoutonIcone
                    libelle={t('Modifier {0}', l.projet.nom)}
                    icone={Pencil}
                    onClick={() => setAModifier(l.projet)}
                  />
                  <BoutonIcone
                    libelle={t('Copier {0}', l.projet.nom)}
                    icone={Copy}
                    onClick={() => setACopier(l.projet)}
                  />
                </span>
              ) : null,
          },
        ]
      : []),
  ];

  return (
    <Layout
      titre={t('Projets')}
      actions={
        <>
          {etat.statut === 'ok' && projets.length > 0 && (
            <Button variante="secondaire" onClick={basculerTout}>
              {toutOuvert ? t('Tout replier') : t('Tout déplier')}
            </Button>
          )}
          {peutCreer && (
            <Button onClick={() => setDialogue(true)}>
              <Plus aria-hidden className="size-4" />
              {t('Nouveau projet')}
            </Button>
          )}
        </>
      }
    >
      <Onglets>
        {etat.statut === 'ok' &&
          auth.statut === 'connecte' &&
          auth.user.role === 'chef_de_projet' &&
          !projets.some((p) => p.peut_ecrire) && (
            <Notification type="info">
              {t(
                "Vous n'êtes chef d'aucun projet. L'administrateur désigne le chef dans Modifier le projet.",
              )}
            </Notification>
          )}
        {etat.statut === 'chargement' && <Chargement libelle={t('Chargement des projets…')} />}
        {etat.statut === 'erreur' && <Notification type="erreur">{etat.message}</Notification>}
        {etat.statut === 'ok' && etat.donnees.length === 0 && (
          <Vide>{t('Aucun projet pour le moment.')}</Vide>
        )}
        {ordre.alerte}
        {ordre.succes}
        {etat.statut === 'ok' && etat.donnees.length > 0 && (
          <Table
            legende={t('Liste des projets')}
            colonnes={colonnes}
            lignes={lignes}
            sansRessource={(l) => l.type !== 'message' && sansRessourceDeLigne(l)}
            cle={(l) =>
              l.type === 'projet'
                ? `p${l.projet.id}`
                : l.type === 'element'
                  ? `e${l.element.id}`
                  : l.cle
            }
          />
        )}
        {aModifier && (
          <DialogueModifProjet
            projetId={aModifier.id}
            onFermer={() => setAModifier(null)}
            onSucces={() => {
              setAModifier(null);
              charger();
            }}
          />
        )}
        {aCopier && (
          <DialogueCopie
            source={aCopier}
            depuisModele={false}
            admin={admin}
            onFermer={() => setACopier(null)}
          />
        )}
        <Dialog
          ouvert={dialogue}
          onOuvertChange={setDialogue}
          titre={t('Nouveau projet')}
          description={t(
            'Renseignez le code, le nom, le chef de projet (vous par défaut) et la date « pas avant le ».',
          )}
        >
          <FormulaireProjet
            annuaire={annuaire}
            projets={projets}
            onAnnuler={() => setDialogue(false)}
            onCree={() => {
              setDialogue(false);
              charger();
            }}
          />
        </Dialog>
      </Onglets>
    </Layout>
  );
}

export function ProjetDetail({ id }: { id: string }) {
  const [etat, charger] = useChargement<Projet>(
    `/api/projets/${id}`,
    t('Impossible de charger le projet.'),
  );
  const [dialogue, setDialogue] = useState(false);
  const [suppression, setSuppression] = useState(false);
  // Avis de copie (D-305) : relu quand la fiche passe à un autre projet (copie lancée depuis une fiche).
  const [avis, setAvis] = useState({ id, n: liensNonCopies(Number(id)) });
  if (avis.id !== id) setAvis({ id, n: liensNonCopies(Number(id)) });
  const nonCopies = avis.id === id ? avis.n : 0;
  useEffect(() => effacerAvisCopie, []);
  const contours = useContours(Number(id));
  const pile = usePileAnnulation(Number(id));
  const projet = etat.statut === 'ok' ? etat.donnees : null;
  const chemin = usePath();
  const recherche = useSearch();
  const demande = recherche.get('onglet');
  // Contrôleur de gestion (D-434 point 3) : « Gantt » (par défaut) et « Historique » sur son seul périmètre.
  const controleur = useMenuControleur();
  const perimetre = useMonPerimetre(controleur);
  const historique = controleur
    ? perimetre !== null && perimetre.projets.includes(Number(id))
    : (projet?.peut_ecrire ?? false);
  const parDefaut = controleur ? 'gantt' : 'planning';
  const onglets = [
    ...(controleur ? [] : ['planning']),
    'gantt',
    ...(controleur ? [] : ['affectations']),
    ...(historique ? ['historique'] : []),
  ];
  const onglet = demande && onglets.includes(demande) ? demande : parDefaut;
  const changerOnglet = (valeur: string) => {
    const parametres = new URLSearchParams(window.location.search);
    if (valeur === parDefaut) parametres.delete('onglet');
    else parametres.set('onglet', valeur);
    const texte = parametres.toString();
    navigate(texte ? `${chemin}?${texte}` : chemin);
  };

  return (
    <Layout
      titre={projet?.nom ?? t('Projet')}
      menuTitre={
        projet ? (
          <SelecteurProjet
            key={projet.est_modele ? 'modeles' : 'projets'}
            id={projet.id}
            nom={projet.nom}
            estModele={projet.est_modele}
          />
        ) : undefined
      }
      mention={
        projet && !projet.peut_ecrire ? (
          <Badge statut="neutre">{t('Lecture seule')}</Badge>
        ) : undefined
      }
      actions={
        projet?.peut_ecrire && (
          <>
            <Button variante="secondaire" onClick={() => setDialogue(true)}>
              <Pencil aria-hidden className="size-4" />
              {t('Modifier le projet')}
            </Button>
            <Button variante="secondaire" onClick={() => setSuppression(true)}>
              <Trash2 aria-hidden className="size-4" />
              {t('Supprimer le projet')}
            </Button>
          </>
        )
      }
    >
      {etat.statut === 'chargement' && <Chargement libelle={t('Chargement du projet…')} />}
      {etat.statut === 'erreur' && <Notification type="erreur">{etat.message}</Notification>}
      {projet && nonCopies > 0 && (
        <Notification type="avertissement">
          {nonCopies} {t('lien(s) vers un autre projet non copié(s)')}
        </Notification>
      )}
      {projet && (
        <>
          <Tabs.Root value={onglet} onValueChange={changerOnglet} className="flex flex-col gap-4">
            <Tabs.List
              aria-label={t('Sections du projet')}
              className="flex gap-2 border-b border-bordure"
            >
              {!controleur && (
                <Tabs.Trigger value="planning" className={ONGLET}>
                  {t('Planning')}
                </Tabs.Trigger>
              )}
              <Tabs.Trigger value="gantt" className={ONGLET}>
                {t('Gantt')}
              </Tabs.Trigger>
              {!controleur && (
                <Tabs.Trigger value="affectations" className={ONGLET}>
                  {t('Affectations')}
                </Tabs.Trigger>
              )}
              {historique && (
                <Tabs.Trigger value="historique" className={ONGLET}>
                  {t('Historique')}
                </Tabs.Trigger>
              )}
            </Tabs.List>
            {!controleur && (
              <Tabs.Content value="planning">
                <PlanningProjet projetId={projet.id} peutEcrire={projet.peut_ecrire} pile={pile} />
              </Tabs.Content>
            )}
            <Tabs.Content value="gantt">
              <GanttProjet
                projetId={projet.id}
                nom={projet.nom}
                contours={contours}
                pile={pile}
                estModele={projet.est_modele}
              />
            </Tabs.Content>
            {!controleur && (
              <Tabs.Content value="affectations">
                <AffectationsProjet projetId={projet.id} peutEcrire={projet.peut_ecrire} />
              </Tabs.Content>
            )}
            {historique && (
              <Tabs.Content value="historique">
                <HistoriqueProjet projetId={projet.id} />
              </Tabs.Content>
            )}
          </Tabs.Root>
          {dialogue && (
            <DialogueModifProjet
              projetId={projet.id}
              onFermer={() => setDialogue(false)}
              onSucces={() => {
                setDialogue(false);
                charger();
              }}
            />
          )}
          {suppression && (
            <Confirmation
              nom={projet.nom}
              action={() => api(`/api/projets/${projet.id}`, { method: 'DELETE' })}
              onSucces={() => navigate(projet.est_modele ? '/projets?onglet=modeles' : '/projets')}
              onAnnuler={() => setSuppression(false)}
            />
          )}
        </>
      )}
    </Layout>
  );
}

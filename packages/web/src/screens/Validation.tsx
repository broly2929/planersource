import { nomUtilisateur, t } from '../langue';
import { Check, Download, Eye, Undo2, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { aDroitsDeChef, api, ApiError } from '../api';
import { useAuth } from '../auth';
import { useIdNonAdmin } from '../droits';
import { Badge } from '../components/Badge';
import { BoutonIcone } from '../components/BoutonIcone';
import { Button } from '../components/Button';
import { Confirmation } from '../components/Confirmation';
import { Dialog, useEnvoiEnCours, useFermeture } from '../components/Dialog';
import { Chargement, Vide } from '../components/Etat';
import { Layout } from '../components/Layout';
import { NavigationSemaine } from '../components/NavigationSemaine';
import { Notification } from '../components/Notification';
import { Onglets } from '../components/Onglets';
import { Table } from '../components/Table';
import { DialogueExport } from '../export/DialogueExport';
import { periodeSemaine } from '../export/logique';
import { TableauFeuille } from '../imputations/TableauFeuille';
import {
  aujourdhuiLocal,
  joursSemaine,
  libelleSemaine,
  libelleStatut,
  saisieInitiale,
  semaineAffichee,
  VARIANTE_STATUT,
  type JourFeuille,
  type LigneFeuille,
  type Statut,
} from '../imputations/logique';
import { navigate, Redirect, useSearch } from '../router';
import {
  analyserCommentaire,
  AUCUNE_IMPUTATION,
  badgesProjets,
  cibleFocus,
  codesDevalidables,
  codesValidables,
  COMMENTAIRE_MAX,
  messageRefusValidation,
  peutDevalider,
  peutRejeter,
  peutValider,
  relireListe,
  type ActionOrigine,
  type FeuilleValidation,
} from '../validation/logique';

const adresse = (semaine: string) => `/imputations?onglet=validation&semaine=${semaine}`;

const messageDe = (err: unknown): string =>
  err instanceof ApiError
    ? messageRefusValidation(err.status, err.code)
    : messageRefusValidation(0);

/** Sa propre feuille est validée par un autre valideur (D-274, SEC-3a). */
const FEUILLE_PROPRE = t('Votre feuille est validée par un autre valideur.');

export function Validation() {
  const { etat } = useAuth();
  const role = etat.statut === 'connecte' ? etat.user.role : null;
  const autorise = role === 'administrateur' || aDroitsDeChef(role);
  const recherche = useSearch();
  const param = recherche.get('semaine');
  const aujourdhui = aujourdhuiLocal();
  const { semaine, corrigee } = semaineAffichee(param, aujourdhui);
  // D-247 : l'adresse porte toujours `onglet=validation` ; sans lui (ancienne adresse, onglet par défaut), correction.
  const aCorriger = corrigee || recherche.get('onglet') !== 'validation';

  return (
    <Layout titre={t('Validation des feuilles de temps')}>
      <Onglets>
        <Redirect to={adresse(semaine)} when={aCorriger} />
        {!autorise ? (
          <Vide>{t('Accès réservé aux chefs de projet et aux administrateurs.')}</Vide>
        ) : aCorriger ? null : (
          <Liste semaine={semaine} aujourdhui={aujourdhui} />
        )}
      </Onglets>
    </Layout>
  );
}

function Liste({ semaine, aujourdhui }: { semaine: string; aujourdhui: string }) {
  const moi = useIdNonAdmin();
  const [feuilles, setFeuilles] = useState<FeuilleValidation[] | null>(null);
  const [erreurChargement, setErreurChargement] = useState(false);
  const [retour, setRetour] = useState<string | null>(null);
  const [voir, setVoir] = useState<FeuilleValidation | null>(null);
  const [valider, setValider] = useState<FeuilleValidation | null>(null);
  const [rejeter, setRejeter] = useState<FeuilleValidation | null>(null);
  const [devalider, setDevalider] = useState<FeuilleValidation | null>(null);
  const [exporter, setExporter] = useState(false);
  // Refus 422 ou 404 (D-145 (2)) : message au-dessus du tableau, dialogue fermé.
  const [alerteRefus, setAlerteRefus] = useState<string | null>(null);
  const tableau = useRef<HTMLTableElement | null>(null);
  // Dernière action d'écriture, et focus à rendre une fois la liste relue (D-145 (2)).
  const derniere = useRef<{ feuilleId: number; action: ActionOrigine } | null>(null);
  const [aFocaliser, setAFocaliser] = useState<{ feuilleId: number; action: ActionOrigine } | null>(
    null,
  );

  // Radix ne rend pas le focus sans `Dialog.Trigger` : le bouton d'origine est mémorisé et refocalisé à la fermeture.
  const origine = useRef<HTMLElement | null>(null);
  const ouvrir = (ouvrirDialogue: () => void) => (e: MouseEvent<HTMLElement>) => {
    origine.current = e.currentTarget;
    setAlerteRefus(null);
    ouvrirDialogue();
  };
  const fermer = (fermerDialogue: () => void) => () => {
    fermerDialogue();
    setTimeout(() => origine.current?.focus(), 0);
  };

  /** Relit la liste ; `rendreFocus` : une fois relue, le focus est rendu selon `cibleFocus`. */
  const recharger = useCallback(
    async (rendreFocus?: { feuilleId: number; action: ActionOrigine } | null) => {
      try {
        const r = await api<{ feuilles: FeuilleValidation[] }>(
          `/api/validations?semaine=${semaine}`,
        );
        setFeuilles(
          r.feuilles.map((f) => ({ ...f, ressource_nom: nomUtilisateur(f.ressource_nom) })),
        );
        if (rendreFocus) setAFocaliser(rendreFocus);
        setErreurChargement(false);
      } catch {
        setErreurChargement(true);
      }
    },
    [semaine],
  );

  useEffect(() => {
    setFeuilles(null);
    setErreurChargement(false);
    setRetour(null);
    setAlerteRefus(null);
    void recharger();
  }, [recharger]);

  useEffect(() => {
    if (!aFocaliser || !feuilles) return;
    const cible = cibleFocus(aFocaliser, feuilles);
    const f = feuilles.find((x) => x.feuille_id === aFocaliser.feuilleId);
    if (cible.genre === 'tableau' || !f) {
      tableau.current?.focus();
    } else {
      const verbe =
        cible.genre === 'voir'
          ? t('Voir')
          : cible.action === 'valider'
            ? t('Valider')
            : cible.action === 'rejeter'
              ? t('Rejeter')
              : t('Dévalider');
      const nom = t('{0} la feuille de {1}', verbe, f.ressource_nom);
      [...(tableau.current?.querySelectorAll('button') ?? [])]
        .find((b) => b.getAttribute('aria-label') === nom)
        ?.focus();
    }
    setAFocaliser(null);
  }, [aFocaliser, feuilles]);

  /** Appel d'écriture : relit la liste si le refus prouve qu'elle est périmée (D-135 (8)). */
  const ecrire = (f: FeuilleValidation, verbe: ActionOrigine, corps?: object) => async () => {
    const action = { feuilleId: f.feuille_id, action: verbe };
    derniere.current = action;
    try {
      await api(`/api/feuilles/${f.feuille_id}/${verbe}`, { method: 'POST', body: corps ?? {} });
    } catch (err) {
      if (err instanceof ApiError && relireListe(err.status, err.code)) {
        // Liste périmée : dialogue fermé, message au-dessus du tableau (D-145 (2)).
        setValider(null);
        setRejeter(null);
        setDevalider(null);
        setRetour(null);
        setAlerteRefus(messageDe(err));
        void recharger(action);
      }
      throw err;
    }
  };

  const succes = (texte: string) => {
    setValider(null);
    setRejeter(null);
    setDevalider(null);
    setRetour(texte);
    void recharger(derniere.current);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        <NavigationSemaine
          semaine={semaine}
          aujourdhui={aujourdhui}
          onChanger={(cible) => navigate(adresse(cible))}
        />
        <Button variante="secondaire" className="ml-2" onClick={ouvrir(() => setExporter(true))}>
          <Download aria-hidden className="size-4" />
          {t('Exporter CSV')}
        </Button>
      </div>

      {retour && <Notification type="succes">{retour}</Notification>}
      {alerteRefus && <Notification type="erreur">{alerteRefus}</Notification>}

      {erreurChargement ? (
        <Notification type="erreur">
          {t('Impossible de charger les feuilles de temps.')}
        </Notification>
      ) : feuilles === null ? (
        <Chargement />
      ) : feuilles.length === 0 ? (
        <Vide>{t('Aucune feuille de temps pour cette semaine.')}</Vide>
      ) : (
        <Table
          legende={t('Feuilles de temps à valider')}
          lignes={feuilles}
          cle={(f) => f.feuille_id}
          tableRef={tableau}
          colonnes={[
            { titre: t('Ressource'), cellule: (f) => f.ressource_nom },
            {
              titre: t('Statut'),
              cellule: (f) => (
                <Badge statut={VARIANTE_STATUT[f.statut]}>{libelleStatut(f.statut)}</Badge>
              ),
            },
            {
              titre: t('Projets'),
              cellule: (f) =>
                f.projets.length === 0 ? (
                  <span className="text-texte-aide">{AUCUNE_IMPUTATION}</span>
                ) : (
                  <span className="flex flex-wrap gap-1">
                    {badgesProjets(f).map((b) => (
                      <Badge key={b.texte} statut={b.statut}>
                        {b.texte}
                      </Badge>
                    ))}
                  </span>
                ),
            },
            {
              titre: t('Actions'),
              cellule: (f) => (
                <span className="flex flex-wrap items-center gap-1">
                  <BoutonIcone
                    libelle={t('Voir la feuille de {0}', f.ressource_nom)}
                    icone={Eye}
                    onClick={ouvrir(() => setVoir(f))}
                  />
                  {f.ressource_id === moi && (
                    <span className="text-petit text-texte-aide">{FEUILLE_PROPRE}</span>
                  )}
                  {f.ressource_id !== moi && peutValider(f) && (
                    <BoutonIcone
                      libelle={t('Valider la feuille de {0}', f.ressource_nom)}
                      icone={Check}
                      onClick={ouvrir(() => setValider(f))}
                    />
                  )}
                  {f.ressource_id !== moi && peutRejeter(f) && (
                    <BoutonIcone
                      libelle={t('Rejeter la feuille de {0}', f.ressource_nom)}
                      icone={X}
                      onClick={ouvrir(() => setRejeter(f))}
                    />
                  )}
                  {f.ressource_id !== moi && peutDevalider(f) && (
                    <BoutonIcone
                      libelle={t('Dévalider la feuille de {0}', f.ressource_nom)}
                      icone={Undo2}
                      onClick={ouvrir(() => setDevalider(f))}
                    />
                  )}
                </span>
              ),
            },
          ]}
        />
      )}

      {exporter && (
        <DialogueExport {...periodeSemaine(semaine)} onFermer={fermer(() => setExporter(false))} />
      )}
      {voir && (
        <DialogueVoir
          feuille={voir}
          semaine={semaine}
          aujourdhui={aujourdhui}
          onFermer={fermer(() => setVoir(null))}
        />
      )}
      {valider && (
        <Confirmation
          titre={t(
            'Valider la feuille de {0} pour {1} ?',
            valider.ressource_nom,
            codesValidables(valider).join(', '),
          )}
          description={t('Les projets indiqués seront validés.')}
          libelleConfirmer={t('Valider')}
          variante="primaire"
          action={ecrire(valider, 'valider')}
          messageErreur={messageDe}
          onSucces={() => succes(t('Feuille validée.'))}
          onAnnuler={fermer(() => setValider(null))}
        />
      )}
      {devalider && (
        <Confirmation
          titre={t(
            'Dévalider la feuille de {0} pour {1} ?',
            devalider.ressource_nom,
            codesDevalidables(devalider).join(', '),
          )}
          description={t('La feuille repassera au statut Soumise.')}
          libelleConfirmer={t('Dévalider')}
          variante="primaire"
          action={ecrire(devalider, 'devalider')}
          messageErreur={messageDe}
          onSucces={() => succes(t('Feuille dévalidée.'))}
          onAnnuler={fermer(() => setDevalider(null))}
        />
      )}
      {rejeter && (
        <DialogueRejet
          feuille={rejeter}
          envoyer={(commentaire) => ecrire(rejeter, 'rejeter', { commentaire })()}
          onSucces={() => succes(t('Feuille rejetée.'))}
          onAnnuler={fermer(() => setRejeter(null))}
        />
      )}
    </div>
  );
}

interface VueFeuille {
  feuille: { id: number | null; statut: Statut; commentaire: string | null };
  lignes: LigneFeuille[];
  jours: JourFeuille[];
}

/** Feuille d'une ressource en lecture seule (D-135 (4)) : le tableau de la Feuille de temps, cases désactivées. */
function DialogueVoir({
  feuille,
  semaine,
  aujourdhui,
  onFermer,
}: {
  feuille: FeuilleValidation;
  semaine: string;
  aujourdhui: string;
  onFermer: () => void;
}) {
  const [vue, setVue] = useState<VueFeuille | null>(null);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    let annule = false;
    api<VueFeuille>(`/api/feuilles?semaine=${semaine}&ressource_id=${feuille.ressource_id}`)
      .then((v) => !annule && setVue(v))
      .catch(() => !annule && setErreur(true));
    return () => {
      annule = true;
    };
  }, [semaine, feuille.ressource_id]);

  const saisie = useMemo(
    () => (vue ? saisieInitiale(vue.lignes, joursSemaine(semaine)) : {}),
    [vue, semaine],
  );
  const libelle = libelleSemaine(semaine);

  return (
    <Dialog
      sansGarde
      large
      ouvert
      onOuvertChange={(o) => !o && onFermer()}
      titre={t(
        'Feuille de {0}, {1}{2}',
        feuille.ressource_nom,
        libelle.charAt(0).toLowerCase(),
        libelle.slice(1),
      )}
      description={t('Lecture seule.')}
    >
      {erreur ? (
        <Notification type="erreur">{t('Impossible de charger la feuille de temps.')}</Notification>
      ) : !vue ? (
        <Chargement />
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex">
            <Badge statut={VARIANTE_STATUT[vue.feuille.statut]}>
              {libelleStatut(vue.feuille.statut)}
            </Badge>
          </div>
          {vue.feuille.statut === 'rejetee' && vue.feuille.commentaire && (
            <Notification type="erreur">
              {t('Feuille rejetée :')} {vue.feuille.commentaire}
            </Notification>
          )}
          {vue.lignes.length === 0 ? (
            <Vide>{t('Aucune activité à imputer cette semaine.')}</Vide>
          ) : (
            <TableauFeuille
              lignes={vue.lignes}
              jours={vue.jours}
              saisie={saisie}
              erreurs={[]}
              lectureSeule
              aujourdhui={aujourdhui}
              modifier={() => undefined}
            />
          )}
        </div>
      )}
    </Dialog>
  );
}

/** Boutons du dialogue : composant enfant de `Dialog`, pour passer par sa garde (D-188 (6)). */
function ActionsRejet({
  onAnnuler,
  onRejeter,
  rejeter,
  enCours,
}: {
  onAnnuler: () => void;
  onRejeter: () => void;
  rejeter: boolean;
  enCours: boolean;
}) {
  useEnvoiEnCours(enCours);
  const fermer = useFermeture(onAnnuler);
  return (
    <div className="flex justify-end gap-2">
      <Button variante="secondaire" onClick={fermer}>
        {t('Annuler')}
      </Button>
      <Button variante="danger" onClick={onRejeter} disabled={!rejeter} enCours={enCours}>
        {t('Rejeter')}
      </Button>
    </div>
  );
}

function DialogueRejet({
  feuille,
  envoyer,
  onSucces,
  onAnnuler,
}: {
  feuille: FeuilleValidation;
  envoyer: (commentaire: string) => Promise<void>;
  onSucces: () => void;
  onAnnuler: () => void;
}) {
  const [texte, setTexte] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const analyse = analyserCommentaire(texte);

  const rejeter = async () => {
    setErreur(null);
    setEnCours(true);
    try {
      await envoyer(analyse.valeur);
      onSucces();
    } catch (err) {
      setErreur(messageDe(err));
      setEnCours(false);
    }
  };

  return (
    <Dialog
      ouvert
      onOuvertChange={(o) => !o && onAnnuler()}
      titre={t('Rejeter la feuille de {0}', feuille.ressource_nom)}
      description={t('Le commentaire sera visible de la ressource.')}
    >
      <div className="flex flex-col gap-4">
        {erreur && <Notification type="erreur">{erreur}</Notification>}
        <div className="flex flex-col gap-1">
          <label htmlFor="commentaire-rejet" className="font-semibold text-texte-fort">
            {t('Commentaire')}
          </label>
          <textarea
            id="commentaire-rejet"
            rows={4}
            value={texte}
            onChange={(e) => setTexte(e.target.value)}
            className="rounded-ui border border-bordure-forte bg-surface px-2 py-1 text-texte"
          />
          <p className="text-right text-petit text-texte-aide">
            {analyse.longueur} / {COMMENTAIRE_MAX}
          </p>
        </div>
        <ActionsRejet
          onAnnuler={onAnnuler}
          onRejeter={rejeter}
          rejeter={analyse.ok}
          enCours={enCours}
        />
      </div>
    </Dialog>
  );
}

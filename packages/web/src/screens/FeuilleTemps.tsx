import { t } from '../langue';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../api';
import { useAnnuaire } from '../annuaire';
import { useAuth } from '../auth';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Chargement, Vide } from '../components/Etat';
import { GardeSortie } from '../components/GardeSortie';
import { Layout } from '../components/Layout';
import { NavigationSemaine } from '../components/NavigationSemaine';
import { Notification } from '../components/Notification';
import { Onglets } from '../components/Onglets';
import { Select } from '../components/Select';
import { joursAbsenceJournee, type Absence, type Motif } from '../absences/logique';
import {
  adresseImputations,
  aujourdhuiLocal,
  joursSemaine,
  libelleStatut,
  lignesModifiees,
  messageRefusFeuille,
  optionsListeRessource,
  ressourceAffichee,
  ressourcesChoisissables,
  saisieInitiale,
  saisieValide,
  VARIANTE_STATUT,
  semaineAffichee,
  semaineSuivanteDesactivee,
  soumissionPossibleA,
  texteSoumissionPossible,
  titreFeuille,
  type JourFeuille,
  type LigneFeuille,
  type Saisie,
  type Statut,
} from '../imputations/logique';
import { erreursSaisie, TableauFeuille } from '../imputations/TableauFeuille';
import { navigate, Redirect, useSearch } from '../router';

interface Vue {
  feuille: { id: number | null; statut: Statut; commentaire: string | null };
  lignes: LigneFeuille[];
  jours: JourFeuille[];
}

const MESSAGE_CHOIX = t('Choisissez une ressource.');

export function FeuilleTemps() {
  const { etat } = useAuth();
  const user = etat.statut === 'connecte' ? etat.user : null;
  const admin = user?.role === 'administrateur';
  const ressource = !!user?.est_ressource;
  const aujourdhui = aujourdhuiLocal();
  const recherche = useSearch();
  const { semaine, corrigee } = semaineAffichee(recherche.get('semaine'), aujourdhui);
  const paramRessource = recherche.get('ressource');
  // D-247 : l'onglet par défaut « Feuille de temps » n'a pas de paramètre `onglet`.
  const paramOnglet = recherche.get('onglet');

  if (admin && user)
    return (
      <FeuilleAdmin
        user={{ id: Number(user.id), est_ressource: user.est_ressource }}
        semaine={semaine}
        corrigee={corrigee || paramOnglet !== null}
        aujourdhui={aujourdhui}
      />
    );
  return (
    <Layout titre={t('Feuille de temps')}>
      <Onglets>
        <Redirect
          to={adresseImputations(semaine, null)}
          when={corrigee || paramRessource !== null || paramOnglet !== null}
        />
        {!ressource ? (
          <Vide>{t('Cette page est réservée aux ressources.')}</Vide>
        ) : corrigee || paramRessource !== null || paramOnglet !== null ? null : (
          <Feuille
            semaine={semaine}
            aujourdhui={aujourdhui}
            ressourceId={null}
            ressourceAbsences={Number(user?.id)}
          />
        )}
      </Onglets>
    </Layout>
  );
}

/** Écran de l'administrateur : liste « Ressource » (D-181 (5)), feuille de la ressource choisie. */
function FeuilleAdmin({
  user,
  semaine,
  corrigee,
  aujourdhui,
}: {
  user: { id: number; est_ressource: boolean };
  semaine: string;
  corrigee: boolean;
  aujourdhui: string;
}) {
  const annuaire = useAnnuaire();
  const param = useSearch().get('ressource');
  const choix = useMemo(() => (annuaire ? ressourcesChoisissables(annuaire) : []), [annuaire]);
  const { ressource, corrigee: ressourceCorrigee } = ressourceAffichee(param, choix, user);
  const prete = annuaire !== null;
  const aCorriger = prete && (corrigee || ressourceCorrigee);
  const nom = choix.find((e) => e.id === ressource)?.nom ?? '';
  const estSoi = ressource === null || ressource === user.id;
  const liste = (
    <Select
      label={t('Ressource')}
      className="w-56"
      value={ressource === null ? '' : String(ressource)}
      onChange={(e) => {
        const cible = e.target.value === '' ? null : Number(e.target.value);
        navigate(adresseImputations(semaine, cible));
      }}
      options={optionsListeRessource(choix, ressource, prete)}
      disabled={!prete}
    />
  );
  return (
    <Layout titre={titreFeuille(nom, estSoi)} actions={liste}>
      <Onglets>
        <Redirect
          to={adresseImputations(semaine, param !== null && !ressourceCorrigee ? ressource : null)}
          when={aCorriger}
        />
        {!prete || aCorriger ? (
          <Chargement />
        ) : ressource === null ? (
          <Vide>{MESSAGE_CHOIX}</Vide>
        ) : (
          <Feuille
            key={ressource}
            semaine={semaine}
            aujourdhui={aujourdhui}
            ressourceId={estSoi ? null : ressource}
            ressourceAbsences={ressource}
            ressource={ressource}
          />
        )}
      </Onglets>
    </Layout>
  );
}

function Feuille({
  semaine,
  aujourdhui,
  ressourceId,
  ressourceAbsences,
  ressource,
}: {
  semaine: string;
  aujourdhui: string;
  ressourceId: number | null;
  /** Ressource dont la feuille est affichée, pour lire ses absences (D-276). */
  ressourceAbsences: number;
  ressource?: number;
}) {
  const suffixe = ressourceId === null ? '' : `&ressource_id=${ressourceId}`;
  const [vue, setVue] = useState<Vue | null>(null);
  const [erreurChargement, setErreurChargement] = useState(false);
  const [absences, setAbsences] = useState<Map<string, Motif | null>>(new Map());
  const [saisie, setSaisie] = useState<Saisie>({});
  const [retour, setRetour] = useState<{ type: 'succes' | 'erreur'; texte: string } | null>(null);
  const [enCours, setEnCours] = useState(false);

  const jours = useMemo(() => joursSemaine(semaine), [semaine]);

  const adopter = useCallback(
    (v: Vue) => {
      setVue(v);
      setSaisie(saisieInitiale(v.lignes, jours));
    },
    [jours],
  );

  useEffect(() => {
    let annule = false;
    setVue(null);
    setErreurChargement(false);
    setRetour(null);
    const lundi = semaine;
    const dimanche = joursSemaine(semaine)[6]!;
    Promise.all([
      api<Vue>(`/api/feuilles?semaine=${semaine}${suffixe}`),
      api<Absence[]>(`/api/absences?ressource_id=${ressourceAbsences}&du=${lundi}&au=${dimanche}`),
    ])
      .then(([v, liste]) => {
        if (annule) return;
        setAbsences(joursAbsenceJournee(liste, lundi, dimanche));
        adopter(v);
      })
      .catch(() => !annule && setErreurChargement(true));
    return () => {
      annule = true;
    };
  }, [semaine, suffixe, ressourceAbsences, adopter]);

  const modifications = useMemo(
    () => (vue ? lignesModifiees(vue.lignes, saisie) : []),
    [vue, saisie],
  );
  const valide = saisieValide(saisie);
  const modifiee = modifications.length > 0 || !valide;
  const dateSoumission = vue ? soumissionPossibleA(vue.lignes, aujourdhui) : null;
  const erreurs = useMemo(
    () => (vue ? erreursSaisie(vue.lignes, saisie, vue.jours) : []),
    [vue, saisie],
  );

  const changerSemaine = (cible: string) => {
    if (cible !== semaine) navigate(adresseImputations(cible, ressource ?? null));
  };

  const executer = async (appel: () => Promise<Vue>, succes?: string) => {
    setRetour(null);
    setEnCours(true);
    try {
      adopter(await appel());
      if (succes) setRetour({ type: 'succes', texte: succes });
    } catch (err) {
      setRetour({
        type: 'erreur',
        texte:
          err instanceof ApiError
            ? messageRefusFeuille(err.status, err.code)
            : messageRefusFeuille(0, undefined),
      });
    } finally {
      setEnCours(false);
    }
  };

  const modifier = (id: number, jour: string, texte: string) => {
    setRetour(null);
    setSaisie((s) => {
      const ligne = s[id]!;
      return { ...s, [id]: { ...ligne, charges: { ...ligne.charges, [jour]: texte } } };
    });
  };

  const enregistrer = () =>
    executer(
      () =>
        api<Vue>(`/api/feuilles?semaine=${semaine}${suffixe}`, {
          method: 'PUT',
          body: { lignes: modifications },
        }),
      t('Feuille enregistrée.'),
    );

  const agir = (verbe: 'soumettre' | 'rappeler') => {
    if (vue?.feuille.id == null) {
      setRetour({ type: 'erreur', texte: messageRefusFeuille(422, 'feuille_vide') });
      return;
    }
    return executer(() => api<Vue>(`/api/feuilles/${vue.feuille.id}/${verbe}`, { method: 'POST' }));
  };

  if (erreurChargement) {
    return (
      <Notification type="erreur">{t('Impossible de charger la feuille de temps.')}</Notification>
    );
  }
  if (!vue) return <Chargement />;

  const { statut, commentaire } = vue.feuille;
  const editable = statut === 'brouillon' || statut === 'rejetee';

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-2">
        <NavigationSemaine
          semaine={semaine}
          aujourdhui={aujourdhui}
          onChanger={changerSemaine}
          suivantDesactive={semaineSuivanteDesactivee(semaine, aujourdhui)}
        />
        <div className="ml-auto flex flex-nowrap items-center gap-2">
          <span data-statut-feuille={statut}>
            <Badge statut={VARIANTE_STATUT[statut]}>{libelleStatut(statut)}</Badge>
          </span>
          {editable && (
            <>
              <Button
                variante="secondaire"
                className="px-2!"
                onClick={enregistrer}
                disabled={modifications.length === 0 || !valide}
                enCours={enCours}
              >
                {t('Enregistrer')}
              </Button>
              {dateSoumission !== null && (
                <span id="soumission-possible" className="text-petit text-texte-second">
                  {texteSoumissionPossible(dateSoumission)}
                </span>
              )}
              <Button
                className="px-2!"
                onClick={() => agir('soumettre')}
                disabled={modifiee || dateSoumission !== null}
                aria-describedby={dateSoumission !== null ? 'soumission-possible' : undefined}
                enCours={enCours}
              >
                {t('Soumettre')}
              </Button>
            </>
          )}
          {statut === 'soumise' && (
            <Button variante="secondaire" onClick={() => agir('rappeler')} enCours={enCours}>
              {t('Rappeler')}
            </Button>
          )}
        </div>
      </div>

      {statut === 'rejetee' && commentaire && (
        <Notification type="erreur">
          {t('Feuille rejetée :')} {commentaire}
        </Notification>
      )}
      {retour && <Notification type={retour.type}>{retour.texte}</Notification>}

      {vue.lignes.length === 0 ? (
        <Vide>{t('Aucune activité à imputer cette semaine.')}</Vide>
      ) : (
        <TableauFeuille
          lignes={vue.lignes}
          jours={vue.jours}
          saisie={saisie}
          erreurs={erreurs}
          lectureSeule={!editable}
          aujourdhui={aujourdhui}
          absences={absences}
          modifier={modifier}
        />
      )}

      <ul aria-live="polite" className="flex flex-col gap-1 text-petit text-flag">
        {erreurs.map((e) => (
          <li key={e.id} id={e.id}>
            {e.texte}
          </li>
        ))}
      </ul>

      <GardeSortie modifie={modifiee} />
    </div>
  );
}

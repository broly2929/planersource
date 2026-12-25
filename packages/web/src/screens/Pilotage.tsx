import { t } from '../langue';
import * as Tabs from '@radix-ui/react-tabs';
import { TOUT_ABSENT, type CommandeTout } from './pilotage/tout-deplier';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useReducer, useRef, useState, type Dispatch } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { Button } from '../components/Button';
import { Case } from '../components/Case';
import { ChampDate } from '../components/ChampDate';
import { Layout } from '../components/Layout';
import { LienTelechargement } from '../components/LienTelechargement';
import { Select } from '../components/Select';
import { aujourdhuiLocal } from '../imputations/logique';
import {
  adressePilotage,
  adresseExportTableau,
  optionsAffichage,
  optionsPeriode,
  optionsRegroupement,
  parametresPilotage,
  type ParametresPilotage,
} from '../plan-de-charge/adresse';
import { ecrireColonnes, lireColonnes, retablirColonnes } from '../plan-de-charge/colonnes';
import {
  adressePlan,
  decalerMois,
  moisDe,
  parametresPlan,
  type FiltreEquipe,
} from '../plan-de-charge/logique';
import {
  decalerPeriode,
  finPourN,
  lirePeriode,
  peutDecalerPeriode,
  periodeValide,
  saisirMois,
} from '../plan-de-charge/periode';
import {
  exerciceContenant,
  exerciceDeDepart,
  listeExercices,
  premierMoisExercice,
  sauterExercice,
} from '../plan-de-charge/exercice';
import { stockageNavigateur } from '../plan-de-charge/vue';
import { useParametres } from '../parametres';
import { navigate, Redirect, useSearch } from '../router';
import type { Equipe } from './Equipes';
import { ONGLET } from './projet/commun';
import { TableauPilotage } from './pilotage/TableauPilotage';
import { MenuColonnesPilotage } from './pilotage/MenuColonnesPilotage';
import { AideOnglet } from './pilotage/AideOnglet';
import { BasculeAffichage } from './pilotage/BasculeAffichage';
import { ComparaisonBilan } from './pilotage/ComparaisonBilan';
import { BarreVues } from './pilotage/BarreVues';
import type { ContenuVue } from '../plan-de-charge/modeles-vue';
import {
  ETAT_AIDE_FERME,
  reduireAide,
  type EtatAide,
  type EvenementAide,
} from './pilotage/aide-logique';
import { OngletEcarts } from './pilotage/OngletEcarts';
import { OngletOccupation } from './pilotage/OngletOccupation';
import { OngletSurMesure } from './pilotage/OngletSurMesure';
import {
  adresseSurMesure,
  DEFINITION_DEFAUT,
  parametresSurMesure,
} from '../plan-de-charge/sur-mesure';
import { adresseOccupation, parametresOccupation } from '../plan-de-charge/occupation';
import { BarreArretes } from './pilotage/OngletArretes';
import type { ResumeArrete } from '../../../api/src/charge/arrete-entrees';
import { colonnesProposees, type Regroupement } from '../../../api/src/charge/tableau';
import { useLibelles } from '../libelles';
import { litProjets, menuControleur } from '../droits';
import { useMonReglageControleur } from '../monReglageControleur';
import { DialogueExport } from '../export/DialogueExport';
import { periodeSemaine } from '../export/logique';
import { lundiDe } from '../imputations/logique';

const indiceMois = (m: string): number => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7));
const valeurEquipe = (e: FiltreEquipe): string => (e === 'toutes' ? '' : String(e));

/** Ancienne adresse /plan-de-charge (D-245) : redirige vers l'onglet « Plan de charge » en gardant les filtres. */
export function RedirectionPlanDeCharge() {
  const { debut, equipe } = parametresPlan(useSearch(), moisDe(aujourdhuiLocal()));
  return <Redirect to={adressePlan(debut, equipe)} />;
}

/**
 * Écran « Pilotage » (D-245, SPEC §12.5, §12.7) : onglets « Plan de charge » (tableau unique Charge | Coût, D-339) et
 * « Écarts » (D-325, ses propres filtres, hors adresse) ; filtres, bascule et regroupement dans l'adresse. Onglet
 * « Occupation » (D-527, SPEC §12.9) : mois et équipe. Onglet « Sur mesure » (D-508, SPEC §12.8) : sa définition est
 * dans l'adresse.
 */
export function Pilotage() {
  const { etat } = useAuth();
  const role = etat.statut === 'connecte' ? etat.user.role : null;
  const recherche = useSearch();
  // Contrôleur de gestion (D-434 point 4, D-513) : « Coût » proposé, tous les projets.
  const controleur = menuControleur(role);
  const peutCout = role === 'administrateur' || role === 'chef_de_projet' || controleur;
  const reglage = useMonReglageControleur(controleur);
  const peutEnregistrer = !controleur || (reglage?.peut_enregistrer_arretes ?? false);
  // Début de l'exercice (§12.7 point 45, D-416) : lu avec les paramètres déjà chargés, aucune lecture de plus.
  const debutExercice = useParametres().parametres.exercice_debut;
  const moisCourant = moisDe(aujourdhuiLocal());
  const surMesure = recherche.get('onglet') === 'sur-mesure' && litProjets(role);
  const occupation = recherche.get('onglet') === 'occupation' && litProjets(role);
  // « Sur mesure » a ses propres paramètres (§12.8 point 10) ; quitter un onglet garde ceux de l'autre famille.
  const p = parametresPilotage(
    surMesure || occupation ? new URLSearchParams() : recherche,
    moisCourant,
    peutCout,
    debutExercice,
  );
  const m = parametresSurMesure(recherche);
  const o = parametresOccupation(recherche, moisCourant);
  const derniers = useRef<{ tableau: ParametresPilotage; surMesure: string }>({
    tableau: p,
    surMesure: adresseSurMesure(DEFINITION_DEFAUT),
  });
  const corrige = surMesure ? m.corrige : occupation ? o.corrige : p.corrige;
  useEffect(() => {
    if (corrige || occupation) return;
    if (surMesure) derniers.current.surMesure = adresseSurMesure(m.definition);
    else derniers.current.tableau = p;
  });
  const [aide, envoyerAide] = useReducer(reduireAide, ETAT_AIDE_FERME);
  const onglet = surMesure ? 'sur-mesure' : occupation ? 'occupation' : p.onglet;
  useEffect(() => {
    envoyerAide({ type: 'changement-onglet' });
  }, [onglet]);
  return (
    <Layout titre={t('Pilotage')}>
      <Redirect
        to={
          surMesure
            ? adresseSurMesure(m.definition)
            : occupation
              ? adresseOccupation(o)
              : adressePilotage(p)
        }
        when={corrige}
      />
      {!litProjets(role) || corrige ? null : (
        <Tabs.Root
          value={onglet}
          onValueChange={(v) =>
            navigate(
              v === 'sur-mesure'
                ? derniers.current.surMesure
                : v === 'occupation'
                  ? adresseOccupation(derniers.current.tableau)
                  : adressePilotage({
                      ...derniers.current.tableau,
                      onglet:
                        v === 'ecarts'
                          ? 'ecarts'
                          : v === 'arretes' && peutCout
                            ? 'arretes'
                            : 'charge',
                    }),
            )
          }
          className="flex min-w-0 flex-col gap-4"
        >
          <Tabs.List
            aria-label={t('Sections du pilotage')}
            className="flex gap-2 border-b border-bordure"
          >
            <Tabs.Trigger value="charge" className={ONGLET}>
              {t('Plan de charge')}
            </Tabs.Trigger>
            {peutCout && (
              <Tabs.Trigger value="arretes" className={ONGLET}>
                {t('Bilan à date')}
              </Tabs.Trigger>
            )}
            <Tabs.Trigger value="ecarts" className={ONGLET}>
              {t('Analyse des écarts')}
            </Tabs.Trigger>
            <Tabs.Trigger value="occupation" className={ONGLET}>
              {t('Occupation')}
            </Tabs.Trigger>
            <Tabs.Trigger value="sur-mesure" className={ONGLET}>
              {t('Sur mesure')}
            </Tabs.Trigger>
          </Tabs.List>
          {surMesure ? (
            <Tabs.Content value="sur-mesure">
              <OngletSurMesure
                definition={m.definition}
                exerciceDebut={debutExercice}
                onChange={(d) => navigate(adresseSurMesure(d))}
                aide={<AideOnglet onglet="sur-mesure" etat={aide} envoyer={envoyerAide} />}
              />
            </Tabs.Content>
          ) : occupation ? (
            <Tabs.Content value="occupation">
              <OngletOccupation
                debut={o.debut}
                equipe={o.equipe}
                onChange={(f) => navigate(adresseOccupation(f))}
                aide={<AideOnglet onglet="occupation" etat={aide} envoyer={envoyerAide} />}
              />
            </Tabs.Content>
          ) : (
            <Contenu
              key={etat.statut === 'connecte' ? etat.user.id : 0}
              utilisateurId={etat.statut === 'connecte' ? etat.user.id : 0}
              p={p}
              peutCout={peutCout}
              administrateur={role === 'administrateur'}
              controleur={controleur}
              peutEnregistrer={peutEnregistrer}
              debutExercice={debutExercice}
              moisCourant={moisCourant}
              aide={aide}
              envoyerAide={envoyerAide}
            />
          )}
        </Tabs.Root>
      )}
    </Layout>
  );
}

/** « Exporter les imputations » du contrôleur de gestion (D-513), qui n'a pas l'écran Validation. */
function ExportImputations() {
  const [ouvert, setOuvert] = useState(false);
  // Radix ne rend pas le focus sans `Dialog.Trigger` : bouton d'ouverture mémorisé (comme Validation).
  const origine = useRef<HTMLElement | null>(null);
  return (
    <>
      <Button
        variante="secondaire"
        onClick={(e) => {
          origine.current = e.currentTarget;
          setOuvert(true);
        }}
      >
        {t('Exporter les imputations')}
      </Button>
      {ouvert && (
        <DialogueExport
          {...periodeSemaine(lundiDe(aujourdhuiLocal()))}
          onFermer={() => {
            setOuvert(false);
            setTimeout(() => origine.current?.focus(), 0);
          }}
        />
      )}
    </>
  );
}

function Contenu({
  utilisateurId,
  p,
  peutCout,
  administrateur,
  controleur,
  peutEnregistrer,
  debutExercice,
  moisCourant,
  aide,
  envoyerAide,
}: {
  utilisateurId: number | string;
  p: ParametresPilotage;
  peutCout: boolean;
  administrateur: boolean;
  controleur: boolean;
  peutEnregistrer: boolean;
  debutExercice: number;
  moisCourant: string;
  /** Aide « ? » (§12.7 point 17) : un seul encadré ouvert, fermé au changement d'onglet. */
  aide: EtatAide;
  envoyerAide: Dispatch<EvenementAide>;
}) {
  const { onglet, debut, fin, equipe, affichage, regroupement } = p;
  // Période « Exercice » (§12.7 points 44 à 46) : `debut` est le premier mois de l'exercice affiché.
  const exercice = p.periode === 'exercice';
  const anneeExercice = exerciceContenant(debut, debutExercice);
  const allerExercice = (annee: number) =>
    aller({
      periode: 'exercice',
      debut: premierMoisExercice(annee, debutExercice),
      fin: undefined,
    });
  const surArretes = onglet === 'arretes';
  // Arrêtés (§12.7 point 13) : liste lue à l'ouverture de l'onglet ; arrêté absent ou inconnu : le plus récent.
  const [arretes, setArretes] = useState<ResumeArrete[] | null | 'erreur'>(null);
  const chargerArretes = useCallback(
    () =>
      api<ResumeArrete[]>('/api/arretes')
        .then((l) => {
          setArretes(l);
          return l;
        })
        .catch(() => {
          setArretes('erreur');
          return null;
        }),
    [],
  );
  useEffect(() => {
    if (surArretes) void chargerArretes();
  }, [surArretes, chargerArretes]);
  const courant = Array.isArray(arretes)
    ? (arretes.find((a) => a.id === p.arrete) ?? arretes[0] ?? null)
    : null;
  const idCourant = courant?.id ?? null;
  useEffect(() => {
    if (surArretes && Array.isArray(arretes) && idCourant !== p.arrete) {
      navigate(adressePilotage({ ...p, arrete: idCourant }), { replace: true });
    }
  }, [surArretes, arretes, idCourant, p]);
  const [tout, setTout] = useState<CommandeTout>(TOUT_ABSENT);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  // Lecture de la liste « Équipe » terminée (réussie ou non) : la liste « Vue » n'est utilisable qu'ensuite (point 22).
  const [equipesLues, setEquipesLues] = useState(false);
  // Colonnes choisies (§12.7 point 8) : gardées par compte et par regroupement dans le navigateur, hors de l'adresse.
  const [choix, setChoix] = useState<Record<Regroupement, string[]>>(() => ({
    ressource: lireColonnes(stockageNavigateur(), 'ressource', utilisateurId),
    projet: lireColonnes(stockageNavigateur(), 'projet', utilisateurId),
    equipe: lireColonnes(stockageNavigateur(), 'equipe', utilisateurId),
  }));
  const choisir = (colonnes: string[]) => {
    setChoix((c) => ({ ...c, [regroupement]: colonnes }));
    ecrireColonnes(stockageNavigateur(), regroupement, utilisateurId, colonnes);
  };
  const retablir = () => {
    retablirColonnes(stockageNavigateur(), regroupement, utilisateurId);
    setChoix((c) => ({ ...c, [regroupement]: lireColonnes(null, regroupement, utilisateurId) }));
  };
  // Modèle de vue choisi (§12.7 point 22) : écrit l'adresse et les colonnes du regroupement du modèle.
  // Vue `exercice` (§12.7 point 48) : « Exercice » sur l'exercice en cours ; sans période : période inchangée.
  const appliquerVue = (c: ContenuVue) => {
    setChoix((x) => ({ ...x, [c.regroupement]: c.colonnes }));
    ecrireColonnes(stockageNavigateur(), c.regroupement, utilisateurId, c.colonnes);
    const suite = { affichage: c.affichage, regroupement: c.regroupement, equipe: c.equipe };
    if (c.periode === 'exercice') {
      setModePerso(false);
      aller({
        ...suite,
        periode: 'exercice',
        debut: premierMoisExercice(exerciceContenant(moisCourant, debutExercice), debutExercice),
        fin: undefined,
      });
    } else aller(suite);
  };
  useEffect(() => {
    api<Equipe[]>('/api/equipes')
      .then(setEquipes)
      .catch(() => setEquipes([]))
      .finally(() => setEquipesLues(true));
  }, []);

  const libelles = useLibelles();
  const proposees = new Set(colonnesProposees(affichage, peutCout, libelles).map((c) => c.id));
  const affichees = choix[regroupement].filter((id) => proposees.has(id));
  const aller = (suite: Partial<ParametresPilotage>) =>
    navigate(adressePilotage({ ...p, ...suite }));
  // Période (§12.7 points 32 et 33) : 12, 24 ou 36 mois, ou « Personnalisée » (De, À) ; seule l'adresse la garde.
  const lue = lirePeriode(debut, fin ?? null);
  const finEffective = fin ?? decalerMois(debut, 11);
  const [modePerso, setModePerso] = useState(false);
  const [brouillon, setBrouillon] = useState<{ de: string; a: string } | null>(null);
  useEffect(() => setBrouillon(null), [debut, fin]);
  const perso = !exercice && onglet === 'charge' && (modePerso || lue.choix === 'perso');
  // Flèches : un mois (N gardé), ou un exercice en « Exercice » (§12.7 point 44).
  const permis = exercice
    ? {
        precedent: sauterExercice(anneeExercice, -1) !== null,
        suivant: sauterExercice(anneeExercice, 1) !== null,
      }
    : peutDecalerPeriode(debut, fin ?? null);
  const decaler = (sens: -1 | 1) => {
    if (exercice) {
      const voisin = sauterExercice(anneeExercice, sens);
      if (voisin !== null) allerExercice(voisin);
      return;
    }
    const d = decalerPeriode(debut, fin ?? null, sens);
    aller({ debut: d.debut, fin: d.fin ?? undefined });
  };
  const changerPeriode = (valeur: string) => {
    if (valeur === 'exercice') {
      setModePerso(false);
      allerExercice(exerciceDeDepart(debut, debutExercice));
      return;
    }
    if (valeur === 'perso') {
      setModePerso(true);
      // Depuis « Exercice » : « De » = premier mois, « À » prérempli avec le dernier mois de l'exercice.
      if (exercice) aller({ periode: undefined, fin: undefined });
      return;
    }
    setModePerso(false);
    aller({
      periode: undefined,
      fin: finPourN(debut, valeur === '24' ? 24 : valeur === '36' ? 36 : 12) ?? undefined,
    });
  };
  const valeurPeriode = exercice
    ? 'exercice'
    : onglet === 'arretes'
      ? '12'
      : perso
        ? 'perso'
        : lue.choix;
  /** « Personnalisée » : saisie de De ou de À ; invalide : rien ne change, le message s'affiche. */
  const saisirPerso = (nouveauDe: string, nouveauA: string) => {
    if (!periodeValide(nouveauDe, nouveauA)) {
      setBrouillon({ de: nouveauDe, a: nouveauA });
      return;
    }
    setBrouillon(null);
    aller({
      debut: nouveauDe,
      fin: lirePeriode(nouveauDe, nouveauA).n === 12 ? undefined : nouveauA,
    });
  };
  // Mois de départ (12, 24, 36 mois, Bilan à date) : N gardé, `fin` suit `debut`.
  const changerDebut = (v: string): boolean => {
    if (parametresPlan(new URLSearchParams({ debut: v }), '').corrige) return false;
    if (fin === undefined) {
      aller({ debut: v });
      return true;
    }
    const nouvelleFin = decalerMois(fin, indiceMois(v) - indiceMois(debut));
    if (nouvelleFin > '2099-12' || nouvelleFin < '2000-01') return false;
    aller({ debut: v, fin: nouvelleFin });
    return true;
  };
  // Brouillon de la case « Mois de départ » (D-405) : gardé tant que la saisie n'est pas un mois complet applicable ;
  // sortie de la case : retour au mois appliqué, sans message ni requête.
  const [brouillonDebut, setBrouillonDebut] = useState<string | null>(null);
  useEffect(() => setBrouillonDebut(null), [debut]);
  const saisirDebut = (valeur: string) => {
    const s = saisirMois(valeur);
    if (s.appliquer !== null && changerDebut(s.appliquer)) setBrouillonDebut(null);
    else setBrouillonDebut(valeur);
  };
  const periodeInvalide = brouillon !== null && !periodeValide(brouillon.de, brouillon.a);

  return (
    <>
      {surArretes && (
        <BarreArretes
          liste={arretes}
          courant={courant}
          administrateur={administrateur}
          controleur={controleur}
          peutEnregistrer={peutEnregistrer}
          onChoisir={(id) => aller({ arrete: id })}
          onEnregistre={(a) => {
            void chargerArretes().then(() => navigate(adressePilotage({ ...p, arrete: a.id })));
          }}
          onSupprime={() => void chargerArretes()}
          aide={<AideOnglet onglet="arretes" etat={aide} envoyer={envoyerAide} />}
        />
      )}
      {surArretes && courant !== null && (
        <Case
          label={t('Comparer à la situation en direct')}
          checked={p.comparer === true}
          onChange={(e) => aller({ comparer: e.target.checked || undefined })}
        />
      )}
      {onglet !== 'ecarts' && !p.comparer && (!surArretes || courant !== null) && (
        <div
          className={`flex flex-wrap items-end gap-x-3 ${periodeInvalide ? 'gap-y-6' : 'gap-y-2'}`}
        >
          {onglet === 'charge' && (
            <BarreVues
              courant={{
                affichage,
                regroupement,
                equipe,
                colonnes: choix[regroupement],
                ...(exercice ? { periode: 'exercice' as const } : {}),
              }}
              peutCout={peutCout}
              equipes={equipes.map((e) => Number(e.id))}
              equipesLues={equipesLues}
              onAppliquer={appliquerVue}
            />
          )}
          <Select
            label={t('Équipe')}
            value={valeurEquipe(equipe)}
            onChange={(e) => {
              const v = e.target.value;
              aller({ equipe: v === '' ? 'toutes' : v === 'aucune' ? 'aucune' : Number(v) });
            }}
            options={[
              { value: '', label: t('Toutes') },
              { value: 'aucune', label: t('Sans équipe') },
              ...equipes.map((e) => ({ value: String(e.id), label: e.nom })),
            ]}
          />
          {perso ? (
            <>
              <ChampDate
                label={t('De')}
                type="month"
                min="2000-01"
                max="2099-12"
                id="periode-de"
                value={brouillon?.de ?? debut}
                aria-describedby={periodeInvalide ? 'periode-a-erreur' : undefined}
                onChange={(v) => saisirPerso(v, brouillon?.a ?? finEffective)}
              />
              <ChampDate
                label={t('À')}
                type="month"
                min="2000-01"
                max="2099-12"
                id="periode-a"
                className="relative [&>p]:absolute [&>p]:top-full [&>p]:mt-1 [&>p]:whitespace-nowrap"
                value={brouillon?.a ?? finEffective}
                {...(periodeInvalide ? { erreur: t('Période invalide.') } : {})}
                onChange={(v) => saisirPerso(brouillon?.de ?? debut, v)}
              />
            </>
          ) : exercice ? (
            <Select
              label={t('Exercice')}
              value={String(anneeExercice)}
              onChange={(e) => allerExercice(Number(e.target.value))}
              options={listeExercices(moisCourant, debutExercice, anneeExercice).map((o) => ({
                value: String(o.annee),
                label: o.libelle,
              }))}
            />
          ) : (
            <ChampDate
              label={t('Mois de départ')}
              type="month"
              min="2000-01"
              max="2099-12"
              value={brouillonDebut ?? debut}
              onChange={saisirDebut}
              onBlur={() => setBrouillonDebut(null)}
            />
          )}
          <Select
            label={t('Période')}
            value={valeurPeriode}
            onChange={(e) => changerPeriode(e.target.value)}
            options={optionsPeriode(onglet)}
          />
          <div className="flex gap-x-3">
            <Button
              variante="secondaire"
              className="px-2!"
              disabled={!permis.precedent}
              onClick={() => decaler(-1)}
            >
              <ChevronLeft aria-hidden className="size-4" />
              {exercice ? t('Exercice précédent') : t('Mois précédent')}
            </Button>
            <Button
              variante="secondaire"
              className="px-2!"
              disabled={!permis.suivant}
              onClick={() => decaler(1)}
            >
              {exercice ? t('Exercice suivant') : t('Mois suivant')}
              <ChevronRight aria-hidden className="size-4" />
            </Button>
          </div>
          <BasculeAffichage
            options={optionsAffichage(peutCout, libelles)}
            valeur={affichage}
            onChoisir={(a) => aller({ affichage: a })}
          />
          <Select
            label={t('Regroupement')}
            value={regroupement}
            onChange={(e) =>
              aller({
                regroupement:
                  optionsRegroupement(onglet).find((o) => o.value === e.target.value)?.value ??
                  'ressource',
              })
            }
            options={optionsRegroupement(onglet)}
          />
          <MenuColonnesPilotage
            affichage={affichage}
            n={onglet === 'charge' ? lue.n : 12}
            finances={peutCout}
            choix={choix[regroupement]}
            onChoix={choisir}
            onRetablir={retablir}
          />
          {tout.visible && (
            <Button variante="secondaire" aria-expanded={tout.toutOuvert} onClick={tout.basculer}>
              {tout.toutOuvert ? t('Tout replier') : t('Tout déplier')}
            </Button>
          )}
          <LienTelechargement
            href={adresseExportTableau({
              debut,
              ...(surArretes ? {} : { fin }),
              equipe,
              affichage,
              regroupement,
              colonnes: affichees,
              ...(surArretes && courant ? { arrete: courant.id } : {}),
            })}
          >
            {t('Exporter CSV')}
          </LienTelechargement>
          {onglet === 'charge' && controleur && <ExportImputations />}
          {onglet === 'charge' && <AideOnglet onglet="charge" etat={aide} envoyer={envoyerAide} />}
        </div>
      )}
      <Tabs.Content value="charge">
        <TableauPilotage
          debut={debut}
          fin={fin}
          equipe={equipe}
          affichage={affichage}
          regroupement={regroupement}
          colonnes={affichees}
          equipes={equipes}
          finances={peutCout}
          onTout={setTout}
        />
      </Tabs.Content>
      <Tabs.Content value="arretes">
        {courant && p.comparer && (
          <ComparaisonBilan
            key={courant.id}
            arrete={courant.id}
            affichage={affichage}
            onAffichage={(a) => aller({ affichage: a })}
          />
        )}
        {courant && !p.comparer && (
          <TableauPilotage
            debut={debut}
            equipe={equipe}
            affichage={affichage}
            regroupement={regroupement}
            colonnes={affichees}
            equipes={equipes}
            finances={peutCout}
            onTout={setTout}
            arrete={courant.id}
          />
        )}
      </Tabs.Content>
      <Tabs.Content value="ecarts">
        <OngletEcarts
          utilisateurId={utilisateurId}
          administrateur={administrateur}
          aide={<AideOnglet onglet="ecarts" etat={aide} envoyer={envoyerAide} />}
        />
      </Tabs.Content>
    </>
  );
}

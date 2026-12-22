import { formaterJour } from '../../dates';
import { t } from '../../langue';
import { Save, Trash2 } from 'lucide-react';
import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { api, ApiError } from '../../api';
import { Badge } from '../../components/Badge';
import { Button } from '../../components/Button';
import { Confirmation } from '../../components/Confirmation';
import { Dialog } from '../../components/Dialog';
import { Chargement, Vide } from '../../components/Etat';
import { Field } from '../../components/Field';
import { LienTelechargement } from '../../components/LienTelechargement';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import {
  adresseExportEcarts,
  ecrireProjetEcarts,
  libelleVersion,
  lireProjetEcarts,
  valeurEcart,
} from '../../ecarts/logique';
import { aujourdhuiLocal } from '../../imputations/logique';
import { racines, sousProjets, type ProjetArbre } from '../../projets/arbre';
import { libellesProjets } from '../../projets/libelle';
import { stockageNavigateur } from '../../plan-de-charge/vue';
import { creerChargeur } from '../projet/chargements';
import { FormulaireDialogue } from '../projet/commun';

/** Version de référence (GET /api/projets/:id/references, D-325 point 3). */
interface Version {
  id: number;
  nom: string;
  cree_le: string;
  auteur: string;
}

interface Valeurs {
  charge_reference: number | null;
  charge_actuelle: number | null;
  ecart_charge: number | null;
  ecart_pourcent: number | null;
  fin_reference: string | null;
  fin_actuelle: string | null;
  ecart_fin: number | null;
}
type Etat = 'commune' | 'nouvelle' | 'retiree';
type LigneElement = Valeurs & {
  element_id: number;
  type: 'activite' | 'jalon';
  wbs: string;
  nom: string;
  etat: Etat;
};
type LigneProjet = Valeurs & {
  projet_id: number;
  code: string;
  nom: string;
  etat: Etat;
  elements: LigneElement[];
};
interface Ecarts {
  projets: LigneProjet[];
}

const COLONNES = [
  t('Charge de référence'),
  t('Charge actuelle'),
  t('Écart de charge (j)'),
  t('Écart de charge (%)'),
  t('Fin de référence'),
  t('Fin actuelle'),
  t('Écart de fin (j ouvrés)'),
] as const;

/** Projets dans l'ordre de l'arborescence (parcours en profondeur, rang dans la fratrie). */
function ordreArborescence<P extends ProjetArbre>(projets: P[]): P[] {
  const resultat: P[] = [];
  const visiter = (p: P) => {
    resultat.push(p);
    for (const s of sousProjets(projets, p.id)) visiter(s);
  };
  for (const r of racines(projets)) visiter(r);
  return resultat;
}

/** Couleur d'un écart : retard ou surcroît (positif) en couleur d'alerte ; avance ou baisse sans couleur. */
const classeEcart = (v: number | null) => (v !== null && v > 0 ? 'text-danger' : '');

function Cellules({ ligne }: { ligne: Valeurs }) {
  const valeurs = [
    ligne.charge_reference,
    ligne.charge_actuelle,
    ligne.ecart_charge,
    ligne.ecart_pourcent,
    ligne.fin_reference,
    ligne.fin_actuelle,
    ligne.ecart_fin,
  ];
  return (
    <>
      {valeurs.map((v, i) => (
        <td
          key={COLONNES[i]}
          className={`px-2 py-1 text-right whitespace-nowrap tabular-nums ${
            i === 2 || i === 3 || i === 6 ? classeEcart(v as number | null) : ''
          }`}
        >
          {valeurEcart(v)}
        </td>
      ))}
    </>
  );
}

function Marque({ children }: { children: string }) {
  return (
    <>
      {' '}
      <span className="ml-1 font-normal">
        <Badge statut="neutre">{children}</Badge>
      </span>
    </>
  );
}

const ID_SUPPRIMER = 'supprimer-reference';

type ProjetListe = ProjetArbre & { peut_ecrire: boolean };

/** Onglet « Écarts » du Pilotage (D-325, SPEC §7 « Planning de référence et écarts », point 6) : lecture seule. */
export function OngletEcarts({
  utilisateurId,
  administrateur,
  aide,
}: {
  utilisateurId: number | string;
  administrateur: boolean;
  /** Bouton « ? » (§12.7 point 17), en bout de rangée. */
  aide: ReactNode;
}) {
  const [projets, setProjets] = useState<ProjetListe[] | null | 'erreur'>(null);
  const [projetId, setProjetId] = useState<number | null>(() =>
    lireProjetEcarts(stockageNavigateur(), utilisateurId),
  );
  const [versions, setVersions] = useState<Version[] | null | 'erreur'>(null);
  const [versionId, setVersionId] = useState<number | null>(null);
  const [ecarts, setEcarts] = useState<Ecarts | null | 'erreur'>(null);
  const [enregistrement, setEnregistrement] = useState(false);
  const [suppression, setSuppression] = useState(false);

  useEffect(() => {
    api<ProjetListe[]>('/api/projets')
      .then((l) => setProjets(ordreArborescence(l.filter((p) => !p.est_modele))))
      .catch(() => setProjets('erreur'));
  }, []);

  const liste = Array.isArray(projets) ? projets : [];
  const projet = liste.find((p) => p.id === projetId) ?? null;
  const libelles = libellesProjets(liste);

  // D-334 : seule la réponse du dernier chargement des références s'applique (motif de `useListe`, D-311, D-331) ;
  // un changement de projet abandonne le chargement en cours.
  const chargeurVersions = useRef(creerChargeur());
  const chargerVersions = useCallback((id: number, choisir?: number) => {
    setVersions(null);
    chargeurVersions.current.lancer(
      (signal) => api<Version[]>(`/api/projets/${id}/references`, { signal }),
      (r) => {
        if (r.statut === 'erreur') {
          setVersions('erreur');
          return;
        }
        setVersions(r.donnees);
        setVersionId(choisir ?? r.donnees[0]?.id ?? null);
      },
    );
  }, []);

  useEffect(() => {
    setEcarts(null);
    setVersionId(null);
    if (projet) chargerVersions(projet.id);
    else setVersions(null);
    return () => chargeurVersions.current.abandonner();
  }, [projet, chargerVersions]);

  useEffect(() => {
    if (!projet || versionId === null) return;
    let courant = true;
    setEcarts(null);
    api<Ecarts>(`/api/ecarts?projet=${projet.id}&reference=${versionId}`)
      .then((e) => courant && setEcarts(e))
      .catch(() => courant && setEcarts('erreur'));
    return () => {
      courant = false;
    };
  }, [projet, versionId]);

  const choisirProjet = (valeur: string) => {
    const id = valeur === '' ? null : Number(valeur);
    setProjetId(id);
    ecrireProjetEcarts(stockageNavigateur(), utilisateurId, id);
  };

  if (projets === null) return <Chargement />;
  if (projets === 'erreur') {
    return <Notification type="erreur">{t('Impossible de charger les projets.')}</Notification>;
  }
  const listeVersions = Array.isArray(versions) ? versions : [];
  const version = listeVersions.find((v) => v.id === versionId) ?? null;

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <Select
          label={t('Projet')}
          className="min-w-56"
          value={projet ? String(projet.id) : ''}
          onChange={(e) => choisirProjet(e.target.value)}
          options={[
            { value: '', label: t('Choisir un projet') },
            ...liste.map((p) => ({
              value: String(p.id),
              label: libelles.get(p.id)?.texte ?? p.nom,
              title: p.code,
            })),
          ]}
        />
        {projet && listeVersions.length > 0 && (
          <Select
            label={t('Comparer à')}
            className="min-w-56"
            value={versionId === null ? '' : String(versionId)}
            onChange={(e) => setVersionId(Number(e.target.value))}
            options={listeVersions.map((v) => ({
              value: String(v.id),
              label: libelleVersion(v.nom, v.cree_le),
            }))}
          />
        )}
        {projet?.peut_ecrire && (
          <Button variante="secondaire" onClick={() => setEnregistrement(true)}>
            <Save aria-hidden className="size-4" />
            {t('Enregistrer une référence')}
          </Button>
        )}
        {administrateur && version && (
          <Button id={ID_SUPPRIMER} variante="secondaire" onClick={() => setSuppression(true)}>
            <Trash2 aria-hidden className="size-4" />
            {t('Supprimer la référence')} {version.nom}
          </Button>
        )}
        {projet && version && (
          <LienTelechargement href={adresseExportEcarts(projet.id, version.id)}>
            {t('Exporter (CSV)')}
          </LienTelechargement>
        )}
        {aide}
      </div>

      {!projet && <Vide>{t('Choisissez un projet.')}</Vide>}
      {projet && versions === null && <Chargement />}
      {projet && versions === 'erreur' && (
        <Notification type="erreur">{t('Impossible de charger les références.')}</Notification>
      )}
      {projet && Array.isArray(versions) && versions.length === 0 && (
        <Vide>{t('Aucune référence pour ce projet.')}</Vide>
      )}
      {projet && version && ecarts === null && <Chargement />}
      {projet && version && ecarts === 'erreur' && (
        <Notification type="erreur">{t('Impossible de charger les écarts.')}</Notification>
      )}
      {projet && version && ecarts !== null && ecarts !== 'erreur' && (
        <TableauEcarts ecarts={ecarts} />
      )}

      <Dialog
        ouvert={enregistrement}
        onOuvertChange={setEnregistrement}
        titre={t('Enregistrer une référence')}
        description={t(
          'La référence fige la charge assignée et les dates planifiées du projet et de ses sous-projets.',
        )}
      >
        {projet && (
          <FormulaireReference
            projetId={projet.id}
            onAnnuler={() => setEnregistrement(false)}
            onSucces={(v) => {
              setEnregistrement(false);
              chargerVersions(projet.id, v.id);
            }}
          />
        )}
      </Dialog>
      {suppression && version && projet && (
        <Confirmation
          alerte
          titre={t('Supprimer la référence ?')}
          description={t('La référence {0} sera supprimée définitivement.', version.nom)}
          action={() => api(`/api/references/${version.id}`, { method: 'DELETE' })}
          onSucces={() => {
            setSuppression(false);
            chargerVersions(projet.id);
          }}
          onAnnuler={() => setSuppression(false)}
          focusRetour={() => document.getElementById(ID_SUPPRIMER)}
        />
      )}
    </div>
  );
}

function FormulaireReference({
  projetId,
  onSucces,
  onAnnuler,
}: {
  projetId: number;
  onSucces: (v: Version) => void;
  onAnnuler: () => void;
}) {
  const [nom, setNom] = useState('');
  return (
    <FormulaireDialogue<Version>
      libelle={t('Enregistrer')}
      inactif={nom.trim() === ''}
      envoyer={() =>
        api<Version>(`/api/projets/${projetId}/references`, { method: 'POST', body: { nom } })
      }
      texteErreur={(err) =>
        err instanceof ApiError && err.code === 'nom_existant'
          ? t('Une référence porte déjà ce nom.')
          : t('Enregistrement impossible pour le moment. Réessayez.')
      }
      onSucces={onSucces}
      onAnnuler={onAnnuler}
    >
      <Field
        label={t('Nom')}
        required
        maxLength={100}
        value={nom}
        onChange={(e) => setNom(e.target.value)}
      />
      <p className="text-texte-second">
        {t('Date :')} {formaterJour(aujourdhuiLocal())}
      </p>
    </FormulaireDialogue>
  );
}

function TableauEcarts({ ecarts }: { ecarts: Ecarts }) {
  const libelles = libellesProjets(
    ecarts.projets.map((p) => ({ id: p.projet_id, code: p.code, nom: p.nom })),
  );
  return (
    <div
      role="region"
      aria-label={t('Analyse des écarts')}
      tabIndex={0}
      className="max-w-full overflow-x-auto rounded-ui border border-bordure bg-surface shadow-ui focus-visible:outline-offset-[-2px]"
    >
      {ecarts.projets.length === 0 ? (
        <Vide>{t('Aucun élément dans ce projet.')}</Vide>
      ) : (
        <table className="w-full border-separate border-spacing-0 text-left">
          <caption className="sr-only">{t('Analyse des écarts')}</caption>
          <thead className="bg-surface-entete text-texte-second">
            <tr>
              <th
                scope="col"
                className="sticky left-0 z-10 min-w-48 border-r border-b border-bordure bg-surface-entete px-3 py-2 font-semibold whitespace-nowrap"
              >
                {t('Élément')}
              </th>
              {COLONNES.map((c) => (
                <th
                  key={c}
                  scope="col"
                  className="border-b border-bordure px-2 py-2 text-right align-bottom font-semibold"
                >
                  {c}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ecarts.projets.map((p) => (
              <Fragment key={p.projet_id}>
                <tr className="bg-surface-alt font-semibold [&>*]:border-b [&>*]:border-bordure">
                  <th
                    scope="row"
                    title={p.code}
                    className="sticky left-0 z-10 border-r border-bordure bg-surface-alt px-3 py-1 whitespace-nowrap"
                  >
                    {libelles.get(p.projet_id)?.texte ?? p.nom}
                    {p.etat === 'nouvelle' && <Marque>{t('nouvelle')}</Marque>}
                    {p.etat === 'retiree' && <Marque>{t('retirée')}</Marque>}
                  </th>
                  <Cellules ligne={p} />
                </tr>
                {p.elements.map((e) => (
                  <tr
                    key={e.element_id}
                    className={`group hover:bg-survol [&>*]:border-b [&>*]:border-bordure ${
                      e.etat === 'retiree' ? 'text-texte-aide' : ''
                    }`}
                  >
                    <th
                      scope="row"
                      className="sticky left-0 z-10 border-r border-bordure bg-surface py-1 pr-3 font-normal whitespace-nowrap group-hover:bg-survol"
                      style={{ paddingLeft: `${0.75 + e.wbs.split('.').length * 0.75}rem` }}
                    >
                      {`${e.wbs} ${e.nom}`}
                      {e.type === 'jalon' && <Marque>{t('jalon')}</Marque>}
                      {e.etat === 'nouvelle' && <Marque>{t('nouvelle')}</Marque>}
                      {e.etat === 'retiree' && <Marque>{t('retirée')}</Marque>}
                    </th>
                    <Cellules ligne={e} />
                  </tr>
                ))}
              </Fragment>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}

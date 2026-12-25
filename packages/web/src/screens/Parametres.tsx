import { t } from '../langue';
import { useEffect, useId, useRef, useState } from 'react';
import { MONNAIES, type Couleurs, type Libelles } from '@planersource/engine';
import { api } from '../api';
import { Button } from '../components/Button';
import { Confirmation } from '../components/Confirmation';
import { Chargement } from '../components/Etat';
import { ChampDate } from '../components/ChampDate';
import { Field } from '../components/Field';
import { GardeSortie } from '../components/GardeSortie';
import { Layout } from '../components/Layout';
import { Notification } from '../components/Notification';
import { Select } from '../components/Select';
import logoClair from '../assets/logo/logo-clair.png';
import { organisationARetablir, retablirOrganisation } from './retablir-organisation';
import type { Langue } from '../langue';
import { useParametres } from '../parametres';
import { CouleursRubrique } from './ParametresCouleurs';
import { IntercoRubrique } from './Interco';
import { LangueRubrique } from './ParametresLangue';
import { LibellesRubrique } from './ParametresLibelles';
import { MSG_FORMAT, MSG_LOURD, Rubrique, texteRefus, type Retour } from './RubriqueParametres';
import { aujourdhuiLocal } from '../imputations/logique';
import { moisDe } from '../plan-de-charge/logique';
import {
  exerciceContenant,
  libelleExercice,
  libelleFin,
  NOMS_MOIS,
} from '../plan-de-charge/exercice';

// Écran « Paramètres » (SPEC §8 « Paramètres (param, D-374) » points 1 à 5, lot param-1, D-376) : administrateur seul.
// Quatre rubriques en formulaires indépendants (« Couleurs » : param-2, ParametresCouleurs.tsx) ; un enregistrement
// n'envoie que les champs de sa rubrique.

interface ParametresAdmin {
  nom_organisation: string | null;
  monnaie: string;
  bandeau_texte: string | null;
  bandeau_fin: string | null;
  logo: { clair: string | null; sombre: string | null };
  couleurs: Couleurs | null;
  libelles: Libelles;
  exercice_debut: number;
  langue: Langue;
}

const NOMS_MONNAIES: Record<string, string> = {
  EUR: t('euro'),
  USD: t('dollar américain'),
  GBP: t('livre sterling'),
  CHF: t('franc suisse'),
  CAD: t('dollar canadien'),
  AUD: t('dollar australien'),
  SEK: t('couronne suédoise'),
  NOK: t('couronne norvégienne'),
  DKK: t('couronne danoise'),
  PLN: t('zloty'),
};

const MAX_NOM = 80;
const MAX_BANDEAU = 150;
const MAX_LOGO = 512_000;

const CLASSE_FICHIER =
  'text-normal text-texte-fort file:mr-3 file:h-8 file:cursor-pointer file:rounded-ui file:border file:border-bordure-champ file:bg-surface file:px-3 file:font-semibold file:text-texte-fort hover:file:bg-surface-alt';

const points = (s: string): number => Array.from(s).length;

/** Signature PNG, JPEG ou WebP (le serveur contrôle à nouveau : jamais l'extension ni le type annoncé). */
async function formatReconnu(f: File): Promise<boolean> {
  const o = new Uint8Array(await f.slice(0, 12).arrayBuffer());
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => o[i] === v);
  const jpeg = o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff;
  const texte = (a: number, b: number) => String.fromCharCode(...o.slice(a, b));
  return png || jpeg || (texte(0, 4) === 'RIFF' && texte(8, 12) === 'WEBP');
}

function Organisation({
  courant,
  surChangement,
  surModifie,
}: {
  courant: ParametresAdmin;
  surChangement: () => Promise<void>;
  surModifie: (m: boolean) => void;
}) {
  const [nom, setNom] = useState(courant.nom_organisation ?? '');
  const [clair, setClair] = useState<File | null>(null);
  const [sombre, setSombre] = useState<File | null>(null);
  const [retour, setRetour] = useState<Retour>(null);
  const [enCours, setEnCours] = useState(false);
  const [confirmer, setConfirmer] = useState(false);
  const champClair = useRef<HTMLInputElement>(null);
  const champSombre = useRef<HTMLInputElement>(null);
  const idClair = useId();
  const idSombre = useId();

  const nomNettoye = nom.trim();
  const nomModifie = nomNettoye !== (courant.nom_organisation ?? '');
  const modifie = nomModifie || clair !== null || sombre !== null;
  useEffect(() => surModifie(modifie), [modifie, surModifie]);

  const aperçuClair = useObjectUrl(clair) ?? courant.logo.clair ?? logoClair;
  const aperçuSombre = useObjectUrl(sombre) ?? courant.logo.sombre;

  const enregistrer = async () => {
    setRetour(null);
    for (const f of [clair, sombre]) {
      if (!f) continue;
      if (f.size > MAX_LOGO) return setRetour({ type: 'erreur', texte: MSG_LOURD });
      if (!(await formatReconnu(f))) return setRetour({ type: 'erreur', texte: MSG_FORMAT });
    }
    if (points(nomNettoye) > MAX_NOM) {
      return setRetour({
        type: 'erreur',
        texte: t('Le nom ne peut pas dépasser {0} caractères.', MAX_NOM),
      });
    }
    setEnCours(true);
    try {
      // Fichiers d'abord (le refus le plus probable), nom ensuite : un refus d'un fichier n'écrit rien.
      if (clair) await api('/api/parametres/logo/clair', { method: 'PUT', octets: clair });
      if (sombre) await api('/api/parametres/logo/sombre', { method: 'PUT', octets: sombre });
      if (nomModifie) {
        await api('/api/parametres', {
          method: 'PATCH',
          body: { nom_organisation: nomNettoye === '' ? null : nomNettoye },
        });
      }
      setClair(null);
      setSombre(null);
      if (champClair.current) champClair.current.value = '';
      if (champSombre.current) champSombre.current.value = '';
      await surChangement();
      setRetour({ type: 'succes', texte: t('Paramètres enregistrés.') });
    } catch (err) {
      setRetour({ type: 'erreur', texte: texteRefus(err) });
    } finally {
      setEnCours(false);
    }
  };

  const retirerSombre = async () => {
    setRetour(null);
    try {
      await api('/api/parametres/logo/sombre', { method: 'DELETE' });
      await surChangement();
      setRetour({ type: 'succes', texte: t('Paramètres enregistrés.') });
    } catch (err) {
      setRetour({ type: 'erreur', texte: texteRefus(err) });
    }
  };

  return (
    <>
      <Rubrique
        titre={t('Organisation')}
        retour={retour}
        enCours={enCours}
        onSoumettre={() => void enregistrer()}
        inactif={!modifie}
      >
        <div className="flex flex-col gap-1">
          <Field
            label={t("Nom de l'organisation")}
            value={nom}
            onChange={(e) => {
              setNom(e.target.value);
              setRetour(null);
            }}
          />
          <p className="text-petit text-texte-aide">{`${points(nomNettoye)} / ${MAX_NOM}`}</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={idClair} className="font-semibold text-texte-fort">
                {t('Logo (fond clair)')}
              </label>
              <input
                id={idClair}
                ref={champClair}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className={CLASSE_FICHIER}
                onChange={(e) => {
                  setClair(e.target.files?.[0] ?? null);
                  setRetour(null);
                }}
              />
            </div>
            <figure className="flex flex-col gap-1">
              <figcaption className="text-petit text-texte-aide">{t('Fond clair')}</figcaption>
              <div className="flex h-16 items-center rounded-ui border border-bordure bg-apercu-clair px-3">
                <img
                  src={aperçuClair}
                  alt={t('Aperçu du logo (fond clair)')}
                  className="max-h-10 w-auto max-w-full object-contain"
                />
              </div>
            </figure>
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex flex-col gap-1">
              <label htmlFor={idSombre} className="font-semibold text-texte-fort">
                {t('Logo (fond foncé, facultatif)')}
              </label>
              <input
                id={idSombre}
                ref={champSombre}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className={CLASSE_FICHIER}
                onChange={(e) => {
                  setSombre(e.target.files?.[0] ?? null);
                  setRetour(null);
                }}
              />
            </div>
            {aperçuSombre && (
              <figure className="flex flex-col gap-1">
                <figcaption className="text-petit text-texte-aide">{t('Fond foncé')}</figcaption>
                <div className="flex h-16 items-center rounded-ui border border-bordure bg-apercu-sombre px-3">
                  <img
                    src={aperçuSombre}
                    alt={t('Aperçu du logo (fond foncé)')}
                    className="max-h-10 w-auto max-w-full object-contain"
                  />
                </div>
              </figure>
            )}
          </div>
        </div>
        <p className="text-petit text-texte-aide">
          {t(
            'PNG, JPEG ou WebP, 500 Ko au plus. Sans variante foncée, le logo clair sert partout.',
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {courant.logo.sombre && (
            <Button variante="secondaire" onClick={() => void retirerSombre()}>
              {t('Retirer la variante sombre')}
            </Button>
          )}
          <Button
            variante="secondaire"
            disabled={!organisationARetablir(courant)}
            onClick={() => setConfirmer(true)}
          >
            {t("Rétablir l'organisation par défaut")}
          </Button>
        </div>
      </Rubrique>
      {confirmer && (
        <Confirmation
          titre={t("Rétablir l'organisation par défaut ?")}
          description={t('Le nom de l’organisation sera effacé et le logo PlanerSource rétabli.')}
          libelleConfirmer={t('Rétablir')}
          variante="primaire"
          action={() =>
            retablirOrganisation(api, courant).catch(async (err) => {
              // Un des deux appels a échoué : l'état réel est relu avant d'afficher le refus.
              await surChangement().catch(() => undefined);
              throw err;
            })
          }
          messageErreur={texteRefus}
          onSucces={() => {
            setConfirmer(false);
            setNom('');
            setClair(null);
            setSombre(null);
            if (champClair.current) champClair.current.value = '';
            if (champSombre.current) champSombre.current.value = '';
            void surChangement().then(() =>
              setRetour({ type: 'succes', texte: t('Paramètres enregistrés.') }),
            );
          }}
          onAnnuler={() => setConfirmer(false)}
        />
      )}
    </>
  );
}

function useObjectUrl(f: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!f) return setUrl(null);
    const u = URL.createObjectURL(f);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [f]);
  return url;
}

function MonnaieRubrique({
  courant,
  surChangement,
  surModifie,
}: {
  courant: ParametresAdmin;
  surChangement: () => Promise<void>;
  surModifie: (m: boolean) => void;
}) {
  const [monnaie, setMonnaie] = useState(courant.monnaie);
  const [retour, setRetour] = useState<Retour>(null);
  const [enCours, setEnCours] = useState(false);
  const modifie = monnaie !== courant.monnaie;
  useEffect(() => surModifie(modifie), [modifie, surModifie]);
  const enregistrer = async () => {
    setRetour(null);
    setEnCours(true);
    try {
      await api('/api/parametres', { method: 'PATCH', body: { monnaie } });
      await surChangement();
      setRetour({ type: 'succes', texte: t('Paramètres enregistrés.') });
    } catch (err) {
      setRetour({ type: 'erreur', texte: texteRefus(err) });
    } finally {
      setEnCours(false);
    }
  };
  return (
    <Rubrique
      titre={t('Monnaie')}
      retour={retour}
      enCours={enCours}
      onSoumettre={() => void enregistrer()}
      inactif={!modifie}
    >
      <Select
        label={t('Monnaie')}
        value={monnaie}
        onChange={(e) => {
          setMonnaie(e.target.value);
          setRetour(null);
        }}
        options={MONNAIES.map((c) => ({ value: c, label: `${c} — ${NOMS_MONNAIES[c]}` }))}
      />
      <p className="text-petit text-warning">
        {t('Changer la monnaie ne convertit pas les montants.')}
      </p>
    </Rubrique>
  );
}

/**
 * Rubrique « Exercice fiscal » (SPEC §8 point 11 d, D-416) : séparée de « Organisation », que « Rétablir l'organisation
 * par défaut » ne touche pas. Fin et libellé de l'exercice en cours calculés en direct, sans enregistrement.
 */
function ExerciceRubrique({
  courant,
  surChangement,
  surModifie,
}: {
  courant: ParametresAdmin;
  surChangement: () => Promise<void>;
  surModifie: (m: boolean) => void;
}) {
  const [debut, setDebut] = useState(courant.exercice_debut);
  const [retour, setRetour] = useState<Retour>(null);
  const [enCours, setEnCours] = useState(false);
  const modifie = debut !== courant.exercice_debut;
  useEffect(() => surModifie(modifie), [modifie, surModifie]);
  const moisCourant = moisDe(aujourdhuiLocal());
  const enregistrer = async () => {
    setRetour(null);
    setEnCours(true);
    try {
      await api('/api/parametres', { method: 'PATCH', body: { exercice_debut: debut } });
      await surChangement();
      setRetour({ type: 'succes', texte: t('Paramètres enregistrés.') });
    } catch (err) {
      setRetour({ type: 'erreur', texte: texteRefus(err) });
    } finally {
      setEnCours(false);
    }
  };
  return (
    <Rubrique
      titre={t('Exercice fiscal')}
      retour={retour}
      enCours={enCours}
      onSoumettre={() => void enregistrer()}
      inactif={!modifie}
    >
      <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
        <Select
          label={t("Début de l'exercice")}
          value={String(debut)}
          onChange={(e) => {
            setDebut(Number(e.target.value));
            setRetour(null);
          }}
          options={NOMS_MOIS.map((nom, i) => ({ value: String(i + 1), label: nom }))}
        />
        <p className="flex h-8 items-center text-texte">{libelleFin(debut)}</p>
      </div>
      <p className="text-petit text-texte-aide">
        {t(
          'Exercice en cours : {0}',
          libelleExercice(exerciceContenant(moisCourant, debut), debut),
        )}
      </p>
    </Rubrique>
  );
}

function BandeauRubrique({
  courant,
  surChangement,
  surModifie,
}: {
  courant: ParametresAdmin;
  surChangement: () => Promise<void>;
  surModifie: (m: boolean) => void;
}) {
  const [texte, setTexte] = useState(courant.bandeau_texte ?? '');
  const [fin, setFin] = useState(courant.bandeau_fin ?? '');
  const [retour, setRetour] = useState<Retour>(null);
  const [enCours, setEnCours] = useState(false);
  const nettoye = texte.trim();
  const modifie = nettoye !== (courant.bandeau_texte ?? '') || fin !== (courant.bandeau_fin ?? '');
  useEffect(() => surModifie(modifie), [modifie, surModifie]);
  const enregistrer = async () => {
    setRetour(null);
    if (points(nettoye) > MAX_BANDEAU) {
      return setRetour({
        type: 'erreur',
        texte: t('Le texte ne peut pas dépasser {0} caractères.', MAX_BANDEAU),
      });
    }
    setEnCours(true);
    try {
      await api('/api/parametres', {
        method: 'PATCH',
        body: {
          bandeau_texte: nettoye === '' ? null : nettoye,
          bandeau_fin: fin === '' ? null : fin,
        },
      });
      await surChangement();
      setRetour({ type: 'succes', texte: t('Paramètres enregistrés.') });
    } catch (err) {
      setRetour({ type: 'erreur', texte: texteRefus(err) });
    } finally {
      setEnCours(false);
    }
  };
  return (
    <Rubrique
      titre={t('Bandeau d’information')}
      retour={retour}
      enCours={enCours}
      onSoumettre={() => void enregistrer()}
      inactif={!modifie}
    >
      <div className="flex flex-col gap-1">
        {/* Saisie d'une seule ligne : un saut de ligne est refusé par le serveur, le champ n'en accepte pas. */}
        <Field
          label={t('Texte')}
          value={texte}
          onChange={(e) => {
            setTexte(e.target.value.replace(/[\r\n]+/g, ' '));
            setRetour(null);
          }}
        />
        <p className="text-petit text-texte-aide">{`${points(nettoye)} / ${MAX_BANDEAU}`}</p>
      </div>
      <ChampDate
        label={t("Afficher jusqu'au")}
        value={fin}
        aide={t('Facultatif. Le jour indiqué est inclus.')}
        onChange={(v) => {
          setFin(v);
          setRetour(null);
        }}
      />
      {nettoye !== '' && (
        <div className="flex flex-col gap-1">
          <span className="text-petit text-texte-aide">{t('Aperçu')}</span>
          <p className="truncate rounded-ui border border-info bg-info-bg px-2 text-petit leading-4 text-info">
            {nettoye}
          </p>
        </div>
      )}
    </Rubrique>
  );
}

export function Parametres() {
  const { recharger } = useParametres();
  const [courant, setCourant] = useState<ParametresAdmin | null>(null);
  const [erreur, setErreur] = useState(false);
  const modifiees = useRef(new Set<string>());
  const [nbModifiees, setNbModifiees] = useState(0);

  const lire = async () => {
    try {
      setCourant(await api<ParametresAdmin>('/api/parametres'));
    } catch {
      setErreur(true);
    }
  };
  useEffect(() => {
    void lire();
  }, []);

  /** Après un enregistrement réussi : relecture de l'écran et des paramètres publics de l'application. */
  const surChangement = async () => {
    await Promise.all([lire(), recharger()]);
  };
  const suivre = (nom: string) => (m: boolean) => {
    if (m ? modifiees.current.has(nom) : !modifiees.current.has(nom)) return;
    if (m) modifiees.current.add(nom);
    else modifiees.current.delete(nom);
    setNbModifiees(modifiees.current.size);
  };
  const surOrganisation = useRef(suivre('organisation')).current;
  const surMonnaie = useRef(suivre('monnaie')).current;
  const surExercice = useRef(suivre('exercice')).current;
  const surLangue = useRef(suivre('langue')).current;
  const surBandeau = useRef(suivre('bandeau')).current;
  const surCouleurs = useRef(suivre('couleurs')).current;
  const surLibelles = useRef(suivre('libelles')).current;

  return (
    <Layout titre={t('Paramètres')}>
      <GardeSortie modifie={nbModifiees > 0} />
      {erreur ? (
        <Notification type="erreur">{t('Impossible de charger les paramètres.')}</Notification>
      ) : !courant ? (
        <Chargement />
      ) : (
        <div className="flex flex-col gap-6">
          <Organisation
            courant={courant}
            surChangement={surChangement}
            surModifie={surOrganisation}
          />
          <MonnaieRubrique
            courant={courant}
            surChangement={surChangement}
            surModifie={surMonnaie}
          />
          <ExerciceRubrique
            courant={courant}
            surChangement={surChangement}
            surModifie={surExercice}
          />
          <LangueRubrique
            courant={courant.langue}
            surChangement={surChangement}
            surModifie={surLangue}
          />
          <BandeauRubrique
            courant={courant}
            surChangement={surChangement}
            surModifie={surBandeau}
          />
          <CouleursRubrique
            courant={courant.couleurs}
            surChangement={surChangement}
            surModifie={surCouleurs}
          />
          <LibellesRubrique
            courant={courant.libelles}
            surChangement={surChangement}
            surModifie={surLibelles}
          />
          <IntercoRubrique />
        </div>
      )}
    </Layout>
  );
}

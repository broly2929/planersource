import { NOM_MAX } from '../champsActivite';
import { t } from '../langue';
import { ListPlus, Pencil, Plus, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../api';
import { BoutonIcone } from '../components/BoutonIcone';
import { Button } from '../components/Button';
import { Case } from '../components/Case';
import { Confirmation, messageRefusSuppression } from '../components/Confirmation';
import { Dialog, useEnvoiEnCours, useFermeture } from '../components/Dialog';
import { Chargement, Vide } from '../components/Etat';
import { ChampDate } from '../components/ChampDate';
import { Field } from '../components/Field';
import { Layout } from '../components/Layout';
import { Notification } from '../components/Notification';
import { Select } from '../components/Select';
import { Table, type Colonne } from '../components/Table';
import { formaterDate, formaterNombre } from '../gantt/libelles';
import { dateDuJour } from '../dateDuJour';
import { Link, navigate } from '../router';
import {
  lignePeriode,
  ligneReste,
  profilEnvoye,
  profilSaisi,
  resteLisse,
  texteRefusCalendrier,
  type PeriodeConges,
} from '../profilConges';
import { PeriodesConges } from './PeriodesConges';

export interface Calendrier {
  id: number;
  nom: string;
  jours_travailles: number[];
  est_defaut: boolean;
  /** Congés prévisionnels par an (D-441). */
  conges_annuels: number;
  /** Bascule « congés connus jusqu'au » (D-441), AAAA-MM-JJ ou null. */
  conges_connus_jusqu_au: string | null;
  /** Périodes de congés récurrentes (D-496). */
  profil_conges: PeriodeConges[];
  feries: { jour: string; libelle: string }[];
}

/** Numéros ISO 1..7. */
export const JOURS = [
  t('Lundi'),
  t('Mardi'),
  t('Mercredi'),
  t('Jeudi'),
  t('Vendredi'),
  t('Samedi'),
  t('Dimanche'),
];
const OUVRES_PAR_DEFAUT = [1, 2, 3, 4, 5];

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
            err instanceof ApiError && err.status === 404 ? t('Calendrier introuvable.') : message,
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

/** Création (sans `calendrier`) ou modification d'un calendrier. */
function FormulaireCalendrier({
  calendrier,
  onCree,
  onAnnuler,
}: {
  calendrier?: Calendrier;
  onCree: () => void;
  onAnnuler: () => void;
}) {
  const [nom, setNom] = useState(calendrier?.nom ?? '');
  const [jours, setJours] = useState<number[]>(calendrier?.jours_travailles ?? OUVRES_PAR_DEFAUT);
  const [conges, setConges] = useState(String(calendrier?.conges_annuels ?? 0));
  const [connus, setConnus] = useState(calendrier?.conges_connus_jusqu_au ?? '');
  const [profil, setProfil] = useState(() => profilSaisi(calendrier?.profil_conges ?? []));
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const basculer = (numero: number, coche: boolean) =>
    setJours((j) => (coche ? [...j, numero] : j.filter((n) => n !== numero)));

  const soumettre = async (event: FormEvent) => {
    event.preventDefault();
    setErreur(null);
    if (jours.length === 0) {
      setErreur(t('Cochez au moins un jour travaillé.'));
      return;
    }
    setEnCours(true);
    try {
      await api(calendrier ? `/api/calendriers/${calendrier.id}` : '/api/calendriers', {
        method: calendrier ? 'PATCH' : 'POST',
        body: {
          nom,
          jours_travailles: [...jours].sort((a, b) => a - b),
          // Congés prévisionnels (D-441) : champ vide = 0 ; date vide = aucune bascule.
          conges_annuels: conges.trim() === '' ? 0 : Number(conges),
          conges_connus_jusqu_au: connus === '' ? null : connus,
          profil_conges: profilEnvoye(profil),
        },
      });
      onCree();
    } catch (err) {
      setErreur(
        texteRefusCalendrier(err) ??
          (err instanceof ApiError && err.status === 400
            ? t(
                'Données invalides : vérifiez le nom, les jours travaillés et les congés prévisionnels.',
              )
            : calendrier
              ? t('Enregistrement impossible pour le moment. Réessayez.')
              : t('Création impossible pour le moment. Réessayez.')),
      );
      setEnCours(false);
    }
  };

  return (
    <form onSubmit={soumettre} className="flex flex-col gap-4">
      {erreur && <Notification type="erreur">{erreur}</Notification>}
      <Field
        label={t('Nom')}
        required
        maxLength={NOM_MAX}
        value={nom}
        onChange={(e) => setNom(e.target.value)}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold text-texte-fort">{t('Jours travaillés')}</legend>
        {JOURS.map((libelle, i) => (
          <Case
            key={libelle}
            label={libelle}
            checked={jours.includes(i + 1)}
            onChange={(e) => basculer(i + 1, e.target.checked)}
          />
        ))}
      </fieldset>
      <div className="flex flex-wrap items-start gap-3">
        <Field
          label={t('Congés prévisionnels (jours par an)')}
          className="w-56"
          type="number"
          min={0}
          max={366}
          step={0.01}
          value={conges}
          onChange={(e) => setConges(e.target.value)}
        />
        <ChampDate
          label={t("Congés connus jusqu'au")}
          className="w-40"
          value={connus}
          onChange={setConnus}
        />
      </div>
      <PeriodesConges valeur={profil} onChange={setProfil} />
      <Actions
        onAnnuler={onAnnuler}
        enCours={enCours}
        libelle={calendrier ? t('Enregistrer') : t('Créer')}
      />
    </form>
  );
}

/** Refus de suppression d'un calendrier (SPEC §3, D-501) ; autres refus : textes communs. */
function messageSuppression(err: unknown): string {
  return err instanceof ApiError && err.status === 409
    ? t('Suppression refusée : ce calendrier est celui par défaut ou il est encore utilisé.')
    : messageRefusSuppression(err);
}

const COLONNES: Colonne<Calendrier>[] = [
  {
    titre: t('Nom'),
    cellule: (c) => (
      <Link to={`/calendriers/${c.id}`} className="text-accent underline hover:text-accent-hover">
        {c.nom}
      </Link>
    ),
  },
  {
    titre: t('Jours travaillés'),
    cellule: (c) => c.jours_travailles.map((n) => JOURS[n - 1]?.slice(0, 3)).join(', '),
  },
  { titre: t('Jours fériés'), cellule: (c) => c.feries.length },
];

/** Onglet « Calendriers » de l'écran Utilisateurs (REX-5, D-165). */
export function OngletCalendriers() {
  const [etat, charger] = useChargement<Calendrier[]>(
    '/api/calendriers',
    t('Impossible de charger les calendriers.'),
  );
  const [dialogue, setDialogue] = useState(false);
  const [aModifier, setAModifier] = useState<Calendrier | null>(null);
  const [aSupprimer, setASupprimer] = useState<Calendrier | null>(null);
  const colonnes: Colonne<Calendrier>[] = [
    ...COLONNES,
    {
      titre: t('Actions'),
      cellule: (c) => (
        <div className="flex gap-2">
          <BoutonIcone
            libelle={t('Modifier {0}', c.nom)}
            icone={Pencil}
            onClick={() => setAModifier(c)}
          />
          <BoutonIcone
            libelle={t('Supprimer {0}', c.nom)}
            icone={Trash2}
            onClick={() => setASupprimer(c)}
          />
        </div>
      ),
    },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex justify-end">
        <Button onClick={() => setDialogue(true)}>
          <Plus aria-hidden className="size-4" />
          {t('Nouveau calendrier')}
        </Button>
      </div>
      {etat.statut === 'chargement' && <Chargement libelle={t('Chargement des calendriers…')} />}
      {etat.statut === 'erreur' && <Notification type="erreur">{etat.message}</Notification>}
      {etat.statut === 'ok' && etat.donnees.length === 0 && (
        <Vide>{t('Aucun calendrier pour le moment.')}</Vide>
      )}
      {etat.statut === 'ok' && etat.donnees.length > 0 && (
        <Table
          legende={t('Liste des calendriers')}
          colonnes={colonnes}
          lignes={etat.donnees}
          cle={(c) => c.id}
        />
      )}
      <Dialog
        ouvert={dialogue}
        onOuvertChange={setDialogue}
        titre={t('Nouveau calendrier')}
        description={t('Nommez le calendrier et choisissez les jours travaillés.')}
      >
        <FormulaireCalendrier
          onAnnuler={() => setDialogue(false)}
          onCree={() => {
            setDialogue(false);
            charger();
          }}
        />
      </Dialog>
      {aModifier && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && setAModifier(null)}
          titre={t('Modifier {0}', aModifier.nom)}
          description={t('Modifiez le nom, les jours travaillés et les congés prévisionnels.')}
        >
          <FormulaireCalendrier
            calendrier={aModifier}
            onAnnuler={() => setAModifier(null)}
            onCree={() => {
              setAModifier(null);
              charger();
            }}
          />
        </Dialog>
      )}
      {aSupprimer && (
        <Confirmation
          nom={aSupprimer.nom}
          action={() => api(`/api/calendriers/${aSupprimer.id}`, { method: 'DELETE' })}
          messageErreur={messageSuppression}
          onSucces={() => {
            setASupprimer(null);
            charger();
          }}
          onAnnuler={() => setASupprimer(null)}
        />
      )}
    </div>
  );
}

function FormulaireFerie({
  id,
  onAjoute,
  onAnnuler,
}: {
  id: number;
  onAjoute: () => void;
  onAnnuler: () => void;
}) {
  const [jour, setJour] = useState('');
  const [libelle, setLibelle] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const soumettre = async (event: FormEvent) => {
    event.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      await api(`/api/calendriers/${id}/feries`, { method: 'POST', body: { jour, libelle } });
      onAjoute();
    } catch (err) {
      setErreur(
        err instanceof ApiError && err.status === 409
          ? t('Ce jour férié existe déjà.')
          : err instanceof ApiError && err.status === 400
            ? t('Données invalides : vérifiez la date.')
            : t('Ajout impossible pour le moment. Réessayez.'),
      );
      setEnCours(false);
    }
  };

  return (
    <form onSubmit={soumettre} className="flex flex-col gap-4">
      {erreur && <Notification type="erreur">{erreur}</Notification>}
      <ChampDate label={t('Date')} required value={jour} onChange={setJour} />
      <Field label={t('Libellé')} value={libelle} onChange={(e) => setLibelle(e.target.value)} />
      <Actions onAnnuler={onAnnuler} enCours={enCours} libelle={t('Ajouter')} />
    </form>
  );
}

/** Réponse de `POST /api/calendriers/:id/feries/pre-remplir` (D-444). */
interface ResultatPreRemplissage {
  ajoutes: number;
  deja_presents: number;
  annees_incompletes: number[];
}

const PAYS = [
  { value: 'FR', label: t('France') },
  { value: 'IN-KA', label: t('Inde (Bangalore)') },
  { value: 'TH', label: t('Thaïlande (Bangkok)') },
  { value: 'SE', label: t('Suède (Stockholm)') },
];

/** Pré-remplissage des jours fériés par pays (D-444, SPEC §4 « Jours fériés pré-remplis par pays » point 5). */
function FormulairePreRemplissage({
  id,
  onFait,
  onAnnuler,
}: {
  id: number;
  onFait: (resultat: ResultatPreRemplissage) => void;
  onAnnuler: () => void;
}) {
  const annee = dateDuJour().slice(0, 4);
  const [pays, setPays] = useState('FR');
  const [de, setDe] = useState(annee);
  const [a, setA] = useState(annee);
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);

  const soumettre = async (event: FormEvent) => {
    event.preventDefault();
    setErreur(null);
    setEnCours(true);
    try {
      const resultat = await api<ResultatPreRemplissage>(
        `/api/calendriers/${id}/feries/pre-remplir`,
        { method: 'POST', body: { pays, de: Number(de), a: Number(a) } },
      );
      onFait(resultat);
    } catch (err) {
      setErreur(
        err instanceof ApiError && err.status === 400
          ? t('Données invalides : vérifiez le pays et les années (11 années au plus).')
          : t('Pré-remplissage impossible pour le moment. Réessayez.'),
      );
      setEnCours(false);
    }
  };

  return (
    <form onSubmit={soumettre} className="flex flex-col gap-4">
      {erreur && <Notification type="erreur">{erreur}</Notification>}
      <Select
        label={t('Pays')}
        options={PAYS}
        value={pays}
        onChange={(e) => setPays(e.target.value)}
      />
      <div className="flex flex-wrap items-start gap-3">
        <Field
          label={t("De l'année")}
          className="w-32"
          type="number"
          required
          value={de}
          onChange={(e) => setDe(e.target.value)}
        />
        <Field
          label={t("À l'année")}
          className="w-32"
          type="number"
          required
          value={a}
          onChange={(e) => setA(e.target.value)}
        />
      </div>
      <Actions onAnnuler={onAnnuler} enCours={enCours} libelle={t('Pré-remplir')} />
    </form>
  );
}

export function CalendrierDetail({ id }: { id: string }) {
  const [etat, charger] = useChargement<Calendrier>(
    `/api/calendriers/${id}`,
    t('Impossible de charger le calendrier.'),
  );
  const [dialogue, setDialogue] = useState(false);
  const [preRemplissage, setPreRemplissage] = useState(false);
  const [resultat, setResultat] = useState<ResultatPreRemplissage | null>(null);
  const [edition, setEdition] = useState(false);
  const [suppression, setSuppression] = useState<{
    nom: string;
    chemin: string;
    retour: boolean;
  } | null>(null);
  const calendrier = etat.statut === 'ok' ? etat.donnees : null;

  const colonnesFeries: Colonne<Calendrier['feries'][number]>[] = [
    { titre: t('Date'), cellule: (f) => formaterDate(f.jour) },
    { titre: t('Libellé'), cellule: (f) => f.libelle },
    ...(calendrier
      ? [
          {
            titre: t('Actions'),
            cellule: (f: Calendrier['feries'][number]) => (
              <BoutonIcone
                libelle={t('Supprimer le jour férié {0}', formaterDate(f.jour))}
                icone={Trash2}
                onClick={() =>
                  setSuppression({
                    nom: t('le jour férié {0}', formaterDate(f.jour)),
                    chemin: `/api/calendriers/${calendrier.id}/feries/${f.jour}`,
                    retour: false,
                  })
                }
              />
            ),
          },
        ]
      : []),
  ];

  const reste = calendrier ? resteLisse(calendrier.conges_annuels, calendrier.profil_conges) : 0;
  return (
    <Layout
      titre={calendrier?.nom ?? t('Calendrier')}
      actions={
        calendrier && (
          <>
            <Button variante="secondaire" onClick={() => setEdition(true)}>
              <Pencil aria-hidden className="size-4" />
              {t('Modifier le calendrier')}
            </Button>
            <Button
              variante="secondaire"
              onClick={() =>
                setSuppression({
                  nom: calendrier.nom,
                  chemin: `/api/calendriers/${calendrier.id}`,
                  retour: true,
                })
              }
            >
              <Trash2 aria-hidden className="size-4" />
              {t('Supprimer le calendrier')}
            </Button>
          </>
        )
      }
    >
      <Link
        to="/utilisateurs?onglet=calendriers"
        className="mb-4 inline-block text-accent underline hover:text-accent-hover"
      >
        {t('Retour aux calendriers')}
      </Link>
      {etat.statut === 'chargement' && <Chargement libelle={t('Chargement du calendrier…')} />}
      {etat.statut === 'erreur' && <Notification type="erreur">{etat.message}</Notification>}
      {calendrier && (
        <div className="flex flex-col gap-6">
          <section aria-labelledby="jours-travailles" className="flex flex-col gap-2">
            <h2 id="jours-travailles" className="font-semibold">
              {t('Jours travaillés')}
            </h2>
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              {JOURS.map((libelle, i) => (
                <Case
                  key={libelle}
                  label={libelle}
                  checked={calendrier.jours_travailles.includes(i + 1)}
                  disabled
                  readOnly
                />
              ))}
            </div>
          </section>
          <section aria-labelledby="conges" className="flex flex-col gap-1">
            <h2 id="conges" className="font-semibold">
              {t('Congés prévisionnels')}
            </h2>
            {calendrier.conges_annuels > 0 ? (
              <>
                <p>
                  {t('Forfait :')} {formaterNombre(calendrier.conges_annuels)} {t('jours par an')}
                </p>
                <p>
                  {calendrier.conges_connus_jusqu_au
                    ? t(
                        "Congés connus jusqu'au {0}",
                        formaterDate(calendrier.conges_connus_jusqu_au),
                      )
                    : t("Aucune date de bascule : le forfait s'applique à toute la période.")}
                </p>
                {calendrier.profil_conges.map((p) => (
                  <p key={p.du}>{lignePeriode(p)}</p>
                ))}
                {calendrier.profil_conges.length > 0 && reste > 0 && <p>{ligneReste(reste)}</p>}
              </>
            ) : (
              <p>{t('Aucun forfait de congés.')}</p>
            )}
          </section>
          <section aria-labelledby="feries" className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-4">
              <h2 id="feries" className="font-semibold">
                {t('Jours fériés')}
              </h2>
              <div className="flex flex-wrap gap-2">
                <Button variante="secondaire" onClick={() => setPreRemplissage(true)}>
                  <ListPlus aria-hidden className="size-4" />
                  {t('Pré-remplir les jours fériés')}
                </Button>
                <Button onClick={() => setDialogue(true)}>
                  <Plus aria-hidden className="size-4" />
                  {t('Ajouter un jour férié')}
                </Button>
              </div>
            </div>
            {resultat && (
              <Notification type="succes">
                {t(
                  '{0} jours fériés ajoutés, {1} déjà présents.',
                  resultat.ajoutes,
                  resultat.deja_presents,
                )}
              </Notification>
            )}
            {resultat && resultat.annees_incompletes.length > 0 && (
              <Notification type="avertissement">
                {t(
                  'Liste partielle pour {0} : seuls les jours fériés à date fixe ont été ajoutés. Complétez les autres à la main.',
                  resultat.annees_incompletes.join(', '),
                )}
              </Notification>
            )}
            {calendrier.feries.length === 0 ? (
              <Vide>{t('Aucun jour férié pour le moment.')}</Vide>
            ) : (
              <Table
                legende={t('Jours fériés du calendrier')}
                colonnes={colonnesFeries}
                lignes={calendrier.feries}
                cle={(f) => f.jour}
              />
            )}
          </section>
          <Dialog
            ouvert={dialogue}
            onOuvertChange={setDialogue}
            titre={t('Ajouter un jour férié')}
            description={t('Indiquez la date et le libellé du jour férié.')}
          >
            <FormulaireFerie
              id={calendrier.id}
              onAnnuler={() => setDialogue(false)}
              onAjoute={() => {
                setDialogue(false);
                charger();
              }}
            />
          </Dialog>
          <Dialog
            ouvert={preRemplissage}
            onOuvertChange={setPreRemplissage}
            titre={t('Pré-remplir les jours fériés')}
            description={t(
              'Choisissez le pays et les années. Les dates déjà présentes sont gardées.',
            )}
          >
            <FormulairePreRemplissage
              id={calendrier.id}
              onAnnuler={() => setPreRemplissage(false)}
              onFait={(r) => {
                setPreRemplissage(false);
                setResultat(r);
                charger();
              }}
            />
          </Dialog>
          <Dialog
            ouvert={edition}
            onOuvertChange={setEdition}
            titre={t('Modifier le calendrier')}
            description={t('Modifiez le nom, les jours travaillés et les congés prévisionnels.')}
          >
            <FormulaireCalendrier
              calendrier={calendrier}
              onAnnuler={() => setEdition(false)}
              onCree={() => {
                setEdition(false);
                charger();
              }}
            />
          </Dialog>
          {suppression && (
            <Confirmation
              nom={suppression.nom}
              action={() => api(suppression.chemin, { method: 'DELETE' })}
              messageErreur={suppression.retour ? messageSuppression : messageRefusSuppression}
              onSucces={() => {
                const retour = suppression.retour;
                setSuppression(null);
                if (retour) navigate('/utilisateurs?onglet=calendriers');
                else charger();
              }}
              onAnnuler={() => setSuppression(null)}
            />
          )}
        </div>
      )}
    </Layout>
  );
}

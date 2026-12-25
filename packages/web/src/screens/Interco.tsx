import { Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { api } from '../api';
import { BoutonIcone } from '../components/BoutonIcone';
import { Button } from '../components/Button';
import { Case } from '../components/Case';
import { ChampDate } from '../components/ChampDate';
import { Confirmation } from '../components/Confirmation';
import { Dialog } from '../components/Dialog';
import { Chargement, Vide } from '../components/Etat';
import { Field } from '../components/Field';
import { Notification } from '../components/Notification';
import { Table, type Colonne } from '../components/Table';
import { ajouterJours } from '../gantt/echelle';
import { aujourdhuiLocal } from '../imputations/logique';
import {
  instant,
  TEXTE_ERREUR,
  texteCopie,
  texteExpiration,
  texteRefusAcces,
  texteRefusInstance,
  texteRefusSuppressionInstance,
  type Essai,
  type InstanceDistante,
  type JetonInstance,
} from '../interco';
import { t } from '../langue';
import { FormulaireDialogue, useListe } from './projet/commun';

// Rubrique « Connexion entre PlanerSource » des Paramètres (SPEC §14 point 7), administrateur seul.

interface ProjetListe {
  id: number;
  code: string;
  nom: string;
  parent_id: number | null;
  clos: boolean;
}

type JetonCree = JetonInstance & { jeton: string };

/** Sous-partie de la rubrique : titre, texte d'aide, contenu. */
function Partie({ titre, aide, children }: { titre: string; aide: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h3 id={id} className="font-semibold text-texte">
          {titre}
        </h3>
        <p className="text-petit text-texte-aide">{aide}</p>
      </div>
      {children}
    </section>
  );
}

function FormulaireAcces({
  onSucces,
  onAnnuler,
}: {
  onSucces: (cree: JetonCree) => void;
  onAnnuler: () => void;
}) {
  const [liste] = useListe<ProjetListe[]>('/api/projets');
  const [nom, setNom] = useState('');
  const [expire, setExpire] = useState(() => ajouterJours(aujourdhuiLocal(), 365));
  const [coches, setCoches] = useState<number[]>([]);
  const racines =
    liste.statut === 'ok'
      ? liste.donnees
          .filter((p) => p.parent_id === null && !p.clos)
          .sort((a, b) => a.code.localeCompare(b.code, 'fr'))
      : [];
  return (
    <FormulaireDialogue<JetonCree>
      libelle={t('Créer')}
      inactif={nom.trim() === '' || expire === '' || coches.length === 0}
      envoyer={() =>
        api<JetonCree>('/api/jetons-instance', {
          method: 'POST',
          body: { nom, expire_le: expire, projets: coches },
        })
      }
      texteErreur={texteRefusAcces}
      onSucces={onSucces}
      onAnnuler={onAnnuler}
    >
      <Field
        label={t('Nom')}
        required
        maxLength={100}
        aide={t('L’instance qui lira ces projets, par exemple « Site de Nantes ».')}
        value={nom}
        onChange={(e) => setNom(e.target.value)}
      />
      <ChampDate label={t('Expire le')} required value={expire} onChange={setExpire} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 font-semibold text-texte-fort">{t('Projets donnés')}</legend>
        <p className="text-petit text-texte-aide">{t('Leurs sous-projets sont compris.')}</p>
        {liste.statut === 'chargement' && <Chargement libelle={t('Chargement des projets…')} />}
        {liste.statut === 'erreur' && (
          <Notification type="erreur">{t('Impossible de charger les projets.')}</Notification>
        )}
        <div className="flex max-h-64 flex-col gap-1 overflow-y-auto p-1">
          {racines.map((p) => (
            <Case
              key={p.id}
              label={`${p.code} — ${p.nom}`}
              checked={coches.includes(p.id)}
              onChange={(e) =>
                setCoches((c) => (e.target.checked ? [...c, p.id] : c.filter((x) => x !== p.id)))
              }
            />
          ))}
        </div>
      </fieldset>
    </FormulaireDialogue>
  );
}

/** Jeton montré une seule fois, après la création. */
function JetonMontre({ cree, onFermer }: { cree: JetonCree; onFermer: () => void }) {
  const [copie, setCopie] = useState<'ok' | 'echec' | null>(null);
  const copier = async () => {
    try {
      await navigator.clipboard.writeText(cree.jeton);
      setCopie('ok');
    } catch {
      setCopie('echec');
    }
  };
  return (
    <Dialog
      ouvert
      onOuvertChange={(o) => !o && onFermer()}
      titre={t('Jeton de {0}', cree.nom)}
      description={t(
        'Copiez-le maintenant : il ne sera plus jamais montré. Il se colle dans l’autre instance, « Nouvelle instance ».',
      )}
    >
      <div className="flex flex-col gap-4">
        {copie === 'ok' && <Notification type="succes">{t('Jeton copié.')}</Notification>}
        {copie === 'echec' && (
          <Notification type="avertissement">
            {t('Copie impossible : sélectionnez le jeton et copiez-le.')}
          </Notification>
        )}
        <Field
          label={t('Jeton')}
          readOnly
          className="font-mono"
          value={cree.jeton}
          onFocus={(e) => e.target.select()}
        />
        <div className="flex justify-end gap-2">
          <Button variante="secondaire" onClick={() => void copier()}>
            {t('Copier')}
          </Button>
          <Button onClick={onFermer}>{t('J’ai copié le jeton')}</Button>
        </div>
      </div>
    </Dialog>
  );
}

function AccesDonnes() {
  const [liste, recharger] = useListe<JetonInstance[]>('/api/jetons-instance');
  const [creation, setCreation] = useState(false);
  const [cree, setCree] = useState<JetonCree | null>(null);
  const [revocation, setRevocation] = useState<JetonInstance | null>(null);
  const colonnes: Colonne<JetonInstance>[] = [
    { titre: t('Nom'), cellule: (j) => <span className="break-words">{j.nom}</span> },
    { titre: t('Projets donnés'), cellule: (j) => j.projets.map((p) => p.code).join(', ') || '—' },
    { titre: t('Expire le'), cellule: (j) => texteExpiration(j.expire_le, aujourdhuiLocal()) },
    {
      titre: t('Dernière lecture'),
      cellule: (j) => (j.dernier_usage === null ? t('Jamais') : instant(j.dernier_usage)),
    },
    {
      titre: t('Actions'),
      cellule: (j) => (
        <Button
          variante="secondaire"
          aria-label={t('Révoquer {0}', j.nom)}
          onClick={() => setRevocation(j)}
        >
          {t('Révoquer')}
        </Button>
      ),
    },
  ];
  return (
    <Partie
      titre={t('Accès donnés')}
      aide={t(
        'Une autre instance lit, sans rien modifier, les dates, les jalons et les charges des projets choisis. Ni montant, ni personne, ni activité.',
      )}
    >
      {liste.statut === 'chargement' && <Chargement libelle={t('Chargement des accès…')} />}
      {liste.statut === 'erreur' && (
        <Notification type="erreur">{t('Impossible de charger les accès.')}</Notification>
      )}
      {liste.statut === 'ok' &&
        (liste.donnees.length === 0 ? (
          <Vide>{t('Aucun accès donné.')}</Vide>
        ) : (
          <Table
            legende={t('Accès donnés')}
            colonnes={colonnes}
            lignes={liste.donnees}
            cle={(j) => j.id}
          />
        ))}
      <div>
        <Button variante="secondaire" onClick={() => setCreation(true)}>
          <Plus aria-hidden className="size-4" />
          {t('Nouvel accès')}
        </Button>
      </div>
      {creation && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && setCreation(false)}
          titre={t('Nouvel accès')}
          description={t('Un jeton par instance : il se révoque sans toucher aux autres.')}
        >
          <FormulaireAcces
            onAnnuler={() => setCreation(false)}
            onSucces={(c) => {
              setCreation(false);
              setCree(c);
              recharger();
            }}
          />
        </Dialog>
      )}
      {cree && <JetonMontre cree={cree} onFermer={() => setCree(null)} />}
      {revocation && (
        <Confirmation
          alerte
          titre={t('Révoquer {0} ?', revocation.nom)}
          description={t('L’autre instance ne pourra plus lire vos projets. Elle garde sa copie.')}
          libelleConfirmer={t('Révoquer')}
          action={() => api(`/api/jetons-instance/${revocation.id}`, { method: 'DELETE' })}
          onSucces={() => {
            setRevocation(null);
            recharger();
          }}
          onAnnuler={() => setRevocation(null)}
        />
      )}
    </Partie>
  );
}

function FormulaireInstance({
  instance,
  onSucces,
  onAnnuler,
}: {
  instance: InstanceDistante | null;
  onSucces: () => void;
  onAnnuler: () => void;
}) {
  const [nom, setNom] = useState(instance?.nom ?? '');
  const [adresse, setAdresse] = useState(instance?.adresse ?? '');
  const [jeton, setJeton] = useState('');
  const [essai, setEssai] = useState<Essai | 'refus' | null>(null);
  const [enEssai, setEnEssai] = useState(false);
  const corps = {
    ...(nom.trim() !== (instance?.nom ?? '') ? { nom } : {}),
    ...(adresse.trim() !== (instance?.adresse ?? '') ? { adresse } : {}),
    ...(jeton.trim() !== '' ? { jeton } : {}),
  };
  const complet = nom.trim() !== '' && adresse.trim() !== '' && (instance || jeton.trim() !== '');
  const tester = async () => {
    setEssai(null);
    setEnEssai(true);
    try {
      setEssai(
        await api<Essai>('/api/instances-distantes/tester', {
          method: 'POST',
          body: { adresse, jeton },
        }),
      );
    } catch {
      setEssai('refus');
    } finally {
      setEnEssai(false);
    }
  };
  return (
    <FormulaireDialogue
      libelle={t('Enregistrer')}
      inactif={!complet || Object.keys(corps).length === 0}
      envoyer={() => {
        setEssai(null);
        return api(
          instance ? `/api/instances-distantes/${instance.id}` : '/api/instances-distantes',
          { method: instance ? 'PATCH' : 'POST', body: corps },
        );
      }}
      texteErreur={texteRefusInstance}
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
      <Field
        label={t('Adresse')}
        required
        maxLength={300}
        placeholder="https://"
        autoComplete="off"
        value={adresse}
        onChange={(e) => setAdresse(e.target.value)}
      />
      {instance && instance.liens > 0 && adresse.trim() !== instance.adresse && (
        <Notification type="avertissement">
          {t(
            '{0} lien(s) utilisent cette instance. Ne changez l’adresse que si c’est la même instance, déplacée : sinon ces liens viseraient d’autres projets.',
            instance.liens,
          )}
        </Notification>
      )}
      <Field
        label={t('Jeton')}
        type="password"
        autoComplete="off"
        maxLength={100}
        aide={
          instance
            ? t('Vide : le jeton enregistré est gardé.')
            : t('Donné par l’administrateur de l’autre instance.')
        }
        value={jeton}
        onChange={(e) => setJeton(e.target.value)}
      />
      {essai === 'refus' && (
        <Notification type="erreur">{t('Vérifiez l’adresse et le jeton.')}</Notification>
      )}
      {essai !== null &&
        essai !== 'refus' &&
        (essai.ok ? (
          <Notification type="succes">
            {t('Connexion réussie : {0} projet(s), {1} jalon(s).', essai.projets, essai.jalons)}
          </Notification>
        ) : (
          <Notification type="erreur">{TEXTE_ERREUR[essai.erreur]}</Notification>
        ))}
      <div>
        <Button
          variante="secondaire"
          enCours={enEssai}
          disabled={adresse.trim() === '' || jeton.trim() === ''}
          onClick={() => void tester()}
        >
          {t('Tester la connexion')}
        </Button>
      </div>
    </FormulaireDialogue>
  );
}

function InstancesLues() {
  const [liste, recharger] = useListe<InstanceDistante[]>('/api/instances-distantes');
  const [edition, setEdition] = useState<InstanceDistante | 'ajout' | null>(null);
  const [suppression, setSuppression] = useState<InstanceDistante | null>(null);
  const [enLecture, setEnLecture] = useState<number | null>(null);
  const [echec, setEchec] = useState(false);
  const actualiser = async (i: InstanceDistante) => {
    setEchec(false);
    setEnLecture(i.id);
    try {
      await api(`/api/instances-distantes/${i.id}/actualiser`, { method: 'POST', body: {} });
    } catch {
      setEchec(true);
    } finally {
      setEnLecture(null);
      recharger();
    }
  };
  const colonnes: Colonne<InstanceDistante>[] = [
    {
      titre: t('Nom'),
      cellule: (i) => (
        <div className="flex flex-col">
          <span className="break-words">{i.nom}</span>
          <span className="text-petit break-all text-texte-aide">{i.adresse}</span>
        </div>
      ),
    },
    {
      titre: t('Projets lus'),
      classeEntete: 'text-right',
      classeCellule: 'text-right tabular-nums',
      cellule: (i) => i.projets,
    },
    {
      titre: t('État'),
      cellule: (i) => (
        <div className="flex flex-col">
          <span>{texteCopie(i.lue_le)}</span>
          {i.erreur && <span className="text-petit text-danger">{TEXTE_ERREUR[i.erreur]}</span>}
        </div>
      ),
    },
    {
      titre: t('Actions'),
      cellule: (i) => (
        <div className="flex gap-2">
          <BoutonIcone
            libelle={t('Actualiser {0}', i.nom)}
            icone={RefreshCw}
            disabled={enLecture !== null}
            onClick={() => void actualiser(i)}
          />
          <BoutonIcone
            libelle={t('Modifier {0}', i.nom)}
            icone={Pencil}
            onClick={() => setEdition(i)}
          />
          <BoutonIcone
            libelle={t('Supprimer {0}', i.nom)}
            icone={Trash2}
            onClick={() => setSuppression(i)}
          />
        </div>
      ),
    },
  ];
  const succes = () => {
    setEdition(null);
    setSuppression(null);
    recharger();
  };
  return (
    <Partie
      titre={t('Instances lues')}
      aide={t(
        'Une copie des projets et des jalons de l’autre instance est relue chaque nuit, ou avec « Actualiser ». Si l’instance ne répond pas, la dernière copie sert encore.',
      )}
    >
      {echec && (
        <Notification type="erreur">
          {t('Lecture impossible pour le moment. Réessayez.')}
        </Notification>
      )}
      {liste.statut === 'chargement' && <Chargement libelle={t('Chargement des instances…')} />}
      {liste.statut === 'erreur' && (
        <Notification type="erreur">{t('Impossible de charger les instances.')}</Notification>
      )}
      {liste.statut === 'ok' &&
        (liste.donnees.length === 0 ? (
          <Vide>{t('Aucune instance lue.')}</Vide>
        ) : (
          <Table
            legende={t('Instances lues')}
            colonnes={colonnes}
            lignes={liste.donnees}
            cle={(i) => i.id}
          />
        ))}
      <div>
        <Button variante="secondaire" onClick={() => setEdition('ajout')}>
          <Plus aria-hidden className="size-4" />
          {t('Nouvelle instance')}
        </Button>
      </div>
      {edition && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && setEdition(null)}
          titre={edition === 'ajout' ? t('Nouvelle instance') : t('Modifier {0}', edition.nom)}
          description={t(
            'L’adresse et le jeton viennent de l’autre PlanerSource, « Accès donnés ».',
          )}
        >
          <FormulaireInstance
            instance={edition === 'ajout' ? null : edition}
            onSucces={succes}
            onAnnuler={() => setEdition(null)}
          />
        </Dialog>
      )}
      {suppression && (
        <Confirmation
          alerte
          nom={suppression.nom}
          description={t(
            'La copie de ses projets est effacée ici ; l’autre instance ne change pas.',
          )}
          messageErreur={texteRefusSuppressionInstance}
          action={() => api(`/api/instances-distantes/${suppression.id}`, { method: 'DELETE' })}
          onSucces={succes}
          onAnnuler={() => setSuppression(null)}
        />
      )}
    </Partie>
  );
}

export function IntercoRubrique() {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className="flex max-w-4xl flex-col gap-6 rounded-ui border border-bordure bg-surface p-4"
    >
      <h2 id={id} className="text-titre font-semibold">
        {t('Connexion entre PlanerSource')}
      </h2>
      <AccesDonnes />
      <InstancesLues />
    </section>
  );
}

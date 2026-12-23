import { t } from '../../langue';
import { Pencil, RefreshCw, Save, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { api, ApiError } from '../../api';
import { BoutonIcone } from '../../components/BoutonIcone';
import { Button } from '../../components/Button';
import { Confirmation } from '../../components/Confirmation';
import { Dialog } from '../../components/Dialog';
import { Field } from '../../components/Field';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import { texteRefusVue } from '../../plan-de-charge/modeles-vue';
import { FormulaireDialogue } from '../projet/commun';

const ID_ENREGISTRER = 'enregistrer-vue';
const ID_RENOMMER = 'renommer-vue';
const ID_SUPPRIMER = 'supprimer-vue';
const bouton = (id: string) => (): HTMLElement | null => document.getElementById(id);
const enOption = (v: { id: number | string; nom: string }) => ({
  value: String(v.id),
  label: v.nom,
});
const AUCUNE = t('— Aucune —');

/** Une vue enregistrée, quelle que soit sa forme. */
interface VueNommee {
  id: number;
  nom: string;
}

type Dialogue<M> =
  { type: 'enregistrer' } | { type: 'renommer'; modele: M } | { type: 'supprimer'; modele: M };

/**
 * Liste « Vue » et gestes des vues enregistrées de Pilotage (SPEC §12.7 points 22 et 23, D-355 ; §12.8 point 10, D-508) :
 * onglets « Plan de charge » et « Sur mesure ». La vue choisie n'est gardée nulle part : elle vit avec l'onglet.
 * `courant` est le contenu affiché ; `onAppliquer` applique celui d'une vue.
 */
export function GestionVues<M extends VueNommee, C>({
  url,
  courant,
  contenuDe,
  corps,
  estModifiee,
  exemples = [],
  pret = true,
  description,
  aide,
  onAppliquer,
}: {
  /** Adresse de l'API des vues. */
  url: string;
  courant: C;
  /** Contenu effectif d'une vue choisie, neutralisations comprises. */
  contenuDe: (modele: M) => C;
  /** Corps d'écriture d'un contenu. */
  corps: (contenu: C) => object;
  estModifiee: (reference: C, courant: C) => boolean;
  /** Vues fournies : ni modifiables ni supprimables. */
  exemples?: { id: string; nom: string; contenu: C }[];
  /** Faux : liste et « Enregistrer la vue » inactives (D-360). */
  pret?: boolean;
  description: string;
  aide: string;
  onAppliquer: (contenu: C) => void;
}) {
  const [modeles, setModeles] = useState<M[]>([]);
  const [echecLecture, setEchecLecture] = useState(false);
  // Modèle choisi et référence de « (modifiée) » : le contenu appliqué (neutralisations comprises), ou enregistré.
  const [choisi, setChoisi] = useState<{ id: number | string; reference: C } | null>(null);
  const [message, setMessage] = useState<{ type: 'succes' | 'erreur'; texte: string } | null>(null);
  const [dialogue, setDialogue] = useState<Dialogue<M> | null>(null);
  const [occupe, setOccupe] = useState(false);
  const idModifiee = useId();
  const vivant = useRef(true);
  const courantRef = useRef(courant);
  courantRef.current = courant;
  useEffect(() => {
    vivant.current = true;
    return () => {
      vivant.current = false;
    };
  }, []);

  const lire = useCallback(
    () =>
      api<M[]>(url)
        .then((l) => {
          if (vivant.current) {
            setModeles(l);
            setEchecLecture(false);
          }
          return l;
        })
        .catch(() => {
          if (vivant.current) {
            setModeles([]);
            setEchecLecture(true);
          }
          return null;
        }),
    [url],
  );
  useEffect(() => {
    void lire();
  }, [lire]);

  const modele = choisi ? (modeles.find((m) => m.id === choisi.id) ?? null) : null;
  const modifiee = choisi !== null && estModifiee(choisi.reference, courant);

  /** 404 : la vue n'existe plus ; liste relue, « — Aucune — ». */
  const disparue = () => {
    setChoisi(null);
    void lire();
  };
  /** Refus d'un dialogue : un 404 relit la liste et retire le choix, le message reste dans le dialogue. */
  const surRefus = (err: unknown) => {
    if (err instanceof ApiError && err.status === 404) disparue();
  };

  const choisir = (valeur: string) => {
    setMessage(null);
    const m = modeles.find((x) => String(x.id) === valeur);
    const exemple = exemples.find((x) => x.id === valeur);
    if (!m && !exemple) {
      setChoisi(null);
      return;
    }
    const reference = m ? contenuDe(m) : exemple!.contenu;
    setChoisi({ id: m ? m.id : exemple!.id, reference });
    onAppliquer(reference);
  };

  const miseAJour = async () => {
    if (!modele) return;
    setMessage(null);
    setOccupe(true);
    const contenu = courantRef.current;
    try {
      await api(`${url}/${modele.id}`, {
        method: 'PATCH',
        body: corps(contenu),
      });
      await lire();
      if (!vivant.current) return;
      setChoisi({ id: modele.id, reference: contenu });
      setMessage({ type: 'succes', texte: t('Vue {0} mise à jour.', modele.nom) });
    } catch (err) {
      if (!vivant.current) return;
      setMessage({ type: 'erreur', texte: texteRefusVue(err, 'ecriture') });
      surRefus(err);
    } finally {
      if (vivant.current) setOccupe(false);
    }
  };

  return (
    <div className="flex min-w-0 flex-wrap items-end gap-x-3 gap-y-2">
      <Select
        label={t('Vue')}
        className="w-56 max-w-full"
        value={choisi && (modele || typeof choisi.id === 'string') ? String(choisi.id) : ''}
        aria-describedby={modifiee ? idModifiee : undefined}
        data-liste-vues
        disabled={!pret}
        onChange={(e) => choisir(e.target.value)}
        options={[
          { value: '', label: AUCUNE },
          ...(exemples.length > 0 ? [] : modeles.map(enOption)),
        ]}
        groupes={
          exemples.length > 0
            ? [
                { label: t('Exemples'), options: exemples.map(enOption) },
                { label: t('Mes vues'), options: modeles.map(enOption) },
              ]
            : []
        }
      />
      {modifiee && (
        <span id={idModifiee} className="pb-1.5 text-texte-fort">
          {t('(modifiée)')}
        </span>
      )}
      <Button
        id={ID_ENREGISTRER}
        variante="secondaire"
        disabled={!pret}
        onClick={() => setDialogue({ type: 'enregistrer' })}
      >
        <Save aria-hidden className="size-4" />
        {t('Enregistrer la vue')}
      </Button>
      {modele && (
        <>
          <CommandesVue
            nom={modele.nom}
            occupe={occupe}
            onRenommer={() => setDialogue({ type: 'renommer', modele })}
            onMettreAJour={() => void miseAJour()}
            onSupprimer={() => setDialogue({ type: 'supprimer', modele })}
          />
        </>
      )}
      {echecLecture && (
        <Notification type="erreur">{t('Impossible de charger les vues.')}</Notification>
      )}
      {message && <Notification type={message.type}>{message.texte}</Notification>}

      <Dialog
        ouvert={dialogue?.type === 'enregistrer'}
        onOuvertChange={(o) => !o && setDialogue(null)}
        titre={t('Enregistrer la vue')}
        focusRetour={bouton(ID_ENREGISTRER)}
        description={description}
      >
        <FormulaireVue
          libelle={t('Enregistrer')}
          nomInitial=""
          aide={aide}
          envoyer={(nom) =>
            api<M>(url, {
              method: 'POST',
              body: { nom, ...corps(courantRef.current) },
            })
          }
          onSucces={(cree) => {
            const contenu = courantRef.current;
            setDialogue(null);
            setMessage(null);
            void lire().then(() => {
              if (vivant.current) setChoisi({ id: cree.id, reference: contenu });
            });
          }}
          onAnnuler={() => setDialogue(null)}
          surRefus={surRefus}
        />
      </Dialog>
      <Dialog
        ouvert={dialogue?.type === 'renommer'}
        onOuvertChange={(o) => !o && setDialogue(null)}
        titre={t('Renommer la vue')}
        focusRetour={bouton(ID_RENOMMER)}
        description={
          dialogue?.type === 'renommer' ? t('Nouveau nom de la vue {0}.', dialogue.modele.nom) : ''
        }
      >
        {dialogue?.type === 'renommer' && (
          <FormulaireVue
            libelle={t('Renommer')}
            nomInitial={dialogue.modele.nom}
            envoyer={(nom) =>
              api<M>(`${url}/${dialogue.modele.id}`, {
                method: 'PATCH',
                body: { nom },
              })
            }
            onSucces={() => {
              setDialogue(null);
              setMessage(null);
              void lire();
            }}
            onAnnuler={() => setDialogue(null)}
            surRefus={surRefus}
          />
        )}
      </Dialog>
      {dialogue?.type === 'supprimer' && (
        <Confirmation
          alerte
          titre={t('Supprimer la vue ?')}
          description={t('La vue {0} sera supprimée définitivement.', dialogue.modele.nom)}
          action={() =>
            api(`${url}/${dialogue.modele.id}`, { method: 'DELETE' }).catch((err) => {
              surRefus(err);
              throw err;
            })
          }
          messageErreur={(err) => texteRefusVue(err, 'suppression')}
          onSucces={() => {
            setDialogue(null);
            setMessage(null);
            disparue();
          }}
          onAnnuler={() => setDialogue(null)}
          focusRetour={() =>
            document.getElementById(ID_SUPPRIMER) ??
            document.querySelector<HTMLElement>('select[data-liste-vues]')
          }
        />
      )}
    </div>
  );
}

/**
 * Commandes d'une vue choisie (D-405) : trois boutons à icône seule, `aria-label` et `title` « <geste> la vue <nom> »
 * (infobulle du navigateur, comme le choix d'affichage), cible de 32 px, même hauteur que les autres commandes.
 */
export function CommandesVue({
  nom,
  occupe,
  onRenommer,
  onMettreAJour,
  onSupprimer,
}: {
  nom: string;
  occupe: boolean;
  onRenommer: () => void;
  onMettreAJour: () => void;
  onSupprimer: () => void;
}) {
  return (
    <>
      <BoutonIcone
        id={ID_RENOMMER}
        libelle={t('Renommer la vue {0}', nom)}
        icone={Pencil}
        onClick={onRenommer}
      />
      <BoutonIcone
        libelle={t('Mettre à jour la vue {0}', nom)}
        icone={RefreshCw}
        disabled={occupe}
        onClick={onMettreAJour}
      />
      <BoutonIcone
        id={ID_SUPPRIMER}
        libelle={t('Supprimer la vue {0}', nom)}
        icone={Trash2}
        onClick={onSupprimer}
      />
    </>
  );
}

function FormulaireVue<M extends VueNommee>({
  libelle,
  nomInitial,
  aide,
  envoyer,
  onSucces,
  onAnnuler,
  surRefus,
}: {
  libelle: string;
  nomInitial: string;
  aide?: string;
  envoyer: (nom: string) => Promise<M>;
  onSucces: (m: M) => void;
  onAnnuler: () => void;
  surRefus: (err: unknown) => void;
}) {
  const [nom, setNom] = useState(nomInitial);
  return (
    <FormulaireDialogue<M>
      libelle={libelle}
      inactif={nom.trim() === ''}
      envoyer={() =>
        envoyer(nom.trim()).catch((err) => {
          surRefus(err);
          throw err;
        })
      }
      texteErreur={(err) => texteRefusVue(err, 'ecriture')}
      onSucces={onSucces}
      onAnnuler={onAnnuler}
    >
      <Field
        label={t('Nom')}
        required
        maxLength={80}
        value={nom}
        onChange={(e) => setNom(e.target.value)}
        {...(aide === undefined ? {} : { aide })}
      />
    </FormulaireDialogue>
  );
}

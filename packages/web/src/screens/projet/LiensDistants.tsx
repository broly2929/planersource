import { Trash2 } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { api } from '../../api';
import { BoutonIcone } from '../../components/BoutonIcone';
import { Button } from '../../components/Button';
import { Confirmation } from '../../components/Confirmation';
import { Field } from '../../components/Field';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import { formaterDate, formaterNombre } from '../../gantt/libelles';
import { texteCopie } from '../../interco';
import { t } from '../../langue';
import {
  choixDistant,
  nomDistant,
  optionsJalons,
  optionsProjets,
  texteDistant,
  texteRefusLien,
  type InstanceLue,
  type LienDistant,
} from '../../liensDistants';
import { useListe } from './commun';

/**
 * Liens de l'activité vers une autre instance (SPEC §14 point 7). Comme les dépendances : chaque geste est enregistré
 * tout de suite, et la confirmation se rend hors du formulaire de l'activité.
 */
export function useLiensDistants(
  projetId: number,
  activiteId: number,
  onChangement: () => void = () => undefined,
) {
  const [liens, recharger] = useListe<{ liens_distants: LienDistant[] }>(
    `/api/projets/${projetId}/liens-distants`,
  );
  const [catalogue] = useListe<InstanceLue[]>('/api/instances-distantes/catalogue');
  const [suppression, setSuppression] = useState<LienDistant | null>(null);
  return {
    activiteId,
    liens: (liens.statut === 'ok' ? liens.donnees.liens_distants : []).filter(
      (l) => l.element_id === activiteId,
    ),
    instances: catalogue.statut === 'ok' ? catalogue.donnees : [],
    /** Liens pas encore lus : rien n'est proposé, l'activité est peut-être déjà reliée. */
    pret: liens.statut === 'ok',
    erreur: liens.statut === 'erreur' || catalogue.statut === 'erreur',
    suppression,
    setSuppression,
    apres: () => {
      setSuppression(null);
      recharger();
      onChangement();
    },
  };
}
export type LiensDistantsCtl = ReturnType<typeof useLiensDistants>;

/** Envoi d'un lien : `true` s'il est posé. */
function useAjout(ctl: LiensDistantsCtl) {
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const ajouter = async (corps: Record<string, unknown>): Promise<boolean> => {
    setErreur(null);
    setEnCours(true);
    try {
      await api(`/api/elements/${ctl.activiteId}/liens-distants`, { method: 'POST', body: corps });
      ctl.apres();
      return true;
    } catch (err) {
      setErreur(texteRefusLien(err));
      return false;
    } finally {
      setEnCours(false);
    }
  };
  return { erreur, enCours, ajouter };
}

function Cadre({ titre, children }: { titre: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2 border-t border-bordure pt-4">
      <h3 id={id} className="font-semibold text-texte">
        {titre}
      </h3>
      {children}
    </section>
  );
}

/** Lecture impossible : dit, au lieu d'une section absente ou vide. */
function EchecLecture({ titre }: { titre: string }) {
  return (
    <Cadre titre={titre}>
      <Notification type="erreur">
        {t('Impossible de charger les liens vers les autres instances.')}
      </Notification>
    </Cadre>
  );
}

function BoutonSupprimer({ ctl, lien }: { ctl: LiensDistantsCtl; lien: LienDistant }) {
  return (
    <BoutonIcone
      libelle={t('Supprimer le lien vers {0}', nomDistant(lien))}
      icone={Trash2}
      onClick={() => ctl.setSuppression(lien)}
    />
  );
}

/** Jalons d'une autre instance attendus par l'activité (onglet « Planification ») ou par le jalon. */
export function SectionJalonsDistants({ ctl }: { ctl: LiensDistantsCtl }) {
  const [choix, setChoix] = useState('');
  const [delai, setDelai] = useState('0');
  const { erreur, enCours, ajouter } = useAjout(ctl);
  const liens = ctl.liens.filter((l) => l.nature === 'jalon');
  if (ctl.erreur) return <EchecLecture titre={t('Jalons d’une autre instance')} />;
  if (!ctl.pret || (ctl.instances.length === 0 && liens.length === 0)) return null;
  const envoyer = async () => {
    if (choix === '') return;
    if (await ajouter({ nature: 'jalon', ...choixDistant(choix), delai: Number(delai) })) {
      setChoix('');
      setDelai('0');
    }
  };
  return (
    <Cadre titre={t('Jalons d’une autre instance')}>
      <p className="text-petit text-texte-aide">
        {t(
          'Planifié après ce jalon. Une date changée chez l’autre instance compte au calcul suivant.',
        )}
      </p>
      {liens.length > 0 && (
        <ul className="flex flex-col gap-1">
          {liens.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2">
              <span className="min-w-0 break-words">
                {texteDistant(l)} · {l.date ? formaterDate(l.date) : t('sans date')} {t('· délai')}{' '}
                {l.delai}
              </span>
              <BoutonSupprimer ctl={ctl} lien={l} />
            </li>
          ))}
        </ul>
      )}
      <div
        className="flex flex-col gap-2 rounded-ui border border-bordure bg-surface-alt p-3"
        onKeyDown={(e) => {
          // Entrée dans le délai : ajoute le jalon, n'envoie pas le formulaire de l'activité.
          if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
            e.preventDefault();
            void envoyer();
          }
        }}
      >
        <Select
          label={t('Jalon')}
          value={choix}
          onChange={(e) => setChoix(e.target.value)}
          options={[{ value: '', label: t('Choisir un jalon') }, ...optionsJalons(ctl.instances)]}
        />
        <Field
          className="w-44"
          label={t('Délai (j)')}
          type="number"
          step="1"
          min="-3650"
          max="3650"
          value={delai}
          onChange={(e) => setDelai(e.target.value)}
        />
        <div>
          <Button
            variante="secondaire"
            disabled={choix === ''}
            enCours={enCours}
            onClick={() => void envoyer()}
          >
            {t('Ajouter le jalon')}
          </Button>
        </div>
      </div>
      {erreur && <Notification type="erreur">{erreur}</Notification>}
    </Cadre>
  );
}

/**
 * Onglet « Charge » : projet d'une autre instance qui tient lieu de détail à une activité « Charge d'équipe ». Hors de ce
 * mode, montrée seulement s'il reste un lien, pour pouvoir le retirer.
 */
export function SectionProjetDistant({ ctl, equipe }: { ctl: LiensDistantsCtl; equipe: boolean }) {
  const [choix, setChoix] = useState('');
  const { erreur, enCours, ajouter } = useAjout(ctl);
  const lien = ctl.liens.find((l) => l.nature === 'projet');
  if (ctl.erreur) {
    return equipe ? <EchecLecture titre={t('Projet d’une autre instance')} /> : null;
  }
  if (!ctl.pret || (!lien && (!equipe || ctl.instances.length === 0))) return null;
  const jours = (n: number | null) => formaterNombre(n ?? 0);
  return (
    <Cadre titre={t('Projet d’une autre instance')}>
      {lien ? (
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="break-words">{texteDistant(lien)}</span>
            {!equipe && (
              <span className="text-texte-second">
                {t('Sans effet : l’activité n’est plus en « Charge d’équipe ».')}
              </span>
            )}
            {equipe && lien.nom !== null && (
              <span className="text-texte-second">
                {t(
                  '{0} j déduits de la charge commune (réalisé {1} j, reste {2} j)',
                  jours((lien.reel ?? 0) + (lien.reste ?? 0)),
                  jours(lien.reel),
                  jours(lien.reste),
                )}
              </span>
            )}
            {lien.debut && lien.fin && (
              <span className="text-texte-second">
                {t('Du {0} au {1}', formaterDate(lien.debut), formaterDate(lien.fin))}
              </span>
            )}
            <span className="text-petit text-texte-aide">{texteCopie(lien.lue_le)}</span>
          </div>
          <BoutonSupprimer ctl={ctl} lien={lien} />
        </div>
      ) : (
        <>
          <p className="text-petit text-texte-aide">
            {t(
              'Le réalisé et le reste de ce projet, sous-projets compris, sont retirés de la charge commune au calcul suivant.',
            )}
          </p>
          <Select
            label={t('Projet')}
            value={choix}
            onChange={(e) => setChoix(e.target.value)}
            options={[
              { value: '', label: t('Choisir un projet') },
              ...optionsProjets(ctl.instances),
            ]}
          />
          <div>
            <Button
              variante="secondaire"
              disabled={choix === ''}
              enCours={enCours}
              onClick={() =>
                void ajouter({ nature: 'projet', ...choixDistant(choix) }).then(
                  (pose) => pose && setChoix(''),
                )
              }
            >
              {t('Relier le projet')}
            </Button>
          </div>
        </>
      )}
      {erreur && <Notification type="erreur">{erreur}</Notification>}
    </Cadre>
  );
}

/** Confirmation de suppression : à placer hors du formulaire de l'activité. */
export function DialogueLienDistant({ ctl }: { ctl: LiensDistantsCtl }) {
  const lien = ctl.suppression;
  if (!lien) return null;
  return (
    <Confirmation
      alerte
      nom={t('le lien vers {0}', nomDistant(lien))}
      action={() => api(`/api/liens-distants/${lien.id}`, { method: 'DELETE' })}
      onSucces={ctl.apres}
      onAnnuler={() => ctl.setSuppression(null)}
    />
  );
}

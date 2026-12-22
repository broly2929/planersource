import { nombreAffiche, t } from '../langue';
import { Pencil, Trash2 } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { api } from '../api';
import { BoutonIcone } from '../components/BoutonIcone';
import { Button } from '../components/Button';
import { Confirmation } from '../components/Confirmation';
import { Dialog } from '../components/Dialog';
import { ChampDate } from '../components/ChampDate';
import { Field } from '../components/Field';
import { saisieRefusee } from '../components/saisies-refusees';
import { Notification } from '../components/Notification';
import {
  AIDE_EFFICACITE,
  VALEUR_INVALIDE,
  analyserEfficacite,
  texteRefusEfficacite,
  type Efficacite,
} from '../efficacites';
import { formaterNombre, formaterDate } from '../gantt/libelles';
import { FormulaireDialogue, useListe } from './projet/commun';

/**
 * Efficacité d'une ressource par périodes (D-447, SPEC §5.6 « EQUIPE, écrans » point 4) : section partagée, dans
 * « Modifier <nom> » (administrateur) et dans le dialogue « Efficacité de <nom> » (onglet Affectations d'un projet).
 * Même disposition que les taux journaliers (D-225).
 */

/** État partagé par la section (dans le formulaire) et les dialogues (hors du formulaire). */
export function useEfficacites(id: number) {
  const base = `/api/utilisateurs/${id}/efficacites`;
  const chemin = (e: { id: number }) => `/api/efficacites/${e.id}`;
  const [liste, recharger] = useListe<Efficacite[]>(base);
  const [edition, setEdition] = useState<Efficacite | null>(null);
  const [suppression, setSuppression] = useState<Efficacite | null>(null);
  return { base, chemin, liste, recharger, edition, setEdition, suppression, setSuppression };
}
export type EfficacitesCtl = ReturnType<typeof useEfficacites>;

/** Champs Du, Au, Valeur ; valeur invalide : `aria-invalid` et message. */
function ChampsPeriode({
  debut,
  fin,
  valeur,
  setDebut,
  setFin,
  setValeur,
}: {
  debut: string;
  fin: string;
  valeur: string;
  setDebut: (v: string) => void;
  setFin: (v: string) => void;
  setValeur: (v: string) => void;
}) {
  const invalide = valeur.trim() !== '' && analyserEfficacite(valeur) === null;
  return (
    <div className="flex flex-wrap items-start gap-2">
      <ChampDate className="w-40" label={t('Du')} value={debut} onChange={setDebut} />
      <ChampDate className="w-40" label={t('Au')} value={fin} onChange={setFin} />
      <Field
        className="w-36"
        label={t('Valeur')}
        inputMode="decimal"
        value={valeur}
        onChange={(e) => setValeur(e.target.value)}
        {...(invalide ? { erreur: VALEUR_INVALIDE } : {})}
      />
    </div>
  );
}

const corpsPeriode = (debut: string, fin: string, valeur: string) => ({
  debut,
  fin: fin === '' ? null : fin,
  valeur: analyserEfficacite(valeur),
});

/** Section « Efficacité » : à placer dans le formulaire de l'utilisateur ou dans le dialogue dédié. */
export function SectionEfficacite({ ctl }: { ctl: EfficacitesCtl }) {
  const idTitre = useId();
  const idAide = useId();
  const [debut, setDebut] = useState('');
  const [fin, setFin] = useState('');
  const [valeur, setValeur] = useState('');
  const [erreur, setErreur] = useState<string | null>(null);
  const [enCours, setEnCours] = useState(false);
  const pret = debut !== '' && analyserEfficacite(valeur) !== null;
  const periodes = ctl.liste.statut === 'ok' ? ctl.liste.donnees : [];

  const ajout = useRef<HTMLDivElement>(null);

  const ajouter = async () => {
    if (!pret || saisieRefusee(ajout.current)) return;
    setErreur(null);
    setEnCours(true);
    try {
      await api(ctl.base, { method: 'POST', body: corpsPeriode(debut, fin, valeur) });
      setDebut('');
      setFin('');
      setValeur('');
      ctl.recharger();
    } catch (err) {
      setErreur(texteRefusEfficacite(err));
    } finally {
      setEnCours(false);
    }
  };

  return (
    <section
      aria-labelledby={idTitre}
      aria-describedby={idAide}
      className="flex flex-col gap-2 border-t border-bordure pt-4"
    >
      <h3 id={idTitre} className="font-semibold text-texte">
        {t('Montée en compétence')}
      </h3>
      <p id={idAide} className="text-petit text-texte-aide">
        {AIDE_EFFICACITE}
      </p>
      {ctl.liste.statut === 'erreur' && (
        <Notification type="erreur">
          {t('Impossible de charger les montées en compétence.')}
        </Notification>
      )}
      {ctl.liste.statut === 'ok' && periodes.length === 0 && (
        <p className="text-petit text-texte-aide">{t('Aucune montée en compétence.')}</p>
      )}
      {periodes.length > 0 && (
        <table className="w-full text-left">
          <caption className="sr-only">{t('Montée en compétence')}</caption>
          <thead>
            <tr className="border-b border-bordure text-texte-second">
              <th scope="col" className="py-1 pr-2 font-semibold">
                {t('Du')}
              </th>
              <th scope="col" className="py-1 pr-2 font-semibold">
                {t('Au')}
              </th>
              <th scope="col" className="py-1 pr-2 text-right font-semibold">
                {t('Valeur')}
              </th>
              <th scope="col" className="py-1 text-right font-semibold">
                {t('Actions')}
              </th>
            </tr>
          </thead>
          <tbody>
            {periodes.map((e) => (
              <tr key={e.id} className="border-b border-surface-entete">
                <td className="py-1 pr-2">{formaterDate(e.debut)}</td>
                <td className="py-1 pr-2">{formaterDate(e.fin)}</td>
                <td className="py-1 pr-2 text-right tabular-nums">{formaterNombre(e.valeur)}</td>
                <td className="py-1">
                  <span className="flex justify-end gap-1">
                    <BoutonIcone
                      libelle={t('Modifier la montée en compétence du {0}', formaterDate(e.debut))}
                      icone={Pencil}
                      onClick={() => ctl.setEdition(e)}
                    />
                    <BoutonIcone
                      libelle={t('Supprimer la montée en compétence du {0}', formaterDate(e.debut))}
                      icone={Trash2}
                      onClick={() => ctl.setSuppression(e)}
                    />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div
        ref={ajout}
        className="flex flex-col gap-2 rounded-ui border border-bordure bg-surface-alt p-3"
        onKeyDown={(e) => {
          // Entrée dans un champ d'ajout : ajoute la période, n'envoie pas le formulaire englobant.
          if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
            e.preventDefault();
            void ajouter();
          }
        }}
      >
        <ChampsPeriode
          debut={debut}
          fin={fin}
          valeur={valeur}
          setDebut={setDebut}
          setFin={setFin}
          setValeur={setValeur}
        />
        <div>
          <Button
            variante="secondaire"
            onClick={() => void ajouter()}
            enCours={enCours}
            disabled={!pret}
          >
            {t('Ajouter la montée en compétence')}
          </Button>
        </div>
      </div>
      {erreur && <Notification type="erreur">{erreur}</Notification>}
    </section>
  );
}

function FormulaireModifEfficacite({
  efficacite,
  chemin,
  onSucces,
  onAnnuler,
}: {
  efficacite: Efficacite;
  chemin: string;
  onSucces: () => void;
  onAnnuler: () => void;
}) {
  const [debut, setDebut] = useState(efficacite.debut);
  const [fin, setFin] = useState(efficacite.fin ?? '');
  const [valeur, setValeur] = useState(nombreAffiche(efficacite.valeur));
  return (
    <FormulaireDialogue
      libelle={t('Enregistrer')}
      inactif={debut === '' || analyserEfficacite(valeur) === null}
      envoyer={() => api(chemin, { method: 'PATCH', body: corpsPeriode(debut, fin, valeur) })}
      onSucces={onSucces}
      onAnnuler={onAnnuler}
      texteErreur={texteRefusEfficacite}
    >
      <ChampsPeriode
        debut={debut}
        fin={fin}
        valeur={valeur}
        setDebut={setDebut}
        setFin={setFin}
        setValeur={setValeur}
      />
    </FormulaireDialogue>
  );
}

/** Dialogues de modification et de confirmation : à placer HORS du formulaire de l'utilisateur. */
export function DialoguesEfficacite({ ctl }: { ctl: EfficacitesCtl }) {
  return (
    <>
      {ctl.edition && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && ctl.setEdition(null)}
          titre={t('Modifier la montée en compétence')}
          description={t('Modifiez la période et la valeur.')}
        >
          <FormulaireModifEfficacite
            efficacite={ctl.edition}
            chemin={ctl.chemin(ctl.edition)}
            onSucces={() => {
              ctl.setEdition(null);
              ctl.recharger();
            }}
            onAnnuler={() => ctl.setEdition(null)}
          />
        </Dialog>
      )}
      {ctl.suppression && (
        <Confirmation
          nom={t('la montée en compétence du {0}', formaterDate(ctl.suppression.debut))}
          action={() => api(ctl.chemin(ctl.suppression!), { method: 'DELETE' })}
          onSucces={() => {
            ctl.setSuppression(null);
            ctl.recharger();
          }}
          onAnnuler={() => ctl.setSuppression(null)}
        />
      )}
    </>
  );
}

/** Dialogue « Efficacité de <nom> » (onglet Affectations) : la section partagée, périodes enregistrées une à une. */
export function DialogueEfficacite({
  nom,
  id,
  onFermer,
}: {
  nom: string;
  id: number;
  onFermer: () => void;
}) {
  const ctl = useEfficacites(id);
  return (
    <Dialog
      ouvert
      onOuvertChange={(o) => !o && onFermer()}
      titre={t('Montée en compétence de {0}', nom)}
      description={t('Périodes et valeurs de montée en compétence, enregistrées une à une.')}
    >
      <SectionEfficacite ctl={ctl} />
      <DialoguesEfficacite ctl={ctl} />
    </Dialog>
  );
}

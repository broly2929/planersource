import { Pencil, Trash2 } from 'lucide-react';
import { useId, useState } from 'react';
import { api } from '../api';
import { BoutonIcone } from '../components/BoutonIcone';
import { Button } from '../components/Button';
import { ChampDate } from '../components/ChampDate';
import { Confirmation } from '../components/Confirmation';
import { Dialog } from '../components/Dialog';
import { Field } from '../components/Field';
import { Notification } from '../components/Notification';
import { Select } from '../components/Select';
import { formaterDate } from '../gantt/libelles';
import { t } from '../langue';
import {
  AIDE_SITUATION,
  corpsSituation,
  STATUTS,
  texteRefusSituation,
  type Situation,
} from '../situations';
import { FormulaireDialogue, useListe } from './projet/commun';

interface Equipe {
  id: number;
  nom: string;
}

/**
 * Situation d'une personne par périodes (D-495, SPEC §3 « Situation datée d'une personne » point 6), dans
 * « Modifier <nom> » : la section dans le formulaire, les dialogues hors du formulaire. Chaque période est enregistrée
 * tout de suite, comme les taux.
 */
export function useSituations(id: number) {
  const base = `/api/utilisateurs/${id}/situations`;
  const [liste, recharger] = useListe<Situation[]>(base);
  /** 'ajout', la période modifiée, ou null */
  const [edition, setEdition] = useState<Situation | 'ajout' | null>(null);
  const [suppression, setSuppression] = useState<Situation | null>(null);
  return { base, liste, recharger, edition, setEdition, suppression, setSuppression };
}
export type SituationsCtl = ReturnType<typeof useSituations>;

const ENTETE = 'py-1 pr-2 font-semibold';

export function SectionSituation({ ctl, equipes }: { ctl: SituationsCtl; equipes: Equipe[] }) {
  const idTitre = useId();
  const idAide = useId();
  const periodes = ctl.liste.statut === 'ok' ? ctl.liste.donnees : [];
  return (
    <section
      aria-labelledby={idTitre}
      aria-describedby={idAide}
      className="flex flex-col gap-2 border-t border-bordure pt-4"
    >
      <h3 id={idTitre} className="font-semibold text-texte">
        {t('Situation')}
      </h3>
      <p id={idAide} className="text-petit text-texte-aide">
        {AIDE_SITUATION}
      </p>
      {ctl.liste.statut === 'erreur' && (
        <Notification type="erreur">{t('Impossible de charger les situations.')}</Notification>
      )}
      {ctl.liste.statut === 'ok' && periodes.length === 0 && (
        <p className="text-petit text-texte-aide">{t('Aucune situation.')}</p>
      )}
      {periodes.length > 0 && (
        <table className="w-full text-left">
          <caption className="sr-only">{t('Situation')}</caption>
          <thead>
            <tr className="border-b border-bordure text-texte-second">
              {[
                t('Du'),
                t('Au'),
                t('Interne ou externe'),
                t('Poste'),
                t('Site d’origine'),
                t('Équipe'),
              ].map((titre) => (
                <th key={titre} scope="col" className={ENTETE}>
                  {titre}
                </th>
              ))}
              <th scope="col" className="py-1 text-right font-semibold">
                {t('Actions')}
              </th>
            </tr>
          </thead>
          <tbody>
            {periodes.map((s) => (
              <tr key={s.id} className="border-b border-surface-entete">
                <td className="py-1 pr-2">{formaterDate(s.debut)}</td>
                <td className="py-1 pr-2">{formaterDate(s.fin)}</td>
                <td className="py-1 pr-2">
                  {s.statut === null ? '—' : STATUTS.find((x) => x.value === s.statut)?.label}
                </td>
                <td className="py-1 pr-2 break-words">{s.poste ?? '—'}</td>
                <td className="py-1 pr-2 break-words">{s.site ?? '—'}</td>
                <td className="py-1 pr-2 break-words">
                  {equipes.find((e) => e.id === s.equipe_id)?.nom ?? '—'}
                </td>
                <td className="py-1">
                  <span className="flex justify-end gap-1">
                    <BoutonIcone
                      libelle={t('Modifier la situation du {0}', formaterDate(s.debut))}
                      icone={Pencil}
                      onClick={() => ctl.setEdition(s)}
                    />
                    <BoutonIcone
                      libelle={t('Supprimer la situation du {0}', formaterDate(s.debut))}
                      icone={Trash2}
                      onClick={() => ctl.setSuppression(s)}
                    />
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div>
        <Button variante="secondaire" onClick={() => ctl.setEdition('ajout')}>
          {t('Ajouter une situation')}
        </Button>
      </div>
    </section>
  );
}

function FormulaireSituation({ ctl, equipes }: { ctl: SituationsCtl; equipes: Equipe[] }) {
  const s = ctl.edition === 'ajout' ? null : ctl.edition;
  const [debut, setDebut] = useState(s?.debut ?? '');
  const [fin, setFin] = useState(s?.fin ?? '');
  const [statut, setStatut] = useState<string>(s?.statut ?? '');
  const [poste, setPoste] = useState(s?.poste ?? '');
  const [site, setSite] = useState(s?.site ?? '');
  const [equipe, setEquipe] = useState(s?.equipe_id ? String(s.equipe_id) : '');
  return (
    <FormulaireDialogue
      libelle={s ? t('Enregistrer') : t('Ajouter')}
      inactif={debut === ''}
      envoyer={() =>
        api(s ? `/api/situations/${s.id}` : ctl.base, {
          method: s ? 'PATCH' : 'POST',
          body: corpsSituation({ debut, fin, statut, poste, site, equipe }),
        })
      }
      texteErreur={texteRefusSituation}
      onSucces={() => {
        ctl.setEdition(null);
        ctl.recharger();
      }}
      onAnnuler={() => ctl.setEdition(null)}
    >
      <div className="flex flex-wrap items-start gap-2">
        <ChampDate className="w-40" label={t('Du')} value={debut} onChange={setDebut} />
        <ChampDate className="w-40" label={t('Au')} value={fin} onChange={setFin} />
      </div>
      <Select
        label={t('Interne ou externe')}
        options={[...STATUTS]}
        value={statut}
        onChange={(e) => setStatut(e.target.value)}
      />
      <Field
        label={t('Poste')}
        maxLength={100}
        value={poste}
        onChange={(e) => setPoste(e.target.value)}
      />
      <Field
        label={t('Site d’origine')}
        maxLength={100}
        value={site}
        onChange={(e) => setSite(e.target.value)}
      />
      <Select
        label={t('Équipe')}
        options={[
          { value: '', label: t('Équipe de la fiche') },
          ...equipes.map((e) => ({ value: String(e.id), label: e.nom })),
        ]}
        value={equipe}
        onChange={(e) => setEquipe(e.target.value)}
      />
    </FormulaireDialogue>
  );
}

/** Dialogues d'ajout, de modification et de confirmation : à placer HORS du formulaire de l'utilisateur. */
export function DialoguesSituation({ ctl, equipes }: { ctl: SituationsCtl; equipes: Equipe[] }) {
  return (
    <>
      {ctl.edition && (
        <Dialog
          ouvert
          onOuvertChange={(o) => !o && ctl.setEdition(null)}
          titre={ctl.edition === 'ajout' ? t('Nouvelle situation') : t('Modifier la situation')}
          description={t(
            'Période, puis au moins un champ : interne ou externe, poste, site d’origine ou équipe.',
          )}
        >
          <FormulaireSituation ctl={ctl} equipes={equipes} />
        </Dialog>
      )}
      {ctl.suppression && (
        <Confirmation
          nom={t('la situation du {0}', formaterDate(ctl.suppression.debut))}
          action={() => api(`/api/situations/${ctl.suppression!.id}`, { method: 'DELETE' })}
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

import { t } from '../../langue';
import { useEffect, useState } from 'react';
import { api } from '../../api';
import { useAnnuaire } from '../../annuaire';
import {
  corpsAffectationMasse,
  filtrerRessources,
  texteRefusMasse,
  type ResultatMasse,
} from '../../affectationMasse';
import { AIDE_TAUX_AFFECTATION } from '../../aidesTaux';
import { Button } from '../../components/Button';
import { Case } from '../../components/Case';
import { ChampTaux } from '../../components/ChampTaux';
import { Dialog } from '../../components/Dialog';
import { ChampDate } from '../../components/ChampDate';
import { Field } from '../../components/Field';
import { Select } from '../../components/Select';
import { FormulaireDialogue } from './commun';

interface Equipe {
  id: number;
  nom: string;
}

/**
 * Dialogue « Affecter plusieurs ressources » (D-450, SPEC §3 « Affectation en masse » point 7) : cases des ressources
 * actives non affectées, ou une équipe (ses membres, résolus par le serveur, copiés à l'instant).
 */
export function DialogueAffectationMasse({
  projetId,
  affectees,
  onSucces,
  onFermer,
}: {
  projetId: number;
  affectees: readonly number[];
  onSucces: (r: ResultatMasse) => void;
  onFermer: () => void;
}) {
  const annuaire = useAnnuaire();
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [equipe, setEquipe] = useState('');
  const [coches, setCoches] = useState<number[]>([]);
  const [filtre, setFiltre] = useState('');
  const [taux, setTaux] = useState('100');
  const [debut, setDebut] = useState('');
  const [fin, setFin] = useState('');
  useEffect(() => {
    let annule = false;
    api<Equipe[]>('/api/equipes')
      .then((e) => !annule && setEquipes(e))
      .catch(() => !annule && setEquipes([]));
    return () => {
      annule = true;
    };
  }, []);
  const candidates = (annuaire ?? [])
    .filter((u) => u.est_ressource && u.actif && !affectees.includes(u.id))
    .sort((a, b) => a.nom.localeCompare(b.nom, 'fr'));
  const visibles = filtrerRessources(candidates, filtre, coches);
  const basculer = (id: number, oui: boolean) =>
    setCoches((c) => (oui ? [...c, id] : c.filter((x) => x !== id)));
  const saisie = { coches, equipe, taux, debut, fin };
  const choix = corpsAffectationMasse(saisie);
  return (
    <Dialog
      ouvert
      onOuvertChange={(o) => !o && onFermer()}
      titre={t('Affecter plusieurs ressources')}
      description={t(
        'Cochez des ressources, ou choisissez une équipe : ses membres sont affectés à l’instant, sans lien avec l’équipe.',
      )}
    >
      <FormulaireDialogue<ResultatMasse>
        libelle={t('Affecter')}
        valider={() => ('erreur' in choix ? choix.erreur : null)}
        envoyer={() =>
          api<ResultatMasse>(`/api/projets/${projetId}/affectations/lot`, {
            method: 'POST',
            body: 'corps' in choix ? choix.corps : {},
          })
        }
        texteErreur={texteRefusMasse}
        onSucces={onSucces}
        onAnnuler={onFermer}
      >
        <Select
          label={t('Équipe')}
          value={equipe}
          onChange={(e) => setEquipe(e.target.value)}
          options={[
            { value: '', label: t('Aucune') },
            ...equipes.map((e) => ({ value: String(e.id), label: e.nom })),
          ]}
        />
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-semibold text-texte-fort">{t('Ressources')}</legend>
          {candidates.length === 0 ? (
            <p className="text-petit text-texte-aide">{t('Aucune ressource à affecter.')}</p>
          ) : (
            <>
              <Field
                label={t('Filtrer')}
                value={filtre}
                onChange={(e) => setFiltre(e.target.value)}
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  variante="secondaire"
                  onClick={() =>
                    setCoches((c) => [...new Set([...c, ...visibles.map((u) => u.id)])])
                  }
                >
                  {t('Tout cocher')}
                </Button>
                <Button
                  type="button"
                  variante="secondaire"
                  onClick={() =>
                    setCoches((c) => c.filter((x) => !visibles.some((u) => u.id === x)))
                  }
                >
                  {t('Tout décocher')}
                </Button>
              </div>
              {visibles.length === 0 && (
                <p role="status" className="text-petit text-texte-aide">
                  {t('Aucune ressource ne correspond au filtre.')}
                </p>
              )}
              <div className="flex max-h-64 flex-col gap-1 overflow-y-auto p-1">
                {visibles.map((u) => (
                  <Case
                    key={u.id}
                    label={u.nom}
                    checked={coches.includes(u.id)}
                    onChange={(e) => basculer(u.id, e.target.checked)}
                  />
                ))}
              </div>
            </>
          )}
        </fieldset>
        <ChampTaux valeur={taux} onChange={setTaux} aide={AIDE_TAUX_AFFECTATION} />
        <ChampDate label={t('Date de début')} value={debut} onChange={setDebut} />
        <ChampDate label={t('Date de fin')} value={fin} onChange={setFin} />
      </FormulaireDialogue>
    </Dialog>
  );
}

import { Fragment, useEffect, useState } from 'react';
import {
  CLES_LIBELLES,
  LIBELLES_DEFAUT,
  LONGUEUR_MAX_LIBELLE,
  type CleLibelle,
  type Libelles,
} from '@planersource/engine';
import { api } from '../api';
import { Button } from '../components/Button';
import { Field } from '../components/Field';
import { Rubrique, texteRefus, type Retour } from './RubriqueParametres';

// Rubrique « Libellés » de l'écran « Paramètres » (SPEC §8 « Paramètres (param, D-374) » point 10 e, D-400) : un champ par
// libellé renommable, le défaut affiché, un geste pour le rétablir. Même enregistrement et mêmes messages que les autres
// rubriques ; seuls les libellés modifiés sont envoyés.

/** Libellé de chaque champ : toujours le défaut (le champ s'appelle par ce qu'il renomme, jamais par son contenu). */
const CHAMPS: CleLibelle[] = [...CLES_LIBELLES];

const points = (s: string): number => Array.from(s).length;

export function LibellesRubrique({
  courant,
  surChangement,
  surModifie,
}: {
  courant: Libelles;
  surChangement: () => Promise<void>;
  surModifie: (m: boolean) => void;
}) {
  const [saisie, setSaisie] = useState<Libelles>(courant);
  const [retour, setRetour] = useState<Retour>(null);
  const [enCours, setEnCours] = useState(false);

  const modifies = CHAMPS.filter((c) => saisie[c].trim() !== courant[c]);
  const modifie = modifies.length > 0;
  useEffect(() => surModifie(modifie), [modifie, surModifie]);

  const changer = (cle: CleLibelle, texte: string) => {
    setSaisie((s) => ({ ...s, [cle]: texte }));
    setRetour(null);
  };

  const enregistrer = async () => {
    setRetour(null);
    for (const cle of modifies) {
      const t = saisie[cle].trim();
      if (t === '')
        return setRetour({ type: 'erreur', texte: 'Un libellé ne peut pas être vide.' });
      if (points(t) > LONGUEUR_MAX_LIBELLE) {
        return setRetour({
          type: 'erreur',
          texte: `Un libellé ne peut pas dépasser ${LONGUEUR_MAX_LIBELLE} caractères.`,
        });
      }
    }
    setEnCours(true);
    try {
      const libelles = Object.fromEntries(modifies.map((c) => [c, saisie[c].trim()]));
      await api('/api/parametres', { method: 'PATCH', body: { libelles } });
      await surChangement();
      setRetour({ type: 'succes', texte: 'Paramètres enregistrés.' });
    } catch (err) {
      setRetour({ type: 'erreur', texte: texteRefus(err) });
    } finally {
      setEnCours(false);
    }
  };

  return (
    <Rubrique
      titre="Libellés"
      retour={retour}
      enCours={enCours}
      onSoumettre={() => void enregistrer()}
      inactif={!modifie}
    >
      <div className="grid grid-cols-[1fr_auto] items-start gap-x-2 gap-y-4">
        {CHAMPS.map((cle) => (
          <Fragment key={cle}>
            <Field
              label={LIBELLES_DEFAUT[cle]}
              value={saisie[cle]}
              autoComplete="off"
              aide={`Défaut : ${LIBELLES_DEFAUT[cle]}`}
              onChange={(e) => changer(cle, e.target.value)}
            />
            <div className="flex flex-col gap-1">
              <span aria-hidden="true" className="font-semibold">
                &nbsp;
              </span>
              <Button
                type="button"
                variante="secondaire"
                className="whitespace-nowrap"
                disabled={saisie[cle] === LIBELLES_DEFAUT[cle]}
                onClick={() => changer(cle, LIBELLES_DEFAUT[cle])}
              >
                {`Rétablir le défaut de ${LIBELLES_DEFAUT[cle]}`}
              </Button>
            </div>
          </Fragment>
        ))}
      </div>
    </Rubrique>
  );
}

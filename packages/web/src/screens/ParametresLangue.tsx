import { useEffect, useState } from 'react';
import { api } from '../api';
import { NOMS_LANGUES } from '../components/CommandeLangue';
import { Select } from '../components/Select';
import { t, type Langue } from '../langue';
import { Rubrique, texteRefus, type Retour } from './RubriqueParametres';

/** Rubrique « Langue » (SPEC §8 point 12 d, D-470) : langue par défaut de l'instance. */
export function LangueRubrique({
  courant,
  surChangement,
  surModifie,
}: {
  courant: Langue;
  surChangement: () => Promise<void>;
  surModifie: (m: boolean) => void;
}) {
  const [langue, setLangue] = useState<Langue>(courant);
  const [retour, setRetour] = useState<Retour>(null);
  const [enCours, setEnCours] = useState(false);
  const modifie = langue !== courant;
  useEffect(() => surModifie(modifie), [modifie, surModifie]);
  const enregistrer = async () => {
    setRetour(null);
    setEnCours(true);
    try {
      await api('/api/parametres', { method: 'PATCH', body: { langue } });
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
      titre={t('Langue')}
      retour={retour}
      enCours={enCours}
      onSoumettre={() => void enregistrer()}
      inactif={!modifie}
    >
      <Select
        label={t('Langue par défaut')}
        value={langue}
        onChange={(e) => {
          setLangue(e.target.value as Langue);
          setRetour(null);
        }}
        options={NOMS_LANGUES.map((l) => ({ value: l.valeur, label: l.nom }))}
      />
      <p className="text-petit text-texte-aide">
        {t('Pour les comptes qui n’ont pas choisi leur langue et pour l’écran de connexion.')}
      </p>
    </Rubrique>
  );
}

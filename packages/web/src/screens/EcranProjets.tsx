import { FournisseurOnglets } from '../components/Onglets';
import { navigate, useSearch } from '../router';
import { Modeles } from './Modeles';
import { Priorites } from './Priorites';
import { ListeProjets } from './Projets';

const ADRESSES: Record<string, string> = {
  projets: '/projets',
  modeles: '/projets?onglet=modeles',
  priorites: '/projets?onglet=priorites',
};

/** Écran Projets (D-247, D-313) : onglets « Projets » (par défaut), « Modèles » et « Priorités », comme l'écran Utilisateurs (D-165). */
export function Projets() {
  const demande = useSearch().get('onglet');
  const actif = demande === 'modeles' || demande === 'priorites' ? demande : 'projets';
  return (
    <FournisseurOnglets
      etat={{
        libelle: 'Sections des projets',
        onglets: [
          { valeur: 'projets', titre: 'Projets' },
          { valeur: 'modeles', titre: 'Modèles' },
          { valeur: 'priorites', titre: 'Priorités' },
        ],
        actif,
        changer: (v) => navigate(ADRESSES[v] ?? '/projets'),
      }}
    >
      {actif === 'modeles' ? <Modeles /> : actif === 'priorites' ? <Priorites /> : <ListeProjets />}
    </FournisseurOnglets>
  );
}

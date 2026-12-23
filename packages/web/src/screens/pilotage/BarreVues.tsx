import { t } from '../../langue';
import {
  appliquerModele,
  contenuCourant,
  estModifiee,
  type ContenuVue,
  type ModeleVue,
} from '../../plan-de-charge/modeles-vue';
import { GestionVues } from './GestionVues';

export { CommandesVue } from './GestionVues';

/**
 * Vues enregistrées de l'onglet « Plan de charge » (SPEC §12.7 points 22 et 23, D-355). `courant` est le contenu
 * affiché ; `onAppliquer` écrit un contenu dans l'adresse et dans le choix de colonnes (le tableau reste lu depuis eux).
 */
export function BarreVues({
  courant,
  peutCout,
  equipes,
  equipesLues,
  onAppliquer,
}: {
  courant: ContenuVue;
  peutCout: boolean;
  /** Identifiants des équipes de la liste « Équipe ». */
  equipes: readonly number[];
  /** Lecture de la liste « Équipe » terminée, réussie ou non : liste « Vue » et « Enregistrer la vue » actives (D-360). */
  equipesLues: boolean;
  onAppliquer: (contenu: ContenuVue) => void;
}) {
  return (
    <GestionVues<ModeleVue, ContenuVue>
      url="/api/modeles-vue"
      courant={courant}
      contenuDe={(m) => appliquerModele(m, { peutCout, equipes })}
      corps={contenuCourant}
      estModifiee={estModifiee}
      pret={equipesLues}
      description={t('Vue du tableau de Pilotage, pour votre compte.')}
      aide={t('Affichage, regroupement, équipe et colonnes actuels.')}
      onAppliquer={onAppliquer}
    />
  );
}

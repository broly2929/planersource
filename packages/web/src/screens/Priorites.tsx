import { Chargement, Vide } from '../components/Etat';
import { Layout } from '../components/Layout';
import { Notification } from '../components/Notification';
import { Onglets } from '../components/Onglets';
import { Table, type Colonne } from '../components/Table';
import { Link } from '../router';
import { useListe } from './projet/commun';
import { noteTronque, phraseDerniereModification, type DerniereModification } from './priorites';

interface LignePriorite {
  projet: { id: number; code: string; nom: string };
  activite: { id: number; wbs: string; nom: string };
  priorite: number;
  sans_ressource?: boolean;
  derniere_modification: DerniereModification | null;
}

const COLONNES: Colonne<LignePriorite>[] = [
  { titre: 'Projet', cellule: (l) => `${l.projet.code} ${l.projet.nom}` },
  {
    titre: 'Activité',
    cellule: (l) => (
      <span>
        {l.activite.wbs}{' '}
        <Link
          to={`/projets/${l.projet.id}?onglet=gantt`}
          className="text-accent underline hover:text-accent-hover"
        >
          {l.activite.nom}
        </Link>
      </span>
    ),
  },
  { titre: 'Priorité', cellule: (l) => l.priorite },
  {
    titre: 'Dernière modification',
    cellule: (l) => phraseDerniereModification(l.derniere_modification),
  },
];

/** Onglet « Priorités » de l'écran Projets (D-313) : activités dont la priorité n'est pas 500, lecture seule. */
export function Priorites() {
  const [etat] = useListe<{
    lignes: LignePriorite[];
    tronque?: { total: number; affichees: number };
  }>('/api/priorites');
  const note = etat.statut === 'ok' ? noteTronque(etat.donnees) : null;
  return (
    <Layout titre="Priorités">
      <Onglets>
        {etat.statut === 'chargement' && <Chargement libelle="Chargement des priorités…" />}
        {etat.statut === 'erreur' && (
          <Notification type="erreur">Impossible de charger les priorités.</Notification>
        )}
        {etat.statut === 'ok' && etat.donnees.lignes.length === 0 && (
          <Vide>Toutes les activités sont à la priorité par défaut (500).</Vide>
        )}
        {etat.statut === 'ok' && etat.donnees.lignes.length > 0 && (
          <Table
            legende="Priorités des activités"
            colonnes={COLONNES}
            lignes={etat.donnees.lignes}
            sansRessource={(l) => l.sans_ressource === true}
            cle={(l) => l.activite.id}
          />
        )}
        {note !== null && <p className="text-petit text-texte-aide">{note}</p>}
      </Onglets>
    </Layout>
  );
}

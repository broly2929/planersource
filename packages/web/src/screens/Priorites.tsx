import { t } from '../langue';
import { Chargement, Vide } from '../components/Etat';
import { Layout } from '../components/Layout';
import { Notification } from '../components/Notification';
import { Onglets } from '../components/Onglets';
import { Table, type Colonne } from '../components/Table';
import { Link } from '../router';
import { useListe } from './projet/commun';
import {
  lienActivite,
  noteTronque,
  phraseDerniereModification,
  texteActivite,
  texteChemin,
  texteRessources,
  type DerniereModification,
  type ElementChemin,
} from './priorites';

interface LignePriorite {
  projet: { id: number; code: string; nom: string };
  activite: { id: number; wbs: string; nom: string; chemin: ElementChemin[] };
  ressources: string[];
  priorite: number;
  sans_ressource?: boolean;
  derniere_modification: DerniereModification | null;
}

const COLONNES: Colonne<LignePriorite>[] = [
  {
    titre: t('Projet'),
    classeCellule: 'max-w-40 truncate',
    titreCellule: (l) => `${l.projet.code} ${l.projet.nom}`,
    cellule: (l) => `${l.projet.code} ${l.projet.nom}`,
  },
  {
    titre: t('Activité'),
    // Chemin long tronqué, « <WBS> <nom> » de la ligne toujours visible ; texte complet en infobulle (D-426).
    classeCellule: 'max-w-72',
    titreCellule: (l) => texteActivite(l.activite),
    cellule: (l) => {
      const chemin = texteChemin(l.activite.chemin);
      return (
        <span className="flex">
          {chemin !== '' && <span className="truncate">{`${chemin} › `}</span>}
          <span className="shrink-0">
            {l.activite.wbs}{' '}
            <Link
              to={lienActivite(l.projet.id, l.activite.id)}
              className="text-accent underline hover:text-accent-hover"
            >
              {l.activite.nom}
            </Link>
          </span>
        </span>
      );
    },
  },
  {
    titre: t('Ressources'),
    classeCellule: 'max-w-40 truncate',
    titreCellule: (l) => texteRessources(l.ressources),
    cellule: (l) => texteRessources(l.ressources),
  },
  { titre: t('Priorité'), cellule: (l) => l.priorite },
  {
    titre: t('Dernière modification'),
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
    <Layout titre={t('Priorités')}>
      <Onglets>
        {etat.statut === 'chargement' && <Chargement libelle={t('Chargement des priorités…')} />}
        {etat.statut === 'erreur' && (
          <Notification type="erreur">{t('Impossible de charger les priorités.')}</Notification>
        )}
        {etat.statut === 'ok' && etat.donnees.lignes.length === 0 && (
          <Vide>{t('Toutes les activités sont à la priorité par défaut (500).')}</Vide>
        )}
        {etat.statut === 'ok' && etat.donnees.lignes.length > 0 && (
          <Table
            legende={t('Priorités des activités')}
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

import { datesDansTexte, heureDeInstant, jourDeInstant } from '../../dates';
import { t } from '../../langue';
import { useNomsUtilisateurs } from '../../annuaire';
import { Chargement, Vide } from '../../components/Etat';
import { Notification } from '../../components/Notification';
import { Table } from '../../components/Table';
import { useListe } from './commun';

interface Entree {
  quand: string;
  utilisateur_id: number;
  entite: string;
  entite_id: number;
  operation: string;
  champ: string | null;
  ancienne_valeur: unknown;
  nouvelle_valeur: unknown;
}

const ABSENT = '—';

const ENTITES: Record<string, string> = {
  projet: t('projet'),
  activite: t('activité'),
  jalon: t('jalon'),
  dependance: t('dépendance'),
  lien_distant: t('lien vers une autre instance'),
  assignation: t('assignation'),
  affectation: t('affectation'),
  calendrier: t('calendrier'),
};

const OPERATIONS: Record<string, string> = {
  creation: t('création'),
  modification: t('modification'),
  suppression: t('suppression'),
};

/** AAAA/MM/JJ HH:MM, heure locale du navigateur. */
function formaterDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${jourDeInstant(d)} ${heureDeInstant(d)}`;
}

function texteValeur(valeur: unknown): string {
  if (valeur === null || valeur === undefined) return ABSENT;
  if (typeof valeur === 'string') return datesDansTexte(valeur);
  if (typeof valeur === 'object') return datesDansTexte(JSON.stringify(valeur));
  return String(valeur);
}

/** Valeur en texte ; les valeurs longues (JSON) sont tronquées, texte complet en infobulle. */
function Valeur({ valeur }: { valeur: unknown }) {
  const texte = texteValeur(valeur);
  return (
    <span className="block max-w-40 truncate" title={texte}>
      {texte}
    </span>
  );
}

/** Onglet « Historique » : journal des modifications du projet, du plus récent au plus ancien. */
export function HistoriqueProjet({ projetId }: { projetId: number }) {
  const nom = useNomsUtilisateurs();
  const [etat] = useListe<Entree[]>(`/api/projets/${projetId}/historique`);

  if (etat.statut === 'chargement')
    return <Chargement libelle={t('Chargement de l’historique…')} />;
  if (etat.statut === 'erreur') {
    return <Notification type="erreur">{t('Impossible de charger l’historique.')}</Notification>;
  }
  if (etat.donnees.length === 0) return <Vide>{t('Aucune modification enregistrée.')}</Vide>;
  return (
    <Table
      legende={t('Historique du projet')}
      colonnes={[
        {
          titre: t('Date'),
          cellule: (e) => <span className="whitespace-nowrap">{formaterDate(e.quand)}</span>,
        },
        {
          titre: t('Utilisateur'),
          cellule: (e) => <span className="whitespace-nowrap">{nom(e.utilisateur_id)}</span>,
        },
        { titre: t('Entité'), cellule: (e) => ENTITES[e.entite] ?? e.entite },
        { titre: t('Opération'), cellule: (e) => OPERATIONS[e.operation] ?? e.operation },
        { titre: t('Champ'), cellule: (e) => e.champ ?? ABSENT },
        { titre: t('Ancienne valeur'), cellule: (e) => <Valeur valeur={e.ancienne_valeur} /> },
        { titre: t('Nouvelle valeur'), cellule: (e) => <Valeur valeur={e.nouvelle_valeur} /> },
      ]}
      lignes={etat.donnees}
      cle={(e) => `${e.quand}-${e.entite}-${e.entite_id}-${e.champ ?? ''}-${e.operation}`}
    />
  );
}

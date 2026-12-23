import { t } from '../langue';
import { useMemo } from 'react';
import {
  regrouperParChemin,
  type ElementChemin,
  type Parent,
} from '../../../api/src/charge/chemin';
import { BORNES_LECTURE, joursAbsenceJournee, type AbsenceLue } from '../absences/logique';
import { Chargement, Vide } from '../components/Etat';
import { Notification } from '../components/Notification';
import { Table, type Colonne } from '../components/Table';
import {
  celluleActivite,
  nomLigneRessource,
  nomsBornesRessource,
  type LigneRessource,
} from '../accueil/logique';
import { BoutonsZoom } from '../gantt/BoutonsZoom';
import { Drapeaux } from '../gantt/Drapeaux';
import { dateLocale, lireZoom } from '../gantt/echelle';
import {
  DispositionGantt,
  MenuColonnes,
  poigneeColonne,
  useDispositionGantt,
} from '../gantt/DispositionGantt';
import { GanttSvg, type ElementGantt, type LigneSvg } from '../gantt/GanttSvg';
import {
  CLASSE_CELLULE_DRAPEAUX,
  CLASSE_ENTETE_DRAPEAUX,
  CLASSE_NOM_MAX_RESSOURCE,
} from '../gantt/largeurs';
import { formaterDate, formaterNombre } from '../gantt/libelles';
import { calculerPlage, etendrePlage } from '../gantt/plage';
import { useLargeur } from '../gantt/useLargeur';
import { libellesProjets } from '../projets/libelle';
import { Link, usePath, useSearch } from '../router';
import { useListe } from './projet/commun';
import { useLibelles } from '../libelles';
import { lienActivite } from './priorites';

interface Planning {
  ressource: { id: number; nom: string; actif: boolean };
  lignes: LigneRessource[];
}

/** Ligne affichée : une ligne de chemin (grise) ou une activité du planning (D-343). */
type Affichee = ElementChemin<LigneRessource>;

/** Ligne du planning rendue comme une activité à barre pleine (accent, ou grise si masquée). */
function elementDe(l: LigneRessource): ElementGantt {
  const bornes = nomsBornesRessource(l);
  return {
    id: l.assignation_id,
    type: 'activite',
    parent_id: null,
    rang: 0,
    wbs: l.activite?.wbs ?? '',
    nom: nomLigneRessource(l),
    drapeaux: l.drapeaux,
    // D-311 : activité étalée nommée « après …, avant … » avec l'infobulle du Gantt ; aucun trait (bornes hors lignes)
    ...(bornes ? { mode: 'ETAL', noms_bornes: bornes } : {}),
    debut_planifie: l.debut_planifie,
    fin_planifiee: l.fin_planifiee,
    plein: l.projet ? 'accent' : 'gris',
  };
}

/** Planning d'une ressource sur l'Accueil (lot 6e, D-157 (6)) : lecture seule. */
export function PlanningRessource({ id }: { id: number }) {
  const [etat] = useListe<Planning>(`/api/ressources/${id}/planning`);
  const [etatAbsences] = useListe<AbsenceLue[]>(
    `/api/absences?ressource_id=${id}&${BORNES_LECTURE}`,
  );
  const chemin = usePath();
  const zoom = lireZoom(useSearch().get('zoom'));
  const [aujourdhui] = useMemo(() => [dateLocale(new Date())], []);
  const [largeurSvg, zoneSvg] = useLargeur();
  const disposition = useDispositionGantt('ressource', { vendu: false });
  const mots = useLibelles();
  const lignes = etat.statut === 'ok' ? etat.donnees.lignes : [];
  const libelles = libellesProjets(
    lignes.flatMap((l) =>
      l.projet ? [{ id: l.projet.id, code: l.projet.code, nom: l.projet.nom }] : [],
    ),
  );
  const datees = lignes.filter((l) => l.debut_planifie && l.fin_planifiee);
  const plage = useMemo(
    () =>
      etendrePlage(
        calculerPlage({
          debutProjet: null,
          jours: datees.flatMap((l) => [l.debut_planifie!, l.fin_planifiee!]),
          aujourdhui,
        }),
        largeurSvg,
        zoom,
      ),
    [datees, aujourdhui, largeurSvg, zoom],
  );

  // Absences en journée entière dans la plage affichée ; une lecture en échec ne bloque pas le planning.
  const absences = useMemo(
    () =>
      etatAbsences.statut === 'ok'
        ? joursAbsenceJournee(etatAbsences.donnees, plage.debut, plage.fin)
        : undefined,
    [etatAbsences, plage],
  );

  if (etat.statut === 'chargement') return <Chargement libelle={t('Chargement du planning…')} />;
  if (etat.statut === 'erreur') {
    return (
      <Notification type="erreur">
        {t('Impossible de charger le planning de la ressource.')}
      </Notification>
    );
  }
  if (lignes.length === 0) return <Vide>{t('Aucune tâche pour cette ressource.')}</Vide>;

  // Colonnes resserrées (un pas de marge, sauf Drapeaux) : le tableau tient dans les 4/5 à 1024 px. Une ligne de
  // chemin n'a aucune valeur : les cellules ne sont rendues que pour une activité (D-343).
  const resserrer = (
    cols: (Colonne<LigneRessource> & { id: string; large?: boolean })[],
  ): (Colonne<Affichee> & { id: string })[] =>
    cols.map((c) => {
      const { classeCelluleLigne, titreCellule, cellule, ...reste } = c;
      const { large, ...sansLarge } = reste;
      const base = c.id === 'drapeaux' || large ? sansLarge : { ...sansLarge, serree: true };
      return {
        ...base,
        cellule: (e: Affichee) => (e.genre === 'ligne' ? cellule(e.item) : null),
        ...(classeCelluleLigne
          ? {
              classeCelluleLigne: (e: Affichee) =>
                e.genre === 'ligne' ? classeCelluleLigne(e.item) : '',
            }
          : {}),
        ...(titreCellule
          ? {
              titreCellule: (e: Affichee) =>
                e.genre === 'ligne' ? titreCellule(e.item) : undefined,
            }
          : {}),
      };
    });
  const colonnes = disposition.colonnes(
    resserrer([
      {
        // D-430 : le nom de l'activité mène au Gantt du projet, dialogue de l'activité ouvert (D-426) ; marge
        // ordinaire (non resserrée) pour que le texte ne colle pas au bord du tableau.
        id: 'activite',
        titre: t('Activité'),
        large: true,
        cellule: (l) =>
          l.projet && l.activite ? (
            <Link
              to={lienActivite(l.projet.id, l.activite.id)}
              title={celluleActivite(l)}
              className={`block ${CLASSE_NOM_MAX_RESSOURCE} truncate text-accent underline`}
            >
              {celluleActivite(l)}
            </Link>
          ) : (
            <span className="text-texte-second">{celluleActivite(l)}</span>
          ),
      },
      { id: 'debut', titre: t('Début'), cellule: (l) => formaterDate(l.debut_planifie) },
      { id: 'fin', titre: t('Fin'), cellule: (l) => formaterDate(l.fin_planifiee) },
      { id: 'assigne', titre: t('Assigné'), cellule: (l) => formaterNombre(l.charge_assignee) },
      { id: 'reel', titre: t('Réel'), cellule: (l) => formaterNombre(l.charge_reelle) },
      { id: 'reste', titre: mots.reste, cellule: (l) => formaterNombre(l.reste_a_faire) },
      {
        id: 'drapeaux',
        titre: t('Drapeaux'),
        classeEntete: CLASSE_ENTETE_DRAPEAUX,
        classeCellule: CLASSE_CELLULE_DRAPEAUX,
        cellule: (l) => (l.drapeaux.length > 0 ? <Drapeaux drapeaux={l.drapeaux} /> : null),
      },
    ]),
  );
  // Chemin des parents (D-343) : lignes grises avant chaque activité, regroupées par projet et par parent ; une ligne
  // vide du calendrier en regard de chaque ligne de chemin, pour garder les lignes alignées.
  const affichees: Affichee[] = regrouperParChemin(lignes, (l) => ({
    projet: l.projet
      ? { id: l.projet.id, nom: libelles.get(l.projet.id)?.texte ?? l.projet.nom }
      : null,
    parents: (l.activite?.parents ?? []) as Parent[],
  }));
  const cleAffichee = (e: Affichee): string =>
    e.genre === 'chemin' ? e.ligne.cle : String(e.item.assignation_id);
  const lignesSvg: LigneSvg[] = affichees.map((e) =>
    e.genre === 'ligne'
      ? { genre: 'element', element: elementDe(e.item) }
      : { genre: 'vide', cle: `chemin-${e.ligne.cle}` },
  );

  return (
    <section aria-label={t('Planning de la ressource')} className="flex flex-col gap-4">
      {datees.length === 0 && (
        <Notification type="info">
          {t('Planning non calculé : aucune date planifiée pour les tâches affichées.')}
        </Notification>
      )}
      <div className="flex items-center gap-4">
        <BoutonsZoom zoom={zoom} chemin={chemin} />
        <MenuColonnes etat={disposition} />
      </div>
      <DispositionGantt
        etat={disposition}
        propsTableau={{ 'aria-label': t('Tableau du planning de la ressource') }}
        propsCalendrier={{
          ref: zoneSvg,
          'aria-label': t('Calendrier du planning de la ressource'),
        }}
        tableau={
          <Table
            compact
            legende={t('Tâches de la ressource')}
            colonnes={colonnes}
            lignes={affichees}
            cle={cleAffichee}
            cheminDe={(e) => (e.genre === 'chemin' ? e.ligne : null)}
            poigneeLargeur={poigneeColonne(disposition)}
          />
        }
        calendrier={
          <GanttSvg
            lignes={lignesSvg}
            dependances={[]}
            plage={plage}
            zoom={zoom}
            aujourdhui={aujourdhui}
            absences={absences}
          />
        }
      />
    </section>
  );
}

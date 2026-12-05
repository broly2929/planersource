import { ChevronDown, ChevronRight } from 'lucide-react';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import { Badge } from '../../components/Badge';
import { Chargement, Vide } from '../../components/Etat';
import { Notification } from '../../components/Notification';
import { monnaieCourante } from '../../couts';
import { MarqueIncomplet } from '../../gantt/CelluleCout';
import type { FiltreEquipe } from '../../plan-de-charge/logique';
import {
  cheminsPilotage,
  type LignePilotage,
  type Parent,
} from '../../../../api/src/charge/chemin';
import { entreesDepuisArrete, type LectureArrete } from '../../../../api/src/charge/arrete-entrees';
import {
  celluleColonne,
  clesDepliables,
  construireTableau,
  lignesVisibles,
  CATALOGUE,
  type Affichage,
  type EntreeCharge,
  type EntreeCouts,
  type LigneTableau,
  type Regroupement,
} from '../../../../api/src/charge/tableau';
import { libelleMenuColonne } from '../../plan-de-charge/periode';
import { usePublierTout, type CommandeTout } from './tout-deplier';

type Etat =
  | { statut: 'chargement' }
  | { statut: 'erreur' }
  | {
      statut: 'ok';
      charge: EntreeCharge;
      couts: EntreeCouts | null;
      /** Arrêté : équipes copiées dans l'arrêté. */
      equipes?: { id: number; nom: string }[];
      /** Monnaie du bilan (D-376) ; absente : monnaie de l'instance (tableau en direct). */
      monnaie?: string;
    };

const NIVEAU_COLONNE: Record<string, 'texte' | 'nombre'> = {
  'ressource.equipe': 'texte',
  'projet.code': 'texte',
  'projet.otp': 'texte',
  'projet.chef': 'texte',
  'projet.debut': 'texte',
  'projet.fin': 'texte',
  'projet.clos': 'texte',
  'activite.wbs': 'texte',
  'activite.otp': 'texte',
  'activite.debut': 'texte',
  'activite.fin': 'texte',
};
const DEF_COLONNE = new Map(CATALOGUE.map((c) => [c.id, c]));

const FOND = ['bg-surface', 'bg-surface-alt', 'bg-surface'];

/** Badge texte (pas de couleur seule, §12.7 point 14) : planning du projet non recalculé à la date d'arrêté. */
function MarqueNonRecalcule() {
  return (
    <span className="font-normal">
      <Badge statut="warning">planning non recalculé</Badge>
    </span>
  );
}

/**
 * Tableau unique de Pilotage (SPEC §12.7 points 6 et 7, D-339) : lignes construites par le module partagé
 * `charge/tableau.ts` (le même que l'export du tableau), à partir de `GET /api/charge?mesures=oui` et, en mode Coût,
 * de `GET /api/charge/couts`. Lecture seule ; filtres fournis par l'écran Pilotage.
 */
export function TableauPilotage({
  debut,
  fin,
  equipe,
  affichage,
  regroupement,
  colonnes,
  equipes,
  finances,
  onTout,
  arrete,
}: {
  debut: string;
  /** Fin de la période (§12.7 point 32) : absent pour 12 mois ; jamais transmis pour un arrêté (point 35). */
  fin?: string | undefined;
  equipe: FiltreEquipe;
  affichage: Affichage;
  regroupement: Regroupement;
  colonnes: string[];
  equipes: { id: number; nom: string }[];
  finances: boolean;
  onTout: (c: CommandeTout) => void;
  /** Arrêté lu à la place du tableau en direct (SPEC §12.7 point 13). */
  arrete?: number;
}) {
  const [etat, setEtat] = useState<Etat>({ statut: 'chargement' });
  const [deplies, setDeplies] = useState<Set<string>>(new Set());
  const cout = affichage === 'cout';

  useEffect(() => {
    let courant = true;
    setEtat({ statut: 'chargement' });
    const filtre = equipe === 'toutes' ? '' : `&equipe=${equipe}`;
    const periode = fin ? `&fin=${fin}` : '';
    if (arrete !== undefined) {
      api<LectureArrete>(`/api/arretes/${arrete}?debut=${debut}${filtre}`)
        .then((l) => {
          if (!courant) return;
          const { charge, couts } = entreesDepuisArrete(l);
          const equipesCopiees = l.ressources.flatMap((r) =>
            r.equipe_id === null || r.equipe_nom === null
              ? []
              : [{ id: r.equipe_id, nom: r.equipe_nom }],
          );
          setEtat({
            statut: 'ok',
            charge,
            couts,
            equipes: equipesCopiees,
            monnaie: l.monnaie ?? 'EUR',
          });
        })
        .catch(() => courant && setEtat({ statut: 'erreur' }));
      return () => {
        courant = false;
      };
    }
    const lectures: [Promise<EntreeCharge>, Promise<EntreeCouts | null>] = [
      api<EntreeCharge>(`/api/charge?debut=${debut}${periode}${filtre}&mesures=oui`),
      cout
        ? api<EntreeCouts>(`/api/charge/couts?debut=${debut}${periode}${filtre}`)
        : Promise.resolve(null),
    ];
    Promise.all(lectures)
      .then(([charge, couts]) => courant && setEtat({ statut: 'ok', charge, couts }))
      .catch(() => courant && setEtat({ statut: 'erreur' }));
    return () => {
      courant = false;
    };
  }, [debut, fin, equipe, cout, arrete]);

  // Changement de bascule ou de regroupement : replis remis à zéro.
  useEffect(() => setDeplies(new Set()), [affichage, regroupement]);

  const tableau = useMemo(
    () =>
      etat.statut === 'ok'
        ? construireTableau({
            affichage,
            regroupement,
            charge: etat.charge,
            couts: cout ? etat.couts : null,
            equipes: etat.equipes ?? equipes,
            finances,
            disponiblesFiges: arrete !== undefined,
            monnaie: etat.monnaie ?? monnaieCourante(),
          })
        : null,
    [etat, affichage, regroupement, equipes, finances, arrete],
  );

  const depliables = tableau ? clesDepliables(tableau) : [];
  const toutOuvert = depliables.length > 0 && depliables.every((c) => deplies.has(c));
  usePublierTout(onTout, depliables.length > 0, toutOuvert, () =>
    setDeplies(toutOuvert ? new Set() : new Set(depliables)),
  );

  if (etat.statut === 'chargement') return <Chargement />;
  if (etat.statut === 'erreur' || !tableau) {
    return (
      <Notification type="erreur">
        {arrete !== undefined
          ? 'Impossible de charger le bilan.'
          : cout
            ? 'Impossible de charger les coûts.'
            : 'Impossible de charger le plan de charge.'}
      </Notification>
    );
  }
  const racines = tableau.lignes.filter((l) => l.parent === null);
  if (racines.length === 0) {
    return (
      <Vide>
        {regroupement === 'ressource'
          ? 'Aucune ressource.'
          : cout
            ? 'Aucun coût sur la période.'
            : 'Aucune charge sur la période.'}
      </Vide>
    );
  }

  const basculer = (cle: string) =>
    setDeplies((avant) => {
      const apres = new Set(avant);
      if (!apres.delete(cle)) apres.add(cle);
      return apres;
    });
  const parCle = new Map(tableau.lignes.map((l) => [l.cle, l]));
  const parents = new Map<number, Parent[]>(
    etat.statut === 'ok'
      ? etat.charge.activites.flatMap((a) =>
          a.parents ? [[a.element_id, a.parents] as const] : [],
        )
      : [],
  );
  // Chemin des parents (D-343) : lignes grises avant la première activité qui en dépend ; aucune sur un arrêté.
  const visibles = cheminsPilotage(lignesVisibles(tableau, deplies), (id) => parents.get(id));
  const libelleEntete = (id: string): string => {
    const d = DEF_COLONNE.get(id);
    return d ? libelleMenuColonne(d, tableau.mois.length) : id;
  };
  const titreLibelle = regroupement === 'ressource' ? 'Ressource' : 'Projet';

  const nomBouton = (l: LigneTableau): string => {
    const parent = l.parent === null ? null : parCle.get(l.parent);
    return parent && l.niveau !== 'ressource' ? `${l.libelle} de ${parent.libelle}` : l.libelle;
  };

  const ligneTableau = (l: LigneTableau) => {
    const disponible = l.niveau === 'disponible';
    const total = l.niveau === 'total';
    const ouverte = deplies.has(l.cle);
    const profondeur = Math.min(l.profondeur, 2);
    const fond = total
      ? 'bg-surface-entete font-semibold'
      : disponible
        ? 'bg-surface-alt'
        : FOND[profondeur];
    const marge = disponible
      ? 'pr-3 pl-10 font-normal'
      : ['px-3 font-semibold', 'pr-3 pl-11 font-normal', 'pr-3 pl-18 font-normal'][profondeur];
    return (
      <tr
        key={l.cle}
        className={`group ${fond} ${profondeur > 0 || disponible ? 'text-texte-second' : ''} [&>*]:border-b [&>*]:border-bordure`}
      >
        <th
          scope="row"
          title={l.titre ?? undefined}
          className={`sticky left-0 z-10 border-r border-bordure py-1 whitespace-nowrap ${total ? 'bg-surface-entete px-3' : `${disponible ? 'bg-surface-alt' : FOND[profondeur]} ${marge}`}`}
        >
          {l.enfants.length > 0 ? (
            <span className="flex items-center gap-1">
              <button
                type="button"
                aria-expanded={ouverte}
                onClick={() => basculer(l.cle)}
                className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui text-texte-second hover:bg-surface-forte"
              >
                {ouverte ? (
                  <ChevronDown aria-hidden className="size-4" />
                ) : (
                  <ChevronRight aria-hidden className="size-4" />
                )}
                <span className="sr-only">
                  {ouverte ? 'Replier' : 'Déplier'} {nomBouton(l)}
                </span>
              </button>
              <span className="flex flex-col">
                <span>{l.libelle}</span>
                {l.secondaire !== null && (
                  <span className="text-petit font-normal text-texte-aide">{l.secondaire}</span>
                )}
                {l.nonRecalcule && <MarqueNonRecalcule />}
              </span>
            </span>
          ) : l.secondaire !== null || l.nonRecalcule ? (
            <span className="flex flex-col">
              <span>{l.libelle}</span>
              {l.secondaire !== null && (
                <span className="text-petit font-normal text-texte-aide">{l.secondaire}</span>
              )}
              {l.nonRecalcule && <MarqueNonRecalcule />}
            </span>
          ) : (
            l.libelle
          )}
        </th>
        {colonnes.map((id) => {
          const c = celluleColonne(tableau, l, id);
          return (
            <td
              key={id}
              className={`px-2 py-1 whitespace-nowrap ${NIVEAU_COLONNE[id] === 'texte' ? 'text-left' : 'text-right tabular-nums'} ${c.alerte ? 'font-semibold text-flag' : ''}`}
            >
              {c.texte}
              {c.alerte && <span className="sr-only">, négatif</span>}
              {c.incomplet && <MarqueIncomplet />}
            </td>
          );
        })}
        {l.mois.map((m, i) => (
          <td
            key={tableau.mois[i]}
            title={m.titre ?? undefined}
            className={`px-2 py-1 text-right whitespace-nowrap tabular-nums ${m.alerte ? 'font-semibold text-flag' : ''}`}
          >
            {m.texte}
            {m.alerte && <span className="sr-only">, surcharge</span>}
            {m.incomplet && <MarqueIncomplet />}
          </td>
        ))}
      </tr>
    );
  };

  const ligneChemin = (c: Extract<LignePilotage, { chemin: unknown }>) => {
    // Même retrait que l'activité qui suit pour le premier niveau, un cran de plus par niveau (D-343).
    const base = c.profondeur >= 2 ? 4.5 : 2.75;
    return (
      <tr
        key={c.chemin.cle}
        data-chemin={c.chemin.type}
        data-retrait={c.chemin.retrait}
        className="text-texte-second [&>*]:border-b [&>*]:border-bordure"
      >
        <th
          scope="row"
          style={{ paddingLeft: `${base + (c.chemin.retrait - 1)}rem` }}
          className="sticky left-0 z-10 border-r border-bordure bg-(--fond-sans-ressource) py-1 pr-3 font-normal whitespace-nowrap"
        >
          {c.chemin.libelle}
        </th>
        {[...colonnes, ...tableau.mois].map((id) => (
          <td key={id} className="bg-(--fond-sans-ressource) px-2 py-1" />
        ))}
      </tr>
    );
  };

  return (
    <div
      role="region"
      aria-label={arrete === undefined ? 'Plan de charge' : 'Bilan'}
      tabIndex={0}
      className="max-w-full overflow-x-auto rounded-ui border border-bordure bg-surface shadow-ui focus-visible:outline-offset-[-2px]"
    >
      <table className="w-full border-separate border-spacing-0 text-left">
        <caption className="sr-only">{arrete === undefined ? 'Plan de charge' : 'Bilan'}</caption>
        <thead className="bg-surface-entete text-texte-second">
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 min-w-48 border-r border-b border-bordure bg-surface-entete px-3 py-2 font-semibold whitespace-nowrap"
            >
              {titreLibelle}
            </th>
            {colonnes.map((id) => (
              <th
                key={id}
                scope="col"
                className={`border-b border-bordure px-2 py-2 font-semibold whitespace-nowrap ${NIVEAU_COLONNE[id] === 'texte' ? 'text-left' : 'text-right'}`}
              >
                {libelleEntete(id)}
              </th>
            ))}
            {tableau.mois.map((m) => (
              <th
                key={m}
                scope="col"
                className="min-w-16 border-b border-bordure px-2 py-2 text-right font-semibold whitespace-nowrap"
              >
                {`${m.slice(5, 7)}/${m.slice(0, 4)}`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr:last-child>*]:border-b-0">
          {visibles.map((l) =>
            'chemin' in l ? ligneChemin(l) : <Fragment key={l.cle}>{ligneTableau(l)}</Fragment>,
          )}
          {tableau.total && ligneTableau(tableau.total)}
        </tbody>
      </table>
    </div>
  );
}

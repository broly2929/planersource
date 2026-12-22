import { formaterMois } from '../../dates';
import { textesEcran, t } from '../../langue';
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
  catalogueAvec,
  type Affichage,
  type CelluleMois,
  type EntreeCharge,
  type EntreeCouts,
  type LigneTableau,
  type Regroupement,
} from '../../../../api/src/charge/tableau';
import { libelleMenuColonne } from '../../plan-de-charge/periode';
import { usePublierTout, type CommandeTout } from './tout-deplier';
import { useLibelles } from '../../libelles';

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

/** Fond par profondeur : « Par équipe » (D-415) descend à 3 (équipe, ressource, projet, activité). */
const FOND = ['bg-surface', 'bg-surface-alt', 'bg-surface', 'bg-surface-alt'];

/** Badge texte (pas de couleur seule, §12.7 point 14) : planning du projet non recalculé à la date d'arrêté. */
function MarqueNonRecalcule() {
  return (
    <span className="font-normal">
      <Badge statut="warning">{t('planning non recalculé')}</Badge>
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
  const libelles = useLibelles();
  const realiseReste = affichage === 'realise-reste';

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
      api<EntreeCharge>(
        `/api/charge?debut=${debut}${periode}${filtre}&mesures=oui${realiseReste ? '&realise_reste=oui' : ''}`,
      ),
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
  }, [debut, fin, equipe, cout, realiseReste, arrete]);

  // Changement de bascule ou de regroupement : replis remis à zéro.
  useEffect(() => setDeplies(new Set()), [affichage, regroupement]);

  const defColonnes = useMemo(
    () => new Map(catalogueAvec(libelles, textesEcran()).map((c) => [c.id, c])),
    [libelles],
  );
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
            textes: textesEcran(),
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
          ? t('Impossible de charger le bilan.')
          : cout
            ? t('Impossible de charger les coûts.')
            : t('Impossible de charger le plan de charge.')}
      </Notification>
    );
  }
  const racines = tableau.lignes.filter((l) => l.parent === null);
  if (racines.length === 0) {
    return (
      <Vide>
        {regroupement !== 'projet'
          ? t('Aucune ressource.')
          : cout
            ? t('Aucun coût sur la période.')
            : t('Aucune charge sur la période.')}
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
    const d = defColonnes.get(id);
    return d ? libelleMenuColonne(d, tableau.mois.length) : id;
  };
  const titreLibelle =
    regroupement === 'ressource'
      ? t('Ressource')
      : regroupement === 'equipe'
        ? t('Équipe')
        : t('Projet');

  const nomBouton = (l: LigneTableau): string => {
    const parent = l.parent === null ? null : parCle.get(l.parent);
    return parent && l.niveau !== 'ressource'
      ? t('{0} de {1}', l.libelle, parent.libelle)
      : l.libelle;
  };

  /** Case d'un mois : en « Réalisé / Reste », deux cases (Réalisé, Reste) par mois (§12.7 point 41 b). */
  const caseMois = (m: CelluleMois | undefined, cle: string, bord = '') => (
    <td
      key={cle}
      title={m?.titre ?? undefined}
      className={`px-2 py-1 text-right whitespace-nowrap tabular-nums ${bord} ${m?.alerte ? 'font-semibold text-flag' : ''}`}
    >
      {m?.texte}
      {m?.alerte && <span className="sr-only">{t(', surcharge')}</span>}
      {m?.incomplet && <MarqueIncomplet />}
    </td>
  );

  const ligneTableau = (l: LigneTableau) => {
    const disponible = l.niveau === 'disponible';
    const total = l.niveau === 'total';
    const ouverte = deplies.has(l.cle);
    const profondeur = Math.min(l.profondeur, 3);
    const fond = total
      ? 'bg-surface-entete font-semibold'
      : disponible
        ? 'bg-surface-alt'
        : FOND[profondeur];
    // « Disponible » d'une ressource sous une équipe : retrait d'un niveau de plus (D-415).
    const marge = disponible
      ? ['pr-3 pl-10 font-normal', 'pr-3 pl-18 font-normal'][Math.min(profondeur, 1)]
      : [
          'px-3 font-semibold',
          'pr-3 pl-11 font-normal',
          'pr-3 pl-18 font-normal',
          'pr-3 pl-25 font-normal',
        ][profondeur];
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
                  {ouverte ? t('Replier') : t('Déplier')} {nomBouton(l)}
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
              {c.alerte && <span className="sr-only">{t(', négatif')}</span>}
              {c.incomplet && <MarqueIncomplet />}
            </td>
          );
        })}
        {l.mois.flatMap((m, i) =>
          realiseReste
            ? [
                caseMois(m, `${tableau.mois[i]}-r`, 'border-l border-bordure'),
                caseMois(l.moisReste?.[i], `${tableau.mois[i]}-e`),
              ]
            : [caseMois(m, tableau.mois[i]!)],
        )}
      </tr>
    );
  };

  const ligneChemin = (c: Extract<LignePilotage, { chemin: unknown }>) => {
    // Même retrait que l'activité qui suit pour le premier niveau, un cran de plus par niveau (D-343).
    const base = c.profondeur >= 3 ? 6.25 : c.profondeur >= 2 ? 4.5 : 2.75;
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
        {[
          ...colonnes,
          ...tableau.mois.flatMap((m) => (realiseReste ? [`${m}-r`, `${m}-e`] : [m])),
        ].map((id) => (
          <td key={id} className="bg-(--fond-sans-ressource) px-2 py-1" />
        ))}
      </tr>
    );
  };

  return (
    <div
      role="region"
      aria-label={arrete === undefined ? t('Plan de charge') : t('Bilan')}
      tabIndex={0}
      className="max-w-full overflow-x-auto rounded-ui border border-bordure bg-surface shadow-ui focus-visible:outline-offset-[-2px]"
    >
      <table className="w-full border-separate border-spacing-0 text-left">
        <caption className="sr-only">
          {arrete === undefined ? t('Plan de charge') : t('Bilan')}
        </caption>
        <thead className="bg-surface-entete text-texte-second">
          <tr>
            <th
              scope="col"
              rowSpan={realiseReste ? 2 : 1}
              className="sticky left-0 z-10 min-w-48 border-r border-b border-bordure bg-surface-entete px-3 py-2 font-semibold whitespace-nowrap"
            >
              {titreLibelle}
            </th>
            {colonnes.map((id) => (
              <th
                key={id}
                scope="col"
                rowSpan={realiseReste ? 2 : 1}
                className={`border-b border-bordure px-2 py-2 font-semibold whitespace-nowrap ${NIVEAU_COLONNE[id] === 'texte' ? 'text-left' : 'text-right'}`}
              >
                {libelleEntete(id)}
              </th>
            ))}
            {tableau.mois.map((m) => (
              <th
                key={m}
                scope={realiseReste ? 'colgroup' : 'col'}
                colSpan={realiseReste ? 2 : 1}
                className={`${realiseReste ? 'border-l' : 'min-w-16'} border-b border-bordure px-2 py-2 ${realiseReste ? 'text-center' : 'text-right'} font-semibold whitespace-nowrap`}
              >
                {formaterMois(m)}
              </th>
            ))}
          </tr>
          {realiseReste && (
            <tr>
              {tableau.mois.flatMap((m) => [
                <th
                  key={`${m}-r`}
                  scope="col"
                  className="min-w-12 border-b border-l border-bordure px-2 py-1 text-right font-semibold whitespace-nowrap"
                >
                  {libelles.realise}
                </th>,
                <th
                  key={`${m}-e`}
                  scope="col"
                  className="min-w-12 border-b border-bordure px-2 py-1 text-right font-semibold whitespace-nowrap"
                >
                  {libelles.reste}
                </th>,
              ])}
            </tr>
          )}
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

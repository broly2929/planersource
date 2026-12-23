import {
  texteMembre,
  titreValeur,
  type ColonneSurMesure,
  type Definition,
  type Dimension,
  type Graphique,
  type TableauSurMesure,
} from '../../../../api/src/charge/sur-mesure';
import { formaterJours } from '../../../../api/src/charge/tableau';
import { Vide } from '../../components/Etat';
import { Notification } from '../../components/Notification';
import { GraphiqueEmpile } from './GraphiqueEmpile';
import { langueCourante, milliers, t, textesEcran } from '../../langue';
import { seriesGraphique } from '../../plan-de-charge/graphique';
import { libellesRepetes } from '../../plan-de-charge/sur-mesure';

const ENTETE =
  'border-b border-bordure bg-surface-entete px-3 py-2 font-semibold whitespace-nowrap';
const NOMBRE = 'px-3 py-1 text-right whitespace-nowrap tabular-nums';
/** Première colonne figée au défilement horizontal. */
const FIGEE = 'sticky left-0 border-r border-bordure';

/** Tableau de l'onglet « Sur mesure » (SPEC §12.8 points 4 et 10) : titres, première colonne et « Total » figés. */
export function TableauSurMesureVue({
  tableau,
  definition,
  graphique,
  titre,
  titreColonne,
}: {
  tableau: TableauSurMesure & { nb_lignes: number };
  definition: Definition;
  /** Graphique choisi, dessiné au-dessus du tableau (point 15). */
  graphique: Graphique | undefined;
  titre: (d: Dimension) => string;
  titreColonne: (c: ColonneSurMesure) => string;
}) {
  const textes = textesEcran();
  const jours = (n: number) => formaterJours(n, langueCourante());
  const { dimensions, colonnes, lignes, totaux, total } = tableau;
  if (lignes.length === 0) return <Vide>{t('Aucune charge pour ces choix.')}</Vide>;
  const repetes = libellesRepetes(lignes.map((l) => l.libelles));
  const decoupe = definition.colonnes !== 'aucun';
  const texteDe = (s: string | null, j: number) => texteMembre(dimensions[j]!, s, textes) ?? '—';
  const series =
    graphique &&
    seriesGraphique(
      lignes.map((l) => ({ libelle: l.libelles.map(texteDe).join(' · '), valeurs: l.valeurs })),
      tableau.nb_lignes,
    );
  return (
    <>
      {tableau.nb_lignes > lignes.length && (
        <Notification type="info">
          {t(
            "Les {0} premières lignes sur {1} sont affichées ; l'export les contient toutes.",
            milliers(lignes.length),
            milliers(tableau.nb_lignes),
          )}
        </Notification>
      )}
      {graphique && !series && (
        <Notification type="info">
          {t('Trop de lignes pour un graphique : retirez une dimension ou filtrez.')}
        </Notification>
      )}
      {graphique && series && (
        <GraphiqueEmpile
          type={graphique}
          titre={titreValeur(definition.valeur, textes)}
          periodes={colonnes.map(titreColonne)}
          series={series}
          totaux={totaux}
          personnes={definition.valeur === 'personnes'}
        />
      )}
      <div
        role="region"
        aria-label={t('Tableau sur mesure')}
        tabIndex={0}
        className="max-h-[max(20rem,calc(100dvh-22rem))] max-w-full overflow-auto rounded-ui border border-bordure bg-surface shadow-ui focus-visible:outline-offset-[-2px]"
      >
        <table className="w-full border-separate border-spacing-0 text-left">
          <caption className="sr-only">{t('Tableau sur mesure')}</caption>
          <thead className="sticky top-0 z-20 text-texte-second">
            <tr>
              {dimensions.map((d, i) => (
                <th key={d} scope="col" className={`${ENTETE} ${i === 0 ? FIGEE : ''}`}>
                  {titre(d)}
                </th>
              ))}
              {colonnes.map((c) => (
                <th
                  key={c.cle}
                  scope="col"
                  title={titreColonne(c)}
                  className={`${ENTETE} max-w-56 truncate text-right`}
                >
                  {titreColonne(c)}
                </th>
              ))}
              <th scope="col" className={`${ENTETE} text-right`}>
                {decoupe ? t('Total') : titreValeur(definition.valeur, textes)}
              </th>
            </tr>
          </thead>
          <tbody>
            {lignes.map((l, i) => (
              <tr
                key={i}
                className="[&>*]:border-b [&>*]:border-bordure [&>*]:bg-surface hover:[&>*]:bg-survol"
              >
                {l.libelles.map((s, j) => {
                  const texte = texteDe(s, j);
                  return (
                    <th
                      key={dimensions[j]}
                      scope="row"
                      title={texte}
                      className={`max-w-72 truncate px-3 py-1 font-normal whitespace-nowrap text-texte ${j === 0 ? `${FIGEE} z-10` : ''}`}
                    >
                      {repetes[i]![j] ? (
                        <span data-repete className="sr-only">
                          {texte}
                        </span>
                      ) : (
                        texte
                      )}
                    </th>
                  );
                })}
                {decoupe &&
                  l.valeurs.map((v, k) => (
                    <td key={colonnes[k]!.cle} className={NOMBRE}>
                      {jours(v)}
                    </td>
                  ))}
                <td className={`${NOMBRE} ${decoupe ? 'font-semibold' : ''}`}>{jours(l.total)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0 z-20 font-semibold text-texte [&_*]:bg-surface-entete">
            <tr className="[&>*]:border-t [&>*]:border-bordure">
              <th scope="row" className={`${FIGEE} z-10 px-3 py-1`}>
                {t('Total')}
              </th>
              {dimensions.length > 1 && <td aria-hidden colSpan={dimensions.length - 1} />}
              {decoupe &&
                totaux.map((v, k) => (
                  <td key={colonnes[k]!.cle} className={NOMBRE}>
                    {jours(v)}
                  </td>
                ))}
              <td className={NOMBRE}>{jours(total)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </>
  );
}

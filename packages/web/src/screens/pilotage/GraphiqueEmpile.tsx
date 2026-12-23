import { useId, useMemo, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { formaterJours } from '../../../../api/src/charge/tableau';
import type { Graphique } from '../../../../api/src/charge/sur-mesure';
import { useLargeur } from '../../gantt/useLargeur';
import { langueCourante, t } from '../../langue';
import {
  echelle,
  empiler,
  personnesEmpilees,
  traceAire,
  traceSegment,
  unTitreSur,
  type Serie,
} from '../../plan-de-charge/graphique';

const HAUTEUR = 280;
const HAUT = 12;
const BAS = 24;
const DROITE = 12;
/** Largeur d'un chiffre de l'axe. */
const CHIFFRE = 7;
/** Écart entre deux segments d'une colonne, dans la couleur du fond. */
const ECART = 2;

const couleur = (s: Serie) => `var(--color-serie-${s.couleur === 0 ? 'autres' : s.couleur})`;

/**
 * Aires ou histogramme empilés (SPEC §12.8 point 15, D-511) : SVG de l'application, sans bibliothèque. Le tableau reste
 * dessous : le graphique n'est jamais le seul moyen de lire une valeur.
 */
export function GraphiqueEmpile({
  type,
  titre,
  periodes,
  series,
  totaux,
  personnes,
}: {
  type: Graphique;
  /** Nom de la valeur : « Charge restante », « Nombre de personnes »… */
  titre: string;
  periodes: string[];
  series: Serie[];
  totaux: number[];
  personnes: boolean;
}) {
  const [largeur, zone] = useLargeur();
  const idTitre = useId();
  const [active, setActive] = useState<number | null>(null);
  const n = periodes.length;
  const { bandes, graduations } = useMemo(() => {
    const b = empiler(series);
    return { bandes: b, graduations: echelle(Math.max(0, ...(b.at(-1)?.haut ?? [])), personnes) };
  }, [series, personnes]);
  const nombre = (v: number) => formaterJours(v, langueCourante());
  const nom = (s: Serie) => s.libelle ?? t('Autres ({0})', s.autres);

  const max = graduations.at(-1)!;
  const gauche = Math.max(...graduations.map((g) => nombre(g).length)) * CHIFFRE + 12;
  const utile = Math.max(0, largeur - gauche - DROITE);
  const y = (v: number) => HAUT + (1 - v / max) * (HAUTEUR - HAUT - BAS);
  // Une aire demande au moins deux périodes : une seule se dessine en colonne.
  const aires = type === 'aires' && n > 1;
  const pas = aires ? utile / (n - 1) : utile / n;
  const x = (i: number) => gauche + (aires ? i * pas : (i + 0.5) * pas);
  const epaisseur = Math.max(2, Math.min(40, pas * 0.7));
  const uneSur = unTitreSur(periodes, pas, aires);

  const viser = (e: PointerEvent<SVGSVGElement>) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left - gauche;
    const i = aires ? Math.round(px / pas) : Math.floor(px / pas);
    setActive(Math.max(0, Math.min(n - 1, i)));
  };
  const auClavier = (e: KeyboardEvent<SVGSVGElement>) => {
    const sens = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (e.key === 'Escape') setActive(null);
    if (sens === 0) return;
    e.preventDefault();
    setActive((a) =>
      a === null ? (sens === 1 ? 0 : n - 1) : Math.max(0, Math.min(n - 1, a + sens)),
    );
  };
  const lu = active !== null && active < n ? active : null;

  return (
    <figure
      aria-labelledby={idTitre}
      className="flex min-w-0 flex-col gap-2 rounded-ui border border-bordure bg-surface p-3 shadow-ui"
    >
      <figcaption id={idTitre} className="font-semibold text-texte-fort">
        {type === 'aires' ? t('{0}, aires empilées', titre) : t('{0}, histogramme empilé', titre)}
      </figcaption>
      <div ref={zone} className="relative min-w-0">
        {largeur > 0 && (
          <svg
            role="application"
            aria-label={t('Graphique : flèches gauche et droite pour lire chaque période.')}
            tabIndex={0}
            width={largeur}
            height={HAUTEUR}
            className="block max-w-full"
            onPointerMove={viser}
            onPointerDown={viser}
            // Au doigt, la bulle reste après l'appui ; un appui ailleurs la ferme (perte du focus).
            onPointerLeave={(e) => e.pointerType !== 'touch' && setActive(null)}
            onKeyDown={auClavier}
            onBlur={() => setActive(null)}
          >
            {graduations.map((g) => (
              <g key={g}>
                <line
                  x1={gauche}
                  x2={largeur - DROITE}
                  y1={y(g)}
                  y2={y(g)}
                  className="stroke-bordure"
                />
                <text
                  x={gauche - 8}
                  y={y(g)}
                  dy="0.35em"
                  textAnchor="end"
                  className="fill-texte-aide text-petit tabular-nums"
                >
                  {nombre(g)}
                </text>
              </g>
            ))}
            {!aires && lu !== null && (
              <rect
                x={x(lu) - pas / 2}
                y={HAUT}
                width={pas}
                height={HAUTEUR - HAUT - BAS}
                className="fill-surface-entete"
              />
            )}
            {aires
              ? bandes.map((b, s) =>
                  series[s]!.valeurs.every((v) => v === 0) ? null : (
                    <polygon
                      key={s}
                      data-serie
                      points={traceAire(b, x, y)}
                      style={{ fill: couleur(series[s]!) }}
                      className="stroke-surface"
                      strokeWidth={1}
                      strokeLinejoin="round"
                    />
                  ),
                )
              : bandes.flatMap((b, s) =>
                  b.haut.map((haut, i) => {
                    if (haut <= b.bas[i]!) return null;
                    const h = y(b.bas[i]!) - y(haut);
                    const sommet = bandes.slice(s + 1).every((d) => d.haut[i] === haut);
                    // L'écart est pris sur le haut du segment, sauf au sommet et pour un segment trop mince.
                    const retrait = sommet || h <= ECART ? 0 : ECART;
                    return (
                      <path
                        key={`${s}-${i}`}
                        data-serie
                        d={traceSegment(
                          x(i) - epaisseur / 2,
                          y(haut) + retrait,
                          epaisseur,
                          h - retrait,
                          sommet,
                        )}
                        style={{ fill: couleur(series[s]!) }}
                      />
                    );
                  }),
                )}
            <line
              x1={gauche}
              x2={largeur - DROITE}
              y1={y(0)}
              y2={y(0)}
              className="stroke-bordure-forte"
            />
            {aires && lu !== null && (
              <line
                x1={x(lu)}
                x2={x(lu)}
                y1={HAUT}
                y2={HAUTEUR - BAS}
                className="stroke-texte-fort"
              />
            )}
            {periodes.map((p, i) =>
              i % uneSur === 0 ? (
                <text
                  key={p}
                  x={x(i)}
                  y={HAUTEUR - 6}
                  textAnchor={aires && i === 0 ? 'start' : aires && i === n - 1 ? 'end' : 'middle'}
                  className="fill-texte-aide text-petit tabular-nums"
                >
                  {p}
                </text>
              ) : null,
            )}
          </svg>
        )}
        <div
          role="status"
          className={
            lu === null
              ? 'sr-only'
              : 'pointer-events-none absolute top-2 z-10 max-w-80 rounded-ui border border-bordure bg-surface px-3 py-2 text-petit text-texte-second shadow-ui'
          }
          style={
            lu === null
              ? undefined
              : x(lu) > largeur / 2
                ? { right: largeur - x(lu) + 12 }
                : { left: x(lu) + 12 }
          }
        >
          {lu !== null && (
            <>
              <p className="font-semibold text-texte">{periodes[lu]}</p>
              {[...series].reverse().map((s, i) => (
                <p key={i} className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className="h-0.5 w-3 shrink-0"
                    style={{ background: couleur(s) }}
                  />
                  <span className="font-semibold text-texte tabular-nums">
                    {nombre(s.valeurs[lu]!)}
                  </span>{' '}
                  <span className="truncate">{nom(s)}</span>
                </p>
              ))}
              <p className="mt-1 border-t border-bordure pt-1">
                <span className="font-semibold text-texte tabular-nums">{nombre(totaux[lu]!)}</span>{' '}
                {t('Total')}
              </p>
            </>
          )}
        </div>
      </div>
      {series.length > 1 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-texte-second">
          {series.map((s, i) => (
            <li key={i} className="flex max-w-72 items-center gap-2">
              <span
                aria-hidden
                className="size-3 shrink-0 rounded-ui"
                style={{ background: couleur(s) }}
              />
              <span className="truncate" title={nom(s)}>
                {nom(s)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {personnes && personnesEmpilees(series, totaux) && (
        <p className="text-petit text-texte-aide">
          {t(
            'Une personne présente dans plusieurs séries est empilée dans chacune ; le « Total » du tableau la compte une fois.',
          )}
        </p>
      )}
    </figure>
  );
}

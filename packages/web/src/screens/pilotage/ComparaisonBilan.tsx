import { ChevronDown, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { api } from '../../api';
import {
  construireComparaison,
  type Comparee,
  type LectureComparaison,
} from '../../../../api/src/charge/comparaison';
import { formaterJours, formaterMontant, type Affichage } from '../../../../api/src/charge/tableau';
import { Button } from '../../components/Button';
import { Case } from '../../components/Case';
import { Chargement, Vide } from '../../components/Etat';
import { LienTelechargement } from '../../components/LienTelechargement';
import { Notification } from '../../components/Notification';
import { formaterJour } from '../../dates';
import { MarqueIncomplet } from '../../gantt/CelluleCout';
import { langueCourante, t, textesEcran } from '../../langue';
import { useLibelles } from '../../libelles';
import { BasculeAffichage } from './BasculeAffichage';

const FOND = { projet: 'bg-surface', activite: 'bg-surface-alt', ressource: 'bg-surface' };
const RETRAIT = {
  projet: 'px-3 font-semibold',
  activite: 'pr-3 pl-11 font-normal',
  ressource: 'pr-3 pl-18 font-normal',
};
const NOMBRE = 'px-2 py-1 text-right whitespace-nowrap tabular-nums';

/** Bilan comparé à la situation en direct (SPEC §12.7 point 56, D-522) : barre, tableau et export. Lecture seule. */
export function ComparaisonBilan({
  arrete,
  affichage,
  onAffichage,
}: {
  arrete: number;
  affichage: Affichage;
  onAffichage: (a: Affichage) => void;
}) {
  const [lecture, setLecture] = useState<LectureComparaison | null | 'erreur'>(null);
  const [modifiees, setModifiees] = useState(false);
  const [deplies, setDeplies] = useState<Set<string>>(new Set());
  const libelles = useLibelles();
  useEffect(() => {
    let courant = true;
    api<LectureComparaison>(`/api/arretes/${arrete}/comparaison`)
      .then((l) => courant && setLecture(l))
      .catch(() => courant && setLecture('erreur'));
    return () => {
      courant = false;
    };
  }, [arrete]);

  const lue = lecture === 'erreur' ? null : lecture;
  const memeMonnaie = lue !== null && lue.monnaie === lue.monnaie_directe;
  const cout = affichage === 'cout' && memeMonnaie;
  const tableau = useMemo(
    () => (lue ? construireComparaison(lue, { cout, modifiees }, textesEcran()) : null),
    [lue, cout, modifiees],
  );
  if (lecture === 'erreur') {
    return (
      <Notification type="erreur">{t('Impossible de comparer ce bilan au direct.')}</Notification>
    );
  }
  if (!lue || !tableau) return <Chargement />;

  const langue = langueCourante();
  const valeur = (n: number): string =>
    cout ? formaterMontant(n, lue.monnaie, langue) : formaterJours(n, langue);
  const signe = (n: number): string => (n > 0 ? `+${valeur(n)}` : valeur(n));
  const parents = tableau.lignes.filter((l) => l.niveau !== 'ressource').map((l) => l.cle);
  const toutOuvert = parents.length > 0 && parents.every((c) => deplies.has(c));
  const parCle = new Map(tableau.lignes.map((l) => [l.cle, l]));
  const visible = (parent: string | null): boolean =>
    parent === null || (deplies.has(parent) && visible(parCle.get(parent)!.parent));
  const basculer = (cle: string) =>
    setDeplies((avant) => {
      const apres = new Set(avant);
      if (!apres.delete(cle)) apres.add(cle);
      return apres;
    });

  /** Bilan, direct, écart d'une mesure ; `hausse` : terminaison, signalée quand elle augmente. */
  const cellules = (m: Comparee, cle: string, hausse: boolean, manquant: boolean) => {
    const alerte = hausse && m.ecart > 0;
    return [
      <td key={`${cle}-b`} className={`${NOMBRE} border-l border-bordure`}>
        {valeur(m.bilan)}
      </td>,
      <td key={`${cle}-d`} className={NOMBRE}>
        {valeur(m.direct)}
      </td>,
      <td
        key={`${cle}-e`}
        className={`${NOMBRE} font-semibold ${alerte ? 'text-flag' : m.ecart === 0 ? 'text-texte-aide' : 'text-texte-fort'}`}
      >
        {signe(m.ecart)}
        {alerte && <span className="sr-only">{t(', en hausse')}</span>}
        {cout && hausse && manquant && <MarqueIncomplet />}
      </td>,
    ];
  };
  const mesures = [libelles.realise, libelles.reste, libelles.terminaison];

  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <BasculeAffichage
          options={[
            { value: 'charge', label: t('Charge') },
            ...(memeMonnaie ? [{ value: 'cout' as const, label: t('Coût') }] : []),
          ]}
          valeur={cout ? 'cout' : 'charge'}
          onChoisir={onAffichage}
        />
        <Case
          className="h-8"
          label={t('Lignes modifiées seulement')}
          checked={modifiees}
          onChange={(e) => setModifiees(e.target.checked)}
        />
        {parents.length > 0 && (
          <Button
            variante="secondaire"
            aria-expanded={toutOuvert}
            onClick={() => setDeplies(toutOuvert ? new Set() : new Set(parents))}
          >
            {toutOuvert ? t('Tout replier') : t('Tout déplier')}
          </Button>
        )}
        <LienTelechargement href={`/api/arretes/${arrete}/comparaison/export`}>
          {t('Exporter CSV')}
        </LienTelechargement>
      </div>
      <p className="text-texte-second">
        {t(
          'Bilan au {0}, direct au {1}, sur toute la durée des projets du bilan.',
          formaterJour(lue.arrete.date_arrete),
          formaterJour(lue.date_lecture),
        )}
      </p>
      {!memeMonnaie && (
        <Notification type="info">
          {t(
            "Le bilan et l'application n'ont pas la même monnaie : seuls les jours sont comparés.",
          )}
        </Notification>
      )}
      {tableau.lignes.length === 0 ? (
        <Vide>{t("Rien n'a changé depuis ce bilan.")}</Vide>
      ) : (
        <div
          role="region"
          aria-label={t('Comparaison')}
          tabIndex={0}
          className="max-w-full overflow-x-auto rounded-ui border border-bordure bg-surface shadow-ui focus-visible:outline-offset-[-2px]"
        >
          <table className="w-full border-separate border-spacing-0 text-left">
            <caption className="sr-only">{t('Comparaison')}</caption>
            <thead className="bg-surface-entete text-texte-second">
              <tr>
                <th
                  scope="col"
                  rowSpan={2}
                  className="sticky left-0 z-10 min-w-48 border-r border-b border-bordure bg-surface-entete px-3 py-2 font-semibold whitespace-nowrap"
                >
                  {t('Projet')}
                </th>
                {mesures.map((m) => (
                  <th
                    key={m}
                    scope="colgroup"
                    colSpan={3}
                    className="border-b border-l border-bordure px-2 py-2 text-center font-semibold whitespace-nowrap"
                  >
                    {m}
                  </th>
                ))}
              </tr>
              <tr>
                {mesures.flatMap((m) =>
                  [t('Bilan'), t('Direct'), t('Écart')].map((x, i) => (
                    <th
                      key={`${m}-${x}`}
                      scope="col"
                      className={`min-w-16 border-b border-bordure px-2 py-1 text-right font-semibold whitespace-nowrap ${i === 0 ? 'border-l' : ''}`}
                    >
                      {x}
                    </th>
                  )),
                )}
              </tr>
            </thead>
            <tbody className="[&>tr:last-child>*]:border-b-0">
              {tableau.lignes
                .filter((l) => visible(l.parent))
                .map((l) => {
                  const ouverte = deplies.has(l.cle);
                  const parent = l.parent === null ? null : parCle.get(l.parent)!;
                  const nom = parent ? t('{0} de {1}', l.libelle, parent.libelle) : l.libelle;
                  return (
                    <tr
                      key={l.cle}
                      className={`${FOND[l.niveau]} ${l.niveau === 'projet' ? '' : 'text-texte-second'} [&>*]:border-b [&>*]:border-bordure`}
                    >
                      <th
                        scope="row"
                        className={`sticky left-0 z-10 border-r border-bordure py-1 whitespace-nowrap ${FOND[l.niveau]} ${RETRAIT[l.niveau]}`}
                      >
                        {l.niveau === 'ressource' ? (
                          l.libelle
                        ) : (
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
                                {ouverte ? t('Replier') : t('Déplier')} {nom}
                              </span>
                            </button>
                            <span>{l.libelle}</span>
                          </span>
                        )}
                      </th>
                      {l.mesures.flatMap((m, i) =>
                        cellules(m, `${l.cle}-${i}`, i === 2, l.taux_manquant),
                      )}
                    </tr>
                  );
                })}
              {tableau.total && (
                <tr className="bg-surface-entete font-semibold [&>*]:border-b [&>*]:border-bordure">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 border-r border-bordure bg-surface-entete px-3 py-1 whitespace-nowrap"
                  >
                    {t('Total')}
                  </th>
                  {tableau.total.flatMap((m, i) =>
                    cellules(m, `total-${i}`, i === 2, tableau.taux_manquant),
                  )}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

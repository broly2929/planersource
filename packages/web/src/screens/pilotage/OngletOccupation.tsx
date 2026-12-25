import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { ChargeFine } from '../../../../api/src/charge/regroupement';
import { api } from '../../api';
import { Button } from '../../components/Button';
import { ChampDate } from '../../components/ChampDate';
import { Chargement, Vide } from '../../components/Etat';
import { Notification } from '../../components/Notification';
import { Select } from '../../components/Select';
import { t } from '../../langue';
import {
  boutonsMois,
  decalerMois,
  enteteMois,
  libelleRessource,
  parametresPlan,
  type FiltreEquipe,
} from '../../plan-de-charge/logique';
import {
  caseTaux,
  construireOccupation,
  type CaseOccupation,
  type GroupeOccupation,
} from '../../plan-de-charge/occupation';
import { saisirMois } from '../../plan-de-charge/periode';
import type { Equipe } from '../Equipes';

type Etat =
  | { statut: 'chargement' }
  | { statut: 'erreur' }
  | { statut: 'ok'; charge: ChargeFine; equipes: Equipe[] };

const NOMBRE = 'px-2 py-1 text-right whitespace-nowrap tabular-nums';
const FIGEE = 'sticky left-0 z-10 border-r border-bordure py-1 whitespace-nowrap';

interface Filtres {
  debut: string;
  equipe: FiltreEquipe;
}

/** Onglet « Occupation » de Pilotage (SPEC §12.9, D-527) : lecture seule, 12 mois. */
export function OngletOccupation({
  debut,
  equipe,
  onChange,
  aide,
}: Filtres & { onChange: (f: Filtres) => void; aide: ReactNode }) {
  const [etat, setEtat] = useState<Etat>({ statut: 'chargement' });
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  useEffect(() => {
    let courant = true;
    setEtat({ statut: 'chargement' });
    const filtre = equipe === 'toutes' ? '' : `&equipe=${equipe}`;
    Promise.all([
      api<ChargeFine>(`/api/charge?debut=${debut}${filtre}`),
      api<Equipe[]>('/api/equipes'),
    ])
      .then(([charge, lues]) => {
        if (!courant) return;
        setEquipes(lues);
        setEtat({ statut: 'ok', charge, equipes: lues });
      })
      .catch(() => courant && setEtat({ statut: 'erreur' }));
    return () => {
      courant = false;
    };
  }, [debut, equipe]);

  // Saisie du mois gardée tant qu'elle n'est pas applicable, comme dans le Plan de charge (D-405).
  const [brouillon, setBrouillon] = useState<string | null>(null);
  useEffect(() => setBrouillon(null), [debut]);
  const saisir = (valeur: string) => {
    const { appliquer } = saisirMois(valeur);
    if (
      appliquer !== null &&
      !parametresPlan(new URLSearchParams({ debut: appliquer }), '').corrige
    ) {
      setBrouillon(null);
      onChange({ debut: appliquer, equipe });
    } else setBrouillon(valeur);
  };
  const permis = boutonsMois(debut);
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
        <Select
          label={t('Équipe')}
          value={equipe === 'toutes' ? '' : String(equipe)}
          onChange={(e) => {
            const v = e.target.value;
            onChange({ debut, equipe: v === '' ? 'toutes' : v === 'aucune' ? v : Number(v) });
          }}
          options={[
            { value: '', label: t('Toutes') },
            { value: 'aucune', label: t('Sans équipe') },
            ...equipes.map((e) => ({ value: String(e.id), label: e.nom })),
          ]}
        />
        <ChampDate
          label={t('Mois de départ')}
          type="month"
          min="2000-01"
          max="2099-12"
          value={brouillon ?? debut}
          onChange={saisir}
          onBlur={() => setBrouillon(null)}
        />
        <div className="flex gap-x-3">
          <Button
            variante="secondaire"
            className="px-2!"
            disabled={!permis.precedent}
            onClick={() => onChange({ debut: decalerMois(debut, -1), equipe })}
          >
            <ChevronLeft aria-hidden className="size-4" />
            {t('Mois précédent')}
          </Button>
          <Button
            variante="secondaire"
            className="px-2!"
            disabled={!permis.suivant}
            onClick={() => onChange({ debut: decalerMois(debut, 1), equipe })}
          >
            {t('Mois suivant')}
            <ChevronRight aria-hidden className="size-4" />
          </Button>
        </div>
        {aide}
      </div>
      {etat.statut === 'chargement' && <Chargement />}
      {etat.statut === 'erreur' && (
        <Notification type="erreur">{t('Impossible de charger le tableau.')}</Notification>
      )}
      {etat.statut === 'ok' && <Tableau charge={etat.charge} equipes={etat.equipes} />}
    </div>
  );
}

function Tableau({ charge, equipes }: { charge: ChargeFine; equipes: Equipe[] }) {
  const o = useMemo(() => construireOccupation(charge, equipes), [charge, equipes]);
  const [deplies, setDeplies] = useState<ReadonlySet<number | null>>(new Set());
  if (o.equipes.length === 0) return <Vide>{t('Aucune ressource.')}</Vide>;
  const colonnes = [...o.mois.map(enteteMois), t('Période')];
  const basculer = (id: number | null) =>
    setDeplies((d) => {
      const suite = new Set(d);
      if (!suite.delete(id)) suite.add(id);
      return suite;
    });
  const taux = (cases: CaseOccupation[]) =>
    cases.map((c, i) => {
      const { texte, titre, surcharge } = caseTaux(c);
      return (
        <td
          key={i}
          title={titre}
          className={`${NOMBRE} ${surcharge ? 'font-semibold text-flag' : ''}`}
        >
          {texte}
          {surcharge && c.disponible > 0 && <span className="sr-only">{t(', surcharge')}</span>}
        </td>
      );
    });
  const sansActivite = (g: GroupeOccupation) =>
    g.sansActivite.map((noms, i) => (
      <td key={i} title={noms.join(', ') || undefined} className={NOMBRE}>
        {noms.length}
      </td>
    ));
  const partie = (titre: string) => (
    <tr>
      <th
        scope="colgroup"
        colSpan={colonnes.length + 1}
        className="border-b border-bordure bg-surface-alt px-3 py-1 text-left font-semibold text-texte-fort"
      >
        <span className="sticky left-3">{titre}</span>
      </th>
    </tr>
  );
  const LIGNE = 'bg-surface [&>*]:border-b [&>*]:border-bordure';
  const TOTAL = 'bg-surface-entete font-semibold [&>*]:border-b [&>*]:border-bordure';
  return (
    <div
      role="region"
      aria-label={t('Occupation')}
      tabIndex={0}
      className="max-w-full overflow-x-auto rounded-ui border border-bordure bg-surface shadow-ui focus-visible:outline-offset-[-2px]"
    >
      <table className="w-full border-separate border-spacing-0 text-left">
        <caption className="sr-only">{t('Occupation')}</caption>
        <thead className="bg-surface-entete text-texte-second">
          <tr className="[&>*]:border-b [&>*]:border-bordure">
            <th scope="col" className={`${FIGEE} bg-surface-entete px-3 font-semibold`}>
              {t('Équipe')}
            </th>
            {colonnes.map((c) => (
              <th key={c} scope="col" className={`${NOMBRE} font-semibold`}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {partie(t('Taux d’occupation'))}
          {o.equipes.flatMap((e) => {
            const ouverte = deplies.has(e.id);
            return [
              <tr key={`e-${e.id}`} className={LIGNE}>
                <th scope="row" className={`${FIGEE} bg-surface px-3 font-semibold`}>
                  <span className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-expanded={ouverte}
                      aria-label={ouverte ? t('Replier {0}', e.nom) : t('Déplier {0}', e.nom)}
                      onClick={() => basculer(e.id)}
                      className="flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-ui text-texte-second hover:bg-surface-forte"
                    >
                      {ouverte ? (
                        <ChevronDown aria-hidden className="size-4" />
                      ) : (
                        <ChevronRight aria-hidden className="size-4" />
                      )}
                    </button>
                    {e.nom}
                  </span>
                </th>
                {taux(e.cases)}
              </tr>,
              ...(ouverte
                ? e.personnes.map((p) => (
                    <tr key={`p-${p.id}`} className={`${LIGNE} text-texte-second`}>
                      <th scope="row" className={`${FIGEE} bg-surface pr-3 pl-11 font-normal`}>
                        {libelleRessource(p.nom, true)}
                      </th>
                      {taux(p.cases)}
                    </tr>
                  ))
                : []),
            ];
          })}
          <tr className={TOTAL}>
            <th scope="row" className={`${FIGEE} bg-surface-entete px-3`}>
              {t('Total')}
            </th>
            {taux(o.total.cases)}
          </tr>
        </tbody>
        <tbody>
          {partie(t('Personnes sans activité'))}
          {o.equipes.map((e) => (
            <tr key={`s-${e.id}`} className={LIGNE}>
              <th scope="row" className={`${FIGEE} bg-surface px-3 font-normal`}>
                {e.nom}
              </th>
              {sansActivite(e)}
            </tr>
          ))}
          <tr className={TOTAL}>
            <th scope="row" className={`${FIGEE} bg-surface-entete px-3`}>
              {t('Total')}
            </th>
            {sansActivite(o.total)}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

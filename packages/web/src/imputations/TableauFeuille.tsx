// Tableau des imputations d'une semaine (lot 4b, D-120 ; réutilisé en lecture seule par l'écran Validation, D-135 (4)).
import { t } from '../langue';
import { formaterJourCourt } from '../dates';
import { TriangleAlert } from 'lucide-react';
import { useMemo } from 'react';
import { titreAbsence, type Motif } from '../absences/logique';
import { cheminAAfficher } from '../../../api/src/charge/chemin';
import {
  analyserCharge,
  etatJour,
  formaterJours,
  jourAbrege,
  libelleJour,
  MENTION_A_VENIR,
  TITRE_AU_DELA,
  titreAutomatique,
  totauxJours,
  type JourFeuille,
  type LigneFeuille,
  type Saisie,
} from './logique';
import { resteAFaire, useLibelles } from '../libelles';
import { Badge } from '../components/Badge';

export const nomLigne = (l: LigneFeuille) => `${l.wbs} ${l.activite_nom}`;

/** Colonnes du tableau : Projet, Activité, Planifié (semaine), Réel cumulé, sept jours, Reste à faire. */
const COLONNES = 12;

export interface ErreurSaisie {
  cle: string;
  id: string;
  texte: string;
}

/**
 * `lectureSeule` : toutes les cases désactivées (feuille soumise ou validée, ou consultation par un validateur).
 * `modifier(id, jour, texte)` : saisie d'une charge (le reste à faire est en lecture seule, D-324).
 */
export function TableauFeuille({
  lignes,
  jours,
  saisie,
  erreurs,
  lectureSeule,
  aujourdhui,
  absences,
  modifier,
}: {
  lignes: LigneFeuille[];
  jours: JourFeuille[];
  saisie: Saisie;
  erreurs: ErreurSaisie[];
  lectureSeule: boolean;
  aujourdhui: string;
  /** Jours d'absence en journée entière de la ressource (D-276) : jour -> motif ; absent en consultation. */
  absences?: Map<string, Motif | null> | undefined;
  modifier: (id: number, jour: string, texte: string) => void;
}) {
  const libelles = useLibelles();
  const totaux = useMemo(() => totauxJours(saisie, jours), [saisie, jours]);
  const vue = { lignes, jours };
  // chemin des parents (D-342 point 6) : chaque projet et chaque parent n'apparaît qu'une fois
  const vus = new Set<string>();
  const erreurParCase = useMemo(() => new Map(erreurs.map((e) => [e.cle, e.id])), [erreurs]);
  return (
    <div className="overflow-x-auto rounded-ui border border-bordure bg-surface shadow-ui">
      <table className="w-full table-fixed border-collapse text-left">
        <caption className="sr-only">{t('Imputations de la semaine')}</caption>
        <colgroup>
          <col className="w-24 min-[1280px]:w-28" />
          <col />
          <col className="w-[4.875rem]" />
          <col className="w-16" />
          {vue.jours.map((j) => (
            <col key={j.jour} className="w-[2.875rem]" />
          ))}
          <col className="w-[3.75rem]" />
        </colgroup>
        <thead className="bg-surface-entete text-petit text-texte-second">
          <tr>
            {[t('Projet'), t('Activité'), t('Planifié (semaine)'), t('Réel cumulé')].map((t, i) => (
              <th
                key={t}
                scope="col"
                className={`border-b border-bordure py-2 font-semibold ${i === 2 ? 'px-1' : 'px-2'} ${i >= 2 ? 'text-right' : ''}`}
              >
                {t}
              </th>
            ))}
            {vue.jours.map((j) => {
              const aVenir = etatJour(j.jour, aujourdhui) === 'a_venir';
              const fond = j.capacite === 0 ? 'bg-surface-forte' : aVenir ? 'bg-avenir-bg' : '';
              return (
                <th
                  key={j.jour}
                  scope="col"
                  data-jour={j.jour}
                  aria-label={aVenir ? `${libelleJour(j.jour)}, ${MENTION_A_VENIR}` : undefined}
                  data-capacite-nulle={j.capacite === 0 ? '' : undefined}
                  className={`border-b border-bordure pr-0.5 py-2 text-right font-semibold ${aVenir ? 'text-texte' : ''} ${fond}`}
                >
                  <span className="block">{jourAbrege(j.jour)}</span>{' '}
                  <span className="block whitespace-nowrap font-normal tracking-tighter">
                    {formaterJourCourt(j.jour)}
                  </span>
                  {aVenir && (
                    <span className="block text-petit font-normal text-texte-aide">
                      {MENTION_A_VENIR}
                    </span>
                  )}
                </th>
              );
            })}
            <th scope="col" className="border-b border-bordure px-1 py-2 text-right font-semibold">
              {resteAFaire(libelles)}
            </th>
          </tr>
        </thead>
        <tbody>
          {vue.lignes.map((l) => {
            const s = saisie[l.assignation_id];
            if (!s) return null;
            const lecture = lectureSeule || !l.modifiable;
            const chemin = cheminAAfficher({ id: l.projet_id, nom: l.projet_nom }, l.parents, vus);
            // D-518 point 7 : la ligne d'une enveloppe tient lieu de ligne grise pour son détail
            vus.add(`a-${l.activite_id}`);
            return [
              ...chemin.map((c) => (
                <tr
                  key={c.cle}
                  data-chemin={c.type}
                  data-retrait={c.retrait}
                  className="border-b border-bordure"
                >
                  <th
                    scope="row"
                    colSpan={COLONNES}
                    style={{ paddingLeft: `${0.5 + c.retrait}rem` }}
                    className="truncate bg-(--fond-sans-ressource) py-2 pr-2 text-left font-normal text-texte-second"
                  >
                    {c.libelle}
                  </th>
                </tr>
              )),
              <tr
                key={l.assignation_id}
                data-ligne-assignation={l.assignation_id}
                className="border-b border-bordure"
              >
                <th
                  scope="row"
                  title={l.projet_code}
                  className="truncate px-2 py-2 align-top leading-8 font-normal"
                >
                  {l.projet_code}
                </th>
                <td
                  title={l.automatique ? t('{0} (automatique)', nomLigne(l)) : nomLigne(l)}
                  className="px-2 py-2 align-top leading-8"
                >
                  {/* D-418 : ligne imputée par le serveur ; le badge reste visible, seul le nom est tronqué */}
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 truncate">{nomLigne(l)}</span>
                    {l.automatique && (
                      <span className="shrink-0">
                        <Badge statut="info">{t('Automatique')}</Badge>
                      </span>
                    )}
                  </div>
                  {l.part_non_detaillee && (
                    <span className="-mt-1 block truncate text-petit text-texte-aide">
                      {t('Part non détaillée')}
                    </span>
                  )}
                  {l.otp_effectif && (
                    <span
                      title={l.otp_effectif}
                      className="-mt-1 block truncate text-petit text-texte-aide"
                    >
                      {t('{0} : {1}', libelles.code_imputation, l.otp_effectif)}
                    </span>
                  )}
                </td>
                <td className="px-2 py-2 text-right align-top leading-8">
                  {formaterJours(l.planifie_semaine)}
                </td>
                <td className="px-2 py-2 text-right align-top leading-8">
                  {formaterJours(l.reel_cumule)}
                </td>
                {vue.jours.map((j) => (
                  <td
                    key={j.jour}
                    className={`px-1 py-2 text-right align-top ${j.capacite === 0 ? 'bg-surface-entete' : ''}`}
                  >
                    <CaseSaisie
                      nom={`${nomLigne(l)}, ${libelleJour(j.jour)}`}
                      id={`c-${l.assignation_id}-${j.jour}`}
                      valeur={s.charges[j.jour] ?? ''}
                      erreurId={erreurParCase.get(`c-${l.assignation_id}-${j.jour}`)}
                      desactivee={lecture || etatJour(j.jour, aujourdhui) === 'au_dela'}
                      titre={
                        l.automatique
                          ? titreAutomatique(l.imputation_auto_mode)
                          : etatJour(j.jour, aujourdhui) === 'au_dela' && !absences?.has(j.jour)
                            ? TITRE_AU_DELA
                            : undefined
                      }
                      automatique={l.automatique === true}
                      absence={l.automatique ? null : (absences?.get(j.jour) ?? null)}
                      onChange={(t) => modifier(l.assignation_id, j.jour, t)}
                    />
                  </td>
                ))}
                {/* D-324 : reste en lecture seule, modifié par le chef dans le dialogue d'activité */}
                <td className="px-2 py-2 text-right align-top leading-8">
                  {formaterJours(l.reste)}
                </td>
              </tr>,
            ];
          })}
        </tbody>
        <tfoot>
          <tr className="bg-surface-alt">
            <th scope="row" colSpan={4} className="px-2 py-2 text-left align-top font-semibold">
              {t('Total')}
            </th>
            {totaux.map((total) => (
              <td
                key={total.jour}
                data-total-jour={total.jour}
                className="px-1 py-2 align-top font-semibold"
              >
                <span className="block text-right">{formaterJours(total.total)}</span>
                {total.depassement && (
                  <span
                    data-depassement-jour={total.jour}
                    className="flex items-center justify-end gap-1 text-petit text-flag"
                  >
                    <TriangleAlert aria-hidden className="size-4 shrink-0" />
                    {t('Dépassement')}
                  </span>
                )}
              </td>
            ))}
            <td />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function CaseSaisie({
  nom,
  id,
  valeur,
  erreurId,
  desactivee,
  absence = null,
  automatique = false,
  titre,
  onChange,
}: {
  nom: string;
  id: string;
  valeur: string;
  erreurId: string | undefined;
  desactivee: boolean;
  /** Motif d'un jour d'absence en journée entière : case vide non saisissable, avec valeur activable pour l'effacer (D-124 (1)). */
  absence?: Motif | null;
  /** Ligne automatique (D-418) : case en lecture seule, valeur comprise (règle `aria-disabled` de D-124 (1)). */
  automatique?: boolean;
  /** `title` hors absence (la règle d'absence passe avant). */
  titre?: string | undefined;
  onChange: (texte: string) => void;
}) {
  const bloquee = (automatique || (absence !== null && valeur === '')) && !desactivee;
  return (
    <input
      id={id}
      type="text"
      inputMode="decimal"
      aria-label={nom}
      aria-invalid={erreurId ? true : undefined}
      aria-errormessage={erreurId}
      value={valeur}
      disabled={desactivee}
      readOnly={bloquee}
      aria-disabled={bloquee ? true : undefined}
      title={absence === null ? titre : titreAbsence(absence)}
      onChange={(e) => !bloquee && onChange(e.target.value)}
      className={`h-8 w-full min-w-0 rounded-ui border px-1 text-right disabled:bg-surface-entete disabled:text-texte-aide ${bloquee ? 'cursor-not-allowed bg-surface-entete text-texte-aide' : ''} ${erreurId ? 'border-flag shadow-invalide focus-visible:outline-offset-2' : 'border-bordure-champ'}`}
    />
  );
}

/** Lignes d'erreur de saisie, dans l'ordre de l'écran (D-134 (4)) : une par case invalide. */
export function erreursSaisie(
  lignes: LigneFeuille[],
  saisie: Saisie,
  jours: JourFeuille[],
): ErreurSaisie[] {
  const erreurs: ErreurSaisie[] = [];
  const ajouter = (
    cle: string,
    quoi: string,
    l: LigneFeuille,
    a: { ok: boolean; message?: string },
  ) => {
    if (a.ok) return;
    erreurs.push({
      cle,
      id: `${cle}-msg`,
      texte: `${quoi} · ${nomLigne(l)} : ${a.message ?? ''}`,
    });
  };
  for (const l of lignes) {
    const s = saisie[l.assignation_id];
    if (!s) continue;
    for (const j of jours) {
      ajouter(
        `c-${l.assignation_id}-${j.jour}`,
        libelleJour(j.jour),
        l,
        analyserCharge(s.charges[j.jour] ?? ''),
      );
    }
  }
  return erreurs;
}

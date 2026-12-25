import { t } from '../langue';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { api } from '../api';
import { FormulaireAbsence } from '../absences/FormulaireAbsence';
import {
  adresseGrille,
  bornesMois,
  boutonsMois,
  casesRessource,
  choixRessource,
  enteteJours,
  LETTRE_MASQUEE,
  LETTRE_MOTIF,
  lettreAbsence,
  libelleCase,
  libelleCaseNonModifiable,
  lignesVisibles,
  MOIS_MAX,
  MOIS_MIN,
  moisPrecedent,
  moisSaisi,
  moisSuivant,
  nomMois,
  parametresGrille,
  titreMois,
  type CaseJour,
  type LigneGrille,
} from '../absences/grille';
import { formaterJour } from '../dates';
import { type AbsenceLue, type Motif } from '../absences/logique';
import { useAuth } from '../auth';
import { Button } from '../components/Button';
import { Confirmation } from '../components/Confirmation';
import { Dialog } from '../components/Dialog';
import { ChampDate } from '../components/ChampDate';
import { Chargement, Vide } from '../components/Etat';
import { Layout } from '../components/Layout';
import { Notification } from '../components/Notification';
import { Onglets } from '../components/Onglets';
import { Select } from '../components/Select';
import type { FiltreEquipe } from '../plan-de-charge/logique';
import { moisDe } from '../plan-de-charge/logique';
import { aujourdhuiLocal } from '../imputations/logique';
import { navigate, Redirect, useSearch } from '../router';
import type { Equipe } from './Equipes';
import { useListe } from './projet/commun';
import { litProjets } from '../droits';

const COULEUR_MOTIF: Record<Motif, string> = {
  conge: 'bg-accent text-texte-inverse',
  formation: 'bg-success text-texte-inverse',
  autre: 'bg-warning text-texte-inverse',
};
/** Motif masqué (D-531) : teinte neutre, distincte des trois motifs et des jours non travaillés. */
const COULEUR_MASQUEE = 'bg-texte-aide text-texte-inverse';
const couleurAbsence = (a: AbsenceLue): string =>
  a.motif ? COULEUR_MOTIF[a.motif] : COULEUR_MASQUEE;
const NOM_MOTIF: Record<Motif, string> = {
  conge: t('Congé'),
  formation: t('Formation'),
  autre: t('Autre'),
};
const TEINTE_NON_OUVRE = 'bg-surface-forte';
const CASE = 'flex h-8 items-center justify-center text-petit font-semibold';

const valeurEquipe = (e: FiltreEquipe): string => (e === 'toutes' ? '' : String(e));

type Dialogue =
  | { type: 'creation'; ressource: number; debut?: string }
  | { type: 'edition'; absence: AbsenceLue };

/** Onglet « Absences » en grille mensuelle (D-280, SPEC §4 points 25 à 29). */
export function GrilleAbsences() {
  const { etat } = useAuth();
  const moi = etat.statut === 'connecte' ? Number(etat.user.id) : null;
  // Rôle ressource (D-342 point 4) : sa seule ligne, sans listes « Équipe » ni « Ressource » ; paramètres d'adresse ignorés.
  const seule = etat.statut === 'connecte' && !litProjets(etat.user.role);
  // Motif des absences d'autrui masqué (D-531) : lu par l'administrateur seulement.
  const masquee = !seule && etat.statut === 'connecte' && etat.user.role !== 'administrateur';
  const recherche = useSearch();
  const semaine = recherche.get('semaine');
  const analyse = parametresGrille(recherche, moisDe(aujourdhuiLocal()));
  const { mois, corrige } = analyse;
  const equipe: FiltreEquipe = seule ? 'toutes' : analyse.equipe;
  const ressourceParam = seule ? null : analyse.ressource;
  const { du, au } = bornesMois(mois);
  const [grille, rechargerGrille] = useListe<LigneGrille[]>(`/api/absences/grille?mois=${mois}`);
  const [absences, rechargerAbsences] = useListe<AbsenceLue[]>(`/api/absences?du=${du}&au=${au}`);
  const [dialogue, setDialogue] = useState<Dialogue | null>(null);
  const [suppression, setSuppression] = useState<AbsenceLue | null>(null);

  const lignes = grille.statut === 'ok' ? grille.donnees : [];
  const { ressource, corrigee } = choixRessource(lignes, equipe, ressourceParam);
  const aCorriger = corrige || (grille.statut === 'ok' && corrigee);
  const adresse = (m: string, e: FiltreEquipe, r: number | null) => adresseGrille(m, e, r, semaine);
  const visibles = lignesVisibles(lignes, equipe, ressource);
  const deLEquipe = lignesVisibles(lignes, equipe, null);
  const permis = boutonsMois(mois);
  const ecrivables = lignes.filter((l) => l.peut_ecrire);

  const parRessource = useMemo(() => {
    const m = new Map<number, AbsenceLue[]>();
    if (absences.statut === 'ok')
      for (const a of absences.donnees)
        m.set(a.ressource_id, [...(m.get(a.ressource_id) ?? []), a]);
    return m;
  }, [absences]);

  const recharger = () => {
    rechargerGrille();
    rechargerAbsences();
  };
  const fermer = () => {
    setDialogue(null);
    setSuppression(null);
    recharger();
  };
  const nouvelle = () => {
    const cible = ecrivables.find((l) => l.id === moi) ?? ecrivables[0];
    if (cible) setDialogue({ type: 'creation', ressource: cible.id });
  };

  const barre = (
    <div className="flex flex-wrap items-end gap-x-3 gap-y-2">
      {!seule && (
        <>
          <SelectEquipe
            equipe={equipe}
            onChoix={(eq) =>
              navigate(adresse(mois, eq, choixRessource(lignes, eq, ressource).ressource))
            }
          />
          <Select
            label={t('Ressource')}
            value={ressource === null ? '' : String(ressource)}
            onChange={(e) =>
              navigate(adresse(mois, equipe, e.target.value === '' ? null : Number(e.target.value)))
            }
            options={[
              { value: '', label: t('Toutes') },
              ...deLEquipe.map((l) => ({ value: String(l.id), label: l.nom })),
            ]}
          />
        </>
      )}
      <Button
        variante="secondaire"
        className="px-2!"
        disabled={!permis.precedent}
        onClick={() => navigate(adresse(moisPrecedent(mois), equipe, ressource))}
      >
        <ChevronLeft aria-hidden className="size-4" />
        {t('Mois précédent')}
      </Button>
      <Button
        variante="secondaire"
        onClick={() => navigate(adresse(moisDe(aujourdhuiLocal()), equipe, ressource))}
      >
        {t('Ce mois')}
      </Button>
      <Button
        variante="secondaire"
        className="px-2!"
        disabled={!permis.suivant}
        onClick={() => navigate(adresse(moisSuivant(mois), equipe, ressource))}
      >
        {t('Mois suivant')}
        <ChevronRight aria-hidden className="size-4" />
      </Button>
      <p className="flex h-8 items-center px-1 font-semibold whitespace-nowrap">
        {titreMois(mois)}
      </p>
      <ChampDate
        key={mois}
        label={t('Aller au mois')}
        type="month"
        min={MOIS_MIN}
        max={MOIS_MAX}
        value={mois}
        onChange={(v) => {
          const cible = moisSaisi(v);
          if (cible !== null) navigate(adresse(cible, equipe, ressource));
        }}
      />
      <Button disabled={ecrivables.length === 0} onClick={nouvelle}>
        <Plus aria-hidden className="size-4" />
        {t('Nouvelle absence')}
      </Button>
    </div>
  );

  const erreur = grille.statut === 'erreur' || absences.statut === 'erreur';
  const chargement = grille.statut === 'chargement' || absences.statut === 'chargement';

  return (
    <Layout titre={t('Absences')}>
      <Onglets>
        <Redirect to={adresse(mois, equipe, ressource)} when={aCorriger} />
        <div className="flex min-w-0 flex-col gap-4">
          {barre}
          {erreur ? (
            <Notification type="erreur">{t('Impossible de charger les absences.')}</Notification>
          ) : chargement ? (
            <Chargement libelle={t('Chargement des absences…')} />
          ) : visibles.length === 0 ? (
            <Vide>{t('Aucune ressource.')}</Vide>
          ) : (
            <>
              <Tableau
                mois={mois}
                lignes={visibles}
                parRessource={parRessource}
                onCreer={(r, debut) => setDialogue({ type: 'creation', ressource: r, debut })}
                onModifier={(absence) => setDialogue({ type: 'edition', absence })}
              />
              <Legende masquee={masquee} />
            </>
          )}
        </div>
        {dialogue && (
          <Dialog
            ouvert
            onOuvertChange={(o) => !o && setDialogue(null)}
            titre={dialogue.type === 'creation' ? t('Nouvelle absence') : t("Modifier l'absence")}
            description={
              dialogue.type === 'creation'
                ? t('Renseignez la période, la portion et le motif.')
                : t('Modifiez la période, la portion ou le motif.')
            }
          >
            <FormulaireAbsence
              ressource={
                dialogue.type === 'creation' ? dialogue.ressource : dialogue.absence.ressource_id
              }
              absence={dialogue.type === 'edition' ? dialogue.absence : null}
              ressources={ecrivables.concat(
                dialogue.type === 'edition' &&
                  !ecrivables.some((l) => l.id === dialogue.absence.ressource_id)
                  ? lignes.filter((l) => l.id === dialogue.absence.ressource_id)
                  : [],
              )}
              debutInitial={dialogue.type === 'creation' ? dialogue.debut : undefined}
              supprimer={
                dialogue.type === 'edition' ? (
                  <Button variante="danger" onClick={() => setSuppression(dialogue.absence)}>
                    {t('Supprimer')}
                  </Button>
                ) : undefined
              }
              onSucces={fermer}
              onAnnuler={() => setDialogue(null)}
            />
          </Dialog>
        )}
        {suppression && (
          <Confirmation
            alerte
            nom={t("l'absence du {0}", formaterJour(suppression.debut))}
            action={() => api(`/api/absences/${suppression.id}`, { method: 'DELETE' })}
            onSucces={fermer}
            onAnnuler={() => setSuppression(null)}
          />
        )}
      </Onglets>
    </Layout>
  );
}

/** Liste « Équipe » : charge `GET /api/equipes` (jamais montée pour le rôle ressource, D-342 point 4). */
function SelectEquipe({
  equipe,
  onChoix,
}: {
  equipe: FiltreEquipe;
  onChoix: (e: FiltreEquipe) => void;
}) {
  const [equipes] = useListe<Equipe[]>('/api/equipes');
  return (
    <Select
      label={t('Équipe')}
      value={valeurEquipe(equipe)}
      onChange={(e) => {
        const v = e.target.value;
        onChoix(v === '' ? 'toutes' : v === 'aucune' ? 'aucune' : Number(v));
      }}
      options={[
        { value: '', label: t('Toutes') },
        { value: 'aucune', label: t('Sans équipe') },
        ...(equipes.statut === 'ok' ? equipes.donnees : []).map((e) => ({
          value: String(e.id),
          label: e.nom,
        })),
      ]}
    />
  );
}

function Tableau({
  mois,
  lignes,
  parRessource,
  onCreer,
  onModifier,
}: {
  mois: string;
  lignes: LigneGrille[];
  parRessource: Map<number, AbsenceLue[]>;
  onCreer: (ressource: number, jour: string) => void;
  onModifier: (absence: AbsenceLue) => void;
}) {
  const jours = enteteJours(mois);
  return (
    <div className="overflow-x-auto rounded-ui border border-bordure bg-surface">
      <table
        aria-label={t('Absences de {0}', nomMois(mois))}
        className="w-max border-separate border-spacing-0 text-petit"
      >
        <thead>
          <tr>
            <th
              scope="col"
              className="sticky left-0 z-10 w-40 min-w-40 border-b border-bordure bg-surface-alt px-2 py-1 text-left font-semibold"
            >
              {t('Ressource')}
            </th>
            {jours.map((j) => (
              <th
                key={j.jour}
                scope="col"
                className="h-10 w-7 min-w-7 border-b border-l border-bordure bg-surface-alt p-0 text-center font-semibold"
              >
                <span className="block">{j.numero}</span>
                <span className="block text-texte-aide">{j.initiale}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lignes.map((l) => {
            const cases = casesRessource(mois, parRessource.get(l.id) ?? [], l.jours_non_ouvres);
            return (
              <tr key={l.id}>
                <th
                  scope="row"
                  title={l.nom}
                  className="sticky left-0 z-10 w-40 min-w-40 max-w-40 truncate border-b border-bordure bg-surface px-2 py-1 text-left font-semibold"
                >
                  {l.nom}
                </th>
                {cases.map((c) => (
                  <Cellule key={c.jour} ligne={l} c={c} onCreer={onCreer} onModifier={onModifier} />
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Cellule({
  ligne,
  c,
  onCreer,
  onModifier,
}: {
  ligne: LigneGrille;
  c: CaseJour;
  onCreer: (ressource: number, jour: string) => void;
  onModifier: (absence: AbsenceLue) => void;
}) {
  const demis: { absence: AbsenceLue; portion: 'matin' | 'apres_midi' }[] = [];
  if (c.matin) demis.push({ absence: c.matin, portion: 'matin' });
  if (c.apresMidi) demis.push({ absence: c.apresMidi, portion: 'apres_midi' });
  const vide = !c.journee && demis.length === 0;
  const elementAbsence = (
    absence: AbsenceLue,
    portion: 'journee' | 'matin' | 'apres_midi',
    largeur: string,
  ) => {
    const libelle = ligne.peut_ecrire
      ? libelleCase(ligne.nom, absence, c.jour)
      : libelleCaseNonModifiable(ligne.nom, absence, c.jour);
    const commun = `${CASE} ${largeur} ${couleurAbsence(absence)}`;
    return ligne.peut_ecrire ? (
      <button
        key={portion}
        type="button"
        data-portion={portion}
        title={libelle}
        aria-label={libelle}
        onClick={() => onModifier(absence)}
        className={`${commun} hover:brightness-90`}
      >
        {lettreAbsence(absence)}
      </button>
    ) : (
      <span
        key={portion}
        role="img"
        aria-label={libelle}
        data-portion={portion}
        title={libelle}
        className={commun}
      >
        {lettreAbsence(absence)}
      </span>
    );
  };
  return (
    <td
      data-jour={c.jour}
      {...(c.nonOuvre ? { 'data-non-ouvre': '' } : {})}
      className={`h-8 w-7 min-w-7 border-b border-l border-bordure p-0 ${c.nonOuvre ? TEINTE_NON_OUVRE : ''}`}
    >
      <div className="flex h-8 items-center">
        {c.journee && elementAbsence(c.journee, 'journee', 'w-full')}
        {!c.journee && c.matin && elementAbsence(c.matin, 'matin', 'w-1/2')}
        {!c.journee && !c.matin && c.apresMidi && <span className="w-1/2" aria-hidden />}
        {!c.journee && c.apresMidi && elementAbsence(c.apresMidi, 'apres_midi', 'w-1/2')}
        {vide && !c.nonOuvre && ligne.peut_ecrire && (
          <button
            type="button"
            aria-label={t('{0}, {1}, aucune absence', ligne.nom, formaterJour(c.jour))}
            onClick={() => onCreer(ligne.id, c.jour)}
            className="h-8 w-full hover:bg-accent-bg"
          />
        )}
      </div>
    </td>
  );
}

function Legende({ masquee }: { masquee: boolean }) {
  const motifs: Motif[] = ['conge', 'formation', 'autre'];
  return (
    <ul
      aria-label={t('Légende')}
      className="flex flex-wrap gap-x-4 gap-y-1 text-petit text-texte-fort"
    >
      {motifs.map((m) => (
        <li key={m} className="flex items-center gap-1">
          <span
            aria-hidden
            className={`flex size-6 items-center justify-center rounded-ui text-petit font-semibold ${COULEUR_MOTIF[m]}`}
          >
            {LETTRE_MOTIF[m]}
          </span>
          {NOM_MOTIF[m]}
        </li>
      ))}
      {masquee && (
        <li className="flex items-center gap-1">
          <span
            aria-hidden
            className={`flex size-6 items-center justify-center rounded-ui text-petit font-semibold ${COULEUR_MASQUEE}`}
          >
            {LETTRE_MASQUEE}
          </span>
          {t('Absence, motif masqué')}
        </li>
      )}
      <li className="flex items-center gap-1">
        <span
          aria-hidden
          className={`size-6 rounded-ui border border-bordure-champ ${TEINTE_NON_OUVRE}`}
        />
        {t('Jour non travaillé')}
      </li>
    </ul>
  );
}

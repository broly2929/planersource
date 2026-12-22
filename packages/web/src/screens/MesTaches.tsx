import { t } from '../langue';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Fragment, useEffect, useId, useState, type ReactNode } from 'react';
import { api } from '../api';
import { useAuth } from '../auth';
import { Chargement, Vide } from '../components/Etat';
import { Layout } from '../components/Layout';
import { Notification } from '../components/Notification';
import { Table } from '../components/Table';
import { AIDE_MON_EFFICACITE, lignesMonEfficacite, type Efficacite } from '../efficacites';
import { stockageNavigateur } from '../gantt/disposition';
import { formaterDate, formaterNombre } from '../gantt/libelles';
import { ecrireReplis, grouperParProjet, lireReplis } from './mesTaches';
import { useLibelles } from '../libelles';
import type { Libelles } from '@planersource/engine';

/** Ligne de GET /api/mes-taches (lot 6b, D-148 (3)). */
interface MaTache {
  assignation_id: number;
  projet: { code: string; nom: string };
  activite: { nom: string; wbs: string };
  charge_assignee: number;
  charge_reelle: number;
  reste_a_faire: number;
  debut_planifie: string | null;
  fin_planifiee: string | null;
}

type Etat = { statut: 'chargement' } | { statut: 'erreur' } | { statut: 'ok'; taches: MaTache[] };

/** Colonnes (D-314 (b) : la colonne Projet est retirée, le projet est porté par l'en-tête de groupe). */
const colonnesDe = (
  libelles: Libelles,
): { titre: string; cellule: (t: MaTache) => ReactNode }[] => [
  { titre: t('Activité'), cellule: (t) => t.activite.nom },
  { titre: t('Début'), cellule: (t) => formaterDate(t.debut_planifie) },
  { titre: t('Fin'), cellule: (t) => formaterDate(t.fin_planifiee) },
  { titre: t('Assigné'), cellule: (t) => formaterNombre(t.charge_assignee) },
  { titre: t('Réel'), cellule: (t) => formaterNombre(t.charge_reelle) },
  { titre: libelles.reste, cellule: (t) => formaterNombre(t.reste_a_faire) },
];

/**
 * Tableau « Mes tâches » groupé par projet (D-314) : par projet, une ligne d'en-tête (bouton « <nom> (<n>) »,
 * `aria-expanded`, `aria-controls` vers le corps des lignes du projet), puis ses lignes. Groupes dépliés par
 * défaut ; replis gardés en localStorage par compte.
 */
function TableauGroupe({
  taches,
  utilisateurId,
}: {
  taches: MaTache[];
  utilisateurId: number | string | undefined;
}) {
  const groupes = grouperParProjet(taches);
  const COLONNES = colonnesDe(useLibelles());
  const prefixe = useId();
  const [replis, setReplis] = useState<Set<string>>(() =>
    utilisateurId === undefined
      ? new Set()
      : lireReplis(
          stockageNavigateur(),
          utilisateurId,
          groupes.map((g) => g.code),
        ),
  );
  const basculer = (code: string) => {
    const suivant = new Set(replis);
    if (suivant.has(code)) suivant.delete(code);
    else suivant.add(code);
    setReplis(suivant);
    if (utilisateurId !== undefined) ecrireReplis(stockageNavigateur(), utilisateurId, suivant);
  };
  return (
    <div className="overflow-x-auto rounded-ui border border-bordure bg-surface shadow-ui">
      <table className="w-full border-collapse text-left">
        <caption className="sr-only">{t('Mes tâches')}</caption>
        <thead className="bg-surface-entete text-texte-second">
          <tr>
            {COLONNES.map((c) => (
              <th
                key={c.titre}
                scope="col"
                className="border-b border-bordure px-3 py-2 font-semibold whitespace-nowrap"
              >
                {c.titre}
              </th>
            ))}
          </tr>
        </thead>
        {groupes.map((g, i) => {
          const ouvert = !replis.has(g.code);
          const id = `${prefixe}-groupe-${i}`;
          return (
            <Fragment key={g.code}>
              <tbody>
                <tr className="border-b border-bordure bg-surface-alt">
                  <th scope="rowgroup" colSpan={COLONNES.length} className="px-1 py-1 text-left">
                    <button
                      type="button"
                      aria-expanded={ouvert}
                      aria-controls={id}
                      onClick={() => basculer(g.code)}
                      className="flex min-h-8 w-full cursor-pointer items-center gap-1 rounded-ui px-2 text-left font-semibold text-texte hover:bg-surface-forte"
                    >
                      {ouvert ? (
                        <ChevronDown aria-hidden className="size-4 shrink-0 text-texte-second" />
                      ) : (
                        <ChevronRight aria-hidden className="size-4 shrink-0 text-texte-second" />
                      )}
                      {g.nom} ({g.taches.length})
                    </button>
                  </th>
                </tr>
              </tbody>
              <tbody id={id} hidden={!ouvert}>
                {g.taches.map((t) => (
                  <tr key={t.assignation_id} className="border-b border-bordure hover:bg-survol">
                    {COLONNES.map((c) => (
                      <td key={c.titre} className="px-3 py-2">
                        {c.cellule(t)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Fragment>
          );
        })}
      </table>
    </div>
  );
}

/** « Mon efficacité » (D-451, SEC-156) : lecture seule, absente sans période ou si la lecture échoue. */
function MonEfficacite({ id }: { id: number }) {
  const [lignes, setLignes] = useState<ReturnType<typeof lignesMonEfficacite>>(null);
  const titre = useId();
  useEffect(() => {
    let annule = false;
    api<Efficacite[]>(`/api/utilisateurs/${id}/efficacites`)
      .then((p) => !annule && setLignes(lignesMonEfficacite(p)))
      .catch(() => !annule && setLignes(null));
    return () => {
      annule = true;
    };
  }, [id]);
  if (lignes === null) return null;
  return (
    <section aria-labelledby={titre} className="mt-6 flex flex-col gap-2">
      <h2 id={titre} className="font-semibold text-texte-fort">
        {t('Ma montée en compétence')}
      </h2>
      <p className="text-petit text-texte-aide">{AIDE_MON_EFFICACITE}</p>
      <Table
        legende={t('Ma montée en compétence')}
        colonnes={[
          { titre: t('Du'), cellule: (l) => l.du },
          { titre: t('Au'), cellule: (l) => l.au },
          { titre: t('Valeur'), cellule: (l) => l.valeur },
        ]}
        lignes={lignes}
        cle={(l) => l.id}
      />
    </section>
  );
}

/** Écran « Mes tâches » (lot 6b, D-148 (4) ; groupé par projet, D-314) : les assignations ouvertes de l'utilisateur, en lecture seule. */
export function MesTaches() {
  const [etat, setEtat] = useState<Etat>({ statut: 'chargement' });
  const { etat: session } = useAuth();
  const utilisateurId = session.statut === 'connecte' ? session.user.id : undefined;

  useEffect(() => {
    api<MaTache[]>('/api/mes-taches')
      .then((taches) => setEtat({ statut: 'ok', taches }))
      .catch(() => setEtat({ statut: 'erreur' }));
  }, []);

  return (
    <Layout titre={t('Mes tâches')}>
      {etat.statut === 'chargement' && <Chargement libelle={t('Chargement de vos tâches…')} />}
      {etat.statut === 'erreur' && (
        <Notification type="erreur">{t('Impossible de charger vos tâches.')}</Notification>
      )}
      {etat.statut === 'ok' &&
        (etat.taches.length === 0 ? (
          <Vide>{t('Aucune tâche en cours.')}</Vide>
        ) : (
          <TableauGroupe key={utilisateurId} taches={etat.taches} utilisateurId={utilisateurId} />
        ))}
      {utilisateurId !== undefined && <MonEfficacite id={Number(utilisateurId)} />}
    </Layout>
  );
}

import type { Db } from '../db/erreurs.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { comparerDates, comparerProjetWbs, lireLignesRetenues, type Ligne } from './mes-taches.js';
import type { Parent } from '../charge/chemin.js';
import { lireParentsActivites } from './arbre-wbs.js';
import { projetsVisibles, type Acteur } from './projets.js';
import { estChef } from '../auth/user.js';

/** Planning d'une ressource (lot 6e, D-157) : lecture seule, jamais de charge vendue. */
export interface LignePlanning {
  assignation_id: number;
  projet: { id: number; code: string; nom: string } | null;
  activite: {
    id: number;
    nom: string;
    wbs: string;
    mode: string;
    bornes: { apres: BorneLue; avant: BorneLue } | null;
    /** Activités parentes, de la racine vers le parent direct (D-343) ; vide sans parent. */
    parents: Parent[];
  } | null;
  debut_planifie: string | null;
  fin_planifiee: string | null;
  charge_assignee: number;
  charge_reelle: number;
  reste_a_faire: number;
  drapeaux: string[];
}

/** Borne d'une activité étalée : élément du même projet que l'activité (SPEC §3). */
interface BorneLue {
  id: number;
  nom: string;
}

export interface PlanningRessource {
  ressource: { id: number; nom: string; actif: boolean };
  lignes: LignePlanning[];
}

/** `null` si l'utilisateur n'existe pas. */
export async function lirePlanningRessource(
  db: Db,
  acteur: Acteur,
  ressourceId: number,
): Promise<PlanningRessource | null> {
  const { rows: u } = await db.query<{ id: number; nom: string; actif: boolean }>(
    `SELECT u.id, ${nomAffiche('u')} AS nom, u.actif FROM utilisateur u WHERE u.id = $1`,
    [ressourceId],
  );
  if (u.length === 0) return null;
  const { rows, info } = await lireLignesRetenues(db, ressourceId);
  const lisibles =
    acteur.role === 'administrateur' || estChef(acteur.role)
      ? null
      : new Set((await projetsVisibles(db, acteur)).map((p) => p.id));
  const masquee = (r: Ligne) => lisibles !== null && !lisibles.has(r.projet_id);
  const modes = await lireModes(
    db,
    rows.filter((r) => !masquee(r)).map((r) => r.activite_id),
  );
  const parents = await lireParentsActivites(
    db,
    rows.filter((r) => !masquee(r)).map((r) => r.activite_id),
  );
  // Ordre total : date ; lignes lisibles (code, projet, rang WBS) avant les masquées (assignation_id).
  rows.sort((x, y) => {
    const d = comparerDates(x.debut_planifie, y.debut_planifie);
    if (d !== 0) return d;
    const mx = masquee(x);
    const my = masquee(y);
    if (mx !== my) return mx ? 1 : -1;
    if (mx) return x.assignation_id - y.assignation_id;
    return comparerProjetWbs(x, y, info);
  });
  return {
    ressource: u[0]!,
    lignes: rows.map((r) => {
      const cache = masquee(r);
      const mode = cache ? null : modes.get(r.activite_id);
      // Le mode d'une activité lue est toujours lu avec la ligne (D-312) : l'absence est une erreur, non un repli.
      if (!cache && !mode) throw new Error(`Mode de l'activité ${r.activite_id} non lu.`);
      return {
        assignation_id: r.assignation_id,
        projet: cache ? null : { id: r.projet_id, code: r.code, nom: r.projet_nom },
        activite: cache
          ? null
          : {
              id: r.activite_id,
              nom: r.activite_nom,
              wbs: info(r).wbs,
              ...mode!,
              parents: parents.get(r.activite_id) ?? [],
            },
        debut_planifie: r.debut_planifie,
        fin_planifiee: r.fin_planifiee,
        charge_assignee: r.charge_assignee,
        charge_reelle: r.charge_reelle,
        reste_a_faire: r.reste_a_faire,
        drapeaux: cache ? [] : r.drapeaux,
      };
    }),
  };
}

/**
 * Mode et bornes des activités lisibles (D-311) : bornes nommées seulement en mode ETAL, deux bornes présentes ;
 * une borne est du même projet que son activité (§3), donc lisible dès que l'activité l'est.
 */
async function lireModes(
  db: Db,
  ids: number[],
): Promise<Map<number, { mode: string; bornes: { apres: BorneLue; avant: BorneLue } | null }>> {
  const { rows } = await db.query<{
    id: number;
    mode: string;
    apres_id: number | null;
    apres_nom: string | null;
    avant_id: number | null;
    avant_nom: string | null;
  }>(
    `SELECT a.id, a.mode, ea.id AS apres_id, ea.nom AS apres_nom, eb.id AS avant_id, eb.nom AS avant_nom
       FROM activite a
       JOIN element e ON e.id = a.id
       -- SEC-40 (D-420) : une borne n'est lue que dans le projet de l'activité
       LEFT JOIN element ea ON ea.id = a.borne_apres_id AND ea.projet_id = e.projet_id
       LEFT JOIN element eb ON eb.id = a.borne_avant_id AND eb.projet_id = e.projet_id
      WHERE a.id = ANY($1::int[])`,
    [ids],
  );
  return new Map(
    rows.map((r) => [
      r.id,
      {
        mode: r.mode,
        bornes:
          r.mode === 'ETAL' &&
          r.apres_id !== null &&
          r.apres_nom !== null &&
          r.avant_id !== null &&
          r.avant_nom !== null
            ? {
                apres: { id: r.apres_id, nom: r.apres_nom },
                avant: { id: r.avant_id, nom: r.avant_nom },
              }
            : null,
      },
    ]),
  );
}

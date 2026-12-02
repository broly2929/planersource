import type { Db } from '../db/erreurs.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { lirePlanning } from './elements.js';
import { projetsVisibles, type Acteur } from './projets.js';
import { elementsAvecRessource } from './sans-ressource.js';

export interface LignePriorite {
  projet: { id: number; code: string; nom: string };
  activite: { id: number; wbs: string; nom: string };
  priorite: number;
  /** D-316 : aucune assignation sur l'activité ni sur une sous-activité. */
  sans_ressource: boolean;
  derniere_modification: {
    quand: string;
    auteur: string;
    ancienne: number;
    nouvelle: number;
  } | null;
}

interface Brute {
  projet_id: number;
  code: string;
  projet_nom: string;
  activite_id: number;
  activite_nom: string;
  priorite: number;
}

interface Derniere {
  activite_id: number;
  quand: string;
  auteur: string;
  ancienne: number;
  nouvelle: number;
}

/**
 * Onglet Priorités (D-313, SPEC « Onglet Priorités ») : activités ouvertes de projets ordinaires
 * ouverts dont la priorité n'est pas 500, dans les projets dont l'utilisateur lit l'historique
 * (`peut_ecrire`, comme `GET /api/projets/:id/historique`). Lecture seule.
 */
export async function lirePriorites(db: Db, user: Acteur): Promise<LignePriorite[]> {
  const lisibles = (await projetsVisibles(db, user)).filter((p) => p.peut_ecrire);
  if (lisibles.length === 0) return [];
  const { rows } = await db.query<Brute>(
    `SELECT p.id AS projet_id, p.code, p.nom AS projet_nom, a.id AS activite_id,
            e.nom AS activite_nom, a.priorite
       FROM activite a
       JOIN element e ON e.id = a.id
       JOIN projet p ON p.id = e.projet_id
      WHERE a.priorite <> 500 AND NOT a.close AND NOT p.est_modele AND p.id = ANY($1)
        AND NOT EXISTS (
          WITH RECURSIVE chaine (id, parent_id, clos) AS (
            SELECT id, parent_id, clos FROM projet WHERE id = p.id
            UNION ALL
            SELECT q.id, q.parent_id, q.clos FROM projet q JOIN chaine c ON q.id = c.parent_id)
          SELECT 1 FROM chaine WHERE clos)
        AND NOT EXISTS (
          WITH RECURSIVE ancetres (id, parent_id) AS (
            SELECT id, parent_id FROM element WHERE id = e.parent_id
            UNION ALL
            SELECT x.id, x.parent_id FROM element x JOIN ancetres c ON x.id = c.parent_id)
          SELECT 1 FROM ancetres JOIN activite ac ON ac.id = ancetres.id WHERE ac.close)`,
    [lisibles.map((p) => p.id)],
  );
  if (rows.length === 0) return [];

  // Une requête pour les dernières modifications de la priorité de toutes les lignes.
  const dernieres = new Map(
    (
      await db.query<Derniere>(
        `SELECT DISTINCT ON (h.entite_id) h.entite_id AS activite_id, h.quand, ${nomAffiche('u')} AS auteur,
                h.ancienne_valeur AS ancienne, h.nouvelle_valeur AS nouvelle
           FROM historique h
           JOIN utilisateur u ON u.id = h.utilisateur_id
          WHERE h.entite = 'activite' AND h.operation = 'modification' AND h.champ = 'priorite'
            AND h.entite_id = ANY($1)
          ORDER BY h.entite_id, h.quand DESC, h.id DESC`,
        [rows.map((r) => r.activite_id)],
      )
    ).rows.map((d) => [d.activite_id, d]),
  );

  // Ordre de projet (SPEC §5.10 point 5) : rangs depuis la racine.
  const arbre = new Map(
    (
      await db.query<{ id: number; parent_id: number | null; rang: number }>(
        'SELECT id, parent_id, rang FROM projet',
      )
    ).rows.map((p) => [p.id, p]),
  );
  const ordreDe = (id: number): number[] => {
    const chemin: number[] = [];
    for (let x: number | null = id; x !== null; x = arbre.get(x)!.parent_id) {
      chemin.push(arbre.get(x)!.rang);
    }
    return chemin.reverse();
  };
  const comparerOrdre = (a: number[], b: number[]): number => {
    for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
      if (a[i] !== b[i]) return (a[i] as number) - (b[i] as number);
    }
    return a.length - b.length;
  };

  // Numéro WBS et rang dans l'ordre WBS, par projet (même calcul que le planning).
  const wbs = new Map<number, Map<number, { wbs: string; ordre: number }>>();
  for (const projetId of new Set(rows.map((r) => r.projet_id))) {
    const planning = await lirePlanning(db, projetId, false);
    wbs.set(projetId, new Map(planning.map((l, i) => [l.id, { wbs: l.wbs, ordre: i }])));
  }
  const avec = await elementsAvecRessource(
    db,
    rows.map((r) => r.projet_id),
  );
  const ordres = new Map([...new Set(rows.map((r) => r.projet_id))].map((id) => [id, ordreDe(id)]));

  return rows
    .map((r) => ({ r, w: wbs.get(r.projet_id)!.get(r.activite_id)! }))
    .sort(
      (x, y) =>
        x.r.priorite - y.r.priorite ||
        comparerOrdre(ordres.get(x.r.projet_id)!, ordres.get(y.r.projet_id)!) ||
        x.r.projet_id - y.r.projet_id ||
        x.w.ordre - y.w.ordre,
    )
    .map(({ r, w }) => {
      const d = dernieres.get(r.activite_id);
      return {
        projet: { id: r.projet_id, code: r.code, nom: r.projet_nom },
        activite: { id: r.activite_id, wbs: w.wbs, nom: r.activite_nom },
        priorite: r.priorite,
        sans_ressource: !avec.has(r.activite_id),
        derniere_modification: d
          ? { quand: d.quand, auteur: d.auteur, ancienne: d.ancienne, nouvelle: d.nouvelle }
          : null,
      };
    });
}

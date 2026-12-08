// Ancien calcul de `GET /api/priorites` (commit 30ad311, `planning/priorites.ts`), recopié tel quel comme référence de
// VOL-3 (D-412 (2)) : la nouvelle lecture doit donner la même réponse, à l'octet. Ne pas modifier.
import type { Db } from '../src/db/erreurs.js';
import { nomAffiche } from '../src/db/utilisateurs.js';
import { lirePlanning } from '../src/planning/elements.js';
import { projetsVisibles, type Acteur } from '../src/planning/projets.js';
import { elementsAvecRessource } from '../src/planning/sans-ressource.js';

interface LignePriorite {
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
export async function lirePrioritesAncien(db: Db, user: Acteur): Promise<LignePriorite[]> {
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

/** Graphe du contrôle de cycle (même forme que `planning/bornes.ts`). */
export interface GrapheReference {
  parents: Map<number, number | null>;
  dependances: { de: number; vers: number }[];
  bornes: { borne: number; activite: number }[];
}

/**
 * Ancien contrôle de cycle (commit 30ad311, `planning/bornes.ts`, `aUnCycle`), recopié tel quel comme référence de
 * CYC-1 (D-412 (4)) : arcs vers chaque descendant du successeur (coût en dépendances × descendants). Ne pas modifier.
 */
export function aUnCycleAncien(g: GrapheReference): boolean {
  const enfants = new Map<number, number[]>();
  for (const [id, p] of g.parents) {
    if (p === null) continue;
    const liste = enfants.get(p);
    if (liste) liste.push(id);
    else enfants.set(p, [id]);
  }
  // SEC-32 et SEC-33 (D-304) : descendants mémoïsés, calculés par une pile explicite ; arcs ajoutés par push
  const memo = new Map<number, number[]>();
  const descendants = (id: number): number[] => {
    const connu = memo.get(id);
    if (connu) return connu;
    const liste: number[] = [];
    const pile = [...(enfants.get(id) ?? [])];
    while (pile.length > 0) {
      const c = pile.pop() as number;
      liste.push(c);
      for (const x of enfants.get(c) ?? []) pile.push(x);
    }
    memo.set(id, liste);
    return liste;
  };
  const succ = new Map<number, number[]>();
  const arc = (de: number, vers: number) => {
    const liste = succ.get(de);
    if (liste) liste.push(vers);
    else succ.set(de, [vers]);
  };
  for (const [id, p] of g.parents) if (p !== null) arc(id, p);
  for (const d of g.dependances) {
    arc(d.de, d.vers);
    for (const x of descendants(d.vers)) arc(d.de, x);
  }
  for (const b of g.bornes) arc(b.borne, b.activite);
  // parcours en profondeur itératif : 1 = en cours, 2 = terminé
  const etat = new Map<number, number>();
  for (const depart of g.parents.keys()) {
    if (etat.has(depart)) continue;
    etat.set(depart, 1);
    const pile: { v: number; i: number }[] = [{ v: depart, i: 0 }];
    while (pile.length > 0) {
      const cadre = pile[pile.length - 1]!;
      const suivants = succ.get(cadre.v) ?? [];
      if (cadre.i < suivants.length) {
        const w = suivants[cadre.i]!;
        cadre.i += 1;
        const e = etat.get(w);
        if (e === 1) return true;
        if (e === undefined) {
          etat.set(w, 1);
          pile.push({ v: w, i: 0 });
        }
        continue;
      }
      etat.set(cadre.v, 2);
      pile.pop();
    }
  }
  return false;
}

import type { Db } from '../db/erreurs.js';
import { nomAffiche } from '../db/utilisateurs.js';
import { lireParentsActivites, lireWbsProjets } from './arbre-wbs.js';
import { projetsVisibles, type Acteur } from './projets.js';
import { elementsAvecRessource } from './sans-ressource.js';

export interface LignePriorite {
  projet: { id: number; code: string; nom: string };
  /** `chemin` (D-426) : activités ancêtres de la racine au parent direct, [] au premier niveau. */
  activite: {
    id: number;
    wbs: string;
    nom: string;
    chemin: { id: number; wbs: string; nom: string }[];
  };
  priorite: number;
  /** D-426 : noms affichés des ressources de l'activité et de ses sous-activités, ordre alphabétique français. */
  ressources: string[];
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

/** Plafond de la liste (SEC-42, D-412 (3)) : au-delà, les premières lignes dans l'ordre de tri et `tronque`. */
export const PLAFOND_PRIORITES = 1000;

export interface Priorites {
  lignes: LignePriorite[];
  /** Présent seulement si la liste dépasse le plafond (D-412 (3)). */
  tronque?: { total: number; affichees: number };
}

const collation = new Intl.Collator('fr');

/**
 * Noms affichés des ressources assignées à chaque activité demandée, assignation propre seule (D-426, même règle que
 * `sans_ressource`, D-320), en une requête : sans doublon, ordre alphabétique français. Aucun montant ni taux.
 */
async function lireRessources(db: Db, ids: number[]): Promise<Map<number, string[]>> {
  const resultat = new Map<number, string[]>();
  if (ids.length === 0) return resultat;
  const { rows } = await db.query<{ activite_id: number; nom: string }>(
    `SELECT DISTINCT a.activite_id, ${nomAffiche('u')} AS nom
       FROM assignation a
       JOIN utilisateur u ON u.id = a.ressource_id
      WHERE a.activite_id = ANY($1::int[])`,
    [ids],
  );
  for (const r of rows)
    resultat.set(r.activite_id, [...(resultat.get(r.activite_id) ?? []), r.nom]);
  for (const noms of resultat.values()) noms.sort(collation.compare);
  return resultat;
}

/**
 * Onglet Priorités (D-313, SPEC « Onglet Priorités ») : activités ouvertes de projets ordinaires
 * ouverts dont la priorité n'est pas 500, dans les projets dont l'utilisateur lit l'historique
 * (`peut_ecrire`, comme `GET /api/projets/:id/historique`). Lecture seule, à faire dans un seul instantané
 * (`enInstantane`, SEC-42). Coût borné (D-412 (3)) : projets fermés et activités sous une activité close calculés
 * une fois ; WBS lu pour les seuls projets des lignes retenues ; au plus `PLAFOND_PRIORITES` lignes.
 */
export async function lirePriorites(
  db: Db,
  user: Acteur,
  plafond = PLAFOND_PRIORITES,
): Promise<Priorites> {
  const lisibles = (await projetsVisibles(db, user)).filter((p) => p.peut_ecrire);
  if (lisibles.length === 0) return { lignes: [] };
  const { rows: toutes } = await db.query<Brute>(
    `WITH RECURSIVE
       chaine (projet_id, ancetre_id) AS (
         SELECT id, id FROM projet WHERE id = ANY($1)
         UNION
         SELECT c.projet_id, p.parent_id FROM chaine c JOIN projet p ON p.id = c.ancetre_id
          WHERE p.parent_id IS NOT NULL),
       fermes AS (
         SELECT DISTINCT c.projet_id FROM chaine c JOIN projet p ON p.id = c.ancetre_id WHERE p.clos),
       sous_close (id) AS (
         SELECT e.id FROM element e JOIN activite a ON a.id = e.id
          WHERE a.close AND e.projet_id = ANY($1)
         UNION
         SELECT x.id FROM element x JOIN sous_close s ON x.parent_id = s.id)
     SELECT p.id AS projet_id, p.code, p.nom AS projet_nom, a.id AS activite_id,
            e.nom AS activite_nom, a.priorite
       FROM activite a
       JOIN element e ON e.id = a.id
       JOIN projet p ON p.id = e.projet_id
      WHERE a.priorite <> 500 AND NOT a.close AND NOT p.est_modele AND p.id = ANY($1)
        AND NOT EXISTS (SELECT 1 FROM fermes f WHERE f.projet_id = p.id)
        AND NOT EXISTS (SELECT 1 FROM sous_close s WHERE s.id = e.parent_id)`,
    [lisibles.map((p) => p.id)],
  );
  if (toutes.length === 0) return { lignes: [] };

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
  const ordres = new Map(
    [...new Set(toutes.map((r) => r.projet_id))].map((id) => [id, ordreDe(id)]),
  );
  // Tri sans le WBS : priorité, ordre de projet, projet. Le WBS ne départage que les lignes d'un même projet et
  // d'une même priorité : les lignes retenues sont celles dont la clé ne dépasse pas celle de la dernière ligne
  // sous le plafond (son groupe entier, départagé ensuite par le WBS).
  const cle = (x: Brute, y: Brute): number =>
    x.priorite - y.priorite ||
    comparerOrdre(ordres.get(x.projet_id)!, ordres.get(y.projet_id)!) ||
    x.projet_id - y.projet_id;
  toutes.sort(cle);
  const limite = toutes[Math.min(plafond, toutes.length) - 1]!;
  const rows = toutes.filter((r) => cle(r, limite) <= 0);
  const projets = [...new Set(rows.map((r) => r.projet_id))];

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

  // Numéro WBS et rang dans l'ordre WBS des seuls projets retenus (même calcul que le planning, SEC-46).
  const wbs = await lireWbsProjets(db, projets);
  const avec = await elementsAvecRessource(db, projets);
  const ids = rows.map((r) => r.activite_id);
  const chemins = await lireParentsActivites(db, ids);
  const ressources = await lireRessources(db, ids);

  const lignes = rows
    .map((r) => ({ r, w: wbs.get(r.activite_id)! }))
    .sort((x, y) => cle(x.r, y.r) || x.w.ordre - y.w.ordre)
    .slice(0, plafond)
    .map(({ r, w }) => {
      const d = dernieres.get(r.activite_id);
      return {
        projet: { id: r.projet_id, code: r.code, nom: r.projet_nom },
        activite: {
          id: r.activite_id,
          wbs: w.wbs,
          nom: r.activite_nom,
          chemin: chemins.get(r.activite_id) ?? [],
        },
        priorite: r.priorite,
        ressources: ressources.get(r.activite_id) ?? [],
        sans_ressource: !avec.has(r.activite_id),
        derniere_modification: d
          ? { quand: d.quand, auteur: d.auteur, ancienne: d.ancienne, nouvelle: d.nouvelle }
          : null,
      };
    });
  return toutes.length > plafond
    ? { lignes, tronque: { total: toutes.length, affichees: lignes.length } }
    : { lignes };
}

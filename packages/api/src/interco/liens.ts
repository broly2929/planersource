import type { Db } from '../db/erreurs.js';
import { enregistrer } from '../planning/historique.js';

/**
 * Liens d'un élément vers un jalon ou un projet d'une autre instance (SPEC §14 points 5 et 6, D-535, D-536). Tout est lu
 * dans la dernière copie : aucune requête vers l'autre instance.
 */

export interface LienDistant {
  id: number;
  element_id: number;
  nature: 'jalon' | 'projet';
  instance_id: number;
  distant_id: number;
  delai: number;
}

/** Lien et ce que la dernière copie dit de son autre extrémité ; null si elle n'y est plus. */
export interface LienDistantLu extends LienDistant {
  instance: string;
  drapeaux: string[];
  code: string | null;
  nom: string | null;
  /** Jalon seulement. */
  date: string | null;
  lue_le: string | null;
  /** Projet seulement ; réel et reste : sous-projets donnés compris. */
  debut: string | null;
  fin: string | null;
  reel: number | null;
  reste: number | null;
}

/**
 * Projets des copies des instances `sélection` (requête d'identifiants). Un identifiant répété dans une copie n'est lu
 * qu'une fois : il rendrait l'entrée du moteur invalide.
 */
const projetsDistants = (selection: string): string => `
  SELECT DISTINCT ON (i.id, p.id) i.id AS instance_id, p.*
    FROM instance_distante i
    CROSS JOIN LATERAL jsonb_to_recordset(i.copie->'projets')
      AS p (id int, parent_id int, code text, nom text, debut date, fin date, reel numeric, reste numeric, jalons jsonb)
   WHERE i.id IN (${selection})
   ORDER BY i.id, p.id`;

/** Liens des éléments des projets donnés, par id. */
export async function lireLiensDistants(
  db: Db,
  projetIds: readonly number[],
): Promise<LienDistantLu[]> {
  const { rows } = await db.query<LienDistantLu>(
    `WITH RECURSIVE liens AS MATERIALIZED (
       SELECT l.* FROM lien_distant l JOIN element e ON e.id = l.element_id WHERE e.projet_id = ANY($1)),
     projets AS MATERIALIZED (${projetsDistants('SELECT instance_id FROM liens')}),
     jalons AS (
       SELECT DISTINCT ON (p.instance_id, j.id) p.instance_id, p.code, j.*
         FROM projets p CROSS JOIN LATERAL jsonb_to_recordset(p.jalons) AS j (id int, nom text, date date)
        ORDER BY p.instance_id, j.id, p.id),
     sous (lien_id, instance_id, id) AS (
       SELECT l.id, p.instance_id, p.id FROM liens l
         JOIN projets p ON p.instance_id = l.instance_id AND p.id = l.distant_id
        WHERE l.nature = 'projet'
       UNION
       SELECT s.lien_id, p.instance_id, p.id FROM sous s
         JOIN projets p ON p.instance_id = s.instance_id AND p.parent_id = s.id),
     charges AS (
       SELECT s.lien_id, sum(p.reel) AS reel, sum(p.reste) AS reste
         FROM sous s JOIN projets p ON p.instance_id = s.instance_id AND p.id = s.id
        GROUP BY s.lien_id)
     SELECT l.id, l.element_id, l.nature, l.instance_id, i.nom AS instance, l.distant_id, l.delai, l.drapeaux,
            COALESCE(j.code, p.code) AS code, COALESCE(j.nom, p.nom) AS nom, j.date, i.lue_le,
            p.debut, p.fin, c.reel, c.reste
       FROM liens l JOIN instance_distante i ON i.id = l.instance_id
       LEFT JOIN jalons j ON l.nature = 'jalon' AND j.instance_id = l.instance_id AND j.id = l.distant_id
       LEFT JOIN projets p ON l.nature = 'projet' AND p.instance_id = l.instance_id AND p.id = l.distant_id
       LEFT JOIN charges c ON c.lien_id = l.id
      ORDER BY l.id`,
    [projetIds],
  );
  return rows;
}

/** Vrai si la dernière copie de l'instance contient le jalon ou le projet. */
async function distantConnu(db: Db, l: Omit<LienDistant, 'id' | 'element_id'>): Promise<boolean> {
  const { rows } = await db.query<{ connu: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM instance_distante i
         CROSS JOIN LATERAL jsonb_array_elements(i.copie->'projets') AS p
        WHERE i.id = $1
          AND CASE WHEN $3 = 'projet' THEN p->'id' = to_jsonb($2::int)
                   ELSE p->'jalons' @> jsonb_build_array(jsonb_build_object('id', $2::int)) END) AS connu`,
    [l.instance_id, l.distant_id, l.nature],
  );
  return rows[0]!.connu;
}

const COLONNES = 'id, element_id, nature, instance_id, distant_id, delai';

export async function lireLienDistant(
  db: Db,
  id: number,
): Promise<(LienDistant & { projet_id: number }) | null> {
  const { rows } = await db.query<LienDistant & { projet_id: number }>(
    `SELECT l.id, l.element_id, l.nature, l.instance_id, l.distant_id, l.delai, e.projet_id
       FROM lien_distant l JOIN element e ON e.id = l.element_id WHERE l.id = $1`,
    [id],
  );
  return rows[0] ?? null;
}

/** Dans une transaction, l'élément verrouillé. Lien déjà posé, ou projet déjà relié : erreur 23505. */
export async function creerLienDistant(
  db: Db,
  par: number,
  projetId: number,
  l: Omit<LienDistant, 'id'>,
): Promise<LienDistant | 'distant_inconnu' | 'mode_incompatible'> {
  if (l.nature === 'projet') {
    const { rows } = await db.query<{ mode: string }>('SELECT mode FROM activite WHERE id = $1', [
      l.element_id,
    ]);
    if (rows[0]?.mode !== 'EQUIPE') return 'mode_incompatible';
  }
  // l'instance ne peut plus être supprimée avant la fin de la transaction
  await db.query('SELECT 1 FROM instance_distante WHERE id = $1 FOR KEY SHARE', [l.instance_id]);
  if (!(await distantConnu(db, l))) return 'distant_inconnu';
  const { rows } = await db.query<LienDistant>(
    `INSERT INTO lien_distant (element_id, nature, instance_id, distant_id, delai)
     VALUES ($1, $2, $3, $4, $5) RETURNING ${COLONNES}`,
    [l.element_id, l.nature, l.instance_id, l.distant_id, l.delai],
  );
  const cree = rows[0]!;
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'lien_distant',
    avant: null,
    apres: cree,
    projetId,
  });
  return cree;
}

/** Dans une transaction : supprime les liens des éléments (ou le seul lien `id`), chacun historisé dans son projet. */
export async function supprimerLiensDistants(
  db: Db,
  par: number,
  cible: { id: number } | { elements: readonly number[] },
): Promise<void> {
  const [condition, valeur] =
    'id' in cible ? ['l.id = $1', cible.id] : ['l.element_id = ANY($1::int[])', cible.elements];
  const { rows } = await db.query<LienDistant & { projet_id: number }>(
    `DELETE FROM lien_distant l USING element e
      WHERE e.id = l.element_id AND ${condition}
      RETURNING l.id, l.element_id, l.nature, l.instance_id, l.distant_id, l.delai, e.projet_id`,
    [valeur],
  );
  for (const { projet_id: projetId, ...avant } of rows.sort((a, b) => a.id - b.id)) {
    await enregistrer(db, {
      utilisateurId: par,
      entite: 'lien_distant',
      avant,
      apres: null,
      projetId,
    });
  }
}

/** Charge des projets distants reliés à une activité EQUIPE, en centièmes, par activité (SPEC §14 point 6). */
export async function lireChargesDistantes(
  db: Db,
  projetIds: readonly number[],
): Promise<Map<number, number>> {
  const { rows } = await db.query(
    `SELECT 1 FROM lien_distant l JOIN element e ON e.id = l.element_id
      WHERE l.nature = 'projet' AND e.projet_id = ANY($1) LIMIT 1`,
    [projetIds],
  );
  if (rows.length === 0) return new Map();
  return new Map(
    (await lireLiensDistants(db, projetIds))
      .filter((l) => l.nature === 'projet')
      .map((l) => [l.element_id, Math.round(((l.reel ?? 0) + (l.reste ?? 0)) * 100)]),
  );
}

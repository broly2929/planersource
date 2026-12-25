import { createHash, randomBytes } from 'node:crypto';
import type { Db } from '../db/erreurs.js';
import { enregistrer } from '../planning/historique.js';
import { verrouillerAuteur } from '../planning/projets.js';

/** Jetons donnés à d'autres instances (SPEC §14 point 1, D-533). Le jeton n'est jamais gardé, seulement son empreinte. */
export interface JetonInstance {
  id: number;
  nom: string;
  expire_le: string;
  cree_le: string;
  dernier_usage: string | null;
  projets: { id: number; code: string; nom: string }[];
}

const PREFIXE = 'psi_';
export const FORME_JETON = /^psi_[A-Za-z0-9_-]{43}$/;

export const empreinteJeton = (jeton: string): string =>
  createHash('sha256').update(jeton).digest('hex');

export async function lireJetons(db: Db, id?: number): Promise<JetonInstance[]> {
  const { rows } = await db.query<JetonInstance>(
    `SELECT j.id, j.nom, j.expire_le, j.cree_le, j.dernier_usage,
            COALESCE((SELECT jsonb_agg(jsonb_build_object('id', p.id, 'code', p.code, 'nom', p.nom)
                                       ORDER BY p.code, p.id)
                        FROM jeton_instance_projet l JOIN projet p ON p.id = l.projet_id
                       WHERE l.jeton_id = j.id), '[]') AS projets
       FROM jeton_instance j
      WHERE $1::int IS NULL OR j.id = $1
      ORDER BY lower(j.nom), j.id`,
    [id ?? null],
  );
  return rows;
}

/** Trace d'un jeton dans l'historique : jamais le jeton ni son empreinte. */
const trace = (j: JetonInstance) => ({
  id: j.id,
  nom: j.nom,
  expire_le: j.expire_le,
  projets: j.projets.map((p) => p.id),
});

/** Dans une transaction. null si un des projets n'est pas un projet racine ordinaire. */
export async function creerJeton(
  db: Db,
  par: number,
  d: { nom: string; expire_le: string; projets: number[] },
): Promise<(JetonInstance & { jeton: string }) | null> {
  await verrouillerAuteur(db, par);
  const ids = [...new Set(d.projets)];
  const { rowCount } = await db.query(
    `SELECT 1 FROM projet WHERE id = ANY($1) AND parent_id IS NULL AND NOT est_modele
      ORDER BY id FOR SHARE`,
    [ids],
  );
  if (rowCount !== ids.length) return null;
  const jeton = `${PREFIXE}${randomBytes(32).toString('base64url')}`;
  const { rows } = await db.query<{ id: number }>(
    'INSERT INTO jeton_instance (nom, jeton_hash, expire_le) VALUES ($1, $2, $3) RETURNING id',
    [d.nom, empreinteJeton(jeton), d.expire_le],
  );
  const id = rows[0]!.id;
  await db.query(
    'INSERT INTO jeton_instance_projet (jeton_id, projet_id) SELECT $1, unnest($2::int[])',
    [id, ids],
  );
  const cree = (await lireJetons(db, id))[0]!;
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'jeton_instance',
    avant: null,
    apres: trace(cree),
  });
  return { ...cree, jeton };
}

/** Dans une transaction. Faux si le jeton n'existe pas. */
export async function revoquerJeton(db: Db, par: number, id: number): Promise<boolean> {
  await verrouillerAuteur(db, par);
  const avant = (await lireJetons(db, id))[0];
  const { rowCount } = await db.query('DELETE FROM jeton_instance WHERE id = $1', [id]);
  if (!avant || !rowCount) return false;
  await enregistrer(db, {
    utilisateurId: par,
    entite: 'jeton_instance',
    avant: trace(avant),
    apres: null,
  });
  return true;
}

/** Jeton de l'en-tête `Authorization: Bearer …`, ou null s'il est absent ou mal formé. */
export function jetonDeEntete(entete: string | undefined): string | null {
  const jeton = /^Bearer ([^\s]+)$/i.exec(entete ?? '')?.[1];
  return jeton !== undefined && FORME_JETON.test(jeton) ? jeton : null;
}

/** Identifiant du jeton valide ce jour (dernier jour compris), dernier usage daté ; sinon null. */
export async function utiliserJeton(db: Db, jeton: string, jour: string): Promise<number | null> {
  const { rows } = await db.query<{ id: number }>(
    `UPDATE jeton_instance SET dernier_usage = now()
      WHERE jeton_hash = $1 AND expire_le >= $2::date RETURNING id`,
    [empreinteJeton(jeton), jour],
  );
  return rows[0]?.id ?? null;
}

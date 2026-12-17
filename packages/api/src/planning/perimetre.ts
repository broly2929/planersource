import type { Db } from '../db/erreurs.js';

/*
 * Périmètre d'un contrôleur de gestion (D-433, SPEC §2 « Rôle contrôleur de gestion, API (controleur-1, D-433) »,
 * point 2) : projets racines désignés par l'administrateur, et leurs sous-projets à toute profondeur.
 */

export interface Perimetre {
  projets: number[];
  peut_enregistrer_arretes: boolean;
}

/** Projets ordinaires du périmètre (racines et descendants) ; vide sans réglage. */
export async function idsPerimetre(db: Db, utilisateurId: number): Promise<Set<number>> {
  const { rows } = await db.query<{ id: number }>(
    `WITH RECURSIVE p (id) AS (
       SELECT pr.id FROM controleur_perimetre c JOIN projet pr ON pr.id = c.projet_id
        WHERE c.utilisateur_id = $1 AND NOT pr.est_modele
       UNION
       SELECT e.id FROM projet e JOIN p ON e.parent_id = p.id WHERE NOT e.est_modele)
     SELECT id FROM p`,
    [utilisateurId],
  );
  return new Set(rows.map((r) => r.id));
}

/** Réglage tel qu'enregistré : racines triées, case (faux sans réglage). */
export async function lirePerimetre(db: Db, utilisateurId: number): Promise<Perimetre> {
  const { rows: p } = await db.query<{ projet_id: number }>(
    'SELECT projet_id FROM controleur_perimetre WHERE utilisateur_id = $1 ORDER BY projet_id',
    [utilisateurId],
  );
  const { rows: r } = await db.query<{ peut_enregistrer_arretes: boolean }>(
    'SELECT peut_enregistrer_arretes FROM controleur_reglage WHERE utilisateur_id = $1',
    [utilisateurId],
  );
  return {
    projets: p.map((x) => x.projet_id),
    peut_enregistrer_arretes: r[0]?.peut_enregistrer_arretes ?? false,
  };
}

/** Vrai si l'administrateur a permis au contrôleur d'enregistrer des arrêtés (point 6). */
export async function peutEnregistrerArretes(db: Db, utilisateurId: number): Promise<boolean> {
  return (await lirePerimetre(db, utilisateurId)).peut_enregistrer_arretes;
}

/**
 * Remplace le réglage (l'appelant ouvre la transaction). Renvoie `projet_inconnu` si un identifiant n'est pas un
 * projet ordinaire existant ; rien n'est alors écrit.
 */
export async function ecrirePerimetre(
  db: Db,
  utilisateurId: number,
  p: Perimetre,
): Promise<Perimetre | 'projet_inconnu'> {
  const ids = [...new Set(p.projets)].sort((a, b) => a - b);
  const { rows } = await db.query<{ id: number }>(
    'SELECT id FROM projet WHERE id = ANY($1::int[]) AND NOT est_modele FOR KEY SHARE',
    [ids],
  );
  if (rows.length !== ids.length) return 'projet_inconnu';
  await db.query('DELETE FROM controleur_perimetre WHERE utilisateur_id = $1', [utilisateurId]);
  await db.query(
    `INSERT INTO controleur_perimetre (utilisateur_id, projet_id)
     SELECT $1, unnest($2::int[])`,
    [utilisateurId, ids],
  );
  await db.query(
    `INSERT INTO controleur_reglage (utilisateur_id, peut_enregistrer_arretes) VALUES ($1, $2)
     ON CONFLICT (utilisateur_id) DO UPDATE SET peut_enregistrer_arretes = EXCLUDED.peut_enregistrer_arretes`,
    [utilisateurId, p.peut_enregistrer_arretes],
  );
  return { projets: ids, peut_enregistrer_arretes: p.peut_enregistrer_arretes };
}

import type { Db } from '../db/erreurs.js';

/** Réglage d'un contrôleur de gestion (D-513, SPEC §2 « lecture de tout (controleur-4, D-513) », point 5). */
export interface ReglageControleur {
  peut_enregistrer_arretes: boolean;
}

/** Réglage enregistré ; faux sans réglage. */
export async function lireReglage(db: Db, utilisateurId: number): Promise<ReglageControleur> {
  const { rows } = await db.query<ReglageControleur>(
    'SELECT peut_enregistrer_arretes FROM controleur_reglage WHERE utilisateur_id = $1',
    [utilisateurId],
  );
  return rows[0] ?? { peut_enregistrer_arretes: false };
}

/** Remplace le réglage (l'appelant ouvre la transaction). */
export async function ecrireReglage(
  db: Db,
  utilisateurId: number,
  r: ReglageControleur,
): Promise<ReglageControleur> {
  await db.query(
    `INSERT INTO controleur_reglage (utilisateur_id, peut_enregistrer_arretes) VALUES ($1, $2)
     ON CONFLICT (utilisateur_id) DO UPDATE SET peut_enregistrer_arretes = EXCLUDED.peut_enregistrer_arretes`,
    [utilisateurId, r.peut_enregistrer_arretes],
  );
  return r;
}

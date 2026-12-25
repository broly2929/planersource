import type pg from 'pg';
import { transaction } from '../db/transaction.js';
import type { Db } from '../db/erreurs.js';
import { enregistrer } from './historique.js';
import { lireLignesRetenues } from './mes-taches.js';

/** Motifs de refus d'une suppression (SPEC §2 « Suppression d'un utilisateur » point 2) ; seuls les motifs présents. */
export interface MotifsBlocage {
  chef_projet?: { id: number; code: string; nom: string }[];
  reste_a_faire?: {
    activites: {
      id: number;
      wbs: string;
      nom: string;
      projet_id: number;
      projet_code: string;
      reste: number;
    }[];
    total: number;
  };
  feuille_soumise?: { lundi: string }[];
}

export type ResultatSuppression =
  | { statut: 'ok'; jetons: string[] }
  | { refus: 'introuvable' | 'soi_meme' | 'dernier_administrateur' }
  | { refus: 'utilisateur_bloque'; motifs: MotifsBlocage };

/** Motifs de blocage de l'utilisateur ; objet vide si rien ne bloque. */
export async function motifsDeBlocage(db: Db, id: number): Promise<MotifsBlocage> {
  const motifs: MotifsBlocage = {};
  const projets = await db.query<{ id: number; code: string; nom: string }>(
    'SELECT id, code, nom FROM projet WHERE chef_id = $1 ORDER BY lower(code), code, id',
    [id],
  );
  if (projets.rows.length > 0) motifs.chef_projet = projets.rows;

  // Activités ouvertes avec du reste à faire (mêmes activités ouvertes que Mes tâches, D-148 (10)).
  const { rows, info } = await lireLignesRetenues(db, id);
  const ouvertes = rows
    .filter((r) => Number(r.reste_a_faire) > 0)
    .sort(
      (x, y) =>
        x.code.toLowerCase().localeCompare(y.code.toLowerCase()) ||
        x.projet_id - y.projet_id ||
        info(x).ordre - info(y).ordre,
    );
  if (ouvertes.length > 0) {
    const activites = ouvertes.map((r) => ({
      id: r.activite_id,
      wbs: info(r).wbs,
      nom: r.activite_nom,
      projet_id: r.projet_id,
      projet_code: r.code,
      reste: Number(r.reste_a_faire),
    }));
    const total = Math.round(activites.reduce((s, a) => s + a.reste * 100, 0)) / 100;
    motifs.reste_a_faire = { activites, total };
  }

  const feuilles = await db.query<{ lundi: string }>(
    `SELECT lundi::text AS lundi FROM feuille_temps
      WHERE ressource_id = $1 AND statut = 'soumise' ORDER BY lundi`,
    [id],
  );
  if (feuilles.rows.length > 0) motifs.feuille_soumise = feuilles.rows;
  return motifs;
}

/**
 * Supprime logiquement un utilisateur (SPEC §2 « Suppression d'un utilisateur » points 1 et 2) dans une transaction.
 * Refus dans l'ordre : inconnu ou déjà supprimé, soi-même, dernier administrateur actif, motifs de blocage ; rien n'est
 * écrit sur un refus. `jetons` : hachages des sessions supprimées (à retirer du cache d'origine).
 */
export async function supprimerUtilisateur(
  pool: pg.Pool,
  par: number,
  id: number,
): Promise<ResultatSuppression> {
  return transaction(pool, async (db) => {
    // Verrou sur les administrateurs actifs : sérialise avec les modifications concurrentes (comme PATCH).
    const admins = await db.query<{ id: number }>(
      "SELECT id FROM utilisateur WHERE role = 'administrateur' AND actif AND supprime_le IS NULL ORDER BY id FOR UPDATE",
    );
    const cible = await db.query<{ id: number; nom: string; role: string; actif: boolean }>(
      'SELECT id, nom, role, actif FROM utilisateur WHERE id = $1 AND supprime_le IS NULL FOR UPDATE',
      [id],
    );
    const avant = cible.rows[0];
    if (!avant) return { refus: 'introuvable' as const };
    if (id === par) return { refus: 'soi_meme' as const };
    if (avant.role === 'administrateur' && avant.actif && admins.rows.length <= 1) {
      return { refus: 'dernier_administrateur' as const };
    }
    const motifs = await motifsDeBlocage(db, id);
    if (Object.keys(motifs).length > 0) return { refus: 'utilisateur_bloque' as const, motifs };

    await db.query(
      `UPDATE utilisateur
          SET supprime_le = now(), actif = false, login = NULL, email = NULL, mot_de_passe_hash = NULL,
              langue = NULL, mode_affichage = NULL
        WHERE id = $1`,
      [id],
    );
    const sessions = await db.query<{ jeton_hash: string }>(
      'DELETE FROM session WHERE utilisateur_id = $1 RETURNING jeton_hash',
      [id],
    );
    // Modèles de vue du Pilotage (SPEC §12.7 point 24, D-354) : supprimés avec l'utilisateur, sans historique.
    await db.query('DELETE FROM modele_vue WHERE compte = $1', [id]);
    // Vues de l'onglet « Sur mesure » (SPEC §12.8 point 9, D-508) : de même.
    await db.query('DELETE FROM vue_sur_mesure WHERE compte = $1', [id]);
    // SEC-150 (D-435) : périmètre et case d'un contrôleur de gestion effacés (suppression logique, pas de cascade).
    await db.query('DELETE FROM controleur_perimetre WHERE utilisateur_id = $1', [id]);
    await db.query('DELETE FROM controleur_reglage WHERE utilisateur_id = $1', [id]);
    // Champs libres (SPEC §3, D-497 point 2) : données personnelles, effacées avec la personne.
    await db.query('DELETE FROM valeur_champ_libre WHERE utilisateur_id = $1', [id]);
    const objet = { id, nom: avant.nom, role: avant.role };
    await enregistrer(db, { utilisateurId: par, entite: 'utilisateur', avant: objet, apres: null });
    return { statut: 'ok' as const, jetons: sessions.rows.map((s) => s.jeton_hash) };
  });
}

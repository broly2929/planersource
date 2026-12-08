import type { Db } from '../db/erreurs.js';

/** Attente maximale du verrou du graphe de planification (décision du porteur, D-412 (0)). */
export const DELAI_VERROU_GRAPHE_MS = 5000;

/** Message du refus 503 quand le verrou n'est pas obtenu dans le délai (D-412 (0)). */
export const CALCUL_EN_COURS = 'Calcul en cours, réessayez';

/** Le verrou du graphe n'a pas été obtenu dans le délai : 503, la transaction est annulée (SEC-41, D-412 (4)). */
export class ErreurCalculEnCours extends Error {
  constructor() {
    super(CALCUL_EN_COURS);
    this.name = 'ErreurCalculEnCours';
  }
}

/**
 * Verrou global du graphe de planification (SEC-32, D-304 (2)) : pose de borne, dépendance, déplacement, création
 * sous un parent. Les déclencheurs `element_controles` et `dependance_controles` le prennent aussi ; chaque chemin
 * d'écriture le prend d'abord ici, avec un délai (SEC-41, D-412 (4)) : `lock_timeout` posé pour cette seule attente,
 * puis remis à la valeur par défaut du serveur (`TO DEFAULT`, et non à une valeur locale posée avant : aucun autre code
 * n'en pose) ; au-delà, `ErreurCalculEnCours`. Une même transaction le reprend sans attendre.
 */
export async function verrouillerGraphe(db: Db): Promise<void> {
  try {
    // trois instructions en un seul aller-retour (protocole simple, sans paramètre)
    await db.query(
      `SET LOCAL lock_timeout = ${DELAI_VERROU_GRAPHE_MS};
       SELECT pg_advisory_xact_lock(hashtext('planning_graphe'));
       SET LOCAL lock_timeout TO DEFAULT`,
    );
  } catch (err) {
    // 55P03 lock_not_available : délai dépassé
    if ((err as { code?: unknown }).code === '55P03') throw new ErreurCalculEnCours();
    throw err;
  }
}

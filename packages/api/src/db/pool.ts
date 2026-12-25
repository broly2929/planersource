import pg from 'pg';

/** Attente maximale d'une connexion libre (SEC-120, D-519) : au-delà, 503. */
export const DELAI_CONNEXION_MS = 10000;

/** Connexions au plus : 12 pour les travaux lourds (calculs, bilans, comparaisons, sur mesure), 8 pour le reste (SEC-203). */
export const CONNEXIONS_MAX = 20;

export function createPool(connectionString: string): pg.Pool {
  return new pg.Pool({
    connectionString,
    max: CONNEXIONS_MAX,
    connectionTimeoutMillis: DELAI_CONNEXION_MS,
  });
}

import type pg from 'pg';

/** Pool ou client de transaction : les fonctions de création n'ouvrent jamais de transaction. */
export type Db = Pick<pg.Pool, 'query'>;

interface ErreurPg {
  code?: string;
  constraint?: string;
}

const pgErr = (err: unknown): ErreurPg => (err ?? {}) as ErreurPg;

export const estDoublon = (err: unknown): boolean => pgErr(err).code === '23505';
export const estReference = (err: unknown): boolean =>
  pgErr(err).code === '23503' || pgErr(err).code === '23001';
export const estContrainte = (err: unknown, nom?: string): boolean =>
  pgErr(err).code === '23514' && (nom === undefined || pgErr(err).constraint === nom);
/** Transaction annulée par la base parce qu'une autre la bloque ou l'a devancée : elle peut être rejouée (D-519). */
export const estRejouable = (err: unknown): boolean =>
  pgErr(err).code === '40P01' || pgErr(err).code === '40001';
/** Aucune connexion obtenue dans le délai du pool (messages de `pg-pool`, sans code). */
export const estSansConnexion = (err: unknown): boolean =>
  err instanceof Error &&
  (err.message === 'timeout exceeded when trying to connect' ||
    err.message === 'Connection terminated due to connection timeout');

/** Message du refus 503 quand la base est trop sollicitée. */
export const SERVICE_OCCUPE = 'Service occupé';

/** Verrou d'un projet racine non obtenu dans le délai : 503, la transaction est annulée (SEC-133, D-519). */
export class ErreurServiceOccupe extends Error {
  constructor() {
    super(SERVICE_OCCUPE);
    this.name = 'ErreurServiceOccupe';
  }
}
export const nomContrainte = (err: unknown): string | undefined => pgErr(err).constraint;

import { createHash } from 'node:crypto';
import {
  libellesEffectifs,
  MONNAIE_DEFAUT,
  type Couleurs,
  type Libelles,
  type LibellesPropres,
} from '@planersource/engine';
import type pg from 'pg';
import type { Langue } from '../langue/index.js';

/**
 * Paramètres de l'instance en mémoire (SPEC §8 « Paramètres (param, D-374) » point 0, D-376).
 * Lus une fois en base à la première utilisation, jamais relus par requête ; seule une écriture réussie
 * (PATCH, envoi ou retrait d'un logo) appelle `invalider()`, après la validation de sa transaction.
 * Une seule instance de l'API (déploiement actuel) : un cache par application (`buildApp`).
 */

export type VarianteLogo = 'clair' | 'sombre';
export type TypeImage = 'image/png' | 'image/jpeg' | 'image/webp';

export interface Logo {
  octets: Buffer;
  type: TypeImage;
  version: string;
}

export interface EtatParametres {
  nom_organisation: string | null;
  monnaie: string;
  bandeau_texte: string | null;
  /** AAAA-MM-JJ. */
  bandeau_fin: string | null;
  logo: { clair: Logo | null; sombre: Logo | null };
  /** Couleurs par zone (point 6) ; null = défaut (rendu actuel). */
  couleurs: Couleurs | null;
  /** Libellés propres (point 10) : seuls ceux qui ne sont pas le défaut ; null = les trois défauts. */
  libelles: LibellesPropres | null;
  /** Mois de début de l'exercice fiscal (point 11), 1 (janvier) à 12. */
  exercice_debut: number;
  /** Langue par défaut de l'instance (point 12). */
  langue: Langue;
}

/** Les trois libellés effectifs de l'état (défauts pour les absents). */
export const libellesDeEtat = (e: EtatParametres): Libelles => libellesEffectifs(e.libelles);

export const ETAT_DEFAUT: EtatParametres = {
  nom_organisation: null,
  monnaie: MONNAIE_DEFAUT,
  bandeau_texte: null,
  bandeau_fin: null,
  logo: { clair: null, sombre: null },
  couleurs: null,
  libelles: null,
  exercice_debut: 1,
  langue: 'fr',
};

interface Ligne {
  nom_organisation: string | null;
  monnaie: string;
  bandeau_texte: string | null;
  bandeau_fin: string | null;
  logo_clair: Buffer | null;
  logo_clair_type: TypeImage | null;
  logo_clair_version: string | null;
  logo_sombre: Buffer | null;
  logo_sombre_type: TypeImage | null;
  logo_sombre_version: string | null;
  couleurs: Couleurs | null;
  libelles: LibellesPropres | null;
  exercice_debut: number;
  langue: Langue;
}

export const COLONNES_PARAMETRES = `nom_organisation, monnaie::text AS monnaie, bandeau_texte,
  to_char(bandeau_fin, 'YYYY-MM-DD') AS bandeau_fin, logo_clair, logo_clair_type, logo_clair_version,
  logo_sombre, logo_sombre_type, logo_sombre_version, couleurs, libelles, exercice_debut, langue`;

export function etatDeLigne(l: Ligne): EtatParametres {
  return {
    nom_organisation: l.nom_organisation,
    monnaie: l.monnaie,
    bandeau_texte: l.bandeau_texte,
    bandeau_fin: l.bandeau_fin,
    logo: {
      clair:
        l.logo_clair && l.logo_clair_type && l.logo_clair_version
          ? { octets: l.logo_clair, type: l.logo_clair_type, version: l.logo_clair_version }
          : null,
      sombre:
        l.logo_sombre && l.logo_sombre_type && l.logo_sombre_version
          ? { octets: l.logo_sombre, type: l.logo_sombre_type, version: l.logo_sombre_version }
          : null,
    },
    couleurs: l.couleurs,
    libelles: l.libelles,
    exercice_debut: l.exercice_debut,
    langue: l.langue,
  };
}

export const adresseLogo = (variante: VarianteLogo, logo: Logo | null): string | null =>
  logo ? `/api/parametres/logo/${variante}?v=${logo.version}` : null;

/** Version d'un logo : 16 premiers caractères hexadécimaux du SHA-256 du contenu. */
export const versionLogo = (octets: Buffer): string =>
  createHash('sha256').update(octets).digest('hex').slice(0, 16);

/** Type d'image reconnu par la signature du fichier (jamais par l'extension ni l'en-tête) ; null : refusé. */
export function typeParSignature(o: Buffer): TypeImage | null {
  if (
    o.length >= 8 &&
    o.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
  ) {
    return 'image/png';
  }
  if (o.length >= 3 && o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return 'image/jpeg';
  if (
    o.length >= 12 &&
    o.toString('latin1', 0, 4) === 'RIFF' &&
    o.toString('latin1', 8, 12) === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

export interface CacheParametres {
  /** État courant ; une seule lecture en base tant que `invalider()` n'a pas été appelé. */
  lire(): Promise<EtatParametres>;
  /** À appeler après la validation d'une écriture réussie. */
  invalider(): void;
}

export function creerCacheParametres(pool: pg.Pool): CacheParametres {
  let etat: EtatParametres | null = null;
  let enCours: Promise<EtatParametres> | null = null;
  // Une lecture lancée avant une invalidation ne remplit pas le cache (valeur déjà périmée).
  let generation = 0;
  return {
    lire() {
      if (etat) return Promise.resolve(etat);
      if (!enCours) {
        const g = generation;
        enCours = pool
          .query<Ligne>(`SELECT ${COLONNES_PARAMETRES} FROM parametres WHERE id = 1`)
          .then(({ rows }) => {
            const lu = rows[0] ? etatDeLigne(rows[0]) : ETAT_DEFAUT;
            if (g === generation) etat = lu;
            return lu;
          })
          .finally(() => {
            if (g === generation) enCours = null;
          });
      }
      return enCours;
    },
    invalider() {
      generation += 1;
      etat = null;
      enCours = null;
    },
  };
}

/**
 * Libellés renommables par l'administrateur (SPEC §8 « Paramètres (param, D-374) » point 10, D-400). Fonctions pures :
 * le vocabulaire interne (« OTP »), les clés d'API et les colonnes de base ne changent pas, seul l'affichage suit.
 */

export const CLES_LIBELLES = ['realise', 'reste', 'code_imputation', 'terminaison'] as const;
export type CleLibelle = (typeof CLES_LIBELLES)[number];
export type Libelles = Record<CleLibelle, string>;
/** Libellés propres enregistrés : seuls ceux qui ne sont pas le défaut. */
export type LibellesPropres = Partial<Record<CleLibelle, string | null | undefined>>;

export const LIBELLES_DEFAUT: Libelles = {
  realise: 'Réalisé',
  reste: 'Reste',
  code_imputation: "Code d'imputation",
  terminaison: 'Terminaison',
};

export const LONGUEUR_MAX_LIBELLE = 40;

/** Les quatre libellés effectifs : le propre s'il existe, sinon le défaut. */
export function libellesEffectifs(propres: LibellesPropres | null | undefined): Libelles {
  return {
    realise: propres?.realise ?? LIBELLES_DEFAUT.realise,
    reste: propres?.reste ?? LIBELLES_DEFAUT.reste,
    code_imputation: propres?.code_imputation ?? LIBELLES_DEFAUT.code_imputation,
    terminaison: propres?.terminaison ?? LIBELLES_DEFAUT.terminaison,
  };
}

/**
 * Remplace `{realise}`, `{reste}`, `{code_imputation}` et `{terminaison}` d'un gabarit par les libellés effectifs.
 * `{terminaison_milieu}` : le libellé de terminaison au milieu d'une phrase (« Écart à <terminaison> ») : le défaut
 * « Terminaison » y reste « terminaison » (SPEC §8 point 10 c, D-402), un libellé choisi est repris tel quel.
 */
export function libelleDerive(gabarit: string, libelles: Libelles): string {
  return gabarit.replace(
    /\{(realise|reste|code_imputation|terminaison|terminaison_milieu)\}/g,
    (_m, cle: CleLibelle | 'terminaison_milieu') => {
      if (cle !== 'terminaison_milieu') return libelles[cle];
      return libelles.terminaison === LIBELLES_DEFAUT.terminaison
        ? libelles.terminaison.toLowerCase()
        : libelles.terminaison;
    },
  );
}

/** Texte rogné de 1 à 40 points de code, sans caractère de contrôle ni de format Unicode (Cc, Cf : CR, LF, NUL,
 * espaces de largeur nulle, marques de direction) ; null si refusé (D-401). */
export function normaliserLibelle(texte: string): string | null {
  if (/[\p{Cc}\p{Cf}]/u.test(texte)) return null;
  const t = texte.trim();
  const n = Array.from(t).length;
  return n >= 1 && n <= LONGUEUR_MAX_LIBELLE ? t : null;
}

/** Les quatre libellés doivent être distincts sans tenir compte de la casse (accents conservés). */
export function verifierLibelles(libelles: Libelles): { code: 'libelles_doublon' } | null {
  const vus = new Set(CLES_LIBELLES.map((c) => libelles[c].toLowerCase()));
  return vus.size === CLES_LIBELLES.length ? null : { code: 'libelles_doublon' };
}

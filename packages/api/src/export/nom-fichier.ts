// Nom de fichier des exports (SEC-11, D-407) : en-tête `Content-Disposition` sans caractère hors ASCII sûr.

/** Nom ASCII assaini : tout caractère hors `[A-Za-z0-9._-]` est remplacé par `_`. */
export function nomAscii(nom: string): string {
  return nom.replace(/[^A-Za-z0-9._-]/g, '_');
}

/** Encodage en pourcentage de la forme étendue (RFC 8187) : `encodeURIComponent` plus `' ( ) *`. */
function encoderEtendu(nom: string): string {
  return encodeURIComponent(nom).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * En-tête d'une pièce jointe : `filename` ASCII assaini ; si l'assainissement change le nom, `filename*=UTF-8''`
 * porte le nom d'origine encodé. Un nom déjà sûr (chiffres, tirets, lettres) donne l'en-tête d'avant, à l'octet.
 */
export function enteteFichier(nom: string): string {
  const ascii = nomAscii(nom);
  const base = `attachment; filename="${ascii}"`;
  return ascii === nom ? base : `${base}; filename*=UTF-8''${encoderEtendu(nom)}`;
}

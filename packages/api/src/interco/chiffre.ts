import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

/** Chiffrement du jeton d'une instance distante (SPEC §14 point 3) : AES-256-GCM, clé tirée de `SESSION_SECRET`. */

const cle = (secret: string): Buffer =>
  Buffer.from(hkdfSync('sha256', secret, '', 'planersource/interco/jeton', 32));

export function chiffrer(secret: string, texte: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', cle(secret), iv);
  const corps = Buffer.concat([c.update(texte, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), corps]).toString('base64');
}

/** null si le texte a été chiffré avec un autre secret, ou modifié. */
export function dechiffrer(secret: string, chiffre: string): string | null {
  try {
    const b = Buffer.from(chiffre, 'base64');
    const d = createDecipheriv('aes-256-gcm', cle(secret), b.subarray(0, 12), {
      authTagLength: 16,
    });
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch {
    return null;
  }
}

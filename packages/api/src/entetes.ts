// En-têtes de sécurité HTTP (SEC-8, D-410 (1)) et contrôle de l'origine des écritures (SEC-9, D-410 (3)).
// Posés à la main : aucune dépendance. Seule lecture par requête : quelques en-têtes.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Contenu des scripts en ligne (sans attribut `src`) d'un document HTML. */
export function scriptsEnLigne(html: string): string[] {
  return [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)].map((m) => m[1]!);
}

/** Source CSP d'un script en ligne : son empreinte sha256, recalculée à chaque démarrage depuis le fichier servi. */
export function empreinteScript(contenu: string): string {
  return `'sha256-${createHash('sha256').update(contenu).digest('base64')}'`;
}

/**
 * Politique de contenu (D-410 (1)). Le script de mode d'index.html est autorisé par son empreinte, lue dans le
 * index.html du build servi (jamais recopiée à la main). Assouplissements : `img-src` admet `blob:` et `data:`
 * (aperçus de logo) ; `style-src-elem` admet `unsafe-inline` (voir plus bas, D-410 « Choix à ratifier »).
 */
export function politiqueContenu(dossierWeb: string | undefined): string {
  const index = dossierWeb ? join(dossierWeb, 'index.html') : undefined;
  const html = index && existsSync(index) ? readFileSync(index, 'utf8') : '';
  const empreintes = scriptsEnLigne(html).map(empreinteScript);
  return [
    "default-src 'self'",
    ['script-src', "'self'", ...empreintes].join(' '),
    "style-src 'self'",
    // Radix (react-remove-scroll, blocage du défilement d'un dialogue) injecte un élément <style> dont le contenu
    // varie : ni empreinte ni nonce stables. Les éléments seuls l'admettent ; les attributs `style` du HTML restent
    // refusés (React pose les styles par le CSSOM, non concerné).
    "style-src-elem 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "connect-src 'self'",
    "font-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

/** En-têtes posés sur toute réponse de l'API et sur le front servi. */
export function entetesSecurite(dossierWeb: string | undefined): Record<string, string> {
  return {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': politiqueContenu(dossierWeb),
  };
}

const METHODES_SURES = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Origine d'une écriture refusée (SEC-9) : `Sec-Fetch-Site` à `cross-site` ou `same-site` ; à défaut de cet
 * en-tête, `Origin` présent et différent de l'hôte réel (`host` : en-tête `Host` reçu, jamais `X-Forwarded-Host`,
 * même avec `trustProxy` : SEC-117, D-413 (2)). Sans aucun des deux (outils, scripts) : acceptée.
 */
export function origineRefusee(
  methode: string,
  entetes: { 'sec-fetch-site'?: string | undefined; origin?: string | undefined },
  hote: string,
): boolean {
  if (METHODES_SURES.has(methode)) return false;
  const site = entetes['sec-fetch-site'];
  if (site !== undefined) return site === 'cross-site' || site === 'same-site';
  const origine = entetes.origin;
  if (origine === undefined) return false;
  try {
    return new URL(origine).host.toLowerCase() !== hote.toLowerCase();
  } catch {
    return true;
  }
}

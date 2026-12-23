import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';

export interface Config {
  databaseUrl: string;
  port: number;
  sessionSecret: string;
  nodeEnv: string;
  /** Cookie de session « secure » (D-139 (2)) : COOKIE_SECURE « 1 » ou « 0 » ; absent → selon nodeEnv. */
  cookieSecure?: boolean;
  /**
   * Frontal de confiance (D-140 (3), D-410 (4)) : TRUST_PROXY = nombre de sauts (« 1 » : l'adresse est la dernière
   * de X-Forwarded-For, ajoutée par le frontal), ou adresse(s) / réseau(x) du frontal ; faux sinon.
   */
  trustProxy?: boolean | number | string;
  /** Niveau du journal (SEC-6, D-371) : LOG_LEVEL, `info` par défaut ; absent (tests) : journal silencieux. */
  logLevel?: string;
}

/** Niveaux de journal acceptés par Pino (LOG_LEVEL). */
export const NIVEAUX_JOURNAL = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

const niveauValide = (v: string | undefined): v is string =>
  v !== undefined && NIVEAUX_JOURNAL.includes(v);

/** Adresse IP ou réseau CIDR (`10.0.0.0/8`). */
function adresseOuReseau(v: string): boolean {
  const [adresse, prefixe, ...reste] = v.split('/');
  if (reste.length > 0 || adresse === undefined || isIP(adresse) === 0) return false;
  if (prefixe === undefined) return true;
  const max = isIP(adresse) === 4 ? 32 : 128;
  return /^\d+$/.test(prefixe) && Number(prefixe) <= max;
}

/** TRUST_PROXY : entier > 0 (sauts), liste d'adresses ou de réseaux séparés par des virgules, sinon faux. */
export function lireTrustProxy(valeur: string | undefined): boolean | number | string {
  const v = valeur?.trim() ?? '';
  if (/^\d+$/.test(v)) return Number(v) > 0 ? Number(v) : false;
  const elements = v.split(',').map((e) => e.trim());
  return v !== '' && elements.every(adresseOuReseau) ? elements.join(',') : false;
}

/**
 * Accès à la base sous Docker (D-506) : `DATABASE_ACCES_FICHIER`, écrit par le service `role`, donne le compte
 * (1re ligne) et son mot de passe (2e ligne), ajoutés à `DATABASE_URL`. Sans la variable, ou si
 * `DATABASE_URL` porte déjà un compte (serveur externe) : `DATABASE_URL` tel quel.
 */
function urlAvecAcces(databaseUrl: string, fichier: string | undefined): string {
  if (!fichier || new URL(databaseUrl).username) return databaseUrl;
  let contenu: string;
  try {
    contenu = readFileSync(fichier, 'utf8');
  } catch {
    throw new Error(`DATABASE_ACCES_FICHIER illisible : ${fichier}`);
  }
  const [compte, motDePasse] = contenu.split('\n');
  if (!compte || !motDePasse) throw new Error(`DATABASE_ACCES_FICHIER incomplet : ${fichier}`);
  const url = new URL(databaseUrl);
  url.username = encodeURIComponent(compte);
  url.password = encodeURIComponent(motDePasse);
  return url.toString();
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  const sessionSecret = env.SESSION_SECRET;
  if (!databaseUrl) throw new Error('DATABASE_URL est requis');
  if (!sessionSecret) throw new Error('SESSION_SECRET est requis');
  return {
    databaseUrl: urlAvecAcces(databaseUrl, env.DATABASE_ACCES_FICHIER),
    port: Number(env.PORT ?? 8080),
    sessionSecret,
    nodeEnv: env.NODE_ENV ?? 'development',
    trustProxy: lireTrustProxy(env.TRUST_PROXY),
    logLevel: niveauValide(env.LOG_LEVEL) ? env.LOG_LEVEL : 'info',
    ...(env.COOKIE_SECURE === '1' || env.COOKIE_SECURE === '0'
      ? { cookieSecure: env.COOKIE_SECURE === '1' }
      : {}),
  };
}

const SECRET_MODELE = 'changez-moi-au-moins-32-caracteres-aleatoires';
const MOT_DE_PASSE_BASE_MODELE = 'changezmoi';

/** Avertissements au démarrage : valeurs du modèle `.env.production.example` gardées (D-140 (5) (a)). */
export function avertissementsConfiguration(env: NodeJS.ProcessEnv): string[] {
  const messages: string[] = [];
  if (env.SESSION_SECRET === SECRET_MODELE) {
    messages.push(
      'SESSION_SECRET a la valeur du modèle .env.production.example : le remplacer par un secret aléatoire.',
    );
  }
  if (env.POSTGRES_PASSWORD === MOT_DE_PASSE_BASE_MODELE) {
    messages.push(
      'POSTGRES_PASSWORD a la valeur du modèle .env.production.example : le remplacer par un mot de passe propre.',
    );
  }
  // HTTP en clair en production (SEC-4, D-371) : défaut inchangé, avertissement seulement.
  if (env.NODE_ENV === 'production' && env.COOKIE_SECURE === '0') {
    messages.push(
      'COOKIE_SECURE=0 en production : mots de passe et cookie de session circulent en clair. Passer par HTTPS (reverse proxy) et mettre COOKIE_SECURE=1 (docs/installation.md, section 4).',
    );
  }
  if (env.LOG_LEVEL !== undefined && !niveauValide(env.LOG_LEVEL)) {
    messages.push(
      `LOG_LEVEL inconnu (${env.LOG_LEVEL}) : niveau info retenu. Valeurs : ${NIVEAUX_JOURNAL.join(', ')}.`,
    );
  }
  return messages;
}

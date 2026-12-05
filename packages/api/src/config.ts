export interface Config {
  databaseUrl: string;
  port: number;
  sessionSecret: string;
  nodeEnv: string;
  /** Cookie de session « secure » (D-139 (2)) : COOKIE_SECURE « 1 » ou « 0 » ; absent → selon nodeEnv. */
  cookieSecure?: boolean;
  /** Derrière un reverse proxy (D-140 (3)) : TRUST_PROXY « 1 » → l'IP vient de X-Forwarded-For. */
  trustProxy?: boolean;
  /** Niveau du journal (SEC-6, D-371) : LOG_LEVEL, `info` par défaut ; absent (tests) : journal silencieux. */
  logLevel?: string;
}

/** Niveaux de journal acceptés par Pino (LOG_LEVEL). */
export const NIVEAUX_JOURNAL = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];

const niveauValide = (v: string | undefined): v is string =>
  v !== undefined && NIVEAUX_JOURNAL.includes(v);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const databaseUrl = env.DATABASE_URL;
  const sessionSecret = env.SESSION_SECRET;
  if (!databaseUrl) throw new Error('DATABASE_URL est requis');
  if (!sessionSecret) throw new Error('SESSION_SECRET est requis');
  return {
    databaseUrl,
    port: Number(env.PORT ?? 8080),
    sessionSecret,
    nodeEnv: env.NODE_ENV ?? 'development',
    trustProxy: env.TRUST_PROXY === '1',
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

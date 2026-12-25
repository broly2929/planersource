// Journal de l'API (SEC-6, D-371) : Pino, intégré à Fastify (aucune dépendance ajoutée).
import type { FastifyError, FastifyLoggerOptions, FastifyReply, FastifyRequest } from 'fastify';
import { RefusDeplacement } from './planning/deplacer-projet.js';
import {
  ErreurServiceOccupe,
  estRejouable,
  estSansConnexion,
  SERVICE_OCCUPE,
} from './db/erreurs.js';
import { CALCUL_EN_COURS, ErreurCalculEnCours } from './planning/verrou-graphe.js';

/** Destination du journal : tout flux qui reçoit les lignes JSON. */
export interface FluxJournal {
  write(ligne: string): void;
}

/** Champs de mot de passe masqués partout où un corps serait journalisé (aucun corps ne l'est aujourd'hui). */
const CHAMPS_SECRETS = ['mot_de_passe', 'password', 'ancien_mot_de_passe'];

/**
 * Chemins masqués, filet de sécurité : en-têtes d'authentification (plus journalisés, D-372), champs de mot de
 * passe à trois niveaux.
 */
export const CHEMINS_MASQUES = [
  'req.headers.cookie',
  'req.headers.authorization',
  ...CHAMPS_SECRETS.flatMap((c) => [c, `*.${c}`, `*.*.${c}`]),
];

/** Requête journalisée : champs du sérialiseur par défaut de Fastify, sans les en-têtes (D-372). */
function serialiserRequete(req: FastifyRequest) {
  return {
    method: req.method,
    url: req.url,
    host: req.host,
    remoteAddress: req.ip,
    ...(req.socket?.remotePort !== undefined ? { remotePort: req.socket.remotePort } : {}),
  };
}

/** Champs d'une erreur retirés du journal (SEC-89) : `detail` recopie la ligne fautive (hachés, données). */
const CHAMPS_ERREUR_RETIRES = new Set(['detail', 'where', 'internalQuery']);

/** Erreur journalisée : type, message, pile et propriétés propres, sauf celles qui recopient des données. */
function serialiserErreur(err: FastifyError) {
  const sortie: Record<string, unknown> = {
    type: err.constructor?.name ?? 'Error',
    message: err.message,
    stack: err.stack ?? '',
  };
  for (const [cle, valeur] of Object.entries(err))
    if (!CHAMPS_ERREUR_RETIRES.has(cle) && !(cle in sortie)) sortie[cle] = valeur;
  return sortie as { type: string; message: string; stack: string; [cle: string]: unknown };
}

/** Options du journal ; sans niveau (applications de test), journal silencieux. */
export function optionsJournal(
  niveau: string | undefined,
  flux?: FluxJournal,
): FastifyLoggerOptions & { redact: { paths: string[]; censor: string } } {
  return {
    level: niveau ?? 'silent',
    redact: { paths: CHEMINS_MASQUES, censor: '[Redacted]' },
    serializers: { req: serialiserRequete, err: serialiserErreur },
    ...(flux ? { stream: flux } : {}),
  };
}

/**
 * Gestionnaire d'erreurs (SEC-6) : verrou du graphe occupé : 503 « Calcul en cours, réessayez » (D-412 (4)) ; une
 * autre erreur 5xx est journalisée (pile comprise) et répond
 * 500 { erreur: 'Erreur interne' } ; une erreur 4xx est rendue au gestionnaire par défaut de Fastify,
 * qui la renvoie exactement comme avant.
 */
export function gererErreur(error: FastifyError, request: FastifyRequest, reply: FastifyReply) {
  // Verrou du graphe de planification non obtenu dans le délai (SEC-41, D-412 (4)) : 503, journalisé en avertissement.
  if (error instanceof ErreurCalculEnCours) {
    request.log.warn({ req: request }, 'verrou du graphe occupé');
    return reply.code(503).header('Retry-After', '5').send({ erreur: CALCUL_EN_COURS });
  }
  // Base trop sollicitée (D-519) : verrou, connexion ou rejeux épuisés ; rien n'est écrit, la demande peut être refaite.
  if (error instanceof ErreurServiceOccupe || estRejouable(error) || estSansConnexion(error)) {
    request.log.warn({ err: error, req: request }, 'service occupé');
    return reply.code(503).header('Retry-After', '5').send({ erreur: SERVICE_OCCUPE });
  }
  // Élément déplacé dans un autre projet pendant l'écriture (SEC-176, D-503) : routes sans traduction d'erreur.
  if (error instanceof RefusDeplacement) return reply.code(error.statut).send(error.corps());
  const code = error.statusCode ?? (error as { status?: number }).status;
  if (code !== undefined && code >= 400 && code < 500) throw error;
  request.log.error({ err: error, req: request }, 'erreur interne');
  return reply.code(500).send({ erreur: 'Erreur interne' });
}

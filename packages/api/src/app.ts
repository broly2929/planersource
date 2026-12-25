import cookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import type pg from 'pg';
import sirv from 'sirv';
import { creerLimiteur, type Limiteur } from './auth/limiteur.js';
import { verifyPassword } from './auth/password.js';
import { loadUser, type SessionsOrigine } from './auth/session.js';
import type { Config } from './config.js';
import { gererErreur, optionsJournal, type FluxJournal } from './journal.js';
import './db/types.js';
import { absencesRoutes } from './routes/absences.js';
import { affectationsRoutes } from './routes/affectations.js';
import { annuaireRoutes } from './routes/annuaire.js';
import { authRoutes } from './routes/auth.js';
import { assignationsRoutes } from './routes/assignations.js';
import { calculRoutes } from './routes/calcul.js';
import { calendriersRoutes } from './routes/calendriers.js';
import { dependancesRoutes } from './routes/dependances.js';
import { tauxRoutes } from './routes/taux.js';
import { efficacitesRoutes } from './routes/efficacites.js';
import { champsLibresRoutes } from './routes/champs-libres.js';
import { situationsRoutes } from './routes/situations.js';
import { tauxEquipeRoutes } from './routes/taux-equipe.js';
import { tauxDuJourRoutes } from './routes/taux-du-jour.js';
import { equipesRoutes } from './routes/equipes.js';
import { elementsRoutes } from './routes/elements.js';
import { feuillesRoutes } from './routes/feuilles.js';
import { ganttRoutes } from './routes/gantt.js';
import { travailRoutes } from './routes/travail.js';
import { intercoRoutes } from './routes/interco.js';
import { liensDistantsRoutes } from './routes/liens-distants.js';
import { historiqueRoutes } from './routes/historique.js';
import { mesTachesRoutes } from './routes/mes-taches.js';
import { prioritesRoutes } from './routes/priorites.js';
import { exportImputationsRoutes } from './routes/export-imputations.js';
import { exportCoutsRoutes } from './routes/export-couts.js';
import { arretesRoutes } from './routes/arretes.js';
import { parametresRoutes } from './routes/parametres.js';
import { creerCacheParametres, type CacheParametres } from './parametres/cache.js';
import { modelesVueRoutes } from './routes/modeles-vue.js';
import { surMesureRoutes } from './routes/sur-mesure.js';
import { vuesSurMesureRoutes } from './routes/vues-sur-mesure.js';
import { planDeChargeRoutes } from './routes/plan-de-charge.js';
import { ressourcePlanningRoutes } from './routes/ressource-planning.js';
import { projetsRoutes } from './routes/projets.js';
import { referencesRoutes } from './routes/references.js';
import { saisiesRoutes } from './routes/saisies.js';
import { utilisateursRoutes } from './routes/utilisateurs.js';
import { entetesSecurite, origineRefusee } from './entetes.js';
import { lireVersion } from './version.js';
import type { LecteurInstance } from './interco/client.js';
import type { LectureProjets } from './planning/liens-externes.js';
import { CHANGEMENT_MOT_DE_PASSE_REQUIS, doitChangerMotDePasse } from './routes/acces.js';

/** Routes accessibles tant que le changement de mot de passe est requis (D-254) ; login : session périmée. */
const ROUTES_SANS_CHANGEMENT = new Set([
  'GET /api/auth/me',
  'POST /api/auth/logout',
  'POST /api/auth/mot-de-passe',
  'POST /api/auth/login',
  'GET /api/version',
  // Paramètres publics (SPEC §8 point 2) : lisibles sans session ; la lecture du logo aussi.
  'GET /api/parametres/public',
  'GET /api/parametres/logo/clair',
  'GET /api/parametres/logo/sombre',
]);

declare module 'fastify' {
  interface FastifyInstance {
    /** Paramètres de l'instance en mémoire (D-376) : une lecture en base, invalidée par les seules écritures. */
    parametres: CacheParametres;
  }
}

/** Points d'injection des tests des courses (D-420). */
export type PointCourse =
  | 'dependance-creation'
  | 'projet-creation'
  | 'projet-creation-ecriture'
  | 'projet-copie'
  | 'projet-modification'
  | 'projet-modification-ecriture'
  | 'affectation-creation'
  | 'assignation-creation'
  | 'assignation-creation-ecriture'
  | 'assignation-equipe'
  | 'assignation-modification'
  | 'element-deplacement';

export interface AppDeps {
  pool: pg.Pool;
  config: Config;
  /** Date du jour « AAAA-MM-JJ » (D-044) ; défaut : date UTC du serveur. */
  aujourdhui?: () => string;
  /** Attente maximale du verrou de calcul, en millisecondes (D-074 2, D-075 4) ; défaut 10000. */
  delaiVerrouCalcul?: number;
  /** Indicateur « mot de passe d'origine » en mémoire (D-138 (2)) ; fourni par les tests. */
  sessionsOrigine?: SessionsOrigine;
  /** Dossier du web compilé, servi hors /api (D-138 (1) et (6)) ; absent : rien n'est servi. */
  dossierWeb?: string;
  /** Vérification d'un mot de passe contre un hash (D-140 (2)) ; défaut `verifyPassword`. */
  verifierMotDePasse?: (hash: string, motDePasse: string) => Promise<boolean>;
  /** Limiteur des tentatives de connexion (D-140 (3)) ; défaut : un limiteur par `buildApp`. */
  limiteurConnexion?: Limiteur;
  /**
   * Projets que l'utilisateur lit, pour l'autre extrémité d'une dépendance entre projets (D-304 (3)) : point
   * d'injection des tests du masquage seulement ; absent en production (défaut : règle de lecture existante).
   */
  lectureProjets?: LectureProjets;
  /**
   * Écritures concurrentes des tests des courses (D-420) : appelé entre un contrôle et l'écriture qu'il garde, avant la
   * transaction (`point`) ou dans la transaction juste avant l'écriture (`point-ecriture`). Absent en production.
   */
  entreControleEtEcriture?: (point: PointCourse) => Promise<void>;
  /** Lecture d'une autre instance (SPEC §14 point 4) : fournie par les tests ; défaut : client HTTPS. */
  lireInstance?: LecteurInstance;
  /** Destination du journal (SEC-6, D-371) : fournie par les tests qui le capturent ; défaut : sortie standard. */
  fluxJournal?: FluxJournal;
}

/** Sert le web compilé par sirv ; index.html pour toute route hors /api ; /api inconnue → 404 JSON. */
function servirWeb(app: FastifyInstance, dossier: string, entetes: Record<string, string>): void {
  // Cache (D-227 (A)) : index.html et le repli du front sont revalidés (ETag) à chaque affichage ;
  // les fichiers de /assets/, au nom empreint, sont immuables.
  const servir = sirv(dossier, {
    single: true,
    etag: true,
    setHeaders: (res) => res.setHeader('Cache-Control', 'no-cache'),
  });
  // Sous /assets/, jamais de repli sur index.html (D-140 (5) (b)) : fichier absent → 404.
  const servirAssets = sirv(dossier, {
    etag: true,
    setHeaders: (res) => res.setHeader('Cache-Control', 'public, max-age=31536000, immutable'),
  });
  app.setNotFoundHandler((request, reply) => {
    const chemin = request.url.split('?')[0] ?? '';
    const estApi = chemin === '/api' || chemin.startsWith('/api/');
    if (estApi || (request.method !== 'GET' && request.method !== 'HEAD')) {
      return reply.code(404).send({
        message: `Route ${request.method}:${request.url} not found`,
        error: 'Not Found',
        statusCode: 404,
      });
    }
    // Réponse hors Fastify (hijack) : les en-têtes de sécurité sont posés ici, avant sirv.
    for (const [nom, valeur] of Object.entries(entetes)) reply.raw.setHeader(nom, valeur);
    reply.hijack();
    (chemin.startsWith('/assets/') ? servirAssets : servir)(request.raw, reply.raw, () => {
      reply.raw.statusCode = 404;
      reply.raw.end();
    });
  });
}

export function buildApp(deps: AppDeps): FastifyInstance {
  // Un nombre de sauts ou des adresses, jamais « toute la chaîne » (SEC-10, D-410 (4)). Fastify 5 traite un nombre
  // comme « aucun saut de confiance » (fermé par précaution) : le nombre de sauts est donc passé en fonction, qui
  // fait confiance aux `n` derniers sauts (le socket compris) ; l'adresse retenue est celle qui suit le dernier.
  const sauts = deps.config.trustProxy;
  const trustProxy =
    typeof sauts === 'number' ? (_adresse: string, saut: number) => saut < sauts : (sauts ?? false);
  const app = Fastify({
    trustProxy,
    logger: optionsJournal(deps.config.logLevel, deps.fluxJournal),
  });
  // Avant toute route ou extension : toutes en héritent (SEC-6, D-371).
  app.setErrorHandler(gererErreur);
  const sessionsOrigine: SessionsOrigine = deps.sessionsOrigine ?? new Set();
  // En-têtes de sécurité sur toute réponse (SEC-8, D-410 (1)) : calculés une fois au démarrage.
  const entetes = entetesSecurite(deps.dossierWeb);
  const estApi = (url: string): boolean => {
    const chemin = url.split('?')[0] ?? '';
    return chemin === '/api' || chemin.startsWith('/api/');
  };
  app.addHook('onRequest', async (request, reply) => {
    reply.headers(entetes);
    // Contrôle de l'origine des écritures sous /api (SEC-9, D-410 (3)), avant toute lecture du corps.
    if (
      estApi(request.url) &&
      origineRefusee(request.method, request.headers, request.headers.host ?? '')
    ) {
      return reply.code(403).send({ erreur: 'Origine refusée' });
    }
  });
  // Version lue une fois au démarrage (D-231) ; réservée aux personnes connectées (D-410 (2)) : en-tête sur les
  // réponses à une requête authentifiée seulement (`request.user` est posé par le hook preHandler).
  const info = lireVersion();
  app.addHook('onSend', async (request, reply) => {
    if (!estApi(request.url)) return;
    if (request.user) reply.header('X-PlanerSource-Version', info.version);
    // Aucune réponse de l'API (montants, bilans, erreurs) n'est gardée par un cache (SEC-118, D-413 (3)) ; une
    // route qui pose sa propre règle (logo versionné, paramètres publics) la garde.
    if (!reply.hasHeader('cache-control')) reply.header('Cache-Control', 'no-store');
  });
  app.get('/api/version', async (request) => (request.user ? info : { ok: true }));
  app.register(cookie, { secret: deps.config.sessionSecret });
  app.decorateRequest('user', null);
  app.decorate('parametres', creerCacheParametres(deps.pool));
  app.addHook('preHandler', async (request, reply) => {
    // Session lue pour /api seulement (D-140 (5) (c)) : ni fichier statique ni index.html.
    const chemin = request.url.split('?')[0] ?? '';
    if (chemin !== '/api' && !chemin.startsWith('/api/')) return;
    request.user = await loadUser(deps.pool, request, sessionsOrigine);
    // Changement de mot de passe requis (D-254) : contrôle commun à toutes les routes /api, après le
    // 401 (sans session, request.user est nul et la route répond elle-même).
    if (
      doitChangerMotDePasse(request) &&
      !ROUTES_SANS_CHANGEMENT.has(`${request.method} ${chemin}`)
    ) {
      return reply.code(403).send(CHANGEMENT_MOT_DE_PASSE_REQUIS);
    }
  });
  const limiteur = deps.limiteurConnexion ?? creerLimiteur(Date.now);
  const verifier = deps.verifierMotDePasse ?? verifyPassword;
  app.register(async (instance) => authRoutes(instance, deps, sessionsOrigine, limiteur, verifier));
  app.register(async (instance) => utilisateursRoutes(instance, deps, sessionsOrigine));
  app.register(async (instance) => annuaireRoutes(instance, deps));
  app.register(async (instance) => calendriersRoutes(instance, deps));
  app.register(async (instance) => equipesRoutes(instance, deps));
  app.register(async (instance) => tauxRoutes(instance, deps));
  app.register(async (instance) => efficacitesRoutes(instance, deps));
  app.register(async (instance) => situationsRoutes(instance, deps));
  app.register(async (instance) => champsLibresRoutes(instance, deps));
  app.register(async (instance) => tauxEquipeRoutes(instance, deps));
  app.register(async (instance) => tauxDuJourRoutes(instance, deps));
  app.register(async (instance) => absencesRoutes(instance, deps));
  app.register(async (instance) => projetsRoutes(instance, deps));
  app.register(async (instance) => affectationsRoutes(instance, deps));
  app.register(async (instance) => elementsRoutes(instance, deps));
  app.register(async (instance) => dependancesRoutes(instance, deps));
  app.register(async (instance) => assignationsRoutes(instance, deps));
  app.register(async (instance) => historiqueRoutes(instance, deps));
  app.register(async (instance) => calculRoutes(instance, deps));
  app.register(async (instance) => saisiesRoutes(instance, deps));
  app.register(async (instance) => ganttRoutes(instance, deps));
  app.register(async (instance) => travailRoutes(instance, deps));
  app.register(async (instance) => feuillesRoutes(instance, deps));
  app.register(async (instance) => mesTachesRoutes(instance, deps));
  app.register(async (instance) => prioritesRoutes(instance, deps));
  app.register(async (instance) => planDeChargeRoutes(instance, deps));
  app.register(async (instance) => parametresRoutes(instance, deps, sessionsOrigine));
  app.register(async (instance) => arretesRoutes(instance, deps));
  app.register(async (instance) => modelesVueRoutes(instance, deps));
  app.register(async (instance) => surMesureRoutes(instance, deps));
  app.register(async (instance) => vuesSurMesureRoutes(instance, deps));
  app.register(async (instance) => exportImputationsRoutes(instance, deps));
  app.register(async (instance) => exportCoutsRoutes(instance, deps));
  app.register(async (instance) => ressourcePlanningRoutes(instance, deps));
  app.register(async (instance) => referencesRoutes(instance, deps));
  app.register(async (instance) => liensDistantsRoutes(instance, deps));
  app.register(async (instance) => intercoRoutes(instance, deps));
  if (deps.dossierWeb) servirWeb(app, deps.dossierWeb, entetes);
  return app;
}

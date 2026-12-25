# Audit de sécurité

## Audit du 2026-11-27 (premier audit, lot securite, D-272)

- Commit audité : eb9d644 (branche travail).
- Périmètre : dépendances, code (API et web), architecture (Docker, installation sans Docker, sauvegardes, CI, configuration), choix des briques.
- Méthode : lecture du code route par route ; `npm audit` (exécution et outillage) ; `npm run lint:securite` ; `npm view` ; `git grep` et `git log -p` ciblés sur l'historique. Aucun test lancé, aucune base touchée.

### Synthèse

1. Socle sain : sessions par jeton aléatoire haché en base, cookie HttpOnly + SameSite=Lax, argon2id (64 Mio, t=3, p=4), SQL toujours paramétré, contrôle d'accès centralisé (`verdictProjet`) appliqué à chaque route, exports CSV protégés contre l'injection de formules, aucune faille connue dans les dépendances d'exécution, aucun secret dans l'historique git.
2. Un constat haut : le compte initial admin / admin reste utilisable indéfiniment (simple bandeau, aucun changement imposé).
3. Constats moyens : historique de projet qui montre la charge vendue au leader métier ; extension de portée du chef par auto-affectation (taux, auto-validation) ; HTTP en clair par défaut ; rôle PostgreSQL superutilisateur sous Docker ; aucune journalisation ; mot de passe d'un caractère accepté.
4. Constats bas : en-têtes de sécurité absents, CSRF des POST sans corps depuis un site « same-site », confiance totale dans X-Forwarded-For, nom de fichier d'export, CI, sauvegardes, outillage, installation systemd.

### Tableau des constats

| Id | Titre | Gravité | Effort |
| --- | --- | --- | --- |
| SEC-1 | Compte initial admin / admin sans changement imposé | haute | XS |
| SEC-2 | Historique d'un projet : charge vendue visible du leader métier | moyenne | S |
| SEC-3 | Chef de projet : portée étendue par auto-affectation (taux de toute ressource, auto-validation) | moyenne | M |
| SEC-4 | HTTP en clair par défaut (cookie non `Secure`, port exposé sur toutes les interfaces) | moyenne | S |
| SEC-5 | Docker : l'application se connecte avec le superutilisateur PostgreSQL | moyenne | M |
| SEC-6 | Aucune journalisation (journal Fastify désactivé) ; erreurs 500 renvoyées avec le message brut | moyenne | S |
| SEC-7 | Politique de mot de passe : retiré par décision du porteur (D-322) | moyenne | XS |
| SEC-8 | Aucun en-tête de sécurité HTTP ; version exposée sans authentification | basse | S |
| SEC-9 | CSRF : aucun contrôle d'origine ; POST sans corps exploitables depuis un site « same-site » | basse | S |
| SEC-10 | `TRUST_PROXY=1` fait confiance à toute la chaîne X-Forwarded-For | basse | XS |
| SEC-11 | En-tête Content-Disposition construit avec le code du projet | basse | XS |
| SEC-12 | CI : permissions du jeton non restreintes, actions épinglées par étiquette | basse | XS |
| SEC-13 | Sauvegardes non chiffrées, droits par défaut, mot de passe en ligne de commande | basse | S |
| SEC-14 | Outillage : minimatch (modérée) via typescript-eslint | basse | XS |
| SEC-15 | Installation sans Docker : service propriétaire de son code, dépendances de développement installées | basse | S |

### SEC-1 Compte initial admin / admin sans changement imposé

- **Gravité** : haute.
- **Preuve** : `packages/api/src/auth/dev-admin.ts:18-21` (insertion du compte `admin` avec le mot de passe `admin`, sans `doit_changer_mot_de_passe`) ; `packages/api/migrations/016_doit_changer_mot_de_passe.sql:2` (défaut `false`) ; `packages/api/src/auth/dev-admin.ts:54-57` (créé quel que soit `NODE_ENV`) ; `packages/api/src/routes/auth.ts:72-74` (seul effet : l'indicateur `mot_de_passe_origine`, donc un bandeau) ; `docs/installation.md:36-38`. En développement, l'API écoute sur toutes les interfaces (`packages/api/src/server.ts:33`) avec le même compte.
- **Risque** : installation faite, mot de passe jamais changé (le bandeau n'empêche rien) : tout poste du réseau qui atteint le port 8080 se connecte administrateur au premier essai (le limiteur n'intervient qu'après 5 échecs), crée des comptes, lit tous les taux et coûts, modifie les mots de passe.
- **Correction proposée** : poser `doit_changer_mot_de_passe = true` à l'insertion du compte initial (le contrôle commun de `app.ts:114-120` et l'écran `ChangementMotDePasse` existent déjà, D-254). Option plus forte, au choix du porteur : mot de passe initial aléatoire affiché une fois dans le journal de démarrage. Tests sous tag de D-138 à revoir (règle D-031).
- **Effort** : XS.

### SEC-2 Historique d'un projet : charge vendue visible du leader métier

- **Gravité** : moyenne.
- **Preuve** : `packages/api/src/planning/elements.ts:58` (l'instantané d'activité contient `charge_vendue`) ; `packages/api/src/planning/historique.ts:40-49` (exclusions : seulement les dates planifiées, drapeaux, `est_parent`, fériés) ; `packages/api/src/routes/historique.ts:17-19` (renvoie les lignes brutes à quiconque écrit sur le projet, donc au leader, SPEC §2 D-265 point 2 et DR-25).
- **Risque** : le leader métier, qui « ne voit aucun montant de vente » (D-265 (3)), lit dans `GET /api/projets/:id/historique` chaque création et chaque modification de `charge_vendue` (champ, valeur avant, valeur après) : la règle de confidentialité est contournée par une route de lecture permise.
- **Correction proposée** : dans la route, si `voitFinances(user, peutEcrire)` est faux, retirer les lignes de modification dont `champ` vaut `charge_vendue` et la clé `charge_vendue` des objets `avant` et `apres` des créations et suppressions d'activité. Point de SPEC à compléter (D-265 point 3 ne cite pas l'historique).
- **Effort** : S.

### SEC-3 Chef de projet : portée étendue par auto-affectation

- **Gravité** : moyenne (règle de la SPEC, à arbitrer par le porteur).
- **Preuve** : un chef crée un projet dont il est chef (`packages/api/src/routes/projets.ts:179-190`), y affecte toute ressource active (`packages/api/src/routes/affectations.ts:56-62`, seul contrôle : ressource active) ; la portée des taux est « ressource affectée à un projet où il écrit » (`packages/api/src/planning/taux.ts:71-92`), en lecture et en écriture (`packages/api/src/routes/taux.ts:56-57`, SPEC §12.6 point 6). Validation : `packages/api/src/planning/feuilles.ts:447-449` autorise un chef à valider les lignes de ses projets, y compris sur sa propre feuille s'il est ressource.
- **Risque** : tout chef de projet peut lire et modifier le taux journalier de n'importe quelle ressource (taux global, qui change les coûts de tous les projets des autres chefs) en deux requêtes ; un chef ressource peut valider ses propres imputations. Les écritures sont historisées, ce qui limite le risque à un abus de droits interne.
- **Correction proposée** : décision du porteur. Options : (a) écriture des taux propres réservée à l'administrateur ; (b) portée des taux limitée aux affectations faites par un administrateur ou antérieures ; (c) refus de valider sa propre feuille (403), sauf administrateur.
- **Effort** : M.

### SEC-4 HTTP en clair par défaut

- **Gravité** : moyenne.
- **Preuve** : `.env.production.example` (`COOKIE_SECURE=0` par défaut) ; `docker-compose.yml:66-67` (port publié sur toutes les interfaces) ; `docs/installation.md:36` et `:52` (accès `http://<serveur>:<PORT>`, HTTPS présenté comme nécessaire seulement pour Internet) ; `packages/api/src/auth/session.ts:50`.
- **Risque** : sur un réseau local partagé (Wi-Fi, VLAN bureautique), mots de passe et cookie de session circulent en clair ; une capture donne une session valable 12 h.
- **Correction proposée** : documentation : HTTPS recommandé aussi en intranet (proxy avec certificat interne), `COOKIE_SECURE=1` et `PORT=127.0.0.1:8080` présentés comme configuration normale ; `COOKIE_SECURE=0` réservé au premier essai. Option : avertissement au démarrage quand `NODE_ENV=production` et `COOKIE_SECURE=0`, sur le modèle de `avertissementsConfiguration` (`packages/api/src/config.ts:33`).
- **Effort** : S.

### SEC-5 Docker : superutilisateur PostgreSQL

- **Gravité** : moyenne.
- **Preuve** : `docker-compose.yml:44-46` (`POSTGRES_USER` de l'image officielle = superutilisateur) et `:63` (même compte dans `DATABASE_URL` de l'application). L'installation sans Docker crée au contraire un rôle propriétaire non superutilisateur (`docs/installation.md:183-184`).
- **Risque** : aucune injection SQL constatée, mais toute faille future (ou une dépendance compromise) donne les droits superutilisateur : lecture de toutes les bases du serveur, `COPY ... TO PROGRAM` donc exécution de commandes dans le conteneur de la base.
- **Correction proposée** : script d'initialisation du conteneur `db` (`/docker-entrypoint-initdb.d`) qui crée un rôle `planersource` non superutilisateur, propriétaire de la base ; l'application s'y connecte. Le superutilisateur ne sert plus qu'aux sauvegardes et restaurations.
- **Effort** : M.

### SEC-6 Aucune journalisation ; erreurs 500 brutes

- **Gravité** : moyenne.
- **Preuve** : `packages/api/src/app.ts:96` (`Fastify({ trustProxy })`, sans `logger` : journal désactivé) ; aucun `setErrorHandler` dans `packages/api/src`. Le gestionnaire par défaut de Fastify renvoie `message: error.message` pour une erreur 500 (`node_modules/fastify/lib/error-handler.js:110-114`).
- **Risque** : aucune trace des connexions, des échecs, des blocages du limiteur ni des erreurs 500 : une attaque par essais de mots de passe ou un abus de droits ne laisse rien dans `docker compose logs` ni `journalctl`. Une erreur PostgreSQL non prévue renvoie au client son message (noms de tables et de contraintes).
- **Correction proposée** : `logger: { level: 'info', redact: ['req.headers.cookie', 'req.headers.authorization'] }` (Pino, déjà dépendance de Fastify, MIT) ; journal explicite des connexions réussies et échouées (identifiant, IP, jamais le mot de passe) ; `setErrorHandler` qui journalise et répond 500 `{ erreur: 'Erreur interne' }`.
- **Effort** : S.

### SEC-7 Politique de mot de passe : un caractère suffit

**Retiré par décision du porteur (D-322)** : plus aucune longueur minimale ; le risque est accepté.

- **Gravité** : moyenne.
- **Preuve** : `packages/api/src/auth/schemas.ts:5` (`z.string().min(1)`) ; `packages/api/src/routes/auth.ts:32` ; décision D-076.
- **Risque** : mots de passe d'un à quatre caractères possibles ; le limiteur (5 échecs par couple IP et identifiant, 50 par IP, 15 min, en mémoire) ralentit sans empêcher un essai distribué depuis plusieurs postes, et se remet à zéro au redémarrage.
- **Correction proposée** : décision du porteur (D-076 à réviser) : longueur minimale (12 recommandés), sans autre règle de composition ; ou au moins pour le rôle administrateur.
- **Effort** : XS.

### SEC-8 Aucun en-tête de sécurité HTTP ; version exposée

- **Gravité** : basse.
- **Preuve** : aucune occurrence de `helmet`, `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` dans `packages/api/src` ; `packages/api/src/app.ts:67-76` (fichiers servis par sirv sans ces en-têtes) ; `packages/api/src/app.ts:100-106` (`GET /api/version` sans authentification et en-tête `X-PlanerSource-Version`).
- **Risque** : pas de défense en profondeur contre un XSS futur (aucun XSS constaté : pas de `dangerouslySetInnerHTML`, liens construits en interne) ; page encadrable par un site du même domaine (le cookie Lax n'est pas envoyé dans un cadre d'un autre site, d'où la gravité basse) ; version exacte connue de tout poste du réseau.
- **Correction proposée** : `@fastify/helmet` (MIT, 13.2.0, vérifié par `npm view`) ou en-têtes posés à la main : CSP `default-src 'self'; frame-ancestors 'none'` (à valider sur le build Vite), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`. Version : à garder (D-231) ou à réserver aux sessions.
- **Effort** : S.

### SEC-9 CSRF : aucun contrôle d'origine

- **Gravité** : basse.
- **Preuve** : `packages/api/src/auth/session.ts:49` (seule défense : `SameSite=Lax`) ; routes POST sans corps : `packages/api/src/routes/feuilles.ts:89-118` (`soumettre`, `rappeler`, `valider`, `devalider`), `packages/api/src/routes/auth.ts:78` (logout). Fastify accepte `text/plain` par défaut.
- **Risque** : Lax bloque les sites tiers, mais pas un autre site du même domaine enregistrable (autre application intranet, page d'un sous-domaine) : un formulaire auto-soumis y valide ou dévalide une feuille au nom du chef connecté. Les routes à corps JSON sont protégées en pratique (corps texte refusé par zod).
- **Correction proposée** : sur toute méthode autre que GET et HEAD sous `/api`, refuser (403) si `Sec-Fetch-Site` vaut `cross-site` ou `same-site`, ou si `Origin` est présent et différent de l'hôte ; ou exiger `Content-Type: application/json` sur tous les POST.
- **Effort** : S.

### SEC-10 Confiance totale dans X-Forwarded-For

- **Gravité** : basse.
- **Preuve** : `packages/api/src/app.ts:96` (`trustProxy: true` : toute la chaîne est crue, l'adresse retenue est la plus à gauche).
- **Risque** : avec Caddy (documenté) l'en-tête entrant est remplacé, donc sans effet ; derrière un proxy qui ajoute à l'en-tête existant (nginx et `proxy_add_x_forwarded_for`), le client choisit son adresse et contourne le limiteur de connexion.
- **Correction proposée** : `trustProxy: 1` (un seul saut) ou l'adresse du proxy (`'127.0.0.1'`) ; mention dans `docs/installation.md`.
- **Effort** : XS.

### SEC-11 Content-Disposition construit avec le code du projet

- **Gravité** : basse.
- **Preuve** : `packages/api/src/routes/export-couts.ts:26` ; le code n'a d'autre contrainte que non vide (`packages/api/src/routes/projets.ts:32`). Vérification Node : un caractère hors Latin-1 (par exemple « € ») lève `ERR_INVALID_CHAR`, un guillemet passe tel quel.
- **Risque** : export des coûts en 500 pour un projet dont le code contient un tel caractère ; nom de fichier tronqué par un guillemet. Pas d'injection d'en-tête (CR et LF refusés par Node).
- **Correction proposée** : nom ASCII assaini (`[^A-Za-z0-9._-]` remplacé par `_`) plus `filename*=UTF-8''<code encodé>`.
- **Effort** : XS.

### SEC-12 CI : permissions et épinglage

- **Gravité** : basse.
- **Preuve** : `.github/workflows/ci.yml` sans bloc `permissions` ; actions épinglées par étiquette (`actions/checkout@v5`, `actions/setup-node@v5`, `actions/upload-artifact@v6`, lignes 34, 35, 63).
- **Risque** : jeton aux droits par défaut du dépôt ; une étiquette d'action déplacée (compromission de l'éditeur) exécuterait du code dans la CI.
- **Correction proposée** : `permissions: { contents: read }` en tête ; épinglage par SHA complet avec l'étiquette en commentaire.
- **Effort** : XS.

### SEC-13 Sauvegardes

- **Gravité** : basse.
- **Preuve** : `scripts/backup.sh:9-12` (fichier non chiffré, droits issus du umask) ; `scripts/backup.sh:12` et `docs/installation.md:114` (mot de passe dans `DATABASE_URL` en argument, visible dans la liste des processus) ; `docs/installation.md:89` (sauvegardes laissées dans `backups/` sur le serveur).
- **Risque** : un compte local du serveur lit les sauvegardes (hachés des mots de passe, taux, imputations) ou le mot de passe de la base pendant la sauvegarde.
- **Correction proposée** : `umask 077` dans `backup.sh` ; mot de passe par `PGPASSFILE` ou `PGPASSWORD` plutôt que dans l'URL en argument ; chiffrement conseillé pour la copie hors serveur.
- **Effort** : S.

### SEC-14 Outillage : minimatch

- **Gravité** : basse.
- **Preuve** : `npm audit` : 7 vulnérabilités modérées, toutes issues de `minimatch` 7.0.0 à 11.0.0 (GHSA-g3hv-75wg-m249, déni de service) par `@typescript-eslint/typescript-estree` ; `npm audit --omit=dev --json` : 0 vulnérabilité (143 paquets d'exécution).
- **Risque** : outillage de développement seulement (lint), sur des motifs du dépôt : aucun risque en production.
- **Correction proposée** : mise à jour de `typescript-eslint` quand une version corrigée paraît (`npm audit fix` annoncé disponible), puis `npm run licenses` et `npm run sbom`.
- **Effort** : XS.

### SEC-15 Installation sans Docker

- **Gravité** : basse.
- **Preuve** : `docs/installation.md:190-194` (clone, `npm ci` complet et build par l'utilisateur du service) ; unité systemd `docs/installation.md:214-226` sans option de durcissement.
- **Risque** : un processus compromis peut réécrire son propre code (persistance) ; les dépendances de développement et leurs scripts d'installation sont présents sur le serveur.
- **Correction proposée** : code possédé par root ou un autre compte, lecture seule pour le service ; `npm ci --omit=dev` après le build ; `NoNewPrivileges=yes`, `ProtectSystem=strict`, `ProtectHome=yes`, `PrivateTmp=yes` dans l'unité.
- **Effort** : S.

### Points vérifiés sans constat

- Sessions : jeton de 32 octets aléatoires, haché SHA-256 en base (`packages/api/src/auth/session.ts:27-34`), cookie signé, HttpOnly, SameSite=Lax, Path=/, 12 h absolues vérifiées côté serveur (`session.ts:117`) ; nouvelle session à chaque connexion ; suppression à la déconnexion ; toutes les sessions supprimées au changement de mot de passe, de rôle ou à la désactivation par l'administrateur (`packages/api/src/routes/utilisateurs.ts:177-183`) ; autres sessions fermées au changement de son mot de passe (D-254) ; utilisateur inactif refusé à chaque requête.
- Connexion : temps constant (hash de substitution), message unique, limiteur aussi sur le changement de mot de passe ; ancien mot de passe exigé.
- Contrôle d'accès : toutes les routes sous `/api` passent par `requireUser`, `requireAdmin`, `requireFinances` ou `verdictProjet` ; chaque route par identifiant d'objet (activité, jalon, dépendance, affectation, assignation, taux, feuille) remonte au projet ou au propriétaire avant d'agir ; clés étrangères composites (`element_parent_fk`, `dependance_*_fk`, `assignation_affectation_fk`) contre les liens entre projets ; corps `strictObject` partout où des colonnes sont construites (`packages/api/src/planning/projets.ts:195`, `packages/api/src/routes/utilisateurs.ts:171`).
- SQL : requêtes paramétrées ; les fragments interpolés sont des constantes du code.
- Exports CSV : `packages/api/src/export/csv.ts:27-30` préfixe d'une apostrophe les champs qui commencent par `=`, `+`, `-`, `@`, tabulation ou CR, et met entre guillemets.
- Web : aucun `dangerouslySetInnerHTML`, `innerHTML` ni `eval` ; `href` construits par le code ; attributs `title` rendus par React (échappés) ; aucune donnée sensible dans `localStorage`.
- Secrets : `git grep` et `git log -p` (clés privées, jetons, `SESSION_SECRET`, `POSTGRES_PASSWORD`, `ADMIN_PASSWORD`, `DATABASE_URL`) : valeurs de modèle ou de test seulement ; `.env` ignoré par git et par `.dockerignore`.
- Image Docker : deux étapes, `npm ci --omit=dev` à l'exécution, utilisateur `node` non root.

### Dépendances et choix des briques

- Exécution (`npm audit --omit=dev`) : 0 vulnérabilité. Scripts d'installation (`hasInstallScript`) : `argon2` 0.45.2 (exécution, MIT, module natif) ; `esbuild` et `fsevents` (outillage, MIT).
- Briques (`npm view <paquet> version license`) : fastify 5.12.8 MIT, @fastify/cookie 11.1.5 MIT, argon2 0.45.2 MIT, pg 8.23.1 MIT, zod 4.6.7 MIT, react 19.3.1 MIT, toutes à leur dernière version et publiées en 2026 ; sirv 3.0.2 MIT (dernière publication 2025-09, petit module stable, surveillé) ; vite installé 8.3.8, publié 8.4.0 (MIT), outillage.
- Alternatives seulement si besoin : `@node-rs/argon2` 2.2.2 MIT (binaires précompilés, sans compilation à l'installation) ; `@fastify/helmet` 13.2.0 MIT (SEC-8) ; `@fastify/csrf-protection` 8.0.2 MIT (SEC-9, le contrôle d'origine suffit ici). Aucun changement de brique recommandé.

### Analyse statique (`npm run lint:securite`, 422 avertissements)

| Règle | Nombre | Tri |
| --- | --- | --- |
| security/detect-object-injection | 191 | faux positifs : clés issues de schémas zod stricts, de constantes ou d'index numériques (dont `projets.ts:197`, `utilisateurs.ts:173`, `historique.ts:91-92`, `plan-de-charge.ts:203-238`) |
| security/detect-non-literal-fs-filename | 178 | faux positifs : chemins calculés par le code (migrations, `.env`, `web/dist`, scripts et tests), aucune entrée utilisateur |
| security/detect-non-literal-regexp | 43 | faux positifs : tests et scripts, motifs construits par le code |
| security/detect-unsafe-regex | 10 | faux positifs : `packages/web/src/couts.ts:26` et `:35`, `gantt/vendu.ts:15`, `imputations/logique.ts:48` et les tests ; motifs ancrés sans quantificateurs imbriqués ambigus, sur des saisies courtes |

Aucun vrai positif. 68 avertissements portent sur `packages/api/src` et `packages/web/src`, le reste sur les tests, e2e et scripts.

### Suites données (D-272, D-273)

- SEC-1 : corrigé (029a2f9, tests SECT-4 et SECT-5, SPEC §8 « Changement de mot de passe » point 7) : hors développement, le compte initial est créé avec `doit_changer_mot_de_passe` vrai. Le compte de développement (D-071, `NODE_ENV=development`) reste admin / admin sans changement imposé. Aucun test sous tag de D-138 n'a dû être révisé (INST-5 à INST-7 verts, e2e avec `INITIAL_ADMIN=0`).
- SEC-2 à SEC-15 : au backlog (docs/backlog.md, en tête), aucun critique ni haut ; SEC-2, SEC-3 et SEC-7 ont été décidés et corrigés dans securite-2 (D-274).

### Suites données (D-274, lot securite-2)

Décisions du porteur (2026-11-27) :
- SEC-2 : corrigé dans le lot securite-2 (SPEC §8 securite-2 point 1, SC2-1 à SC2-3). `charge_vendue` est le seul champ financier historisé d'un projet.
- SEC-3 : ni validation de sa propre feuille (sauf l'administrateur), ni modification de son propre taux par le chef ; le reste de l'écriture des taux par le chef est inchangé (D-258). Options (b) du constat non retenue (SPEC §8 securite-2 points 2 et 3, SC2-4 à SC2-8).
- SEC-7 : 12 caractères au moins, sans autre règle de composition (SPEC §8 securite-2 point 4, SC2-9 à SC2-16).

Passe @securite sur le diff 28f862a..HEAD (lot securite-2) : aucun bloquant, SEC-2, SEC-3 et SEC-7 sans contournement trouvé (historique, `agir` de feuilles.ts, routes de taux, contrôle de longueur à la création, au PATCH, au changement et à `create-admin`). Constats bas, au backlog :
- SEC-16 : pas de longueur maximale de mot de passe (`auth/schemas.ts`, login `auth.ts:25`) ; corps jusqu'à 1 Mo haché par argon2.
- SEC-17 : sans objet depuis D-322 (plus de longueur minimale).
- SEC-18 : mots de passe de démonstration prévisibles ; vérifier qu'aucune documentation de déploiement ne propose `npm run demo` en production (`exigerBaseDemo` protège déjà).
  - Fait (D-406, 2026-12-08) : les bases de démonstration (`npm run demo`, `npm run demo:bl`) ont des mots de passe prévisibles (`admin` / `admin`, `<identifiant>-demonstration`) et ne doivent jamais être exposées sur un réseau ; changement d'un mot de passe : « Changer mon mot de passe » (son compte) ou « Modifier <nom> » (administrateur) ; recréer la base rétablit les mots de passe d'origine. Documentation : docs/installation.md, section 10. Le compte `admin` / `admin` par défaut, les jeux de démonstration et leurs mots de passe ne sont pas touchés.
- SEC-19 : un chef ressource ne fait valider sa feuille que par un autre chef ou l'administrateur ; blocage possible si le projet n'a qu'un chef (signalé en recette).
- SEC-20 (information) : deux chefs peuvent se valider et se fixer mutuellement leurs taux.
- Non relus : `export-couts`, `couts-pilotage`, `export-imputations` (contrôle d'accès dans les services) ; un test de non-régression leader est à envisager.

### Passe @securite, lot absences (D-276), 2026-11-28, commit 7043a74

Diff 942d0cc..7043a74 (packages/api, packages/web), relu sans exécution. Aucune dépendance modifiée. Droits conformes à SPEC §4 « Absences et charge depuis le taux », point 7 : écriture (administrateur, leader, la ressource pour elle-même, le chef via `ressourcesEnPortee`), lecture (rôle ressource limité aux siennes) ; pas d'IDOR par `:id`, `ressource_id`, `du` ni `au` ; corps zod stricts ; requêtes paramétrées ; historique `absence` réservé à l'administrateur ; `charge_depuis_taux` contrôlé après `verdictProjet`, refus sous verrou. Le 404 qui précède le 403 en lecture est voulu par la SPEC ; l'annuaire expose déjà les identifiants. Aucun bloquant.

- SEC-21 (moyenne, S) : durée d'une absence non bornée ; `joursAbsence` dépliait toute la période et le calcul lisait sans borne de fin : une absence jusqu'en 9999 pouvait bloquer tous les calculs de l'instance. Corrigé dans le lot : dépliage limité à la période demandée, horizon du calcul comme fin, regroupement par ressource (commit « fix: … SEC-21 »). Durée maximale d'une absence : à décider par le porteur (backlog). → absences-suite (D-278 : 366 jours au plus, décision du porteur ; preuve a posteriori du dépliage borné).
- SEC-22 (basse, XS) : `ecrireFeuille` ne verrouille pas la ligne utilisateur ; une feuille et une absence enregistrées en même temps peuvent laisser du réel sur un jour d'absence (points 4 et 5). Correction proposée : `FOR UPDATE` sur l'utilisateur cible. Backlog.
- SEC-23 (basse, XS) : cohérence d'un PATCH d'absence vérifiée hors transaction, non revérifiée après la fusion sous verrou ; en cas de concurrence, erreur 500 au lieu de 400, données protégées par les CHECK. Correction proposée : revérifier dans `modifierAbsence`. Backlog.

### Passe @securite, lot absences-suite (D-278), 2026-11-28, commit 82c9aee

Diff ee5e513..82c9aee (packages/api, packages/web, e2e/package.json), relu sans exécution de test. `npm audit --omit=dev` : 0 vulnérabilité ; `npm audit` : 7 modérées, inchangées (SEC-14) ; `npm run licenses` : conforme (132 paquets d'exécution, 179 d'outillage de développement). `argon2` 0.45.2 (MIT) déclaré en outillage de développement des e2e : même copie que l'API, aucun nouveau paquet. Le disponible du plan de charge net des absences n'élargit pas la lecture (rôle ressource refusé, 403 ; les autres rôles lisaient déjà les absences, SPEC §4 point 7) ; dépliage limité aux 12 mois ; export CSV purement numérique. Le dialogue « Modifier l'assignation » du Gantt et de l'Accueil lit une route existante, soumise aux droits, sans nouvelle écriture. Aucun bloquant.

- SEC-21 : clos (0bf5117 pour le dépliage borné, 389c768 pour la durée maximale de 366 jours contrôlée dans la transaction sur l'état fusionné ; preuves ASU-1 à ASU-4, packages/api/test/absences-suite.test.ts ; ASU-1 et ASU-2 rouges sur 7043a74).
- SEC-22 : au backlog, inchangé (verrou sur la feuille, pas sur l'utilisateur).
- SEC-23 : au backlog, inchangé ; le contrôle de durée ne le couvre pas (état fusionné incohérent : durée négative, erreur 500 par la contrainte `absence_fin_apres_debut`).
- SEC-24 (basse, XS) : durée maximale contrôlée par l'application seule (packages/api/src/planning/absences.ts, aucune contrainte dans packages/api/migrations/020_absence.sql) ; les absences de plus de 366 jours antérieures au lot restent en base (modifier seulement leur motif est refusé, 422, conforme au point 21). Correction proposée : migration `CHECK (fin - debut <= 365) NOT VALID`, après comptage des lignes qui dépassent. Backlog.

### Passe @securite, lot absences-grille (D-280), 2026-11-28, commit d6f94f3

Diff a1e11bd..d6f94f3 (packages/api, packages/web, e2e), relu sans exécution de test. Aucun bloquant. `GET /api/absences/grille` : 401 puis 403 (rôle ressource) puis 400, `mois` validé par expression régulière (2000-01 à 2099-12), requêtes paramétrées, deux requêtes quel que soit le nombre de ressources (pas de N+1), champs `id, nom, equipe_id, peut_ecrire, jours_non_ouvres` (ni login, ni email, ni calendrier, ni capacité), `peut_ecrire` cohérent avec `peutEcrireAbsences`. `GET /api/absences` inchangée.

- SEC-25 (basse, XS) : motifs et dates des absences lisibles par tout chef de projet et tout leader (SPEC §4 point 7, voulu) ; risque accepté, à décider par le porteur (masquer le motif hors administrateur). Backlog.
- SEC-26 (basse, XS) : `GET /api/absences` sans `du` ni `au` renvoie toutes les absences, sans pagination ; l'écran passe toujours `du` et `au`. Backlog.
- SEC-27 (basse, XS) : la requête de la grille compare `to_char(f.jour, 'YYYY-MM') = $1`, sans emploi possible d'un index ; sans effet à ce volume. Correction : bornes de dates. Backlog.

### Passe @securite, lot corrections-1 (D-283), 2026-11-28, commit d250db8

Diff 4bc5733..d250db8 (packages/api/src, packages/api/migrations, packages/web/src), relu sans exécution de test. Aucun nouveau constat de gravité moyenne ou plus ; aucun cycle de verrous (ordre : utilisateur, `feuille_temps`, assignations triées ; `agir` ne verrouille que `feuille_temps`) ; ordres de refus 401, 400, 404, 403 inchangés.

- SEC-22 : clos. `ecrireFeuille` verrouille la ligne utilisateur cible (`lireRessource(db, cible, true)`) après les contrôles de droits, comme `creerAbsence` et `modifierAbsence`. Preuve : COR-1 (rouge puis vert), COR-2.
- SEC-23 : clos. `controler()` revérifie fin ≥ début et demi-journée sur un seul jour sous verrou ; 400 `Données invalides`, jamais 500. Preuve : COR-3, COR-4.
- SEC-24 : clos. Migration 022, `CHECK (fin - debut <= 365) NOT VALID` ; elle s'applique aussi aux mises à jour d'une ligne ancienne de plus de 366 jours (refus 422 par l'application avant la base). `VALIDATE CONSTRAINT` : décision ultérieure du porteur. Preuve : COR-5, ASU-1-r1, ASU-2-r1.
- SEC-26 : clos. `du` et `au` obligatoires, 400 sinon ; le front passe `BORNES_LECTURE`. Réserve informative XS : aucun plafond de plage ni pagination ; une absence postérieure à 2099 n'apparaît pas dans les deux écrans de lecture par ressource. Preuve : COR-6.
- SEC-27 : clos. Bornes de dates liées (`$1::date`, `$1::date + interval '1 month'`), `mois` validé à la route. Preuve : AGT-1 à AGT-5 verts sans révision.

### Passe ordre-projets-1 (D-287), 2026-11-28, commit 16442f5

Diff 8fdf7e0..16442f5 (packages/api, packages/engine), relu sans exécution de test. Aucun bloquant, aucun constat de gravité moyenne ou plus.

Points vérifiés sans constat :

- `PUT /api/projets/ordre` (`packages/api/src/routes/projets.ts:180-195`) : 401 par `requireUser`, puis 403 hors administrateur, puis 400 (`z.strictObject`, `parent_id` obligatoire et nullable, `ids` entiers int4 ≥ 1, au moins un), puis 422 `fratrie_invalide` levé avant toute écriture, transaction annulée. Requêtes paramétrées ; `COLONNES` est une constante. Le 422 ne révèle rien que l'administrateur ne voie déjà. Taille de `ids` bornée par la limite de corps de Fastify.
- Migration 023 : ajout de colonne puis `UPDATE` par `row_number()` (fratrie = `parent_id`, `est_modele`, les `NULL` regroupés), aucune ligne supprimée ni autre colonne touchée ; `NOT NULL` et `CHECK (rang >= 1)` après remplissage. Fonction de déclencheur sans `SECURITY DEFINER`.
- Verrous : ordre constant « lignes de projet (racines, par identifiant croissant), puis `projet_rang`, puis `projet_arbre` ». Les déclencheurs `BEFORE` s'exécutent par ordre alphabétique (`projet_rang_fin` avant `projet_sans_cycle`), après le verrou de ligne de l'`UPDATE`. PATCH (déplacement) et création prennent les racines par `verrouillerRacines` avant l'écriture ; la copie crée une racine nouvelle et ne verrouille aucune ligne existante après `projet_rang`. Aucun cycle d'attente trouvé. Pose du rang `max + 1` sous verrou, en READ COMMITTED (instantané par instruction) : pas de rang en double par les chemins existants.
- Calcul (`packages/api/src/planning/calcul.ts:108-121`) : lecture de tous les projets sous la transaction REPEATABLE READ de `transactionSerialisee` (instantané cohérent, parent toujours présent par la clé étrangère) ; `ordreDe` termine, l'arbre étant sans cycle (`projet_sans_cycle` sous `projet_arbre`) ; profondeur égale à celle de l'arbre. Le résultat ne sort pas de l'API.
- CSRF de la nouvelle route : relève de SEC-9 (corps JSON exigé, donc requête avec pré-vol hors même site).

| Id | Titre | Gravité | Effort |
| --- | --- | --- | --- |
| SEC-28 | Ordre d'une fratrie concurrent d'une suppression : fausse entrée « suppression » dans l'historique | basse | XS |
| SEC-29 | Unicité du rang dans une fratrie garantie par le seul verrou consultatif | basse | S |
| SEC-30 | `rang` d'un projet racine visible du chef et du leader : borne du nombre de projets racines | basse | XS (clos, risque accepté, D-289 (0)) |

#### SEC-28 Ordre d'une fratrie concurrent d'une suppression : fausse entrée « suppression » dans l'historique
- **Statut** : **fait** (D-289 (1) (d) pour le code, D-420 pour la preuve) : `422 fratrie_invalide` (ORP-11) ; verrou de la racine pris par `DELETE /api/projets/:id` prouvé par SIM-5 (rouge par retrait local du verrou : le DELETE n'attendait plus, 2026-12-10).

- **Gravité** : basse.
- **Preuve** : `packages/api/src/planning/projets.ts:266-268` (fratrie non racine : seule la racine est verrouillée, pas les lignes de la fratrie) ; `packages/api/src/routes/projets.ts:325-331` (`DELETE /api/projets/:id` ne prend ni `verrouillerRacines` ni `projet_rang`) ; `packages/api/src/planning/projets.ts:287-294` (`rows[0]!` non contrôlé) ; `packages/api/src/planning/historique.ts:89` (`apres` absent : entrée `suppression`).
- **Risque** : un chef supprime un sous-projet C pendant que l'administrateur réordonne la fratrie de C. L'`UPDATE` de C attend la suppression, puis ne touche aucune ligne ; `enregistrer` reçoit `apres` indéfini et écrit une seconde entrée « suppression » de C attribuée à l'administrateur (l'historique n'a pas de clé étrangère) ; la réponse 200 cite C avec un rang. Traçabilité faussée, sans perte de données.
- **Correction proposée** : dans `ordonnerFratrie`, si `rows.length === 0`, lever `FratrieInvalide` (422, transaction annulée) ; et prendre `verrouillerRacines(db, [id])` dans la transaction de `DELETE /api/projets/:id`, comme les autres écritures de projet.
- **Effort** : XS.

#### SEC-29 Unicité du rang dans une fratrie garantie par le seul verrou consultatif
- **Statut** : **fait** (D-420) : migration 044, `projet_rang_unique` `UNIQUE NULLS NOT DISTINCT (parent_id, est_modele, rang) DEFERRABLE INITIALLY DEFERRED`, contrôle préalable des doublons (échec avec message, rien modifié) ; doublons comptés avant : 0 sur `planersource_demo`, `planersource_demo_bl` et les bases de test, `rang` absent de `planersource` (version 14) ; SIM-1 à SIM-4 ; requête de contrôle dans docs/installation.md.

- **Gravité** : basse.
- **Preuve** : `packages/api/migrations/023_rang_projet.sql:16-17` (`NOT NULL` et `CHECK` seulement) ; `packages/api/migrations/023_rang_projet.sql:24-27` (un `INSERT` avec `rang` explicite ne passe ni par le verrou ni par un contrôle).
- **Risque** : tout chemin futur qui pose un rang hors du verrou (insertion avec `rang`, écriture en transaction REPEATABLE READ dont l'instantané précède le verrou, restauration partielle, SQL manuel) crée deux rangs égaux sans erreur ; le départage du moteur retombe alors sur le chemin et l'identifiant, sans signal. Intégrité, pas de confidentialité.
- **Correction proposée** : migration `UNIQUE NULLS NOT DISTINCT (parent_id, est_modele, rang) DEFERRABLE INITIALLY DEFERRED` (PostgreSQL 15 et plus ; différée car `ordonnerFratrie` passe par des états intermédiaires), précédée d'un comptage des doublons. À défaut, un test de non-régression sur l'unicité après opérations concurrentes.
- **Effort** : S.

#### SEC-30 `rang` d'un projet racine visible du chef et du leader : borne du nombre de projets racines

- **Gravité** : basse.
- **Preuve** : `packages/api/src/planning/projets.ts:30-34` (`rang` dans `COLONNES`, donc dans `GET /api/projets`, `GET /api/projets/:id` et l'historique) ; `packages/api/src/planning/projets.ts:141`.
- **Risque** : un chef qui ne voit que ses projets lit le rang de sa racine parmi toutes les racines ordinaires (par exemple 37) et en déduit un minimum de projets qu'il ne voit pas, et le suivi des réordonnancements par l'administrateur. Information faible, non financière.
- **Correction proposée** : accepter le risque (décision du porteur, à consigner) ; sinon, hors administrateur, renvoyer un rang relatif aux seuls projets visibles, ou ne pas renvoyer `rang` (l'écran d'ordre est réservé à l'administrateur).
- **Effort** : XS.
- **Décision (porteur, 2026-11-28, D-289 (0))** : risque accepté. Depuis D-265 le chef lit tous les projets et le leader tous les projets ordinaires ; `rang` reste renvoyé à tous. Constat clos.

## Passe ordre-projets-2 (D-289)

Aucun constat (SEC-31 non attribué). Verrous de `supprimerProjet` (ligne de la racine, puis verrou consultatif `projet_rang`) dans le même ordre que `ordonnerFratrie` et le déclencheur `projet_rang_fin` : pas de cycle ; droits contrôlés avant le verrou ; tri `rang, id` du Gantt sans fuite ni clé nouvelle ; gestes de l'écran réservés à l'administrateur côté interface, l'API reste l'autorité ; priorité inchangée côté API. Remarque basse sur `dragend` : sans objet, `onDragEnd` remet l'état de glisser à zéro.

## Passe imputation-future-1 (D-292)

Un constat bas, SEC-31 ; aucune élévation de droits. Borne en UTC pur à partir de la date du serveur, refus avant toute écriture, ordre des refus et verrou SEC-22 conservés, requêtes paramétrées.

#### SEC-31 Charge depuis le taux : le réel déduit n'est pas borné à la fenêtre

- **Gravité** : basse. **Effort** : S. `calculer.ts` (`chargesDepuisTaux`) déduit tout le réel des jours ≥ D0, y compris après la fin de la fenêtre ; une imputation très en avance peut ramener le reste d'une activité REGUL à 0. Aucune élévation de droits.
- **Statut** : **clos** (D-294 (1), D-295) : le réel déduit est celui des seuls jours comptés dans la part taux, de max(D0, début de fenêtre) à la fin de fenêtre ; CT-21 et CT-22, preuve par mutation (retrait d'une borne : CT-21 ou CT-22 rouge). Historique : conforme à la lettre de D-292 (6), consigné en « Choix à ratifier » de D-293. Correction possible : ne déduire que les jours de max(D0, début de fenêtre) à la fin de fenêtre (les valeurs CT-17 à CT-20 restent vraies).

## Passe etale-2 (D-297)

Trois constats bas, SEC-32 à SEC-34 ; aucun bloquant, aucune élévation de droits. Borne d'un autre projet ou inconnue : même refus 422 `borne_invalide`, levé avant toute écriture (pas d'oracle d'existence) ; nom de `borne_etalee` lu dans le projet de l'élément ; toutes les écritures passent par `verdictProjet` en écriture ; requêtes paramétrées ; zod `idCorps.nullable()` dans des `strictObject` ; migration 024 non destructive ; suppression de projet : bornes vidées puis cascade, dans la même transaction.

#### SEC-32 Détection de cycle à coût quadratique, sous verrou global

- **Gravité** : basse. **Effort** : S. `planning/bornes.ts` (`aUnCycle`) : `descendants` recalculé à chaque dépendance, tableaux recopiés à chaque arc, sous le verrou consultatif global `planning_graphe`. Un très gros projet avec une borne ralentit toutes les écritures de graphe, tous projets confondus.
- **Correction proposée** : mémoïser les descendants, `push` au lieu de recopier ; à terme un verrou par projet (déclencheurs 005 et 006 compris).
- **Statut** : **corrigé en partie** (D-304 (2), 66b67a9) : descendants mémoïsés, `push` au lieu de recopie. Verrou consultatif global `planning_graphe` gardé : le contrôle de cycle porte sur le graphe de tous les projets reliés (D-303 (1) (c)), un verrou par projet n'est donc plus possible.

#### SEC-33 Parcours en profondeur récursif : débordement de pile possible

- **Gravité** : basse. **Effort** : XS. `planning/bornes.ts` (`visiter`, `descendants`), même schéma que le moteur (`graphe.ts`, avant ce lot). Une chaîne de l'ordre de 10 000 éléments dans un projet à borne donne une erreur 500, transaction annulée.
- **Correction proposée** : parcours itératif à pile explicite (API, puis moteur).
- **Statut** : **clos** (D-304, 66b67a9) : parcours itératifs dans `planning/bornes.ts` et dans le moteur (`graphe.ts`, `tri.ts`, `calculer.ts`) ; DPA-22 et DPA-24.

#### SEC-34 Filet 23001 : réponses trompeuses dans une course rare

- **Gravité** : basse. **Effort** : XS. `routes/elements.ts`, suppression d'activité et de jalon : si la borne disparaît entre l'erreur 23001 et la relecture du nom, l'activité répond 409 « L'activité a des enfants », le jalon 500 ; une pose de borne concurrente d'une suppression répond 422 sans `code` (23503). Pas de fuite ni de corruption.
- **Correction proposée** : sur 23001 sans nom retrouvé, 422 `borne_etalee` sans nom.
- **Statut** : **clos** (D-304) : 422 « Borne d’une activité étalée », code `borne_etalee` (DPA-23) ; restreint aux clés des bornes par SEC-36.

## Passe dep-projets-2 (D-304)

Cinq constats, SEC-35 à SEC-39 ; aucun bloquant au sens sécurité, aucune élévation de droits. Vérifié : ordre des refus de `POST /api/projets/:id/dependances` (401, 404, 403, 400, 422 générique levé avant toute écriture, pas d'oracle d'existence hors refus de cycle) ; `PATCH` et `DELETE` : 403 si le projet du prédécesseur est illisible ; masquage de `liens_externes` (Gantt et route nouvelle) ; point d'injection `AppDeps.lectureProjets` fourni par les seuls tests ; calcul partiel sans écriture hors des projets calculés ; historisation des suppressions dans la transaction ; copie sans fuite par `liens_externes_non_copies` ; migration 025 non destructive ; requêtes paramétrées ; zod `strictObject` ; aucune dépendance changée, `npm audit --omit=dev` : 0. SEC-32 corrigé en partie, SEC-33 et SEC-34 clos.

#### SEC-35 Cycle entre projets passant par un parent : accepté à la saisie

- **Gravité** : moyenne. **Effort** : XS. `planning/bornes.ts` : le cycle n'était cherché que si le graphe avait une borne ; le déclencheur `dependance_controles` ne suit pas les parents. Par (P) → B (Q) puis B (Q) → Enf (P) acceptés ; calculs séparés de P et de Q : dates qui dérivent.
- **Statut** : **clos** (D-304, d8b42b0) : cycle cherché dès que le projet a une borne ou des liens vers d'autres projets ; DPA-25.

#### SEC-36 Correction de SEC-34 : suppression d'une activité imputée en 422 `borne_etalee`

- **Gravité** : basse. **Effort** : XS. `routes/elements.ts` : le RESTRICT des imputations (23001) devenait `borne_etalee`.
- **Statut** : **clos** (D-304, d8b42b0) : seules les clés `activite_borne_apres_fk` et `activite_borne_avant_fk` donnent `borne_etalee` ; l'imputation garde son 409 d'avant le lot ; DPA-26.

#### SEC-37 Contrôle de cycle : graphe relié lu sous le verrou global, même sans borne

- **Gravité** : basse. **Effort** : S. `planning/bornes.ts` (`projetsRelies`, `lireGraphe`).
- **Statut** : **corrigé en partie** (D-304, d8b42b0) : un projet sans borne ni lien vers un autre projet ne lit plus son graphe ; un ensemble relié est lu en entier sous le verrou (nécessaire pour SEC-35). Reste au backlog : coût sur un grand ensemble relié.

#### SEC-38 POST dépendance : contrôles d'extrémités hors de la transaction

- **Gravité** : basse. **Effort** : XS. `routes/dependances.ts` : `extremitesOuvertes` lu par le pool avant la transaction ; une clôture concurrente du projet du prédécesseur laisse créer une dépendance vers un projet clos.
- **Correction proposée** : refaire le contrôle dans la transaction après `verrouillerRacines(db, [projetPred, projetSucc])`.
- **Statut** : **fait** (D-420) : `verrouillerRacines(db, [projetPred, projetSucc])` puis `extremitesOuvertes(db, …)` dans la transaction ; SIM-6 (clôture concurrente par le point d'injection `AppDeps.entreControleEtEcriture`, réservé aux tests).

#### SEC-39 Masquage limité à `liens_externes`

- **Gravité** : basse. **Effort** : S. Historique de suppression écrit dans le projet du prédécesseur avec la dépendance brute (`successeur_id`, `projet_id`) ; erreurs du calcul (`entree_invalide`, `cycle_dependances`) avec identifiants externes. Sans effet aujourd'hui (D-265 : tout lecteur lit tous les projets).
- **Statut** : **clos, risque accepté** par le porteur (2026-12-10, D-420) : sans effet tant que tout lecteur lit tous les projets (D-265) ; à rouvrir avec toute règle de lecture restreinte.

## Passe dep-robustesse (D-311)

2026-11-29, commit 7120290. Deux constats bas, SEC-40 et SEC-41 ; aucun bloquant, aucune élévation de droits. Vérifié : ordre des verrous de `POST /api/elements/:id/deplacer`, désormais racine (FOR UPDATE), `planning_graphe`, `element_rangs_<projet>`, puis écriture. Aucun cycle nouveau face aux autres chemins :
- création de dépendance : `planning_graphe` (déclencheur `dependance_controles`), puis FOR KEY SHARE sur `element` par les clés étrangères ;
- création d'activité ou de jalon et copie : racine, `element_rangs`, `planning_graphe` dans `element_controles` ;
- PATCH avec borne : racine, puis `controlerCycle` ;
- suppression : ni racine ni `planning_graphe`.

L'ordre `element_rangs` / `planning_graphe` est inversé entre la création et le déplacement, mais ces deux chemins tiennent d'abord la racine (FOR UPDATE), donc ils ne s'interbloquent pas. Le lot corrige un interblocage qui existait avant lui. `element_rang_unique` fait de `parent_id` et `rang` des colonnes clés, donc la recompaction des frères prenait FOR UPDATE sur leurs lignes avant que `element_controles` prenne `planning_graphe`. Une création de dépendance concurrente prenait les deux verrous dans l'ordre inverse, ce qui pouvait donner une erreur 40P01, traduite en 500. Le verrou est maintenant pris avant toute écriture (démontré par lecture du code seulement).

Planning d'une ressource : 403 pour le rôle ressource avant toute lecture. `mode` et `bornes` sont lus seulement pour les lignes lisibles : le leader passe par `projetsVisibles`, le chef et l'administrateur lisent tout (D-265). Une ligne masquée ne porte ni mode ni bornes. Requête paramétrée (`ANY($1::int[])`). Web : noms des bornes rendus en texte (React, `aria-label`, `title`), aucun `dangerouslySetInnerHTML`. Les candidats des listes ne servent qu'à l'interface : `controlerDestination`, `controlerBornes` et `controlerDeplacement` restent l'autorité. Aucune dépendance changée ; `npm audit --omit=dev` : 0 vulnérabilité.

#### SEC-40 Planning d'une ressource : bornes lues sans contrôle de projet

- **Gravité** : basse. **Effort** : XS. `planning/planning-ressource.ts` (`lireModes`) joint `element` sur `borne_apres_id` et `borne_avant_id` sans condition de projet. La clé étrangère `activite_borne_*_fk` (migration 024) pointe sur `element (id)` seul : la règle « même projet » n'est tenue que par l'API (`controlerBornes`, copie). Si cette règle était un jour contournée (SQL manuel, régression), le nom d'un élément d'un projet illisible fuirait vers le leader. Sans effet aujourd'hui.
- **Correction proposée** : ajouter `AND ea.projet_id = e.projet_id` (et de même pour `eb`), en joignant l'`element` de l'activité ; à terme, une clé étrangère composite `(borne_*_id, projet_id)`.
- **Statut** : **fait** (D-420) : `lireModes` joint les bornes avec `ea.projet_id = e.projet_id` (et `eb`) ; SIM-14 (borne d'un autre projet posée en SQL de test : nom absent, bornes nulles). La clé étrangère composite reste une piste, non faite.

#### SEC-41 Verrou global `planning_graphe` : attente sans délai

- **Gravité** : basse. **Effort** : S. `planning/bornes.ts` (`verrouillerGraphe`), déclencheurs 005, 006 et 014. `db/pool.ts` crée le pool sans `lock_timeout` ni `statement_timeout`, avec le maximum par défaut de 10 connexions. Le déplacement à la racine s'ajoute aux chemins sérialisés tous projets confondus. Un contrôle lent sous le verrou (SEC-37, grand ensemble relié) fait attendre sans limite les autres écritures de graphe ; chaque attente garde une connexion, et l'API entière, lectures comprises, peut se figer. Il faut un compte qui a le droit d'écrire.
- **Correction proposée** : `SET LOCAL lock_timeout` (de l'ordre de 5 s) avant de prendre `planning_graphe`, avec un refus 503 ou 409. Autre voie : le délai de `transactionSerialisee` (D-074). À traiter avec SEC-37.
- **Statut** : backlog (D-311).

## Passe priorites (D-313)

2026-11-30, commit d796f38. Un constat bas, SEC-42 ; aucun bloquant. Vérifié : `GET /api/priorites` applique la règle de lecture de `GET /api/projets/:id/historique` (401 sans session, 403 ressource, portée `peut_ecrire`), aucune fuite (modèles, projets et activités clos, finances, projets hors portée), requêtes paramétrées, aucune écriture ni verrou.

#### SEC-42 `GET /api/priorites` : coût non borné et lectures non atomiques

- **Gravité** : basse. **Effort** : S. `planning/priorites.ts` : une lecture du planning par projet, l'une après l'autre ; aucun `LIMIT` ; lecture de toute la table `projet` ; les lectures n'ont pas de transaction commune. Une suppression ou un déplacement concurrent d'activité entre deux lectures laisse un WBS manquant (`undefined`) : réponse 500, sans fuite de données.
- **Correction proposée** : ignorer la ligne dont le WBS manque, ou lire dans une transaction `REPEATABLE READ` en lecture seule ; regrouper le calcul du WBS si le volume grandit.
- **Statut** : backlog (D-313).

## Passe rex-accueil (D-316)

Périmètre : champ `sans_ressource` (lecture seule) ajouté à `GET /api/projets/:id/gantt`, `GET /api/projets`, `GET /api/modeles`, `GET /api/projets/:id/planning`, `GET /api/priorites` ; module `planning/sans-ressource.ts`. Aucune écriture, aucun montant ; droits de chaque route inchangés (champ ajouté après les gardes) ; SQL paramétré ; CTE récursives en `UNION` (un cycle se termine) ; `data-sans-ressource` vaut la constante `true`. Aucun constat critique, haut ou moyen.

#### SEC-43 Un bit sur un sous-projet illisible

- **Gravité** : basse. **Effort** : XS. `projetsAvecRessource` ne filtre pas sur les projets lisibles : un projet lisible est « avec ressource » à cause d'une assignation d'un sous-projet que l'utilisateur ne lit pas ; seul le bit « au moins une assignation » est révélé (ni identité, ni identifiant, ni montant), déductible de la règle documentée.
- **Correction proposée** : confirmer ce choix, ou restreindre la montée aux projets lisibles.
- **Statut** : choix confirmé (D-317 (0)). Sans objet depuis D-320 (plus de montée vers les parents ni les sous-projets).

#### SEC-44 Même bit pour les assignations hors lecture du rôle

- **Gravité** : basse. **Effort** : XS. `elementsAvecRessource` ne regarde que l'existence d'une assignation, pour des rôles qui lisent la tâche sans lire ses assignations. Aucune correction requise.
- **Statut** : noté, confirmé (D-317 (0)).

## Passe plan-de-charge-detail (D-317)

Périmètre : diff `f10d755..7d8e2cd -- packages/` : route `GET /api/charge` (`charge/donnees.ts`), paramètre `vue` de `GET /api/plan-de-charge` et de son export, regroupement pur (`charge/regroupement.ts`), export CSV « Détail par activité », stockage local de la vue (`plan-de-charge/vue.ts`). Conformes : droits et ordre des refus (401, 403 ressource, 400, puis `vue`) ; aucun montant dans les données fines ni dans le détail ; SQL paramétré ; noms d'activités et WBS lus par qui lit déjà tous les projets (D-265), modèles exclus ; CTE récursive sans boucle possible (cycles refusés par trigger) ; période bornée à 12 mois ; libellé d'activité CSV dans un champ protégé par `champTexte` ; `Content-Disposition` à deux noms fixes plus `debut` validé ; vue lue du stockage comparée à une liste blanche. Aucun constat critique, haut ou moyen.

#### SEC-45 Contrôle de rôle des routes de charge par liste noire

- **Gravité** : basse. **Effort** : XS. `lireParametresPlan` (`routes/plan-de-charge.ts`) ne refuse que `role === 'ressource'` ; `lireChargeFine` filtre par `projetsVisibles` tout autre rôle que administrateur, chef ou leader (branche inatteignable aujourd'hui). Un rôle ajouté plus tard accéderait par défaut aux trois routes (noms des ressources, disponibles, absences déductibles).
- **Correction proposée** : liste blanche dans `lireParametresPlan` (administrateur ou `estChef`), sinon 403 ; garder le filtre `lisibles` en seconde barrière.
- **Statut** : au backlog (securite-3). → fait (D-432) : `litProjets` (liste blanche) dans `lireParametresPlan` ; RLB-7, RLB-7-r1.

#### SEC-46 WBS calculé sur l'arbre entier des projets à chaque lecture

- **Gravité** : basse. **Effort** : S. La CTE de `charge/donnees.ts` parcourt tous les éléments des projets présents dans les lignes ; le filtrage aux activités chargées se fait ensuite. Lectures authentifiées sans limitation de débit : coût proportionnel au nombre d'éléments.
- **Correction proposée** : vérifier qu'un index couvre `(projet_id, parent_id, rang)` ; limitation de débit par compte si les volumes l'exigent. Aucune action requise en V1.
- **Statut** : au backlog (securite-3).

## Passe calcul-global (D-318)

2026-11-30, commit 2869af4. Trois constats bas, SEC-47 à SEC-49 ; aucun bloquant, aucune élévation de droits hors de la décision du porteur (SPEC §6 « Calcul global » point 2). Vérifié : ordre des refus de `POST /api/calcul` (401, 403 ressource, 400 `strictObject`, 409, 422) ; base inchangée sur refus (400 avant la transaction, 409 avant `BEGIN`, 422 avant `ecrire` ; écriture de `dernier_calcul` dans la transaction du calcul, après lui) ; POST sans corps ou `text/plain` : 400 (SEC-9 sans effet ici) ; SQL constant ou paramétré (`ensembleCalcule`, `INSERT … ON CONFLICT`, `lireDernierCalcul`) ; `GET /api/calcul/dernier` : 403 ressource, `nom` déjà lu par l'annuaire, `nombre_projets` déductible de `GET /api/projets` pour qui lit tous les projets (D-265) ; aucun montant (leader) ; migration 026 non destructive, une ligne au plus (`CHECK (id)`), clé étrangère `ON DELETE SET NULL` ; web : nom et date rendus en texte, aucun `dangerouslySetInnerHTML`. SEC-39 : les `ids` d'un 422, `projets` et `avertissements` portent désormais sur toute la base ; toujours sans effet (tout rôle autorisé lit tous les projets), reste au backlog. Aucune dépendance changée ; `npm audit --omit=dev` : 0 vulnérabilité.

| Id | Titre | Gravité | Effort |
| --- | --- | --- | --- |
| SEC-47 | Calcul global déclenchable sans limite par tout chef ou leader | basse | S |
| SEC-48 | Contrôle de rôle du calcul global par liste noire | basse | XS |
| SEC-49 | Calcul global : `d0` non borné et trace limitée au dernier calcul | basse | S |

#### SEC-47 Calcul global déclenchable sans limite par tout chef ou leader

- **Gravité** : basse. **Effort** : S.
- **Preuve** : `packages/api/src/routes/calcul.ts:21-32` (aucune limitation de fréquence) ; `packages/api/src/planning/calcul.ts:388-393` (chaque appel calcule et réécrit l'ensemble de la base) ; `packages/api/src/db/transaction.ts:44` et `:55` (connexion du pool prise avant l'attente du verrou, attente par essais pendant 10 s) ; `packages/api/src/db/pool.ts:3-5` (pool par défaut : 10 connexions, ni `connectionTimeoutMillis` ni `statement_timeout`).
- **Risque** : un chef (compte ordinaire, ou session volée) lance une boucle de `POST /api/calcul`. Chaque appel tient le verrou environ 0,9 s (mesure du lot : 50 projets × 30 activités × 5 ressources) et réécrit tout le travail planifié. Les calculs légitimes reçoivent 409. Avec 10 requêtes en parallèle, les 10 connexions du pool attendent le verrou : toute l'API attend un pool libre tant que la boucle dure. Avant le lot, la saturation du pool était déjà possible, mais le coût de chaque appel se limitait aux projets du chef.
- **Correction proposée** : (1) limiter la fréquence par compte (par exemple un calcul toutes les 5 s, sinon 429 ou 409) ; (2) exclusion en mémoire avant `pool.connect()` ; (3) `SET LOCAL statement_timeout` (30 s) dans la transaction du calcul et `connectionTimeoutMillis` sur le pool. À traiter avec SEC-41.
- **Statut** : à décider (backlog, securite-3).

#### SEC-48 Contrôle de rôle du calcul global par liste noire

- **Gravité** : basse. **Effort** : XS.
- **Preuve** : `packages/api/src/routes/calcul.ts:23` et `:48` (`role === 'ressource'` seul refusé) ; l'écran utilise une liste blanche (`packages/web/src/calcul/dernier.ts`, `peutCalculer`).
- **Risque** : un rôle ajouté plus tard (lecture seule, audit, invité) pourrait d'office réécrire les dates planifiées de tous les projets et lire l'auteur du dernier calcul. Même motif que SEC-45, ici sur une route d'écriture de toute la base.
- **Correction proposée** : liste blanche `administrateur`, `leader_metier`, `chef_de_projet` (fonction partagée par les deux routes), sinon 403 ; test sur un rôle inconnu injecté. À regrouper avec SEC-45.
- **Statut** : à décider (backlog, securite-3). → fait (D-432) : `litProjets` sur `POST /api/calcul` et `GET /api/calcul/dernier` ; RLB-6.

#### SEC-49 Calcul global : `d0` non borné et trace limitée au dernier calcul

- **Gravité** : basse. **Effort** : S.
- **Preuve** : `packages/api/src/routes/calcul.ts:9-11` (`z.iso.date()` sans borne) ; `packages/api/src/planning/calcul.ts:407-410` (une seule ligne, remplacée à chaque calcul) ; SPEC §6 « Calcul global » point 4 (« Rien n'est historisé ») ; SEC-6 (aucune journalisation applicative).
- **Risque** : un chef lance, par erreur ou malveillance, un calcul avec un `d0` très éloigné (2099, 1900) : les dates planifiées de tous les projets sont réécrites ; le calcul suivant efface la trace de l'auteur. Réversible par un nouveau calcul, mais difficile à attribuer. Une année 0000 acceptée par le schéma donnerait probablement un 500 (non vérifié).
- **Correction proposée** : (1) borner `d0` autour de la date du serveur (valeur à décider par le porteur), sinon 400 ; (2) journal en ajout seul des calculs (date, utilisateur, `d0`, nombre de projets), sans changer `GET /api/calcul/dernier`.
- **Statut** : à décider par le porteur (borne de `d0` : règle de SPEC).

Passe @securite du lot mdp-libre (D-322), diff 8f79306..HEAD : aucun constat. Mot de passe vide refusé partout, limiteur, révocation des sessions et hachage inchangés ; SEC-16 (longueur maximale) toujours valable.

## Passe D-323 (dialogue-activite, 2026-12-01)

Passe D-323 (dialogue d'activité à onglets), commits f824c79, 1617f56, 3f922bb : aucun constat. `charge_reelle` et `reste_a_faire` suivent la visibilité de `charge_assignee` (clés absentes sans `peut_ecrire`, pas de finances pour le leader métier). Aucune nouvelle route. Sélecteur d'OngletsDialogue construit avec `CSS.escape` sur un id généré par React, sans entrée utilisateur. Dialogues d'assignation hors du formulaire parent : pas de `submit` imbriqué.

## Passe D-324 (reste-activite, 2026-12-01)

Passe @securite du lot reste-activite, diff 87c8ef6..1e99af9 (packages/), lecture seule, aucune dépendance changée. Vérifié sans constat : ordre des refus (401, 404, 403, 400, 422) du `PATCH /api/assignations/:id` et de `POST /api/activites/:id/finir` ; aucune écriture ni historique sur refus ; clé `reste` refusée par la feuille (pas de contournement par la ressource ni par la saisie pour autrui) ; SQL paramétré ; invariant charge = réel + reste tenu sous verrou (assignation, feuille, « finir » : racine, élément, assignations par id ; calcul en REPEATABLE READ) ; réponse de « finir » sous `voitFinances` ; migration 027 non destructive.

#### SEC-50 Charge assignée sans borne : 500 au lieu de 400

- **Gravité** : basse. **Effort** : XS.
- **Preuve** : schéma `charge` sans `.max` (`packages/api/src/routes/assignations.ts`), colonne `numeric(8, 2)` ; débordement du reste contrôlé après les 422.
- **Risque** : `charge_assignee: 1000000` → 500 avec le message PostgreSQL (SEC-6) ; base inchangée.
- **Correction** : faite dans le lot (3df3ad7) : `.max(999999.99)` (création et modification) ; débordement du reste contrôlé avant les 422 ; RST-14.
- **Statut** : corrigé.

#### SEC-51 « Activité finie » par CSRF depuis un site « same-site » (extension de SEC-9)

- **Gravité** : basse. **Effort** : S (avec SEC-9).
- **Preuve** : route acceptant un corps absent ; Fastify appelle le gestionnaire sans `Content-Type` ; cookie `SameSite=Lax`.
- **Risque** : un sous-domaine du même domaine enregistrable lance un `fetch` simple (`no-cors`) : restes à 0 et activité close au nom du chef connecté.
- **Correction** : faite dans le lot (3df3ad7) : corps JSON `{}` exigé (absent : 400), le front l'envoie ; RST-15. Le correctif général (SEC-9 : `Sec-Fetch-Site` / `Origin` sur toute méthode d'écriture) reste à faire (securite-3).
- **Statut** : corrigé pour cette route ; SEC-9 ouvert.

Remarque hors constat (porteur) : un reste > 0 peut être remis sur une activité close ou « finie » (D-083 (7) : seules les transitions de clôture sont contrôlées) ; au backlog.

## Passe D-325 (reference, 2026-12-02)

Passe @securite du lot reference, diff 34bf4f5..7f69fb1 (packages/), lecture seule. Vérifié sans constat : ordre des refus de `POST /api/projets/:id/references` (401, 403 ressource, 404, 403 lecture seule, 400, 422 `modele`, 422 `nom_existant`) ; aucune écriture sur refus ; enregistrement en une seule instruction (un instantané, atomique) ; `DELETE /api/references/:id` réservé à l'administrateur ; `GET /api/ecarts` et son export : version d'un autre projet → 404 (pas de sondage), modèle et inconnu même 404 ; aucun montant, `ressource_nom` et `auteur_id` jamais renvoyés ; SQL constant ou paramétré ; CSV par `champTexte` (apostrophe devant `= + - @`) ; nom de fichier filtré (`[^A-Za-z0-9._-]` → `_`) ; POST en JSON obligatoire, DELETE avec contrôle préalable (SEC-9 reste ouvert pour le reste) ; migration 028 non destructive, seule clé étrangère vers `projet` en cascade ; écran sans `dangerouslySetInnerHTML`, stockage local validé.

#### SEC-52 Exécution : cross-spawn 7.0.6 (avis critique, Windows) via argon2 → cross-env

- **Gravité** : basse. **Effort** : XS.
- **Preuve** : `npm audit --omit=dev` : cross-spawn 7.0.0 à 7.0.6, critique, GHSA-ghv9-86vm-4v8m (injection de commande sous Windows) ; chaîne `argon2@0.45.2 → cross-env@10.1.0 → cross-spawn@7.0.6`, appelé seulement par le script d'installation d'argon2.
- **Risque** : nul à l'exécution sous Linux ou Docker ; `npm run audit-securite` (CI) échoue sur une faille critique.
- **Correction** : faite dans le lot (c60d8b5) : cross-spawn 7.1.2 (MIT) dans le lock ; licences conformes, SBOM régénéré, `audit-securite` sans faille haute ni critique.
- **Statut** : corrigé.

#### SEC-53 Écart de fin : boucle jour par jour sans borne de date

- **Gravité** : basse. **Effort** : XS.
- **Preuve** : `ecartJoursOuvres` itérait un jour à la fois entre les deux fins ; les dates d'entrée ne sont pas bornées (`date_debut`, `d0`, SEC-49).
- **Risque** : une fin en l'an 9999 donne environ 2,9 millions d'itérations par élément à chaque lecture de l'écart : boucle d'événements figée, déclenchable par un chef ou un leader.
- **Correction** : faite dans le lot (40d46f3) : semaines entières × jours travaillés, au plus 6 jours restants, moins les fériés de l'intervalle ; ECA-7 (400 000 semaines en moins de 200 ms, rouge à 2 451 ms avant correction).
- **Statut** : corrigé.

#### SEC-54 Noms des ressources copiés dans les versions, conservés sans usage

- **Gravité** : basse. **Effort** : S.
- **Preuve** : `reference_assignation.ressource_nom` et `reference.auteur_nom` (migration 028) ; `ressource_nom` n'est lu par aucune route.
- **Risque** : noms de personnes conservés indéfiniment dans chaque version, même après la suppression future d'un utilisateur (effacement RGPD, art. 17, incomplet).
- **Correction proposée** : (1) ne plus copier `ressource_nom` tant qu'aucun écran ne l'utilise (écart à SPEC point 1) ; ou (2) anonymiser `auteur_nom` et `ressource_nom` dans la procédure de suppression d'un utilisateur (lot suppression-utilisateur).
- **Statut** : tranché (porteur, 2026-12-02, D-326 (0)) : noms gardés dans les versions de référence comme toute donnée passée d'un utilisateur supprimé, affichés « <nom> (supprimé) » ; clos « → D-326 ».

### Passe @securite du lot suppression-utilisateur (D-326, 2026-12-02)

Aucun constat haut ni critique : droits et ordre des refus, effacement de l'identité et des sessions, verrou du dernier administrateur, migration 029, expressions SQL sans entrée utilisateur, annuaire `?supprimes=inclus` (mêmes cinq champs), XSS.

#### SEC-55 Course entre suppression et création d'un lien vers l'utilisateur

- **Gravité** : basse. **Effort** : S.
- **Preuve** : `chefValide` (planning/projets.ts), `estRessourceActive` (planning/affectations.ts) et `estSupprime` des assignations lisent l'utilisateur sans verrou, hors de la transaction d'écriture.
- **Risque** : une écriture concurrente passée entre le contrôle et la suppression crée un projet, une affectation ou une assignation liés à un utilisateur supprimé (intégrité, pas de confidentialité ; fenêtre étroite, suppression réservée à l'administrateur).
- **Correction proposée** : relire l'utilisateur avec `FOR KEY SHARE` dans la transaction d'écriture.
- **Statut** : **fait** (D-420) : `chefValide` (POST projet), `estRessourceActive` (POST affectation) et `estSupprime` (POST assignation, PATCH avec reste > 0) relus dans la transaction avec `FOR KEY SHARE`, après `verrouillerAuteur` (verrou de l'auteur pris d'abord : sans lui, interblocage avec `supprimerUtilisateur`, constaté par SIM-13) ; SIM-7 à SIM-10, SIM-13, SIM-16, SIM-17.

#### SEC-56 Écritures encore possibles sur un utilisateur supprimé

- **Gravité** : basse. **Effort** : XS.
- **Preuve** : `lireRessource` (planning/taux.ts) ne filtrait pas `supprime_le` ; absences, taux et feuilles s'en servent.
- **Correction** : faite dans le lot (00763e3) : `lireRessource` ignore les utilisateurs supprimés (404), l'écriture d'une feuille aussi ; SUP-19 (rouge sans la correction).
- **Statut** : corrigé.


#### SEC-57 Contrôle du chef d'un modèle hors transaction (D-327)

- **Gravité** : basse. **Effort** : XS.
- **Preuve** : `routes/projets.ts` (PATCH) : `chefValide(pool, …)` est appelé avant la transaction de modification ; un administrateur désactivé ou supprimé entre le contrôle et l'écriture reste chef du modèle (fenêtre étroite, geste réservé à l'administrateur ; même défaut pour un projet ordinaire, antérieur au lot).
- **Correction proposée** : refaire `chefValide(db, …)` dans la transaction, avec `FOR SHARE` sur l'utilisateur.
- **Statut** : **fait** (D-420) : `chefValide(db, …, 'FOR SHARE')` dans la transaction du PATCH, après `verrouillerRacines` et `verrouillerAuteur`, modèle et projet ordinaire ; SIM-11, SIM-12, SIM-15.

#### SEC-58 Même chef renvoyé sur un modèle dont le chef n'est plus administrateur actif (D-327)

- **Gravité** : basse (pas une faille). **Effort** : XS.
- **Preuve** : un PATCH `chef_id` égal au chef actuel d'un modèle dont le chef a été désactivé ou n'est plus administrateur est refusé en 422 (même comportement qu'un projet ordinaire). Le dialogue n'envoie `chef_id` que s'il a changé.
- **Statut** : accepté, consigné en « Choix à ratifier » de D-327.

### Passe lot arretes-1 (D-338) : `GET /api/charge?mesures=oui`, `GET /api/charge/couts`

Verdict : aucun bloquant. Droits de §12.7 points 4 et 5 tenus : 403 avant 400 pour le leader métier et le rôle ressource sur les coûts ; portée financière = `voit_finances` ; `charge_vendue` absente hors `voit_finances` ; aucune clé de coût ou de taux dans `GET /api/charge` ; requêtes paramétrées ; messages d'erreur fixes ; date de lecture prise sur le serveur.

#### SEC-59 Coût de requête des mesures (D-338)

- **Gravité** : basse. **Effort** : S.
- **Preuve** : `charge/lecture-mesures.ts` : `lireOtpActivites` appelé par projet en boucle séquentielle ; `lireJours` lit toute la vie par produit croisé ressources × activités, puis jette les lignes hors paires.
- **Correction proposée** : un appel groupé pour l'OTP ; jointure sur les paires (`unnest`).
- **Statut** : ouvert (backlog).

#### SEC-60 `otp_effectif` hérité d'un ancêtre non lisible (D-338)

- **Gravité** : basse (antérieure au lot, impact nul : tous les rôles atteignant ces routes lisent tous les projets, D-265). **Effort** : XS.
- **Statut** : accepté ; à revoir si un rôle à lecture restreinte accède à ces routes.

#### SEC-61 Portée des taux du jour fondée sur la clé étrangère d'affectation (D-338)

- **Gravité** : note. Toute ressource d'une ligne de la portée financière est affectée au projet (clé étrangère de l'assignation) : pas de filtre de portée supplémentaire dans `taux_du_jour`.
- **Statut** : accepté ; à revoir si la clé est assouplie.

### Lot arretes-2 (D-339) : `GET /api/pilotage/export`, affichage Coût, tableau de Pilotage

Audit en lecture seule, commit audité fa2964a, aucun test lancé. Verdict : aucun bloquant.

#### SEC-62 Contrôle d'accès de l'export (D-339)

- **Gravité** : aucune faille (vérification). **Effort** : sans objet.
- **Preuve** : `routes/plan-de-charge.ts:94-102` : `requireUser`, puis 403 pour le leader métier en Coût ou avec `arrete` (contrôlé avant la validation, donc avant tout 400/404), puis `lireParametresPlan` (403 ressource, 400 debut/equipe). Le chef de projet passe par `lireChargeFine`/`lireCoutsFins` avec l'utilisateur : portée des projets et des taux identique à `/api/charge/couts` (SEC-61). `arrete` répond 404 pour tout appelant autorisé : aucune lecture de base.
- **Statut** : conforme à §12.7 point 9.

#### SEC-63 Validation des paramètres de l'export (D-339)

- **Gravité** : note. **Effort** : XS.
- **Preuve** : `plan-de-charge.ts:103-113` : `affichage` et `regroupement` en liste blanche ; `colonnes` doit être une chaîne (un paramètre répété donne un tableau, donc 400) ; `colonnesExportValides` (`charge/tableau.ts:791`) refuse inconnues, doublons, colonnes en euros et `financier` en Charge. Une colonne `financier` en Coût n'est lisible que par chef et administrateur (leader refusé en amont). Equipe : entier borné (`MAX_ID`, `charge/donnees.ts:136`). Nom de fichier construit depuis `debut`, validé par l'expression `AAAA-MM` : pas d'injection d'en-tête.
- **Statut** : conforme.

#### SEC-64 Injection de formules CSV (D-339)

- **Gravité** : note. **Effort** : XS.
- **Preuve** : `export/csv.ts:30-37` : tout texte passe par `champTexte` (apostrophe devant `= + - @ tab CR`, guillemets) ; les nombres passent par `formaterNombre`. Libellés issus de données (code projet, nom de ressource, chef, équipe) donc protégés. Réserve : une cellule texte négative (ex. montant formaté en chaîne) recevrait l'apostrophe ; les valeurs CSV des montants sont des nombres.
- **Statut** : conforme.

#### SEC-65 Pas d'en-tête `Cache-Control: no-store` sur les exports (D-339)

- **Gravité** : basse. **Effort** : XS.
- **Preuve** : `plan-de-charge.ts:130-132` (et `/api/plan-de-charge/export`) : seuls `Content-Type` et `Content-Disposition`. L'export Coût contient des montants ; aucun `no-store` dans `packages/api/src/routes`.
- **Risque** : copie en cache d'un proxy ou navigateur partagé.
- **Correction proposée** : `Cache-Control: no-store` sur les exports et sur `/api/charge/couts`.
- **Statut** : au backlog.

#### SEC-66 Tableau de l'écran et stockage local (D-339)

- **Gravité** : note. **Effort** : sans objet.
- **Preuve** : `screens/pilotage/TableauPilotage.tsx:164,216` et `OngletEcarts.tsx:386` : `title` reçoit du texte via React (échappé) ; aucun `dangerouslySetInnerHTML` dans `screens/pilotage`. `plan-de-charge/colonnes.ts:17-39` et `vue.ts` : localStorage ne garde que des identifiants de colonnes et la vue, par compte, jamais de montant ni de taux. Les identifiants stockés sont filtrés par `normaliserColonnes` (liste blanche) ; si un compte perd `voit_finances`, la validation serveur (403/400) reste la barrière.
- **Statut** : conforme.

### Lot arretes-3 (D-341) : migration 030, routes `/api/arretes`, paramètre `arrete` de l'export du Pilotage

Audit en lecture seule, commit audité b0a82a3, aucun test lancé. Verdict : aucun bloquant.

- **SEC-67** (basse à moyenne, XS) : `arretes/photo.ts` prend le verrou consultatif `arretes` sans `delaiMs` (`transactionSerialisee`) ; une rafale de POST par un chef immobilise le pool (10 connexions). Correction : délai borné et 503 sur `ErreurVerrouOccupe` (comme `routes/calcul.ts`). Au backlog.
- **SEC-68** (basse, XS) : un `nom` contenant `\u0000` donne un 500 (PostgreSQL refuse NUL), base inchangée. Correction : refuser les caractères de contrôle (400). Au backlog.
- **SEC-69** (basse, S) : un arrêté dont le périmètre n'a que des activités à vendu (aucune ligne) est listé mais répond 404 à la lecture et à l'export, y compris à son auteur. Aucune fuite. À trancher avec le porteur (422 `aucun_projet` ou lecture à zéro ligne) ; voir D-341 (4) (v). Au backlog.
- **SEC-70** (basse, XS) : pas de `Cache-Control: no-store` sur `/api/arretes*` ni sur l'export avec `arrete` (même cause que SEC-65). Au backlog avec SEC-65.
- **SEC-71** (basse, S) : aucun plafond d'arrêtés par auteur, aucune trace de la suppression en cascade (SEC-6). Au backlog.
- **SEC-72** (conforme) : 401 puis 403 (leader métier, rôle ressource) sur toutes les routes, suppression réservée à l'administrateur ; chef : lignes filtrées par `peut_ecrire` à la lecture dans les arrêtés d'autrui ; `ressources`, `projets`, `activites`, `disponibles`, `mesures` et l'export dérivés des seules lignes visibles.
- **SEC-73** (conforme) : ordre 401, 403, 400, 404 ; identifiants hors plage en 404 ; SQL paramétré (`unnest`) ; migration 030 : création de tables seulement, seule clé étrangère vers `arrete` en cascade.
- **SEC-74** (conforme) : CSV par `champTexte`, nom de fichier numérique, verrou avant REPEATABLE READ, doublon de nom contrôlé sous verrou, index unique en filet.

## Passe du lot rex-imputations (D-342), 2026-12-03

- **SEC-75** (conforme) : `GET /api/absences/grille` pour le rôle ressource, sa seule ligne (identifiant de session en paramètre SQL, jamais de la requête) ; `ressource_id`, `equipe_id` et clés inconnues refusés en 400 (`strictObject`) ; ordre 401 puis 400 ; aucun champ d'annuaire réservé ; écritures d'absence inchangées (`peutEcrireAbsences`, ABR-4).
- **SEC-76** (conforme) : `projet_nom`, `parents`, `planifie_semaine` de `GET /api/feuilles` calculés par ligne puis filtrés par `projetsEcrits` comme la feuille ; `parents` limité aux éléments du même projet.
- **SEC-77** (backlog, basse, XS) : test d'API « chef qui ne voit qu'une partie des lignes » sur les nouveaux champs de `GET /api/feuilles`. Fait (D-411) : FSX-1 (`droits-masquage.test.ts`), mutation de `feuilles.ts` (filtre des lignes) prouvée rouge.

## Lot rex-chemins (D-343), 2026-12-03

- **SEC-78** (conforme) : `GET /api/ressources/:id/planning` : `parents` demandés seulement pour les lignes non masquées (`planning-ressource.ts`, filtre `masquee`), ligne masquée : `activite` null ; parents du même projet que l'activité ; rôle ressource refusé en 403 avant lecture.
- **SEC-79** (conforme) : `GET /api/charge?mesures=oui` : `parents` calculés sur les seules activités déjà retenues par `lireChargeFine` (périmètre des droits inchangé) ; aucun parent hors projet de l'activité.
- **SEC-80** (conforme) : SQL de `arbre-wbs.ts` paramétré (`ANY($1::int[])`), le fragment interpolé est une constante de code ; aucune entrée utilisateur dans l'identifiant SQL.
- **SEC-81** (conforme) : aucun montant ni charge vendue ajouté (`{ id, wbs, nom }` seulement) ; `charge_vendue` reste sous `voit_finances` ; réponse sans `mesures` inchangée ; arrêté sans `parents` (photo, CSV inchangé).
- **SEC-82** (à suivre, basse, XS) : test d'API explicite « chef de projet / leader métier ne voit pas les parents d'une ligne d'un projet non lisible » sur les deux routes (même nature que SEC-77). Aucun bloquant. D-411 : PNM-1 et PNM-2 ajoutés (parents limités au projet de la ligne, rôle ressource en 403) ; le cas « projet non lisible » n'existe pas pour ces rôles (D-265 : lecture de tous les projets), la branche `masquee` est inatteignable par l'API (mutation sans effet sur les tests) : ligne laissée ouverte au backlog.

## Passe vues-1 (D-354)

Commit audité : cf41734. Périmètre : `git diff f304ec3..HEAD -- packages/api/src packages/api/migrations` (migration 031, `routes/modeles-vue.ts`, `app.ts`, `planning/suppression-utilisateur.ts`). Méthode : lecture du code, aucun test lancé, aucune base touchée.

Aucun constat bloquant. Numérotation à la suite de SEC-82.

- **SEC-83** (conforme) : droits. `requireNonRessource` sur les quatre routes (`modeles-vue.ts:70`, 401 puis 403 rôle ressource). Le compte vient toujours de la session (`request.user!.id`), jamais du corps ni de l'adresse ; lecture, mise à jour et suppression filtrées par `compte` (`WHERE id = $1 AND compte = $2`) : un modèle d'autrui répond 404 comme un identifiant inconnu, sans fuite d'existence. Ordre 400 avant 404 sur PATCH sans fuite, car la validation du corps ne dépend pas de la base.
- **SEC-84** (conforme) : corps `strictObject`, nom rogné, 1 à 80 caractères, NUL refusé, `colonnes` restreintes au catalogue sans doublon (donc bornée par la taille du catalogue ; le corps reste limité par la taille maximale de Fastify), `equipe` entier 1 à 2^31-1, `aucune` ou null, avec CHECK SQL en filet. SQL entièrement paramétré, aucun identifiant SQL issu d'une entrée. Réponses limitées aux champs du modèle : aucune donnée de charge ni de coût (les identifiants de colonnes financières stockés pour un leader métier en mode coût sont des chaînes du catalogue, sans valeur).
- **SEC-85** (conforme) : concurrence. POST verrouille la ligne `utilisateur` (`FOR UPDATE`, `supprime_le IS NULL`) avant le contrôle de doublon et du plafond de 50 : plafond et unicité sérialisés par compte, index unique `(compte, lower(nom))` en filet (23505 en 422). `supprimerUtilisateur` verrouille la même ligne puis supprime les modèles dans la transaction : pas de modèle orphelin (POST attend la suppression et répond 401, ou la suppression attend le POST et efface son modèle). PATCH et DELETE sans verrou de compte : sûrs, le verrou de ligne du modèle suffit. Aucune écriture d'historique (conforme au point 24).
- **SEC-86** (backlog, basse, XS) : aucun `Cache-Control: no-store` sur `GET /api/modeles-vue` (même cause que SEC-65) ; données sans sensibilité propre, mais propres à un compte. Correction : en-tête `no-store` sur la route.
- **SEC-87** (info, basse, XS) : `equipe` n'est vérifiée ni pour l'existence ni pour la visibilité par le compte (voulu par la migration : texte sans clé étrangère). Aucune fuite : la valeur n'est jamais résolue par cette route. À contrôler que l'écran consommateur applique les droits habituels sur l'équipe rappelée.

## Passe periode-1 (D-357)

Commit audité : 3b1fe83. Périmètre : `git diff 5d56457..3b1fe83 -- packages/api/src` (paramètre `fin` de `GET /api/charge`, `/api/charge/couts`, `/api/pilotage/export`, `/api/arretes/:id`). Méthode : lecture seule.

Aucun constat bloquant. Numérotation à la suite de SEC-87.

- **SEC-88** (backlog, basse, S) : aucun limiteur dédié sur ces lectures ; avec `fin`, une lecture coûte au plus 3 fois celle de 12 mois (une requête SQL bornée par la période, coût linéaire, `n` plafonné à 36 côté serveur avant toute requête). Un compte légitime peut répéter les lectures lourdes ; à joindre à un limiteur général d'API si on le décide (même thème que SEC-47).
- Conformes : `fin` validé par la même expression que `debut` (répété, vide, injection : 400), années 2000 à 2099, `n` de 1 à 36 ; ordre des refus inchangé (401, 403, 400, 404) ; nom de fichier composé seulement de chiffres et de tirets (SEC-11 : `debut`, `fin` validés, identifiant numérique) ; droits inchangés, `fin` ne touche aucun filtre de droits ; disponible figé d'un arrêté jamais recalculé (mois sans figé : champs vides).

## Passe securite-3 (D-371), 2026-12-05

Commit audité : d2f5d20. Périmètre : `git diff 0fd73ce..HEAD` (`packages/api/src/journal.ts`, `app.ts`, `config.ts`, `routes/auth.ts`, `e2e/global-setup.ts`, `scripts/role-application.sh`, `docker/initdb/role-application.sh`, `docker-compose.yml`, `.env.production.example`, `docs/installation.md` §3, §4, §5, §7, §11). Méthode : lecture du code et des sources de Fastify 5.12.8 et de Pino 10.4.0 ; `npm audit --omit=dev` : 0 vulnérabilité ; `package-lock.json` inchangé. Aucun test lancé, aucune base touchée. Aucun point bloquant.

### État des constats antérieurs

- **SEC-4** : fait (f366ad3, d2f5d20). Avertissement au démarrage si `NODE_ENV=production` et `COOKIE_SECURE=0` (`packages/api/src/config.ts`, HTC-1 ; le `Dockerfile` pose `NODE_ENV=production`). Documentation : HTTP simple réservé au premier essai (§3), HTTPS configuration normale, intranet compris, `tls internal` (§4), `PORT=127.0.0.1:8080` ; `.env.production.example` : commentaires seuls (HTC-2). Risque résiduel accepté par le cadrage du porteur : défauts inchangés (`COOKIE_SECURE=0`, port publié sur toutes les interfaces). L'avertissement passe par `console.warn`, hors du journal JSON, visible dans `docker compose logs app`.
- **SEC-5** : en partie (ea3ac2c). Rôle facultatif, non superutilisateur ; `scripts/role-application.sh` : mot de passe lu par `\getenv`, jamais en argument ; identifiants cités (`:"role_app"`, `%I`) ; refus sans changement d'un rôle à droits étendus, sans LOGIN, ou du rôle de connexion ; aucun `DROP` ni `DELETE`. Initialisation du conteneur neuf seulement ; une seule des deux variables : échec fermé. Restauration (`pg_restore --no-owner`) : objets rendus au superutilisateur, procédure documentée (relancer le script) ; un oubli donne des refus, pas de droits en trop. Reste : par défaut l'application est toujours superutilisatrice tant que les deux variables ne sont pas posées (bascule par défaut au backlog, décision du porteur).
- **SEC-6** : fait (f366ad3, f588b4e). Journal Pino, `info` par défaut (`LOG_LEVEL`, valeur inconnue → `info` et avertissement) ; cookie, autorisation et champs de mot de passe masqués (JRN-5) ; connexions réussies, échouées, bloquées (JRN-3, JRN-4) ; toute erreur 5xx ou sans code journalisée, réponse `500 {erreur:'Erreur interne'}` (JRN-1, JRN-2) ; 4xx relancées au gestionnaire par défaut, identiques à l'octet (JRN-6) ; JSON mal formé : aucun extrait du corps dans l'erreur ; e2e silencieux.

### Tableau des constats

| Id | Titre | Gravité | Effort |
| --- | --- | --- | --- |
| SEC-89 | Erreur 500 : le `detail` PostgreSQL entre dans le journal | basse | XS |
| SEC-90 | Identifiant de connexion journalisé sans borne | basse | XS |
| SEC-91 | Événements de mot de passe non journalisés | basse | XS |
| SEC-92 | Docker : journal sans rotation | basse | XS |

### SEC-89 Erreur 500 : le `detail` PostgreSQL entre dans le journal

**Corrigé dans le lot (f588b4e, JRN-8-r3)** : sérialiseur `err` propre, sans `detail`, `where` ni `internalQuery`.

**Test de `internalQuery` ajouté (D-411, JRN-11)** : fonction PL/pgSQL qui exécute une instruction à syntaxe fausse (PostgreSQL renseigne `internalQuery`) ; clé et texte absents du journal ; mutation de `CHAMPS_ERREUR_RETIRES` (retrait de `internalQuery`) prouvée rouge.

- **Gravité** : basse.
- **Preuve** : `request.log.error({ err: error, … })` ; le sérialiseur standard copie toutes les propriétés énumérables (`pino-std-serializers/lib/err.js`) ; `DatabaseError` porte `detail` et `where`.
- **Risque** : une violation de NOT NULL ou de CHECK inattendue produit « Failing row contains (…) » : haché argon2, données personnelles, taux ou coûts dans le journal et ses copies.
- **Correction proposée** : sérialiseur `err` qui garde `type`, `message`, `stack`, `code`, `constraint`, `table`, `column` et retire `detail`, `where`, `internalQuery`.
- **Effort** : XS.

### SEC-90 Identifiant de connexion journalisé sans borne

**Corrigé en partie dans le lot (f588b4e, JRN-9)** : identifiant tronqué à 64 caractères dans le journal (échec, succès, blocage). Reste : borne dans le schéma de `POST /api/auth/login` (changerait la validation, non faite).

- **Gravité** : basse.
- **Preuve** : `packages/api/src/routes/auth.ts` (`identifiant: z.string().optional()`, sans `max`) ; identifiant écrit tel quel, y compris quand le limiteur bloque.
- **Risque** : lignes de près d'1 Mio par requête non authentifiée, même après blocage (voir SEC-92) ; un mot de passe tapé dans le champ identifiant écrit en clair au niveau `warn`.
- **Correction proposée** : `max(254)` dans le schéma (401 comme aujourd'hui), troncature à 64 caractères dans `journaliserConnexion` ; option : n'écrire l'identifiant d'un échec que s'il correspond à un compte.
- **Effort** : XS.

### SEC-91 Événements de mot de passe non journalisés

- **Gravité** : basse.
- **Preuve** : `packages/api/src/routes/auth.ts` (échec du mot de passe actuel : limiteur seulement ; seul le blocage est journalisé) ; changement réussi, réinitialisation par un administrateur (`packages/api/src/routes/utilisateurs.ts`, champ `mot_de_passe`) et déconnexion non journalisés.
- **Risque** : prise de compte par session volée ou réinitialisation par un administrateur sans trace.
- **Correction proposée** : `info` pour le changement réussi, `warn` pour l'échec (utilisateur, IP, résultat) ; `info` pour la réinitialisation (auteur, compte visé) ; jamais de valeur de mot de passe.
- **Effort** : XS.

### SEC-92 Docker : journal sans rotation

- **Gravité** : basse.
- **Preuve** : `docker-compose.yml` (aucune clé `logging` : pilote `json-file` sans limite) ; deux lignes par requête au niveau `info`, dont une avec tous les en-têtes.
- **Risque** : journal sans fin sur l'hôte (`/var/lib/docker/containers`), disque plein, base et application arrêtées.
- **Correction proposée** : service `app`, `logging: { driver: json-file, options: { max-size: '10m', max-file: '5' } }` (défaut de déploiement : décision du porteur), sinon un paragraphe au §7 de `docs/installation.md` ; option : en-têtes sur les seules erreurs.
- **Effort** : XS.

### Conformes

- **SEC-93** : réponses journalisées sans `Set-Cookie` ; corps des requêtes jamais journalisé ; JSON échappé (pas d'injection de lignes) ; `gererErreur` posé avant toute route, seul `setErrorHandler` ; code inférieur à 400 ou d'au moins 600 → 500 générique ; applications de test silencieuses sans `logLevel` ; IP journalisée selon `TRUST_PROXY` (falsifiable avec `TRUST_PROXY=1`, déjà noté par SEC-10).
- **SEC-94** : rôle `NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS`, propriétaire de la base, schéma `public` à `pg_database_owner` ; migrations au démarrage possibles ; `COPY … TO PROGRAM` refusé ; retour arrière documenté, aucune donnée touchée.

## Passe securite-3b (D-372), 2026-12-05

Commit audité : 681e812, plus les modifications non commitées de `.env.production.example` et `docs/installation.md`. Périmètre : `git diff a049d00..HEAD` (`packages/api/src/journal.ts`, `docker-compose.yml`, tests MPB-1 à MPB-7, ROL-9-r1, JRN-5-r1, JRN-10) et la documentation (§2, §4, §5, §8, §11, notes de version). Méthode : lecture du code et des sources de pg 8.23.1, pg-connection-string 2.14.1 et pgpass 1.0.5 (MIT). `npm audit --omit=dev` : 0 vulnérabilité. `package-lock.json` inchangé. Aucun test lancé, aucune base touchée. SEC-93 et SEC-94 étant déjà pris (liste « Conformes » de securite-3), les constats commencent à SEC-95.

**Synthèse** : rien de bloquant. Le mot de passe sort de l'URL sans nouvelle exposition ; une installation existante se connecte comme avant ; le journal ne contient plus les en-têtes. SEC-95 et SEC-97 (documentation) corrigés dans le lot avant le commit docs ; SEC-96, antérieur au lot, au backlog (décision du porteur).

### État des constats antérieurs

- **SEC-6** : renforcé (681e812). `serialiserRequete` ne renvoie plus `headers` ; `req.headers.cookie` et `req.headers.authorization` restent masqués en filet. Plus de User-Agent ni de `X-Forwarded-For` brut dans le journal : perte d'information pour une enquête, acceptée par le porteur (D-371 (7) (ii) refusé).
- **SEC-13** : en partie. §5 passe le mot de passe par `PGPASSWORD` lu sans écho plutôt que dans l'URL visible par `ps`. `umask 077` dans `backup.sh` reste à faire.
- **SEC-92** : toujours ouvert (rotation) ; lignes `incoming request` plus courtes sans les en-têtes.

### Tableau des constats

| Id | Titre | Gravité | Effort | Statut |
| --- | --- | --- | --- | --- |
| SEC-95 | Pare-feu §4 : règle `DOCKER-USER` non persistante, contournable en IPv6 | moyenne | XS | corrigé (D-372, documentation) |
| SEC-96 | Conteneur `app` : mot de passe du superutilisateur reçu par `env_file` | moyenne | S | backlog, décision du porteur |
| SEC-97 | Documentation sans Docker : mots de passe dans le shell | basse | XS | corrigé (D-372, documentation) |

### SEC-95 Pare-feu §4 : règle `DOCKER-USER` non persistante, contournable en IPv6

- **Gravité** : moyenne (cas du porteur : Docker dans une VM, proxy HTTPS sur une autre machine).
- **Constat** : le premier texte présentait `ufw` en premier (sans effet sur les ports publiés par Docker en IPv4), une règle `iptables -I DOCKER-USER` volatile (perdue au redémarrage), limitée à IPv4 (publication possible sur `[::]:8080` par `docker-proxy`, qui passe par INPUT), sans contrôle depuis un autre poste.
- **Risque** : après un redémarrage, port 8080 ouvert au réseau sans que personne ne le voie : connexion en HTTP simple, `X-Forwarded-For` falsifiable avec `TRUST_PROXY=1` (SEC-10).
- **Correction faite** (docs/installation.md §4) : publication sur l'IPv4 de la VM seulement (`PORT=<IPv4 de la VM>:8080`) ; règle `DOCKER-USER` par `conntrack --ctorigdstport`, persistante dans `/etc/ufw/after.rules` ; contrôle `curl` depuis un autre poste, aussi après redémarrage ; lien proxy → VM sur un réseau de confiance. Reste au backlog (avec SEC-10) : `TRUST_PROXY` limité à l'adresse du proxy (Fastify accepte une adresse ou une plage CIDR).

### SEC-96 Conteneur `app` : mot de passe du superutilisateur reçu par `env_file`

- **Gravité** : moyenne ; antérieur au lot (`env_file: .env`).
- **Constat** : `docker-compose.yml`, service `app`, `env_file: .env` : tout `.env` entre dans l'environnement de `app`, y compris `POSTGRES_PASSWORD` du superutilisateur, même avec `POSTGRES_APP_USER` et `POSTGRES_APP_PASSWORD`. `config.ts` ne lit `POSTGRES_PASSWORD` que pour un avertissement.
- **Risque** : une faille future donnant l'exécution de code ou la lecture de `/proc/self/environ` livre le mot de passe du superutilisateur ; `COPY … TO PROGRAM` dans `db` ensuite. Le rôle non superutilisateur (SEC-5) ne protège alors plus. Visible aussi par `docker inspect`.
- **Correction proposée** : retirer `env_file` de `app` et lister dans `environment` les seules variables utiles (`COOKIE_SECURE`, `TRUST_PROXY`, `INITIAL_ADMIN`, `LOG_LEVEL`…), chacune avec son défaut actuel ; avertissement « mot de passe du modèle » par une autre voie. Choix de déploiement : décision du porteur.
- **Effort** : S.

### SEC-97 Documentation sans Docker : mots de passe dans le shell

- **Gravité** : basse.
- **Constat** : `psql -c "CREATE ROLE … PASSWORD '<mot de passe>'"` (§8), `PGPASSWORD='…'` en ligne de commande (§5), `node -p … '<mot de passe>'` en argument (§8) : `$`, `` ` ``, `"`, `\`, `!` interprétés par le shell, mot de passe dans l'historique et la liste des processus.
- **Correction faite** : §8 étape 1, `CREATE ROLE planersource LOGIN` puis `\password planersource` (saisie masquée, hachage côté client) ; §5, `read -rs PGPASSWORD && export PGPASSWORD` ; encodage par `read -rs MDP` et variable d'environnement.

### Conformes (sans identifiant)

- **pg** : URL sans mot de passe → chaîne vide (pg-connection-string `index.js:45`) → `val('password')` (`pg/lib/connection-parameters.js:9-23`) prend `PGPASSWORD` ; un mot de passe dans l'URL reste prioritaire (MPB-7) ; propriété `password` non énumérable ; erreurs `28P01` sans mot de passe.
- **Exposition** : `PGPASSWORD` visible par `docker inspect` et `docker compose config`, comme `DATABASE_URL` avant le lot ; aucune nouvelle surface ; absent du journal et de la sortie de `role-application.sh` (MPB-3, MPB-4, MPB-5).
- **Installation existante** : même valeur par `PGPASSWORD` qu'une fois décodée de l'URL ; démarrage sans changer `.env` (MPB-6) ; `DATABASE_URL` de `.env` remplacée par `environment`, comme avant.
- **Règle d'écriture `.env`** : apostrophes simples et `\'`, deux limites documentées (`\` final, `\'`) ; mot de passe difficile intact jusqu'à `db` et `app` (MPB-2, MPB-3).
- **Scripts** : `role-application.sh` (deux exemplaires) par `\getenv` et `:'mdp_app'`, inchangés, mot de passe d'un rôle existant jamais modifié (MPB-4) ; sauvegarde et restauration Docker par le socket de `db`, sans mot de passe ; `backup.sh` et `restore.sh` sans Docker lisent `PGPASSWORD` ; healthcheck `pg_isready` sans mot de passe ; `create-admin` par `docker compose exec app` hérite de `PGPASSWORD`.
- **Journal** : méthode, URL, hôte, adresse IP et port seulement (JRN-10) ; `redact` gardé.

## Passe param-1 (D-376), 2026-12-05

Routes publiques (`GET /api/parametres/public`, `GET /api/parametres/logo/<variante>`), envoi de fichier (`PUT /api/parametres/logo/<variante>`), `PATCH /api/parametres`, historique, affichage web, migration 032. Aucun constat bloquant ; aucune dépendance ajoutée (le moteur devient dépendance de workspace du web).

### SEC-98 — Envoi du logo lu avant l'authentification
- **Gravité** : basse.
- **Constat** : Fastify lit le corps (512 000 octets au plus, limite locale au plugin des deux PUT) avant le `preHandler` d'authentification : un anonyme peut faire tamponner 500 Ko par requête. Les autres routes gardent leur limite. Le 401 reste prioritaire sur 400 et 422.
- **Décision** : acceptée telle quelle (choix à ratifier, D-376) ; correctif optionnel (refus en `onRequest` sans cookie de session, ou limitation de débit au reverse proxy) au backlog.

### SEC-99 — Logo reconnu par l'en-tête seulement
- **Gravité** : basse.
- **Constat** : signatures PNG, JPEG, RIFF/WEBP ; SVG impossible ; type fixé par le serveur, `X-Content-Type-Options: nosniff` : pas de XSS. Un fichier tronqué ou polyglotte est servi comme image, sans effet côté navigateur. Pas de contrôle des dimensions (bombe de décompression, administrateur seul).
- **Décision** : non prioritaire, au backlog.

### SEC-100 — Cache long d'un logo retiré
- **Gravité** : basse.
- **Constat** : adresse versionnée (hash) en `public, immutable` ; un logo remplacé ou retiré reste en cache navigateur sous son ancienne adresse jusqu'à un an. Voulu (SPEC §8 point 3) : ne pas envoyer de logo confidentiel.

### Conformes (sans identifiant)
- **PATCH** : noms de colonnes tirés des clés d'un `strictObject` zod à 4 clés fixes, valeurs paramétrées ; `logo_<variante>` issu de deux constantes : pas d'injection SQL.
- **Historique** : la version du logo seulement, jamais les octets. **Cache** : au plus 2 × 500 Ko, invalidé après la validation de la transaction (garde de génération).
- **Routes publiques** : nom, monnaie, bandeau visible, adresses de logo seulement ; lisibles pendant un changement de mot de passe requis, écritures sous `requireAdmin` bloquées. **CSRF** : `SameSite=lax`, PUT et PATCH non déclenchables par requête inter-sites simple.
- **Web** : nom et bandeau en nœud texte React et attribut `title`, aucun `dangerouslySetInnerHTML` ; `document.title` sans injection HTML.
- **Migration 032** : non destructive, contraintes cohérentes (`id` = 1, variante sombre sans claire).

## Passe param-2 (D-378), commit audité bc3d19b

Ordre des refus du logo (`onRequest` avant le corps), `PATCH` `couleurs`, injection par les variables CSS, nom d'organisation, migration 033. Aucun constat bloquant ; aucune dépendance ajoutée.

### SEC-101 — Administrateur au mot de passe à changer : corps du logo lu avant son 403
- **Gravité** : basse.
- **Constat** : le hook du plugin ne teste pas `doit_changer_mot_de_passe` ; ce contrôle est dans le `preHandler` global, après le parseur : jusqu'à 500 Ko tamponnés, 413 ou 415 au lieu de 403.
- **Décision** : au backlog (XS, helper partagé avec `app.ts`).

### SEC-102 — `loadUser` exécuté deux fois sur le PUT du logo
- **Gravité** : négligeable. **Décision** : acceptée.

### SEC-103 — Migration 033 : valeurs des couleurs non contrôlées en base
- **Gravité** : basse (défense en profondeur) : une écriture SQL directe pourrait atteindre `GET /api/parametres/public` et le style en ligne ; l'API ne peut pas la produire.
- **Décision** : au backlog (revalider `#RRGGBB` dans `poserCouleurs`, XS).

## Lot droits-matrice (D-395), 2026-12-06

Identifiants SEC-104 et SEC-105 proposés par @securite renumérotés SEC-107 et SEC-108 (SEC-104 à SEC-106 déjà pris par D-388).

Commit audité : 77978d2 (branche travail). Périmètre : `git diff d9c2c5a..HEAD -- packages/api/src` (module `droits/montants.ts`, remplacement de `voitFinances`, `roleVoitFinances`, `requireFinances`, `projetsSousFinances`, `idsEcrits` des arrêtés ; masquage du point 4 dans `charge/tableau.ts`) et le garde-fou `packages/api/test/garde-fou-montants.ts` (GFM-1-r1, GFM-2). Méthode : lecture du code et des appelants (`git grep`), essai du motif du détecteur par `node -e` sur des formes fautives (scratchpad, hors dépôt). `npm audit --omit=dev` : 0 vulnérabilité ; `package-lock.json` inchangé. Aucun test lancé, aucune base touchée.

**Synthèse** : aucun constat bloquant. Le refactor ne change aucune réponse d'API pour aucun rôle. Le masquage du point 4 ne révèle rien que le mode Charge ne donne déjà au chef. Le garde-fou a deux limites de conception (grain du module, détection lexicale), à compléter par un balayage dynamique des routes. Compte administrateur par défaut non touché.

### Tableau des constats

| Id | Titre | Gravité | Effort | Bloquant |
| --- | --- | --- | --- | --- |
| SEC-107 | Garde-fou des montants au grain du module (un appel couvre toutes les routes du module, exemptions par module entier, imports indirects non suivis) | basse | M | non |
| SEC-108 | Détecteur lexical : propriété abrégée, colonne SQL renvoyée telle quelle et clé hors liste non détectées | basse | M | non |

### SEC-107 Garde-fou des montants au grain du module

- **Gravité** : basse (défense en profondeur ; aucune fuite actuelle).
- **Preuve** : `packages/api/test/garde-fou-montants.ts:56` (`appelleMontants` : un seul emploi d'un nom importé de `droits/montants.ts` suffit pour tout le module) ; `packages/api/src/routes/plan-de-charge.ts:75,93,103` (trois routes, la décision n'est appelée qu'aux lignes 95 et 116) ; `packages/api/test/garde-fou-montants.ts:143` (seuls les imports directs d'une route sont suivis) ; `packages/api/test/garde-fou-montants.test.ts:57,59` (`routes/modeles-vue.ts`, `routes/projets.ts` exemptés en entier).
- **Risque** : une nouvelle route ajoutée à `routes/plan-de-charge.ts`, `routes/elements.ts` ou `routes/projets.ts` qui renvoie `lireCoutsFins` ou `charge_vendue` sans appeler `voitMontants` passe GFM-1-r1 : montants livrés au leader métier ou au chef hors portée sans alerte.
- **Correction proposée** : garder GFM-1 et ajouter un test dynamique : énumérer les routes GET de l'application (hook `onRoute` de Fastify), les appeler sur le monde `creerMondeDroits` en leader métier et en chef hors portée, et vérifier par `clesProfondes` l'absence de toute clé de montant (et d'en-tête CSV à montant).
- **Effort** : M.

### SEC-108 Détecteur lexical : formes non détectées

- **Gravité** : basse (défense en profondeur ; aucune fuite actuelle).
- **Preuve** : `packages/api/test/garde-fou-montants.ts:21-23` (clé suivie de `:` ou nom exact entre guillemets). Essai du motif par `node -e` : `return { cout, marge };` → non détecté ; `db.query("SELECT id, charge_vendue FROM activite")` puis `return rows` → non détecté ; `RETURNING *` et `SELECT a.*` → non détectés ; `{ couts: x }`, `{ cout_total: 1 }` → non détectés ; `{ cout: 1 }` → détecté.
- **Risque** : un module qui renvoie une ligne SQL brute contenant `charge_vendue` ou `montant`, ou une propriété abrégée, n'est pas vu comme producteur : il n'est contrôlé ni comme producteur ni comme route important un producteur.
- **Correction proposée** : la même que SEC-107 (balayage dynamique par rôle) ; à défaut, ajouter au détecteur la propriété abrégée (`[{,]\s*(?:CLES)\s*[,}]`) et les noms de colonnes de montant dans le texte SQL (`charge_vendue`, `montant` hors `::`).
- **Effort** : M (avec SEC-107), XS pour l'extension du motif seule.

### Conformes (sans identifiant)

- **Équivalence du refactor** : `voitMontants(acteur, p)` = ancien `voitFinances` (`peut_ecrire` et rôle administrateur ou chef de projet, `packages/api/src/droits/montants.ts:17`) ; `requireMontants` (ligne 30) = ancien `requireFinances` (401, puis 403 leader et ressource) ; `roleVoitMontants` = ancien `roleVoitFinances` ; `projetsAMontants` (ligne 39) = ancien `projetsSousFinances`. Routes vérifiées : arrêtés (liste, lecture, export, enregistrement), coûts fins, `GET /api/pilotage/export`, historique de projet, Gantt, planning, activités (POST, PATCH, finir, déplacer), export des coûts, taux, taux d'équipe, taux du jour : même décision qu'avant pour chaque rôle.
- **Arrêtés** : `idsEcrits` (modèles compris) remplacé par `projetsAMontants` (projets ordinaires seulement) dans `arretes/lecture.ts` : plus restrictif, sans effet, un arrêté ne contient jamais de modèle (§12.7 point 11) ; leader et ressource arrêtés avant par `requireMontants` ; enregistrement inchangé (`projetsVisibles` filtré par `peut_ecrire` avant, mêmes projets pour l'administrateur et le chef).
- **Défauts `finances = false`** (`planning/elements.ts` `lirePlanning`, `planning/vendu.ts` `vueActivite`) : tous les appelants de `vueActivite` et l'appel de `lirePlanning` des routes passent la valeur ; les appelants par défaut (`export/imputations.ts:88`, `planning/copie.ts:70`, `planning/mes-taches.ts:86`, `planning/priorites.ts:110`) passaient `peutEcrire = false`, donc `finances` valait déjà faux. Défaut fermé : plus sûr.
- **Point 4 (masquage en Coût « Par ressource »)** : `avecCharge` (`packages/api/src/charge/tableau.ts:344`) est calculé sur `charge.lignes`, issues de `lireChargeFine` pour le même utilisateur, que le mode Charge et `GET /api/charge` lui donnent déjà en jours sur tous les projets (D-265 point 1) ; le masquage (ligne 654) ne fait que retirer une ligne. Aucune information nouvelle pour le chef ; leader métier refusé en Coût (403), rôle ressource refusé (403). Branche arrêté : lignes déjà filtrées par `projetsAMontants` pour un arrêté d'autrui.
- **Compte administrateur par défaut** : `git diff d9c2c5a..HEAD -- packages/api/src/auth` ne touche que `auth/user.ts` (suppression de `roleVoitFinances`) ; `auth/dev-admin.ts`, les migrations et les scripts sont inchangés (dernier commit sur `dev-admin.ts` : 029a2f9).

## Lot libelles (D-400), 2026-12-07

Passe @securite sur `git diff fd96e07..HEAD` (API, migration 036, moteur, web), lecture seule. Bloquant : aucun.
- **À ratifier, LIB-S1 (basse)** : la contrainte `parametres_libelles_forme` (`036_libelles.sql`) contrôle objet, clés connues, valeurs textes non vides ; longueur 1 à 40, CR, LF et unicité ne sont tenus que par l'API (`engine/src/libelles.ts` `normaliserLibelle`, `verifierLibelles`). Seul le rôle d'administration de la base peut contourner ; NUL refusé par jsonb. Conservé tel quel (choix à ratifier, D-400).
- **À ratifier, LIB-S2 (basse)** : `normaliserLibelle` accepte les caractères de contrôle Unicode invisibles (U+200B, U+202E). Écriture réservée à l'administration, rendu en texte React. Conservé tel quel (choix à ratifier, D-400).
- **Conforme** : validation zod stricte (clés, types, `null`), fusion sous `FOR UPDATE`, refus 422 sans écriture ni historique ni invalidation du cache, ordre 401, 403, 400, 422 ; noms de colonnes de l'`UPDATE` issus des clés du `strictObject`, valeurs paramétrées ; migration non destructive ; lecture publique : trois textes courts, `no-cache` et ETag ; en-têtes CSV tous passés par `produireCsv` (préfixe `'` devant `= + - @`) ; aucun `dangerouslySetInnerHTML` ; écriture et lecture administrateur sous `requireAdmin`.

## Lot libelles-2 (D-401), 2026-12-07

Passe @securite sur `git diff c4cdecf..HEAD` (`engine/src/libelles.ts`, migration 037, tests libelles-2), lecture seule. Bloquant : aucun.
- **Conforme** : la migration 037 est transactionnelle (`db/migrate.ts`, BEGIN/ROLLBACK par fichier) et non destructive (vérification préalable, aucun UPDATE ni DELETE ; échec = rien d'écrit, LIB-15). La contrainte `parametres_libelles_valeurs` (jsonpath `like_regex`) compte en caractères Unicode comme l'API, laisse passer NULL, n'a aucun motif à retour arrière ; coût nul (table à une ligne). Aucune régression.
- **LIB-S1 : partiellement corrigé (D-401, 037)** : longueur 40 et CR/LF tenus en base ; le reste reste à l'API (SEC-111).
- **LIB-S2 : partiellement corrigé (D-401)** : Cc et Cf refusés ; trous restants dans SEC-109.

### SEC-109 — Libellés : invisibles et séparateurs hors Cc/Cf (basse, gardée par le porteur, D-402)
- **Preuve** : `packages/engine/src/libelles.ts` (`/[\p{Cc}\p{Cf}]/u`).
- **Risque** : U+2028 et U+2029 (Zl, Zp), espaces exotiques (Zs) au milieu, remplisseurs U+3164, U+115F, U+1160, U+FFA0, U+2800 (un libellé fait de ces seuls caractères passe), sélecteurs de variation Mn, marques combinantes empilées. Demi-codet isolé (Cs) : probable 500 au lieu d'un refus (non exécuté, à vérifier). Pas d'exécution de code : rendu React échappé, CSV par `produireCsv`.
- **Correction proposée** : refuser aussi Zl, Zp, Cs, Co, Cn, les remplisseurs et les Zs autres que U+0020 ; exiger un caractère visible ; limiter les marques consécutives ; tests par catégorie et pour `\ud800`. Effort S.

### SEC-110 — Unicité des libellés contournable par apparence (basse, gardée par le porteur, D-402)
- **Preuve** : `engine/src/libelles.ts` (`verifierLibelles`, `toLowerCase()` seul).
- **Risque** : lettre latine contre cyrillique, composé contre décomposé, espace contre U+00A0 : deux libellés identiques à l'œil passent.
- **Correction proposée** : comparer sur `normalize('NFKC').toLowerCase()`, espaces réduits. Effort XS.

### SEC-111 — Contrainte de base plus faible que l'API (basse, informative, gardée par le porteur, D-402)
- **Preuve** : `037_libelles_valeurs.sql` (longueur, CR, LF) contre `libelles.ts` (Cc, Cf, rognage).
- **Risque** : seul un accès direct à la base ou une sauvegarde modifiée peut poser des valeurs entourées d'espaces ou invisibles ; risque résiduel faible.
- **Correction proposée** : à ratifier tel quel ; sinon migration 038 avec vérification préalable. Effort S.

## Passe 2026-12-07 : lot bilan-libelles (D-402), commits e82d94f et fa288a7

Sans constat (prochain numéro libre : SEC-112).
- Libellé `terminaison` : mêmes contrôles que les trois autres libellés. Schéma strict, 1 à 40 points de code, ni Cc ni Cf, doublons refusés sans la casse sous verrou (422, rien d'écrit). Preuve : packages/api/src/routes/parametres.ts:80-85, 248-255 ; packages/engine/src/libelles.ts:59-70.
- Gabarits : `libelleDerive` fait un seul passage de remplacement, aucune réévaluation d'un libellé contenant `{reste}`, `{terminaison}` ou `{terminaison_milieu}` (packages/engine/src/libelles.ts:37-46).
- En-têtes CSV : apostrophe contre l'injection de formule, guillemets pour « ; » et guillemet (packages/api/src/export/csv.ts:24-28). Non tracé : le chemin `lignesExport` vers `csv()` (relu par @reviewer).
- Migration 038 : ajout seulement, contrôle préalable des données existantes, contraintes de 036 et 037 conservées.
- Retrait du « non validé » du tableau : un champ de moins dans l'export, aucune fuite de droits ni de montants ; `realise_non_valide` reste renvoyé par l'API.
- Export du bilan : seuls les en-têtes changent (packages/api/src/arretes/lecture.ts:342-351).
- Dépendances : aucune modification (non vérifié par commande).

## Voie rapide D-406 (2026-12-08)

- SEC-12 fait : `.github/workflows/ci.yml`, `permissions: contents: read` au niveau du workflow ; `actions/checkout` (v5.1.0, fbc6f39…), `actions/setup-node` (v5.0.0, a0853c2…), `actions/upload-artifact` (v6.0.0, b7c566a…) épinglées par empreinte de commit complète, lue par `git ls-remote https://github.com/<action> refs/tags/<version>` ; CI-8, CI-9. Aucune étape modifiée ; première exécution de la CI à vérifier au push.
- SEC-14 ouvert : `npm audit` du 2026-12-08 : 7 vulnérabilités modérées, toujours issues de `minimatch` via `typescript-eslint` ; corriger exige de changer `package-lock.json` : mini-lot sécurité. → fait au lot securite-4 (D-407).
- SEC-18 fait : voir plus haut (documentation).
- SEC-103 et SEC-106 faits : `variablesCouleurs` ne produit rien (jeu entier ignoré) si une zone n'est pas `#RRGGBB` et ignore une teinte invalide, donc aucun `color-mix` sur une valeur non contrôlée ; `poserCouleurs` revalide chaque valeur (`#RRGGBB` ou `color-mix(in srgb, #RRGGBB N%, white|black)`) avant `setProperty` ; CLR-32, CLR-33. SEC-101 et SEC-105 restent au mini-lot sécurité (API, migration).
- SEC-92 : décision du porteur (2026-12-08) : rotation des journaux Docker par défaut, 3 fichiers de 10 Mo ; à coder au mini-lot sécurité.

## Lot securite-4 (D-407), 2026-12-08

Commits audités : 95eee5f à HEAD (branche travail), `git diff cbab52b..HEAD`. Périmètre : SEC-11, SEC-14, SEC-90, SEC-91, SEC-92, SEC-101, SEC-105. Rapport de @securite (lecture seule, aucun test lancé) ; compte administrateur par défaut non touché.

**Synthèse** : aucun constat de gravité moyenne ou plus. Corrigés : SEC-11, SEC-14, SEC-90 (reste), SEC-91, SEC-92, SEC-101, SEC-105.

- SEC-11 fait : `enteteFichier` (`packages/api/src/export/nom-fichier.ts`) ; les six sites de `Content-Disposition` (`arretes.ts`, `export-couts.ts`, `export-imputations.ts`, `plan-de-charge.ts` deux fois, `references.ts`) l'emploient, aucun autre ne reste (`git grep`) ; `filename*` seulement quand l'assainissement change le nom (en-têtes d'avant inchangés à l'octet).
- SEC-90 fait : `max(254)` sur `identifiant` et `email` ; 401 de même corps qu'un identifiant inconnu ; journal : « identifiant inconnu » sans compte actif correspondant, identifiant tronqué à 64 caractères pour un compte connu.
- SEC-91 fait : événement `changement_mot_de_passe` (succès `info`, échec `warn`, réinitialisation `info` avec auteur et cible), jamais de valeur.
- SEC-92 fait : `json-file`, `max-size` 10m, `max-file` 3 sur `db` et `app`.
- SEC-101 fait : le hook du PUT du logo répond 403 « Changement de mot de passe requis » avant le corps ; définition commune avec `app.ts` (`acces.ts`).
- SEC-105 fait : migration 039, contrainte `parametres_teinte_centre` ; données vérifiées avant.
- SEC-14 fait : `npm audit` avant : 7 vulnérabilités modérées ; après : 0 (aussi `--omit=dev`) ; `npm run licenses` : 132 paquets d'exécution, 178 d'outillage ; `npm run sbom -- --check` : à jour. @securite n'a pas relu le diff du verrou ligne à ligne ni les `hasInstallScript` (non vérifié).
- **SEC-113** (basse, S) : une requête SQL indexée par requête bloquée (pour savoir si l'identifiant est connu) ; un client bloqué occupe une connexion du pool sans limite. Corrigé en partie : base indisponible, le 429 reste la réponse. Reste au backlog : journaliser le blocage une fois par fenêtre, ou sans requête.
- **SEC-114** (basse, XS) : le refus « nouveau mot de passe identique » n'écrit pas d'événement. Acceptée (le mot de passe actuel est déjà vérifié).

## Lot securite-5 (D-410), 2026-12-08

Passe @securite, commit audité b0b2011, lecture seule, aucun test lancé. Aucun constat critique ni haut ; SEC-8, SEC-9, SEC-10, SEC-95, SEC-67 à SEC-71, SEC-113 et la CSP corrigés. Fastify 5 traite un `trustProxy` numérique comme « aucune confiance » (`node_modules/fastify/lib/request.js`, `getTrustProxyFn`) : le nombre de sauts est converti en fonction dans `app.ts`.

- **SEC-115** (moyenne, XS) : `TRUST_PROXY=1` par défaut (décision du porteur, D-410 (0)) avec un port publié sur toutes les interfaces (`docker-compose.yml`) : sans frontal ou sans filtrage réseau (docs/installation.md §4), un client joint le port et choisit son adresse par `X-Forwarded-For` (limiteur contourné). Correction proposée : publier par défaut sur `127.0.0.1`, ou avertir au démarrage. Non appliquée (changerait le déploiement) : documentée (« sans frontal, `TRUST_PROXY=0` »), au backlog, à ratifier (D-410, « Choix à ratifier »).
- **SEC-116** (basse, S) : un bilan en attente du verrou garde une connexion jusqu'à 10 s (`delaiVerrouCalcul`) ; 10 `POST` simultanés d'un utilisateur autorisé épuisent le pool. Commentaire corrigé (la connexion est détruite, pas rendue) ; limitation des bilans en attente au backlog.
- **SEC-117** (basse, XS) : `X-Forwarded-Host` fourni par le client est cru par le contrôle d'origine avec `trustProxy`, l'exemple nginx ne le pose pas. Risque théorique (`Sec-Fetch-Site` passe avant, un client hors navigateur n'a pas de cookie à exploiter). Au backlog : `proxy_set_header X-Forwarded-Host $http_host;` ou lecture de `Host` seul.
- **SEC-118** (basse, S) : `no-store` posé sur les bilans seulement ; les autres réponses à montants (exports de coûts, Gantt, plan de charge) n'ont pas de `Cache-Control`. Au backlog (hook global sur `/api`).
- **SEC-119** (basse, XS) : limiteur : purge de toutes les tables à chaque tentative, `signales` hors `taille()`, rotation d'adresse IPv6 (/64). Au backlog.
- Conformes : en-têtes sur les erreurs, les 404 et les réponses `sirv` ; CSP (empreinte lue dans `index.html` au démarrage ; `style-src-elem 'unsafe-inline'` pour l'élément `<style>` de Radix : risque jugé faible, `img-src`, `font-src`, `connect-src` à `'self'`) ; contrôle d'origine (méthodes sûres, `Origin: null`, casse, port) ; `lireTrustProxy` ; version absente sans session ; plafond de 100 bilans sous le verrou ; SEC-113 (une requête, une ligne, requête paramétrée, inconnu jamais écrit).
- Limites : index.html sans script en ligne donne une CSP sans empreinte, sans avertissement ; ni HSTS ni Permissions-Policy (HSTS : frontal) ; Caddy non testé.

## Lot rapidite-1 (D-412), 2026-12-08

Passe @securite, commit audité e47cc48, plage `30ad311..e47cc48 -- packages/ scripts/`, lecture seule, aucun test lancé. Aucune dépendance changée (`package.json` et `package-lock.json` identiques sur la plage). Aucun constat critique, haut ou moyen ; SEC-32, SEC-37 (reste), SEC-41, SEC-42, SEC-46, SEC-116 et SEC-119 corrigés ; SEC-82 fermée par décision du porteur (D-412 (0)).

- **SEC-120** (basse, S) : seule l'attente de `planning_graphe` est bornée (5 s) ; le nombre de transactions qui l'attendent ne l'est pas, ni sa durée de détention (copie de projet), ni les attentes de `verrouillerRacines` et `element_rangs_<projet>` ; pool de 10 sans `connectionTimeoutMillis` ni `statement_timeout`. Plusieurs comptes qui écrivent et réessaient peuvent encore occuper le pool, moins qu'avant (SEC-41). Piste : compteur des écritures de graphe en attente (comme les bilans), `connectionTimeoutMillis`, `statement_timeout` dans la copie. Au backlog (lot A).
- **SEC-121** (basse, XS) : `projetsRelies` lit tous les liens entre projets de l'instance à chaque écriture d'un projet relié, sous le verrou ; listes construites par recopie. Recopie corrigée (`push`, 4167dc5) ; lecture globale gardée (mesurée : dépendance 81 → 28 ms sur le jeu de volumétrie, D-412) ; piste : CTE récursive partie du projet. Au backlog.
- **SEC-122** (basse, informative) : Priorités : la lecture des candidates reste entière, le plafond borne la sortie, le WBS et l'historique ; le groupe de la dernière clé peut dépasser 1 000 lignes avant la coupe. Aucune action en V1.
- **SEC-123** (basse, M, à ratifier) : limiteur : aucun plafond par identifiant toutes adresses confondues ; avec « adresse seule, jamais /64 » (D-412 (0)), un client qui change d'adresse IPv6 essaie sans limite sur un même compte (freiné par argon2). Piste : compteur par identifiant à seuil haut qui ralentit sans bloquer, ou alerte au journal. Décision du porteur.
- Conformes : ordre des verrous inchangé (graphe pris au point où le déclencheur le prenait) ; `lock_timeout` limité à l'attente, annulé par ROLLBACK, rien ne passe à la connexion suivante ; 503 au message constant, `Retry-After: 5`, journal en avertissement sans pile ; compteur des bilans sans course, décrémenté dans `finally` ; Priorités : règle `peut_ecrire` inchangée, `tronque.total` limité aux projets lisibles ; requêtes paramétrées ; nœuds d'entrée négatifs sans collision ; limiteur : fenêtre lue à chaque appel, zone `%eth0` gardée brute, mémoire bornée par 16 minutes de tentatives ; `scripts/volumetrie.ts` : nom de base contrôlé par `^[a-z0-9_]+_test$` et `exigerBaseTest`, hors CI.

## Lot securite-6 (D-413), 2026-12-08

@securite (déploiement, API exposée ; 0f712f9..2b68807, lecture seule) : aucun constat, pas de SEC-124.

- SEC-115 : `${ADRESSE_PUBLICATION:-127.0.0.1}:${PORT:-8080}:8080` ; valeur vide → 127.0.0.1 ; l'ancienne forme `PORT=127.0.0.1:8080` donne une spécification invalide rejetée par `docker compose` (échec sans exposer le port), dite dans les notes de mise à jour.
- SEC-117 : `origineRefusee` reçoit `request.headers.host` ; plus aucune lecture de `request.host` ni de `X-Forwarded-Host` ; sans `Host`, une écriture avec `Origin` est refusée (échec côté sûr).
- SEC-118 : `no-store` posé en `onSend` sur toute réponse `/api` sans règle propre, erreurs comprises ; logo et paramètres publics (304 compris) gardent leur règle ; le chemin `hijack` ne sert que du non-`/api`.
- SEC-123 : risque accepté par le porteur (réseau interne, freinage par argon2), aucun code.
- Observation : `.env.example` ne cite pas `ADRESSE_PUBLICATION` (documenté dans installation.md et docker-compose.yml).

## Lot regroupement-equipe (D-415), 2026-12-09

@securite (API exposée, droits des montants ; db2c969..70e2fad, commit audité 70e2fad, lecture seule) : aucun constat, pas de SEC-124.

- Ligne d'équipe = somme des paires visibles de ses ressources (`packages/api/src/charge/tableau.ts:788-794`) ; masquage Coût (D-395) appliqué avant le regroupement (`tableau.ts:764-765`, 778) ; ni taux ni vendu (`tableau.ts:806-812`) : aucun montant, taux ou vendu de plus que « Par ressource » (RGE-4-r1, RGX-2).
- Export : aucune lecture en base de plus ; refus 401, 403, 400 (`equipe` avec `arrete`), 404 (`packages/api/src/routes/plan-de-charge.ts:125-140`, RGX-3) ; `Cache-Control: no-store` du hook global (`packages/api/src/app.ts:163`).
- Noms d'équipe du CSV protégés par `champTexte` (`packages/api/src/export/csv.ts:27-40`) ; « Équipe <id> » rendu en texte par React.
- Migration 040 non destructive (contrainte CHECK élargie, transaction par migration) ; garde-fou des montants toujours pertinent (`tableau.ts` reste pur).

## Lot exercice-fiscal (D-416), 2026-12-09

@securite (API exposée, paramètres, modèles de vue ; b7b4374..24910b7, commit audité 24910b7, lecture seule, aucun test lancé) : aucun constat, pas de SEC-125.

- `exercice_debut` : zod `int().min(1).max(12)` dans un `strictObject` (`packages/api/src/routes/parametres.ts:104-116`) ; `requireAdmin` en preHandler avant la lecture du corps, puis 400 (`parametres.ts:232-234`) : ordre 401, 403, 400. Noms de colonnes du `UPDATE` tirés des seules clés du `strictObject`, valeurs paramétrées (`parametres.ts:261-265`).
- Historique dans la même transaction (`pourHistorique`, `parametres.ts:164`) ; cache invalidé seulement après validation (`parametres.ts:206`) : un refus n'écrit ni base, ni historique, ni cache.
- Exposition publique (`corpsPublic`, `parametres.ts:148`) : un mois de 1 à 12, déjà visible de tout connecté dans le Pilotage ; pas de donnée personnelle ni de montant. Fuite tout au plus de la date de clôture comptable de l'organisation à un anonyme : risque négligeable, choix SPEC §8 point 11 b accepté.
- Modèles de vue : `periode` = `z.literal('exercice').nullish()` dans des corps stricts (`packages/api/src/routes/modeles-vue.ts:35-37`) ; requêtes paramétrées `$7` et `$5` (`modeles-vue.ts:118-128`, `169-174`) ; propriété du compte vérifiée sous verrou avant l'`UPDATE` (`modeles-vue.ts:152-153`), lecture et suppression filtrées par `compte` (`modeles-vue.ts:88`, `190`) : aucun IDOR nouveau.
- Migrations 041 et 042 : `ADD COLUMN` seulement (défaut 1, nullable), CHECK `BETWEEN 1 AND 12` et `IS NULL OR = 'exercice'` ; aucune donnée lue ni réécrite.
- Écran : `periode` de l'adresse accepté seulement s'il vaut `exercice` avec un exercice de 2000 à 2099, sinon retiré et adresse corrigée (`packages/web/src/plan-de-charge/adresse.ts:62-74`) ; `debut` déjà validé par expression régulière et bornes (`packages/web/src/plan-de-charge/logique.ts:11-14`) ; l'adresse reconstruite n'insère que la constante `periode=exercice` (`adresse.ts:107`) ; aucune adresse d'API ne reçoit `periode` (requête du tableau inchangée : `debut` validé, `fin` absente = 12 mois).

## Lot imputation-auto (D-418), 2026-12-10

Passe @securite en lecture seule (diff 189df7b..0f8ee01, aucun test ni serveur lancé). Aucun constat bloquant. Numérotation : SEC-124 n'avait jamais été attribué (la mention « pas de SEC-125 » de la passe exercice-fiscal était une erreur de numéro) ; reprise à SEC-124.

| Id | Titre | Gravité | Suite donnée |
|---|---|---|---|
| SEC-124 | Fenêtre de rattrapage sans borne vers le passé (`date_debut` du projet sans borne basse) : un début en l'an 26 ferait imputer environ 2 000 ans | moyenne | corrigé : début de fenêtre borné au 01/01/2000 dans `sqlCalcul` (`packages/api/src/planning/imputation-auto.ts`), IAU-28 ; le refus d'une `date_debut` antérieure à 2000 reste au backlog |
| SEC-125 | Une absence retirait aussi les lignes automatiques d'assignations qui ne sont plus rattrapées (décochées, activité close, projet clos ou modèle) : réel perdu sans réécriture | moyenne | corrigé : retrait et assouplissement de `jour_impute` limités aux assignations encore rattrapées (`SQL_ASSIGNATION_RATTRAPEE`), les autres lignes bloquent comme une saisie ; IAU-27 ; précision du point 37 à ratifier (D-418) |
| SEC-126 | Conflits de verrous : INSERT puis UPDATE d'assignations sans ordre (interblocage possible avec un PUT de feuille), 40001 possible sur un calcul concurrent | basse | corrigé en partie : assignations cibles verrouillées `ORDER BY id FOR UPDATE` avant l'écriture ; le calcul concurrent peut encore échouer en 40001 (500, à relancer) : au backlog |
| SEC-127 | `IMPUTATION_AUTO_MINUTES` trop grand : `setInterval` au-delà de 2^31 ms ramené à 1 ms | basse | corrigé : valeur de 0 à 1440, sinon 60 ; IAU-29 ; documenté dans docs/installation.md |

Informatif : aucune injection SQL (`sqlCalcul` n'interpole que des fragments constants ; valeurs en paramètres) ; refus `imputation_auto_impossible` avant toute écriture (POST et PATCH) ; refus `ligne_automatique` sur toute modification de la ligne (charges à 0 et renvois partiels compris) ; aucun droit ni route nouveaux ; journal du rattrapage en échec sans corps de requête ni donnée personnelle ; un échec du rattrapage avant un arrêté renvoie 500 sans arrêté (acceptable) ; cocher la case après une validation modifie le réel d'une semaine validée (conforme aux points 34 et 35).

### Lot imputation-auto-2 (D-419), passe @securite, commit da6eb9f

Filtrage du rattrapage (ressource active, dates d'affectation) : aucun bloquant, aucune injection (paramètres liés), aucun droit ni route nouveaux, jointure `affectation_projet` 1-1 (unicité et clé composite).

| Id | Constat | Gravité | Statut |
|---|---|---|---|
| SEC-128 | Lignes automatiques déjà écrites conservées hors affectation ou pour une ressource désactivée : elles gardent leur réel et comptent dans coûts et agrégats | basse | accepté (D-419 (2), décision du porteur : aucune suppression de données) |
| SEC-129 | `retirerAutomatiques` (absences) ne filtre ni `actif` ni l'affectation : une absence retire des lignes héritées hors affectation, que le rattrapage ne recrée pas | basse | accepté, asymétrie voulue (retrait seul, idempotent) ; au backlog |
| SEC-130 | Affectation terminant avant le début du projet : fenêtre vide, aucune ligne | basse | information, aucune action |


## Passe du 2026-12-10 : lot actions-simultanees (D-420)

Commit audité : 30dab44 (diff `b1f4f56..30dab44 -- packages/ scripts/`), lecture du code seulement. SEC-29, SEC-38, SEC-40, SEC-55 et SEC-57 corrigés comme annoncé ; un refus ne laisse aucune écriture. Aucun bloquant. Vérifié sans constat : point d'injection `entreControleEtEcriture` inatteignable en production (`server.ts`, `cli/demo.ts`, `cli/demo-bl.ts` ne le passent pas) ; SQL construit à partir de littéraux seulement ; migration 044 (contrôle préalable, `GROUP BY` cohérent avec `NULLS NOT DISTINCT`, PostgreSQL 18) ; SEC-40 sans autre lecture du nom d'une borne ; ordre racines puis graphe identique à `routes/elements.ts` ; `projet_rang` toujours après les verrous de ligne ; PATCH et POST projet sans cycle (`FOR KEY SHARE` et `FOR SHARE` compatibles) ; même réponse pour le contrôle préalable et la relecture.

| Id | Titre | Gravité | Effort |
| --- | --- | --- | --- |
| SEC-131 | Interblocage : auteur non administrateur, cible administrateur actif, auteur modifié ou supprimé en même temps | basse | S |
| SEC-132 | Doublon de rang (044) détecté à la validation et traduit en « Code déjà utilisé » | basse | XS |
| SEC-133 | Création de dépendance : racine d'un projet seulement lu tenue pendant l'attente du verrou du graphe (5 s au plus) | basse | S |

#### SEC-131 Interblocage, auteur non administrateur et cible administrateur

- **Gravité** : basse. **Effort** : S. Introduit par le lot.
- **Preuve** : `verrouillerAuteur` (`planning/projets.ts`) puis verrou de la cible (`routes/assignations.ts`, `routes/affectations.ts`, `routes/projets.ts`) ; en face, PATCH utilisateur (`routes/utilisateurs.ts:125-128`) et `supprimerUtilisateur` (`planning/suppression-utilisateur.ts:83-86`) verrouillent tous les administrateurs actifs, puis leur cible.
- **Risque** : un chef C assigne une ressource R qui est un administrateur actif pendant qu'un administrateur modifie ou supprime C : C tenu, R attendu d'un côté ; R tenu, C attendu de l'autre ; 40P01, une des deux requêtes en 500. Aucune donnée corrompue.
- **Correction proposée** : (a) ordre global par identifiant (PATCH et suppression d'utilisateur : `(role = 'administrateur' AND actif) OR id = $1 ORDER BY id FOR UPDATE` en une requête ; écritures : `{auteur, cible}` en une requête `ORDER BY id`) ; ou (b) 40P01 traduit en 503 « réessayez » ou transaction rejouée une fois. Test de course à ajouter.
- **Statut** : ouvert (backlog, D-420, choix à ratifier).

#### SEC-132 Doublon de rang détecté à la validation, traduit en « Code déjà utilisé »

- **Gravité** : basse. **Effort** : XS.
- **Preuve** : contrainte différée (`044_rang_projet_unique.sql`), erreur au `COMMIT` (`db/transaction.ts:9`), `traduire` répond 409 « Code déjà utilisé » pour tout 23505 (`routes/projets.ts`) ; POST, copie, PUT ordre, déplacement.
- **Risque** : aucun chemin actuel ne produit le doublon ; si la sérialisation de `projet_rang` était contournée, message trompeur et anomalie masquée.
- **Correction proposée** : tester `projet_rang_unique` avant `estDoublon`, 409 « Ordre modifié en même temps, réessayez », avertissement au journal.
- **Statut** : ouvert (backlog, D-420).

#### SEC-133 Création de dépendance : racine d'un projet seulement lu tenue jusqu'à 5 s

- **Gravité** : basse. **Effort** : S.
- **Preuve** : `routes/dependances.ts` (`verrouillerRacines` sur la racine du projet du prédécesseur, lisible suffit), puis attente du verrou du graphe, 5 s au plus (`planning/verrou-graphe.ts`) ; `verrouillerRacines` sans `lock_timeout` (`planning/cloture.ts:46`).
- **Risque** : des créations répétées de dépendances vers un projet seulement lu, pendant un calcul, retardent jusqu'à 5 s par requête les écritures et la clôture de son arbre. Dégradation de service, utilisateur authentifié. Verrou nécessaire à SEC-38.
- **Correction proposée** : accepter et mesurer ; ou `lock_timeout` court pour une racine que l'auteur ne peut pas écrire, 503 « réessayez » ; avec SEC-41 et SEC-120.
- **Statut** : ouvert (backlog, D-420).

Remarque (risque résiduel, antérieur au lot) : `verrouillerAuteur` ne relit ni `actif`, ni `supprime_le`, ni le rôle ; une écriture déjà autorisée se termine si son auteur est désactivé pendant l'attente du verrou. À trancher au backlog.

### Passe lot imputation-auto-3 (D-421, 2026-12-10)

Périmètre : déclencheurs du rattrapage (projet, activité, déplacement, affectation, utilisateur), portée étendue. Verrous conformes (le rattrapage s'exécute après le COMMIT de l'écriture, verrou consultatif puis `FOR UPDATE OF s ORDER BY s.id`, SEC-131 non aggravé) ; aucun rattrapage sur un refus ; journal sans donnée sensible ; aucun SQL concaténé (fragments constants, `$1` à `$6`). Amplification par PATCH répétés d'un utilisateur autorisé : risque accepté, travail borné par la portée et idempotent.

#### SEC-134 PATCH utilisateur : connexion du pool tenue pendant le rattrapage

- **Gravité** : basse. **Effort** : XS.
- **Preuve** : `routes/utilisateurs.ts`, `client.release()` dans le `finally` après `rattraperApres` ; pool de 10 connexions par défaut.
- **Risque** : une dizaine de PATCH administrateur simultanés épuiseraient le pool.
- **Statut** : corrigé (commit 7d8ca83 : connexion rendue après le COMMIT, avant le rattrapage). Pas de test rouge (épuisement du pool non reproduit en test) : signalé dans D-421, « Hors périmètre ».

#### SEC-135 Déplacement d'un élément non feuille : portée trop étroite

- **Gravité** : basse. **Effort** : S.
- **Constat** : un groupe déplacé n'a pas d'assignation propre. La fenêtre d'une assignation ne dérive que de son activité (`debut_valide`, `fin_valide`) et de son projet : le déplacement ne change aucun résultat.
- **Statut** : fermé (aucune dérivation depuis les ancêtres d'activité, SQL `sqlCalcul`).

### Passe lot imputation-auto-4 (D-423), 2026-12-11, commit audité b644f0e

Diff `12d7f02..b644f0e -- packages`, lecture seule, aucun test ni base. Aucun bloquant. Vérifié sans constat : verrou consultatif `(hashtext('temps_restant'), ressource_id)` (espace à deux clés, seul usage) : POST/POST et PATCH/POST sérialisés, contrôle relu après le COMMIT concurrent ; il ne verrouille aucune ligne utilisateur, SEC-131 non aggravé ; le `FOR NO KEY UPDATE` de la ressource d'abord écrit au point 47 aurait formé un cycle avec le PUT des feuilles (ressource puis assignations, D-283) : point 47 corrigé (D-423, choix à ratifier). Corps PATCH `imputation_auto` + `imputation_auto_mode` contrôlé sur la valeur fusionnée ; `charge_depuis_taux` forcé à faux ; copie et modèle en `'taux'` (`planning/copie.ts:144`). Déclencheur du PUT : après le COMMIT, ressource de la feuille, jours de la semaine, semaines validées exclues, rien sur un refus ; relecture `vue(..., 'tous')` identique à la réponse antérieure ; erreurs journalisées par `{ err }`, jamais renvoyées. SQL : fragments constants, valeurs en paramètres `$1` à `$7`.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-136 | Unicité du temps restant contournée par réouverture d'une activité ou d'un projet : double imputation stable | moyenne | S |
| SEC-137 | PATCH d'assignation : verrou de l'auteur après celui de l'assignation, interblocage avec PUT des feuilles et absences quand l'auteur est la ressource | basse | S |
| SEC-138 | `PUT /api/feuilles` sans changement : rattrapage sous le verrou global à chaque appel | basse | XS |
| SEC-139 | Pas de contrainte en base liant `imputation_auto_mode = 'reste'` à `imputation_auto` vrai | basse | XS |

#### SEC-136 Unicité du temps restant contournée par réouverture

- **Preuve** : `tempsRestantPris` ne contrôle qu'au POST et au PATCH d'assignation ; la réouverture d'une activité (`close` faux) ou d'un projet (`clos` faux) n'est pas contrôlée. Deux assignations `'reste'` vides au même rattrapage prennent chacune toute la capacité libre (même instantané). Reproduit par TRU-16 (rouge au tag `tests-imputation-auto-4-r2`).
- **Correction** : défense dans le calcul (commit ed8ee66) : une seule assignation au temps restant calculée par ressource, la plus ancienne (identifiant le plus petit) parmi les assignations ouvertes ; l'autre n'est pas imputée. Le refus à la réouverture (option (b)) n'est pas fait : au backlog.
- **Statut** : corrigé (défense du calcul) ; refus à la réouverture ouvert au backlog.

#### SEC-137 PATCH d'assignation : verrou de l'auteur pris après celui de l'assignation

- **Preuve** : `routes/assignations.ts` : `FOR UPDATE` de l'assignation, puis `verrouillerAuteur`, puis verrou consultatif ; en face, `ecrireFeuille` et l'écriture d'une absence prennent la ressource `FOR UPDATE` puis les assignations. Antérieur (chemin `reste_a_faire` > 0, D-420), étendu par le lot.
- **Risque** : auteur = ressource, PATCH de son assignation `'reste'` pendant le PUT de sa feuille ou l'écriture de son absence : 40P01, une requête en 500, aucune donnée corrompue.
- **Correction proposée** : auteur, puis verrou consultatif de la ressource, avant le verrou de l'assignation.
- **Statut** : ouvert (backlog).

#### SEC-138 PUT des feuilles sans changement : rattrapage sous le verrou global

- **Preuve** : `routes/feuilles.ts` : `rattraperApres` dès que la ressource a une assignation `'reste'`, même si rien n'a été écrit ; verrou consultatif global du rattrapage.
- **Correction proposée** : ne déclencher que si le PUT a écrit ; option : clé de verrou par ressource pour la portée `seulementReste`.
- **Statut** : ouvert (backlog).

#### SEC-139 Mode `'reste'` sans contrainte de cohérence en base

- **Preuve** : migration 045 : CHECK sur les valeurs seulement ; cohérence tenue par le code.
- **Correction proposée** : `CHECK (imputation_auto OR imputation_auto_mode = 'taux')` dans une migration suivante, avec contrôle préalable.
- **Statut** : ouvert (backlog).

### Passe lot priorites-rex (D-426), 2026-12-15, commit audité 3c56871

Diff `19c154f..3c56871 -- packages`, lecture seule. Aucun bloquant. Vérifié sans constat : `chemin` et `ressources` de `GET /api/priorites` restent dans le périmètre `peut_ecrire` (même projet, noms affichés seulement, ni taux, ni montant, ni courriel) ; lecture dans l'instantané REPEATABLE READ, une requête par champ pour toutes les lignes, identifiants paramétrés ; paramètre d'adresse `activite` du Gantt lu strictement (`^[0-9]+$`, entier sûr positif), jamais inséré dans une adresse ni dans le HTML, retiré de l'adresse, dialogue ouvert seulement si `peut_ecrire` ; aucun `dangerouslySetInnerHTML` dans `packages/web/src` (`git grep`, 2026-12-15), `title` en texte seul (retouche 589d1ca).

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-140 | `GET /api/priorites` : arbre WBS des projets retenus calculé deux fois (WBS puis chemin) | basse | XS |

#### SEC-140 Double calcul de l'arbre WBS dans `GET /api/priorites`

- **Preuve** : `packages/api/src/planning/priorites.ts` : `lireWbsProjets` puis `lireParentsActivites` parcourent chacun l'arbre des projets des lignes retenues (`planning/arbre-wbs.ts`).
- **Risque** : aucune fuite ; coût borné par `PLAFOND_PRIORITES`, un peu plus de charge à chaque ouverture de l'onglet.
- **Correction proposée** : un seul parcours renvoyant WBS et parents, si la mesure le justifie.
- **Statut** : ouvert (backlog).

### Passe lot droits-liste-blanche (D-432), 2026-12-17, arbre de travail sur 08346a5

Lecture seule de l'arbre de travail non committé. Aucun bloquant. SEC-45 et SEC-48 corrigées (`litProjets`, `packages/api/src/droits/roles.ts`). Vérifié sans constat : `lireVisibles` vide hors liste ; `projetsEcrits`, `peutEcrireAbsences`, `lireGrille`, `estChef`, `voitMontants` nomment leurs rôles ; routes à session seule protégées par `accesProjet` (404) ; écrans : menu, Pilotage, Imputations, montants par `useVoitMontants`.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-141 | Garde-fous RLB-1 et RLB-2 trop étroits (une ligne, guillemets simples, `===` seulement) | basse | S |
| SEC-142 | Refus Coût ou arrêté de l'export Pilotage conditionné à `litProjets` | basse | XS |
| SEC-143 | Portée des taux calculée sur `chef_id` sans condition de rôle | basse | XS |

#### SEC-141 Garde-fous RLB-1 et RLB-2 trop étroits

- **Preuve** : motif limité à `role ===`/`!==` `'ressource'` sur une ligne.
- **Risque** : guillemets doubles, `==`, `!=`, comparaison coupée par prettier, `case`, `includes` ou SQL `<>` échappaient au garde-fou.
- **Correction** : fichier entier, espaces réduits, toutes ces formes (RLB-1-r1, RLB-2-r1).
- **Statut** : fait (D-432).

#### SEC-142 Refus Coût de l'export Pilotage conditionné à `litProjets`

- **Preuve** : `routes/plan-de-charge.ts`, `if (litProjets(user.role) && !finances && …)`.
- **Risque** : refus sauté pour un rôle non nommé ; seul `lireParametresPlan` le retenait.
- **Correction** : `if (!finances && (affichage === 'cout' || arrete !== undefined))`, couvert par RLB-7.
- **Statut** : fait (D-432).

#### SEC-143 Portée des taux sur `chef_id` sans condition de rôle

- **Preuve** : `planning/taux.ts`, `ressourcesEnPortee` ; appelée sous `role !== 'administrateur'` (`taux.ts`, `taux-equipe.ts`, `taux-du-jour.ts`).
- **Risque** : un ancien chef passé à un nouveau rôle garderait `chef_id` et la portée des taux dès que ce rôle verrait les montants.
- **Correction** : `ressourcesEnPortee` vide si le rôle n'est pas `chef_de_projet` (RLB-12).
- **Statut** : fait (D-432).

### Passe lot controleur-1 (D-433), 2026-12-17, sur da48fea

Lecture seule. Un bloquant (SEC-144), corrigé dans le lot. Vérifié sans constat : toutes les routes d'écriture refusées au contrôleur (`peutEcrire`, `modifieProjets`, `requireAdmin`) ; montants hors périmètre absents (`voitMontants` unique) ; requêtes de `planning/perimetre.ts` paramétrées ; corps du PUT strict.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-144 | Taux individuels visibles du contrôleur (coûts fins, ressources d'un arrêté) | haute | S |
| SEC-145 | Date client visible du contrôleur dans l'historique du projet | basse | XS |
| SEC-146 | `true` codé en dur dans l'export des coûts (`lireGantt`) | basse | XS |
| SEC-147 | Projets du périmètre lus sans verrou pendant l'écriture | basse | XS |
| SEC-148 | Périmètre du contrôleur non historisé | basse | M |

#### SEC-144 Taux individuels visibles du contrôleur

- **Preuve** : `charge/lecture-mesures.ts` (`taux_du_jour`) et `arretes/lecture.ts` (`taux`, `taux_source`) suivaient `voitMontants`, vrai sur le périmètre.
- **Risque** : taux journalier de chaque ressource lisible, contraire à SPEC §2 controleur-1 point 4.
- **Correction** : ces clés suivent `voitTaux(role)` (administrateur, chef de projet) ; CTG-15.
- **Statut** : fait (D-433).

#### SEC-145 Date client dans l'historique

- **Preuve** : `planning/historique.ts`, seuls les champs de finances étaient masqués hors écriture.
- **Risque** : `date_client`, réservée à `peut_ecrire`, lisible par l'historique.
- **Correction** : `CHAMPS_CLIENT` masqués sans `peut_ecrire` ; CTG-16.
- **Statut** : fait (D-433).

#### SEC-146 `true` codé en dur dans l'export des coûts

- **Preuve** : `export/couts.ts`, `lireGantt(..., true)`.
- **Risque** : l'export livre la charge assignée des activités au contrôleur, que son Gantt cache.
- **Correction** : documenté dans le code ; écart ratifié à demander (D-433, SPEC point 5).
- **Statut** : documenté (D-433).

#### SEC-147 Projets du périmètre lus sans verrou

- **Preuve** : `planning/perimetre.ts`, `ecrirePerimetre`.
- **Risque** : projet supprimé ou passé en modèle entre le contrôle et l'insertion.
- **Correction** : `FOR KEY SHARE` sur les projets contrôlés.
- **Statut** : fait (D-433).

#### SEC-148 Périmètre non historisé

- **Preuve** : `PUT /api/utilisateurs/:id/perimetre` n'écrit aucune entrée d'historique.
- **Risque** : changement de périmètre ou de la case des arrêtés non traçable.
- **Correction proposée** : historiser le périmètre et la case (auteur, avant, après).
- **Statut** : ouvert (backlog ; D-433 choix (vii)).

### Passe lot controleur-2 (D-434), 2026-12-17, sur 7fb5010

Lecture seule. Aucun bloquant. Vérifié sans constat : `GET /api/mon-perimetre` (session exigée, blocage « mot de passe à changer », `no-store`, aucun paramètre visant autrui) ; section « Périmètre » réservée à l'administrateur par l'API ; montants d'écran du contrôleur décidés par `totaux` renvoyé par l'API ; masquage d'écran doublé des refus de l'API (D-433) ; aucune route rendue accessible par `litProjets` vrai à l'écran.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-149 | Périmètre et case des bilans gardés quand le rôle change | basse | XS |

#### SEC-149 Périmètre gardé au changement de rôle

- **Preuve** : `routes/utilisateurs.ts`, le PATCH qui change le rôle ne touche ni `controleur_perimetre` ni `controleur_reglage`.
- **Risque** : un ancien contrôleur redevenu contrôleur retrouve ses montants et son droit d'enregistrer des bilans sans que l'administrateur le voie.
- **Correction proposée** : vider les deux tables quand le rôle quitte `controleur_gestion`, dans la transaction du PATCH, avec un test.
- **Statut** : fait (D-435, CTG-18, CTG-19 ; décision du porteur du 2026-12-17).

### Passe lot controleur-3 (D-435), 2026-12-17, sur c052bdf

Lecture seule. Aucun bloquant. SEC-149 corrigée : effacement dans la transaction du PATCH, ligne utilisateur verrouillée, refus avant l'effacement ; concurrence avec le PUT du périmètre sûre (`FOR SHARE` face à `FOR UPDATE`) ; aucun autre chemin de changement de rôle.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-150 | Périmètre et case gardés à la suppression logique d'un contrôleur | basse | XS |

#### SEC-150 Périmètre gardé à la suppression

- **Preuve** : `planning/suppression-utilisateur.ts`, la suppression logique pose `supprime_le` ; la cascade de la migration 046 ne joue pas.
- **Risque** : lignes orphelines, non exploitables (compte sans identifiant ni mot de passe, filtré partout).
- **Correction** : `DELETE` des deux tables à côté de celui des modèles de vue ; CTG-20.
- **Statut** : fait (D-435).


### Passe lot conges-previsionnels (D-441), 2026-12-18, sur df4c975

Lecture seule. Aucun bloquant. Droits inchangés (écriture des calendriers : administrateur ; lecture : tout connecté ; donnée nouvelle non personnelle), SQL paramétré, historique complet, migration 047 non destructive.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-151 | Date « congés connus jusqu'au » sans borne : l'année 0000 passe zod et finit en 500 | basse | XS |
| SEC-152 | Coût de l'abattement : jours prévisionnels recalculés par utilisateur ; photo d'un arrêté sans borne de mois | basse | S |

#### SEC-151 Date de bascule sans borne

- **Preuve** : `routes/calendriers.ts`, `z.iso.date().nullable()` accepte `0000-01-01`, refusé par PostgreSQL (500).
- **Correction** : années 2000 à 2099 (SPEC §4 « Congés prévisionnels » point 1) ; CPA-6.
- **Statut** : fait (D-441, c46cbad). Le même défaut sur `ferie.jour` (antérieur au lot) reste ouvert, au backlog.

#### SEC-152 Coût de l'abattement

- **Preuve** : `charge/donnees.ts`, parcours des 365 jours de chaque année pour chaque utilisateur ; années entières lues pour tous dès qu'un calendrier a un forfait ; photo d'un arrêté : mois de la première à la dernière ligne de charge, sans borne (SEC-49).
- **Correction faite** : jours prévisionnels calculés une fois par calendrier et par année ; années entières lues pour les seuls utilisateurs d'un calendrier à forfait (D-441, c46cbad).
- **Statut** : en partie ; borne des mois de la photo d'un arrêté laissée au backlog (liée à SEC-49).

### Passe lot feries-pays (D-444), 2026-12-19, sur f140c62

Diff `3d93a12..HEAD -- packages/`, lecture seule, aucun test ni base. Aucun bloquant. Vérifié sans constat : `POST /api/calendriers/:id/feries/pre-remplir` réservée à l'administrateur, refus dans l'ordre 401, 403 (chef, leader), 404 (identifiant mal formé), 400, 404 (calendrier inexistant), conforme à SPEC §4 point 1, base inchangée (FPA-8) ; zod strict (`routes/calendriers.ts`) : 4 pays, années entières de 2000 à 2099, `de ≤ a`, 11 années au plus ; une transaction, calendrier verrouillé `FOR UPDATE`, même premier verrou que la suppression (`planning/calendriers.ts`), sans cycle, 404 sans écriture si le calendrier a été supprimé ; insertion `unnest($2::date[], $3::text[])` paramétrée, libellés constants du module ; 264 lignes au plus en une requête ; conflit sur la clé primaire ignoré (cible nommée après @reviewer, 53d5e28) ; pas d'historique, comme l'ajout manuel (D-034 (2)) ; écran : nombres et années en texte React, aucun `dangerouslySetInnerHTML`.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-153 | Route de pré-remplissage absente de l'inventaire des identifiants invalides | basse | XS |

#### SEC-153 Pré-remplissage absent de l'inventaire des identifiants invalides

- **Preuve** : `packages/api/test/lot1-complements.test.ts` liste `POST /api/calendriers/:id/feries` mais pas `POST /api/calendriers/:id/feries/pre-remplir` ; FPA-8 ne teste que `abc` et `999999`.
- **Risque** : aucun aujourd'hui (`identifiant()` partagé, 404 avant toute lecture du corps) ; si la route s'écartait plus tard du contrôle commun, le garde-fou ne le verrait pas.
- **Correction proposée** : ajouter la route à la liste de l'inventaire, par voie rapide (révision -rN du test sous tag).
- **Statut** : ouvert (backlog).

Remarques (antérieures au lot) : `POST /api/calendriers/:id/feries` lit le calendrier puis insère hors transaction : une suppression entre les deux produit un 500 (clé étrangère) au lieu d'un 404, au backlog avec le défaut de `ferie.jour` (SEC-151). Le pré-remplissage d'années passées modifie d'un seul geste la capacité de périodes écoulées sans relancer le calcul des imputations automatiques, comme l'ajout manuel : risque accepté par la SPEC (années de 2000 à 2099).

### Passe lot charge-equipe-2 (D-446), 2026-12-19, sur 142ac9c

Diff du lot sur `packages/`, lecture seule, aucun test ni base. Aucun bloquant. Vérifié sans constat : routes `efficacites` derrière un preHandler (401 sans session, 403 hors administrateur et chef de projet) ; portée du chef = celle des taux (`chefLitTaux`), jamais sa propre efficacité en écriture ; zod strict (valeur > 0, ≤ 10, deux décimales) ; écriture en transaction, ressource verrouillée `FOR UPDATE` avant le contrôle de chevauchement ; requêtes paramétrées ; historique par `enregistrer` ; `charge_commune` bornée par zod et par une contrainte CHECK (migration 048).

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-154 | Dates d'efficacité sans borne (année 0000 : 500) | basse | XS |
| SEC-155 | Tests de portée et d'introuvables incomplets sur PATCH et DELETE | basse | XS |
| SEC-156 | Efficacité : donnée d'appréciation personnelle, invisible de la personne, gardée après suppression | basse | S |
| SEC-157 | Calcul : toutes les efficacités lues sans borne ; une ligne invalide bloque tout calcul | basse | S |

#### SEC-154 Dates d'efficacité sans borne

- **Preuve** : `routes/efficacites.ts`, `z.iso.date()` accepte `0000-01-01`, refusé par PostgreSQL (500).
- **Correction** : années 2000 à 2099, comme la date de bascule des calendriers (SEC-151) ; SPEC point 3, EFA-6.
- **Statut** : fait (D-446, 9cd6f56).

#### SEC-155 Couverture des tests

- **Preuve** : EFA-1 à EFA-4 ne testent ni PATCH ni DELETE d'un chef hors portée ou sur sa propre période, ni l'identifiant mal formé, ni l'utilisateur supprimé.
- **Correction** : EFA-5 (mutation de la règle « jamais sa propre efficacité » détectée).
- **Statut** : fait (D-446, 78fdae9).

#### SEC-156 Donnée d'appréciation personnelle

- **Preuve** : l'efficacité mesure un rendement individuel ; la ressource concernée ne peut pas la lire ; la suppression d'un utilisateur (D-326) la garde.
- **Risque** : transparence et minimisation des données personnelles.
- **Correction proposée** : à arbitrer par le porteur (lecture par la personne, effacement ou anonymisation à la suppression).
- **Statut** : ouvert (backlog).

#### SEC-157 Coût et fragilité du calcul

- **Preuve** : `planning/calcul.ts` lisait les périodes de toutes les ressources, sans borne de dates ; le moteur refuse l'entrée entière si une période est invalide (`entree_invalide`), par exemple deux périodes qui se chevauchent écrites hors API.
- **Correction** : seules les périodes des ressources assignées à une feuille EQUIPE ouverte des projets calculés, finissant au plus tôt le lundi de la semaine de D0 ; SPEC point 4, CEA-9.
- **Statut** : fait (D-446, 9cd6f56). Une période invalide d'un membre EQUIPE bloque encore le calcul de ses projets (comportement voulu du moteur).

### Passe lot affectation-masse (D-450), 2026-12-21, commit audité 8d7e580

Diff `cbf9ae2..8d7e580 -- packages`, lecture seule ; `packages/api/test/affectation-masse.test.ts` : 6/6 (vitest, 2026-12-21). Aucun bloquant. Vérifié sans constat : ordre 404, 403, 400, 422 identique à la route unitaire ; corps strict (500 au plus, sans doublon) ; SQL paramétré ; contrôles refaits sous `FOR KEY SHARE`, en conflit avec le `FOR UPDATE` du PATCH et de la suppression d'utilisateur ; doublon concurrent : 409, rien d'écrit ; écran sans HTML injecté. Remarques antérieures au lot : projet supprimé en même temps, 23503 en 500 ; 409 absent du point 4 de la SPEC.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-158 | `ignorees` révèle l'équipe de non-ressources et d'inactifs | basse | S |
| SEC-159 | Verrous des personnes en deux requêtes, ordre non global | basse | XS |
| SEC-160 | Rattrapage ressource par ressource, taille d'équipe sans plafond | basse | XS |

#### SEC-158 `ignorees` révèle l'appartenance d'équipe

- **Preuve** : `packages/api/src/planning/affectations.ts` (8d7e580) renvoyait les identifiants des membres ignorés ; l'annuaire ne donne pas l'équipe, la grille des absences seulement pour les ressources actives.
- **Risque** : un chef qui écrit sur un projet apprend l'équipe des administrateurs, chefs et comptes désactivés ou supprimés.
- **Correction** : `ignorees` est un nombre (SPEC point 6, révision AFM-1-r1 à AFM-3-r1, AFW-2-r1, tag `tests-affectation-masse-r1`) ; b87ac66.
- **Statut** : corrigée (choix à ratifier, D-450).

#### SEC-159 Verrous des personnes, ordre non global

- **Preuve** : membres verrouillés triés, puis ressources listées sans tri (8d7e580).
- **Correction** : une requête `id = ANY($1) OR equipe_id = $2 ORDER BY id FOR KEY SHARE` ; b87ac66.
- **Statut** : corrigée.

#### SEC-160 Coût d'un lot

- **Preuve** : un `rattraperApres` par affectation créée, en série (8d7e580) ; membres d'équipe non plafonnés.
- **Correction** : un seul rattrapage pour toutes les ressources créées (b87ac66). Plafond de la taille d'équipe : non fait (équipes créées par l'administrateur seul), backlog.
- **Statut** : en partie corrigée. Corrigée (D-460, 0d8d55e2, AFM-7) : 500 ressources au plus, équipe comprise.

### Lot efficacite-personne (D-451), 2026-12-21, commit audité f6a6b0e

Diff `f81ef54..f6a6b0e`, lecture seule ; `packages/api/test/efficacite-personne.test.ts` : 4/4 (vitest, 2026-12-21). Aucun bloquant. Vérifié sans constat : lecture d'autrui impossible (preHandler `requireLectureEfficacites`, `routes/efficacites.ts:50-57`, puis second contrôle dans le handler, `:84-86`) ; preHandler et handler passent par `identifiant()`, sans écart possible ; id invalide ou d'autrui pour une ressource : 403 avant 404, aucune énumération ; utilisateur supprimé : 404 (`planning/taux.ts:60`), session exigeant un compte actif (`auth/session.ts:118`) ; POST, PATCH, DELETE inchangés ; messages `Interdit` et `Utilisateur introuvable` seuls ; écran en texte React, URL construite depuis la session. Le preHandler répond par `reply` selon le motif existant (`requireUser`, `requireEfficacites`) ; le handler ne reçoit aucun `reply` d'un contrôle.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-161 | Lecture de sa propre efficacité : cas limites non testés | basse | XS |

#### SEC-161 Cas limites non testés

- **Preuve** : `packages/api/test/efficacite-personne.test.ts` (EFP-1 à EFP-4) ne teste pas : une ressource qui demande un id non numérique ou `0` ; le contrôleur de gestion qui lit la sienne (cité au point 1 de la SPEC) ; un non-ressource qui lit la sienne (200, liste vide, non écrit dans la SPEC).
- **Risque** : une régression du preHandler vers un accès ouvert à tous ne serait détectée par aucun test, le second contrôle du handler la masquant ; aucune exposition aujourd'hui.
- **Correction proposée** : EFP-5 (id `abc` et `0` pour une ressource : 403, base inchangée ; contrôleur de gestion : 200) ; préciser dans la SPEC le cas du non-ressource.
- **Effort** : XS.
- **Statut** : ouvert (backlog). Corrigé (D-453, a68047b3) : EFP-5 ; SPEC §5.6 point 1 précisé (non-ressource : 200 et liste vide, à ratifier).

#### SEC-156 (suivi)

- **Statut** : corrigé en partie (D-451, f6a6b0e). Lecture par la personne faite (SPEC §5.6 « Efficacité lue par la personne », EFP-1 à EFP-4, écran « Mes tâches ») ; conservation après suppression gardée, justifiée par le calcul du reste commun et plus lue par aucune route (EFP-4) ; effacement ou anonymisation non retenus, choix à ratifier par le porteur.

### Lot tags-auto (D-454), 2026-12-22, commit audité d535c866

Diff `f3f70087..d535c866`, lecture seule. Aucun bloquant ni moyen. Vérifié sans constat : `permissions: {}` au niveau du workflow et `contents: write` sur le seul job qui pousse ; déclencheur `push` seul, dépôt exact exigé ; aucun code tiers hors checkout épinglé ; noms et empreintes filtrés, aucun shell ; push jamais forcé. `docs/tags.txt` est publié avec l'arbre : noms et empreintes déjà présents dans docs/decisions.md, acceptés.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-162 | Garde de dépôt fondée sur `GITHUB_REPOSITORY` seul | basse | XS |

#### SEC-162 Garde de dépôt

- **Preuve** : `scripts/poser-tags.mjs` compare `GITHUB_REPOSITORY`, pas l'adresse d'`origin`.
- **Risque** : lancé à la main avec la variable de l'archive dans un clone dont `origin` est le dépôt public, il y pousserait des tags `tests-…`. Sans effet dans GitHub Actions.
- **Correction proposée** : comparer aussi l'adresse d'`origin`.
- **Statut** : ouvert (backlog). Corrigée (D-461, b4f50f07, TAG-10).

### Lots D-458, D-460 et D-461, 2026-12-22, commit audité b4f50f07

Diff `8ec136ed..b4f50f07`, lecture seule, aucun test lancé par l'audit. Aucun bloquant ni moyen. Vérifié sans constat : SQL paramétré ; écritures du calcul dans sa transaction, annulées par un refus (CGL-16) ; refus du plafond avant toute insertion ; message d'erreur des tags sans l'adresse trouvée.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-163 | Plafond compté avant le verrou, non recontrôlé après | basse | XS |
| SEC-164 | Chaque calcul relit les activités closes hors calcul et leurs imputations | basse | S |

#### SEC-163 Plafond compté avant le verrou

- **Preuve** : `packages/api/src/planning/affectations.ts` (b4f50f07) comptait l'ensemble avant `FOR KEY SHARE` ; un membre ajouté entre les deux faisait dépasser 500.
- **Correction** : compté sur les lignes verrouillées, avant toute insertion ; 0922db63.
- **Statut** : corrigée.

#### SEC-164 Coût de la relecture des activités closes

- **Preuve** : `redaterActivitesCloses` (`packages/api/src/planning/calcul.ts`) agrège les imputations de toutes les feuilles closes hors calcul à chaque calcul.
- **Mesure** : Coût de la relecture mesuré (EXPLAIN ANALYZE, base `demo:programme`, toutes activités et tous projets clos : 305 activités, 92 940 imputations) : 27 à 30 ms par calcul.
- **Statut** : ouvert (backlog).

## Passe des lots langue-1 à langue-3 (D-470 à D-472, 2026-12-22)

Lecture seule. Aucun bloquant, 1 moyen, 2 bas, corrigés dans le lot. Vérifié sans constat : langue du compte écrite pour la seule personne connectée (`strictObject`, identifiant de la session), langue de l'instance réservée à l'administrateur, contrôle d'origine, requêtes paramétrées, migration 049 sans réécriture, champs CSV protégés après traduction, interpolation sans HTML, CSP et dépendances inchangées. Seule la langue de l'instance devient publique (SPEC §8 point 12 c).

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-165 | Rechargement en boucle si le dictionnaire anglais ne se charge pas | moyenne | XS |
| SEC-166 | Refus communs non testés sur `PATCH /api/auth/langue` | basse | XS |
| SEC-167 | Langue gardée à la suppression d'un compte | basse | XS |

- **SEC-165**, corrigé : reproduit (E2E-1104 : 40 chargements) ; `suivreLangue` ne recharge plus quand le dictionnaire de la page est injoignable ; LNGW-13, E2E-1104.
- **SEC-166**, corrigé : LNG-14 (changement de mot de passe exigé, origine étrangère).
- **SEC-167**, corrigé : `langue = NULL` à la suppression ; LNG-15.

## Passe du lot rapidite-2 (D-480, 2026-12-22)

Lecture seule, diff `2078b502..fc855619 -- packages`. Aucun bloquant de droits, 1 moyen corrigé dans le lot. Vérifié sans constat : montants (`projetsAMontants` avant toute lecture de taux et de cumuls), portée des lectures (paires exactes, modèles exclus, Mes tâches bornées à la personne), validation des feuilles sans double compte, fragments SQL interpolés constants, parcours d'ancêtres finis, bilan lu en un seul instantané.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-168 | Taux finissant le 9999-12-31 : coûts et bilans en erreur 500 | moyenne | XS |

- **SEC-168**, corrigé avant tout push : `coupuresDe` (`packages/api/src/charge/lecture-mesures.ts`) calculait le lendemain du 9999-12-31, date refusée par PostgreSQL ; un seul taux de ce type bloquait les coûts et les bilans de tout périmètre contenant la ressource. Aucune coupure après cette date ; VOL-10.

## Passe du lot modele-parent (D-490, 2026-12-22)

Lecture seule, diff `f34c0e6c..a725f025 -- packages`. Aucun bloquant, 2 bas et un complément à SEC-120. Vérifié sans constat : droits sur le parent (mêmes que la création d'un projet), aucune fuite d'existence, parent modèle refusé par la clé étrangère, boucle de copie impossible, clôture, suppression et déplacement concurrents du parent, atomicité, corps strict et SQL paramétré.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-169 | Copie : auteur ni verrouillé ni relu avant la racine du parent | basse | XS |
| SEC-170 | Droit sur le parent non relu après le verrou | basse | S |

- **SEC-169**, corrigé : un auteur supprimé pendant sa demande laissait un projet sans chef valide (défaut antérieur au lot, reproduit par SIM-18) ; auteur relu et verrouillé en tête de transaction, 422 « Chef de projet invalide ».
- **SEC-170**, ouvert (backlog) : même défaut à la création et à la modification d'un projet ; fenêtre étroite, intégrité seulement.
- **SEC-120**, complément (backlog) : la copie tient la racine du parent pendant toute sa durée, et le parent clos n'est testé qu'à la fin.

## Passe des lots equipe-activite, situation, profil-conges et champs-libres (D-494 à D-497, 2026-12-22)

Lecture seule, diff `9ea37d0b..8006db9b -- packages`, aucun test ni base ; interblocages et 500 déduits du code, non rejoués ; seul le coût de SEC-171 est mesuré. Aucun bloquant, aucun moyen, 5 bas. Vérifié sans constat : situations et champs libres réservés à l'administrateur, lecture comprise (`requireAdmin`) ; assignation d'une équipe aux mêmes droits que l'assignation simple et l'affectation en masse (`verdictProjet`, identifiants des membres écartés jamais renvoyés) ; historique des situations et des champs sans `projet_id`, donc lu par le seul administrateur, sans aucune valeur de champ libre ; aucun export ni autre route ne lit ces tables ; `Cache-Control: no-store` et `detail` retiré du journal ; corps stricts et bornés (dates 2000 à 2099, 30 champs, 500 caractères, 12 périodes, 500 membres) ; SQL paramétré ; refus sans écriture (transaction) ; plafonds et chevauchements contrôlés sous verrou ; migrations 050 à 052 sans perte de données.

| Id | Titre | Gravité | Effort |
|---|---|---|---|
| SEC-171 | Tranches de congés recalculées par ressource, serveur occupé pendant le calcul | basse | S |
| SEC-172 | Interblocages : situation ou champ libre contre modification d'utilisateur ou suppression d'équipe | basse | S |
| SEC-173 | Statut et poste gardés, et modifiables, après la suppression de la personne | basse | S |
| SEC-174 | Caractère NUL dans un nom de champ, une valeur ou un poste : 500 | basse | XS |
| SEC-175 | Assignation d'une équipe : mode de l'activité lu hors transaction | basse | XS |

#### SEC-171 Coût des tranches de congés

- **Preuve** : `packages/api/src/planning/calcul.ts:58` appelle `tranchesConges` (`packages/api/src/planning/conges-previsionnels.ts:220`) par ressource et par mois découpé, sur 121 mois ; les jours ouvrés et les poids du calendrier y sont refaits à chaque fois.
- **Mesure** : fonctions du dépôt lancées seules (script temporaire, 340 ressources, 121 mois, meilleur de 4 passes) : 19 ms sans profil, 180 ms avec le profil Q de la SPEC, 810 ms avec 12 périodes sur 12 mois, 1 044 ms avec en plus 28 jours de congé par an.
- **Risque** : calcul synchrone ; toutes les requêtes attendent pendant ce temps, à chaque calcul lancé par un chef. Borné par les 12 périodes, proportionnel au nombre de ressources.
- **Correction proposée** : par calendrier et par mois, calculer une fois la liste des jours ouvrés, leur période et leur poids (comme SEC-152) ; ne garder par ressource que les absences.
- **Statut** : ouvert (backlog).

#### SEC-172 Interblocages

- **Preuve** : (a) `packages/api/src/planning/situations.ts:71` et `:94` verrouillent la personne, puis l'historique demande l'auteur ; en face, `packages/api/src/routes/utilisateurs.ts:143` et `supprimerUtilisateur` verrouillent les administrateurs, puis la personne. Même défaut, antérieur, dans `packages/api/src/planning/taux.ts:228` et `efficacites.ts`. (b) `situations.ts` : personne puis équipe ; `supprimerEquipe` (`packages/api/src/routes/equipes.ts`) : équipe puis membres. (c) `supprimerChamp` (`packages/api/src/planning/champs-libres.ts`) : valeurs puis auteur ; `supprimerUtilisateur` : administrateurs puis valeurs.
- **Risque** : deux administrateurs agissent en même temps ; PostgreSQL annule une des deux demandes (40P01), réponse 500, rien d'écrit. Aucune corruption.
- **Correction proposée** : `verrouillerAuteur` en tête des transactions de situation et de champ libre (règle (a) et (c)) ; pour (b), équipe verrouillée avant la personne. À étendre aux taux et aux efficacités. Voir aussi SEC-131 : l'assignation d'une équipe, comme l'affectation en masse, tient l'auteur et plusieurs membres.
- **Statut** : corrigé (3fb2f4a4, SIM-20) pour les situations et les champs libres ; ouvert pour les taux et les efficacités (backlog).

#### SEC-173 Situation gardée après suppression

- **Preuve** : `packages/api/src/planning/suppression-utilisateur.ts` efface les valeurs des champs libres, pas `situation`. `situations.ts:94` ignore le résultat de `lireRessource` : `PATCH` et `DELETE /api/situations/:id` restent acceptés pour une personne supprimée (ou qui n'est plus ressource), alors que `GET` et `POST` par personne répondent 404.
- **Risque** : minimisation : interne ou externe et poste conservés sans usage, sans écran pour les voir ; un changement d'équipe modifie les coûts passés d'une personne supprimée.
- **Correction proposée** : dans `modifierSituation`, refuser quand `lireRessource` renvoie null (404) ou une non-ressource (422), et 404 à la suppression d'une période d'une personne supprimée. À la suppression de la personne, effacer `statut` et `poste` et garder dates et équipe, utiles aux coûts passés : à arbitrer par le porteur (comme SEC-156). L'historique garde ces valeurs dans tous les cas.
- **Statut** : corrigé (3fb2f4a4, SIT-8) pour les refus ; statut et poste gardés à la suppression, à arbitrer par le porteur.

#### SEC-174 Caractère NUL

- **Preuve** : `packages/api/src/routes/champs-libres.ts` (`nom`, `valeur`) et `packages/api/src/routes/situations.ts` (`poste`) ne refusent pas `\u0000`, que PostgreSQL rejette. Même famille que SEC-68.
- **Risque** : 500 au lieu de 400, administrateur seul, base inchangée.
- **Correction proposée** : refus des caractères de contrôle, comme `SANS_CONTROLE` de `packages/api/src/routes/arretes.ts:23` ; 400.
- **Statut** : corrigé (3fb2f4a4, SIT-8, CHL-6).

#### SEC-175 Mode lu hors transaction

- **Preuve** : `packages/api/src/routes/assignations.ts:162` lit le mode par le pool, avant la transaction, sans relecture ; même schéma, antérieur, en `:197`.
- **Risque** : si l'activité quitte REGUL ou ETAL entre la lecture et l'écriture, toute l'équipe reçoit une charge depuis le taux dans un mode qui l'interdit. Fenêtre étroite, intégrité seulement.
- **Correction proposée** : relire le mode dans la transaction, ligne `activite` verrouillée (`FOR SHARE`), avant toute insertion.
- **Statut** : corrigé (3fb2f4a4, SIM-19) pour l'assignation d'une équipe ; ouvert pour l'assignation simple (backlog).

Remarques, sans constat : (1) avec `affecter`, coché par défaut à l'écran, un chef fait entrer d'un geste toute une équipe dans sa portée, donc dans sa lecture des taux ; il le pouvait déjà par l'affectation en masse (D-450). (2) AEQ-5 ne teste ni le leader métier ni le contrôleur de gestion sur la nouvelle route : ajoutés (AEQ-7).

## Passe du lot deplacer-projet (D-503, 2026-12-23)

Lecture seule, diff `9c434fb0..befba88b`, aucun test ni base ; courses et interblocages déduits du code, non rejoués par @securite. Aucun bloquant, 1 moyen, 5 bas. Vérifié sans constat : écriture exigée sur les deux projets et relue sous verrou ; historique sans montant, date client ni notes ; validation concurrente sérialisée par la feuille ; clés composites gardées ; requêtes paramétrées.

| Id | Titre | Gravité | Statut |
|---|---|---|---|
| SEC-176 | Droit lu sur le projet de départ, écriture faite après le passage dans l'autre : activités, jalons, assignations, dépendances, saisies manuelles | moyenne | corrigé (16b525a7, DPJ-17) : ligne relue sous verrou, 409 |
| SEC-177 | Interblocage rare entre un déplacement (racines en `FOR UPDATE`) et une validation de feuille, une assignation d'équipe ou une affectation : une des deux demandes en 500, rien d'écrit | basse | ouvert (backlog) ; piste : `FOR NO KEY UPDATE` dans `verrouillerRacines` |
| SEC-178 | Assignations du sous-arbre verrouillées sans ordre, contre le rattrapage automatique | basse | corrigé (16b525a7) : verrou par identifiant |
| SEC-179 | Rattrapage automatique après un déplacement : jours ajoutés dans une semaine déjà validée | basse | ouvert (backlog) ; déjà possible en changeant les dates d'une affectation |
| SEC-180 | Affectation concurrente au projet d'arrivée : 409 au message trompeur | basse | corrigé (16b525a7) : l'affectation existante est gardée |
| SEC-181 | Un chef aussi ressource peut porter ses heures validées dans un autre de ses projets, où elles restent validées | basse | à ratifier (D-503 (x)) ; l'historique garde l'auteur |

## Passe du lot compte-base-limite (D-506, 2026-12-23)

Commit audité : 01fe03e5, diff `f2ff9560..HEAD`. Lecture seule, aucun test, conteneur ni base : les scénarios PostgreSQL sont déduits du code et des règles documentées de PostgreSQL, non rejoués. `package-lock.json` inchangé, aucune dépendance ajoutée.

**Synthèse** : 1 bloquant (SEC-182), 1 autre moyen à corriger dans le lot (SEC-183), 6 bas. Le défaut est nettement meilleur qu'avant, mais le service `role` ouvre à chaque lancement une session superutilisateur dans une base dont le compte limité est propriétaire : une application compromise peut s'en servir pour redevenir superutilisatrice.

### État des constats antérieurs

- **SEC-5** : corrigé par défaut (13356a06), sous réserve de SEC-182 et SEC-183. En repli à la première préparation, l'application reste superutilisatrice, avec avertissement : choix du porteur.
- **SEC-96** : corrigé (13356a06). `POSTGRES_PASSWORD` et `POSTGRES_APP_PASSWORD` vides dans `app`, plus de `PGPASSWORD`. Reste : en repli sans `POSTGRES_APP_USER`, `/acces/base` contient le mot de passe du superutilisateur. `env_file` transmet encore le reste de `.env`.

### Tableau des constats

| Id | Titre | Gravité | Effort | Bloquant | Statut |
|---|---|---|---|---|---|
| SEC-182 | Session superutilisateur de `role` détournable par le propriétaire de la base (`search_path`) | moyenne | XS | oui | corrigé (0099c86a, CBL-12) |
| SEC-183 | Repli provocable : retour au superutilisateur après une première préparation réussie | moyenne | S | non, à corriger dans le lot | corrigé (0099c86a, CBL-13) |
| SEC-184 | Mot de passe du compte limité écrit dans le journal de `db` si `ALTER ROLE` ou `CREATE ROLE` échoue | basse | XS | non | corrigé (0099c86a, CBL-15) |
| SEC-185 | `ecrire_acces` : `set -e` sans effet, fichier tronqué installé comme bon | basse | XS | non | corrigé (0099c86a), sans test propre |
| SEC-186 | Mot de passe fourni différent de celui du rôle : succès annoncé, application en échec | basse | S | non | corrigé (0099c86a, CBL-14) |
| SEC-187 | Attente sans limite sur un verrou pendant la préparation | basse | XS | non | corrigé (0099c86a), sans test propre |
| SEC-188 | Restauration et commandes `psql` d'administration : code du compte limité exécuté en superutilisateur | basse | S | non | backlog |
| SEC-189 | `role` : conteneur root et dossier `scripts` monté en entier | basse | XS | non | en partie (0099c86a) : deux fichiers montés ; conteneur root gardé |

### SEC-182 Session superutilisateur détournable

- **Preuve** : `scripts/role-application.sh:17-97` et `scripts/acces-base.sh:32` se connectent en superutilisateur à la base de l'application, sans fixer `search_path`, et appellent des fonctions non qualifiées (`format`, `pg_get_userbyid`, `set_config`). `role-application.sh:56` rend le compte limité propriétaire de cette base.
- **Risque** : avec une injection SQL ou l'exécution de code dans `app`, l'attaquant crée `public.pg_get_userbyid(oid)`, puis `ALTER DATABASE … SET search_path = public, pg_catalog`, permis au propriétaire. Au prochain `docker compose up -d` qui lance `role`, sa fonction s'exécute en superutilisateur : `ALTER ROLE … SUPERUSER`, `COPY … TO PROGRAM`. Même sans changer `search_path`, une fonction `public.format(text, name, text)`, de signature plus précise, est préférée à celle de `pg_catalog`.
- **Aggravation** : avec D-371, le script ne passait qu'une fois, à la main ; il passe désormais à chaque lancement, y compris chez ceux qui avaient déjà un compte limité. Pour eux, c'est une régression, d'où le caractère bloquant.
- **Correction proposée** : dans les deux scripts, avant `psql`, `export PGOPTIONS='-c search_path=pg_catalog'` : une option de connexion l'emporte sur `ALTER DATABASE … SET`. Les objets de `public` sont déjà nommés avec leur schéma dans les `ALTER`. Lancer aussi `ALTER ROLE … PASSWORD` depuis la base `postgres`, qui n'appartient pas à l'application. Test : fonction piégée et `search_path` posés par le compte limité, `role` relancé, fonction jamais appelée, compte toujours non superutilisateur.

### SEC-183 Repli provocable

- **Preuve** : `scripts/acces-base.sh:50-51` calcule le repli depuis `.env` seul, sans regarder si `/acces/base` contient déjà un compte limité ; `:79` écrit alors `POSTGRES_USER` et son mot de passe.
- **Risque** : le compte limité peut faire échouer la préparation, par exemple par `ALTER DATABASE … SET default_transaction_read_only = on` (`ALTER ROLE` refusé). Après trois essais, l'application est recréée en superutilisateur à la mise à jour suivante. Un incident passager (disque plein) a le même effet. Non provocable sans SQL ou code dans `app` ; il faut aussi un lancement par l'exploitant. Sans effet si `POSTGRES_APP_USER` est fourni : le repli est alors ce compte.
- **Correction proposée** : garder le repli à la première préparation seulement. Si `/acces/base` contient déjà un autre compte que `POSTGRES_USER`, le laisser tel quel, avertir et sortir en 0 : c'est la connexion d'avant, la contrainte du porteur est tenue. Le fichier est une preuve fiable, `app` le monte en lecture seule. Limite : si la préparation échoue juste après une restauration, l'application ne démarre pas avant correction de la cause. `PGOPTIONS` (SEC-182) peut aussi forcer `default_transaction_read_only=off`, `statement_timeout=0` et `role=none` (ce dernier à vérifier par un test), mais ne suffit pas : un verrou tenu sur le rôle bloque aussi `ALTER ROLE`.
- **Complément** : avertissement au démarrage de `app` si son compte est superutilisateur ; aujourd'hui seul `docker compose logs role` le dit.

### SEC-184 Mot de passe dans le journal de `db`

- **Preuve** : `scripts/acces-base.sh:36`, `scripts/role-application.sh:43` : mot de passe en clair dans l'instruction SQL. Par défaut (`log_min_error_statement = error`), PostgreSQL journalise le texte de toute instruction en erreur.
- **Risque** : une préparation qui échoue à cette étape écrit le mot de passe dans `docker compose logs db`, journal souvent copié pour demander de l'aide. CBL-11 ne contrôle que la sortie de `role`, en cas de succès.
- **Correction proposée** : en tête des deux blocs SQL, `SET log_min_error_statement = panic; SET log_statement = 'none'; SET log_min_duration_statement = -1;`.

### SEC-185 Fichier d'accès tronqué

- **Preuve** : `scripts/acces-base.sh:19-28`, appelé par `ecrire_acces … || exit 1` (`:72`, `:79`). Bash ignore `set -e` dans ce contexte, même posé dans le sous-shell ; vérifié par un essai isolé (`( set -e; false; echo suite ) || exit 1` affiche « suite »).
- **Risque** : disque plein ou `chown` refusé : le fichier vide ou illisible remplace le bon, `role` annonce un succès, `app` redémarre en boucle. Disponibilité seulement.
- **Correction proposée** : enchaîner les cinq commandes par `&&`.

### SEC-186 Mot de passe fourni non vérifié

- **Preuve** : `scripts/role-application.sh:42-47` laisse inchangé le mot de passe d'un rôle existant ; `scripts/acces-base.sh:72` écrit quand même celui de `.env`. `.env.production.example` propose justement `POSTGRES_APP_USER=planersource_app`, nom du compte créé par défaut.
- **Risque** : après un premier démarrage par défaut, renseigner ces deux lignes coupe l'application (28P01), alors que `role` annonce « droits limités ». L'installation existante au `.env` inchangé n'est pas touchée.
- **Correction proposée** : avant d'écrire, essayer la connexion par l'adresse réseau du conteneur (`127.0.0.1` est en `trust` dans l'image, l'essai n'y prouverait rien). En échec : garder l'accès précédent et avertir. À défaut : autre nom dans le modèle et avertissement dans `docs/installation.md` §11.

### SEC-187 Attente sans limite

- **Preuve** : `scripts/acces-base.sh:68-77` prévoit trois essais à cause des verrous, mais aucun `lock_timeout` n'est posé : `ALTER TABLE … OWNER` attend sans fin au lieu d'échouer.
- **Risque** : `docker compose up -d` bloqué tant qu'une transaction reste ouverte ; l'attente des `ALTER TABLE` bloque aussi les lectures de l'ancienne application.
- **Correction proposée** : `-c lock_timeout=10s` dans `PGOPTIONS`, après SEC-183 : sinon il rend le repli plus facile à provoquer.

### SEC-188 Restauration et commandes d'administration

- **Preuve** : `docs/installation.md:159` restaure en superutilisateur ; `:435`, `:446` et `:635` lancent `psql` en superutilisateur dans la base de l'application.
- **Risque** : même famille que SEC-182. Une fonction posée par une application compromise et appelée par une contrainte `CHECK` s'exécute en superutilisateur au chargement d'une sauvegarde. Suppose une compromission antérieure. Existait déjà avec le rôle facultatif de D-371.
- **Correction proposée** : restaurer en étant connecté avec le compte limité, base vide créée à son nom ; `PGOPTIONS='-c search_path=pg_catalog'` et tables nommées `public.…` dans les commandes documentées. Backlog.

### SEC-189 Conteneur `role`

- **Preuve** : `docker-compose.yml:33-46` : `entrypoint` par `bash`, donc root ; tout `./scripts` monté, alors que deux fichiers servent.
- **Risque** : faible : montage en lecture seule, conteneur ponctuel, sans port. Qui peut écrire dans `./scripts` sur le serveur y exécute du code root dans le conteneur, comme c'est déjà le cas pour `docker/initdb`.
- **Correction proposée** : monter les deux seuls fichiers ; `security_opt: ['no-new-privileges:true']` ; `cap_drop: [ALL]` avec les seules capacités nécessaires (`CHOWN`, à vérifier par un test).

### Vérifié sans constat

- **Fuites** : aucun mot de passe en argument ni dans la sortie des scripts ; `docker inspect` d'`app` n'en montre plus ; ceux de `role` et de `db` montrent toujours le mot de passe du superutilisateur, ce qui suppose déjà l'accès à Docker. Erreurs de `config.ts:48-62` sans contenu du fichier.
- **Fichier** : créé sous `umask 077`, propriétaire 1000, mode 400, remplacé par renommage, volume en lecture seule dans `app`. Mot de passe généré : 256 bits de `/dev/urandom`.
- **Injection par `.env`** : `\getenv`, `:"role_app"`, `:'mdp_app'` et `%I` citent les valeurs ; `encodeURIComponent` protège l'URL. `.env` est de toute façon écrit par l'exploitant.
- **Réseau partagé** : `role` atteint `db` par `127.0.0.1` en `trust`, donc sans mot de passe ; c'est voulu (CBL-9). `app` n'est pas dans cet espace réseau et reste soumise au mot de passe. Le compte limité ne peut pas créer `dblink` ni `postgres_fdw`, qui exigent un superutilisateur.
- **Redémarrage** : au redémarrage de la machine, `app` relit le fichier existant sans relancer `role`.

### Ce que le compte propriétaire peut encore faire

- Lire, modifier et supprimer toutes les données, historique compris, supprimer des tables, poser des fonctions et des réglages de la base. Le séparer d'un compte de migration serait un autre lot.
- Se connecter aux autres bases du serveur (`CONNECT` est accordé à `PUBLIC` par défaut), sans droit sur leurs tables : `docs/installation.md` §11 dit un peu trop vite qu'une faille « ne donnerait ni les autres bases ».
- Joindre `db:5432` et y essayer le mot de passe du superutilisateur : le compte limité ne protège pas une installation restée à la valeur du modèle. L'avertissement n'apparaît plus que dans `docker compose logs role`.

## Passe du lot sur-mesure-1 (D-508, 2026-12-23)

Portée : `git diff 1be09a18..5ba3d099`, lecture du code. Aucun constat bloquant ni à corriger dans le lot.

| Id | Constat | Gravité | Effort | Bloquant | État |
|---|---|---|---|---|---|
| SEC-190 | Pilotage sur mesure : « Toute la durée » lit toutes les imputations ; des lectures lancées en boucle par un compte connecté occupent les connexions à la base | basse | S | non | au backlog, avec SEC-120 |

- **Vérifié sans constat** : droits et ordre des refus (401, 403, 400, puis 422 ou 404) ; SQL paramétré ; définition d'une vue en listes fermées, reconstruite avant écriture ; vues filtrées par compte ; formules neutralisées dans le CSV ; aucun nom de personne ni montant ; compte de base limité (D-506) propriétaire de la nouvelle table ; dépendances inchangées.
- **Accepté** : une équipe d'une seule personne montre la charge de cette personne sans la nommer ; `/api/charge` la donne déjà aux mêmes rôles.

## Passe du lot sur-mesure-2 (D-509, 2026-12-23)

Portée : interne ou externe, poste et site dans le Pilotage sur mesure, lecture du code. Aucun constat bloquant.

| Id | Constat | Gravité | Effort | Bloquant | État |
|---|---|---|---|---|---|
| SEC-191 | Une seule table d'écritures pour postes et sites : l'écriture d'un poste pouvait s'afficher pour un site | basse | XS | non | corrigé, SPM-15 |

- **Accepté** : totaux d'une seule personne possibles (accord du porteur) ; jointure par jour, à compter dans SEC-190 ; un contrôleur peut enregistrer une vue qui nomme ces lignes, sa lecture reste refusée.
- **Vérifié sans constat** : 403 du contrôleur au tableau et à l'export avant toute lecture ; SQL paramétré ; aucun nom ; `site` borné et sans caractère de contrôle ; historique du site lu par l'administrateur seul.

## Passe des lots sur-mesure-3 et sur-mesure-4 (D-510, D-511, 2026-12-23)

Portée : `git diff 7e99bcb0..91db49ed`, découpage par jalon et par maturité, nombre de personnes, graphiques ; lecture du code et mesure des fonctions pures. Aucun constat bloquant.

| Id | Constat | Gravité | Effort | Bloquant | État |
|---|---|---|---|---|---|
| SEC-192 | Découpage par jalon : numérotation des noms répétés en temps quadratique (`decouperJalons`) ; 300 jalons de même nom de 100 ko bloquent l'API 24,7 s, 8 000 jalons « Alpha » 6,2 s (mesuré) | moyenne | XS | non | corrigé, SPM-27 |

- **SEC-190, complément (backlog)** : jalons et arbre de tous les projets lus même avec le filtre `projet` ; intervalles recopiés pour chaque sous-projet sans jalon.
- **Au backlog** : aucune longueur maximale pour le nom d'un élément (`routes/elements.ts`), antérieur au lot.
- **Accepté, à ratifier** : D-510 (2) (v) et D-511 (2) (v).
- **Vérifié sans constat** : droits et ordre des refus de `/jalons` ; `maturite` et `graphique` bornés, même validation pour l'adresse et les vues ; expressions régulières sur 200 caractères au plus ; SQL paramétré ; aucun nom ni identifiant de personne dans la réponse ou l'export ; 403 du contrôleur inchangé ; noms de jalons neutralisés dans le CSV ; dépendances et migrations inchangées.

## Passe du lot sur-mesure-5 (D-512, 2026-12-23)

Portée : `git diff fc2055d1..b5221a06`, le contrôleur de gestion lit les totaux par interne ou externe, poste et site ; lecture du code, aucun test. Aucun constat bloquant.

| Id | Constat | Gravité | Effort | Bloquant | État |
|---|---|---|---|---|---|
| SEC-193 | Taux individuel calculable par le contrôleur sur son périmètre : `GET /api/charge/couts` donne le coût par personne, activité et mois (`charge/lecture-mesures.ts`), `GET /api/charge` les jours et le nom ; coût / jours = taux. Antérieur au lot (D-433) ; SEC-144 n'a masqué que les champs de taux | moyenne | XS (accepter, préciser SPEC §2) ou M (plus de coût par personne pour ce rôle) | non | accepté par le porteur (D-513) |

- **Accepté (D-512)** : en rapprochant ces totaux de la charge nominative du Plan de charge, le contrôleur peut attribuer un statut, un poste ou un site à une personne, comme les chefs et leaders depuis D-509.
- **Remplace** : le 403 du contrôleur noté aux passes sur-mesure-2 à -4 n'existe plus pour ces lignes.
- **Vérifié sans constat** : rôle ressource et rôle inconnu refusés au tableau, à l'export, à `/jalons` et aux vues ; périodes de situation réservées à l'administrateur ; aucun nom, identifiant de personne ni montant dans « Sur mesure » ; SQL, migrations et dépendances inchangés.

## Passe du lot controleur-4 (D-513, 2026-12-23)

Portée : `git diff f1e73035..50f6f272`, le contrôleur de gestion lit tout et ne modifie rien ; lecture du code, aucun test.

| Id | Constat | Gravité | Effort | Bloquant | État |
|---|---|---|---|---|---|
| SEC-194 | Motif d'absence d'autrui lisible par le contrôleur (`GET /api/absences`), depuis D-433 ; contraire à SPEC §2 controleur-4 point 8 | moyenne | XS à S | oui | corrigé, CTG-27 |
| SEC-195 | CTG-26 ne cherchait que `app.` : l'envoi du logo (`envoi.put`, protégé par `requireAdmin`) lui échappait | basse | XS | non | corrigé, CTG-26-r2 relève les routes enregistrées |
| SEC-196 | Un contrôleur devenu chef de projet garde la lecture entière des bilans qu'il a enregistrés, coûts et taux de tous les projets (`arretes/lecture.ts`). Règle de l'auteur antérieure, portée élargie par D-513 | basse | S | non | à ratifier, D-513 (4) (iv) |

- **SEC-193** : accepté (D-513), les taux individuels sont ouverts au contrôleur.
- **À savoir** : enregistrer un bilan lance le rattrapage des imputations automatiques de tous les projets, comme la minuterie, sans valeur choisie par l'auteur ; seulement si la case est cochée.
- **Vérifié sans constat** : `peut_ecrire` faux partout pour ce rôle ; `litTout` et `voitSuivi` limités à des lectures ; second contrôle sur les écritures gardées par `requireMontants` ; aucun GET n'écrit ; aucune donnée de plus pour le chef lecteur, le leader métier et la ressource ; motif absent de l'historique des projets, des exports et des bilans ; périodes de situation et historique général à l'administrateur seul ; réglage à l'administrateur seul ; SQL paramétré ; migrations et dépendances inchangées.

## Passe des lots imbrication-1 à imbrication-3 (D-516 à D-518, 2026-12-24)

Portée : `git diff 7db0b266..bf87febb`, charge globale et détail (moteur, API, migration 056, écrans) ; lecture du code, aucun test. Aucun constat bloquant.

| Id | Constat | Gravité | Effort | Bloquant | État |
|---|---|---|---|---|---|
| SEC-197 | Deux assignations simultanées sur une même branche créent deux enveloppes, contre la règle « une seule par branche » | basse | XS | non | corrigé, IMA-13 |
| SEC-198 | Montée en compétence d'une personne déductible de la charge commune, du détail et de la charge propre, sans le suivi du projet ; déjà possible avant sur une activité « Charge d'équipe » sans détail | basse | S | non | à ratifier, D-517 (3) (ii) |
| SEC-199 | Somme du détail recalculée par enveloppe, reste commun lu pour tout le projet | basse | S | non | corrigé |
| SEC-200 | Contrôle de branche rejoué pour chaque personne d'une équipe assignée | basse | XS | non | corrigé, premier assigné seul |

## Passe des lots D-519 à D-528 (nettoyage du backlog, 2026-12-24)

Portée : `git diff fedfcf66..6b31e8e5 -- packages scripts`, une passe commune aux neuf lots ; lecture du code, aucun test ; `npm audit --omit=dev` : 0 vulnérabilité. Aucun constat critique, haut ou moyen ; ni fuite de montants, ni élévation de droits. Corrections : lot relecture-backlog (D-528), non repassé en revue par @securite.

| Id | Constat | Gravité | Effort | Bloquant | État |
|---|---|---|---|---|---|
| SEC-201 | Code tiré du nom : verrou sans délai, tenu pendant toute une copie | basse | XS | non | corrigé, RLC-3 |
| SEC-202 | File d'attente des lectures lourdes sans longueur maximale ni abandon | basse | S | non | corrigé, RLC-4 |
| SEC-203 | Travaux lourds simultanés (12) au-delà des 10 connexions du pool | basse | S | non | corrigé, 20 connexions, RLC-4 ; `statement_timeout` au backlog |
| SEC-204 | Copie : début de sous-projet et dates validées hors de 2000 à 2099 | basse | XS | non | corrigé, RLC-5 |
| SEC-205 | Code de projet et libellé de jour férié sans longueur maximale | basse | XS | non | corrigé, RLC-6 |
| SEC-206 | Vente contrôlée avant l'écriture des champs dans un changement de parent | basse | S | non | corrigé, RLC-1 |

Anciens constats, état confirmé par la passe :

- Corrigés : SEC-107 et SEC-108 (routes GET), SEC-124, SEC-126, SEC-131, SEC-132, SEC-137, SEC-138, SEC-139, SEC-148 (reste : RLC-7), SEC-170, SEC-171, SEC-172, SEC-175, SEC-177, SEC-179, SEC-190.
- Bornés, reste accepté : SEC-47 (3 demandes au plus, sans limite de fréquence), SEC-49 (`d0` de 2000 à 2099, une seule trace), SEC-120 (verrous courts des rangs et du rattrapage sans délai), SEC-133 (racine tenue 5 s au plus).
- Accepté : une création sans code qui croise au même instant une création avec ce code explicite répond 409, rien n'est écrit.

## Passe des lots motifs-absence, reste-close et interco-1 à interco-4 (D-531 à D-536, 2026-12-25)

Portée : `git diff 62bac65a..4ca69a10` ; lecture du code, aucun test. Aucun constat critique ni haut. Corrections : D-537.

| Id | Constat | Gravité | Effort | Bloquant | État |
|---|---|---|---|---|---|
| SEC-207 | Réponse 101 d'une instance : lecture jamais finie, relecture de nuit arrêtée | moyenne | XS | non | corrigé, ICO-15 |
| SEC-208 | Délai d'une dépendance ou d'un lien distant sans borne : calcul figé pour tous | moyenne | XS | non | corrigé, ICO-12 et BGF-9 |
| SEC-209 | Réponse invalide de 5 Mo : une erreur gardée par élément, mémoire | basse | XS | non | corrigé pour les jalons, ICO-15 |
| SEC-210 | Demi-caractère Unicode accepté puis refusé par la base : 500 | basse | XS | non | corrigé, ICO-15 |
| SEC-211 | Copies relues en entier, liste des jalons envoyée à chaque dialogue | basse | S | non | en partie : 20 000 jalons et 50 niveaux au plus ; reste au backlog |
| SEC-212 | File et limiteur de l'API v1 partagés entre lecteurs | information | S | non | accepté : les lecteurs sont choisis par l'administrateur |
| SEC-213 | Plages IPv6 cachant une IPv4 et adresse de métadonnées absentes des refus | information | XS | non | corrigé, ICO-6 ; 100.64.0.0/10 reste permis |
| SEC-214 | Adresse changée : les liens visent les mêmes numéros chez une autre source | information | S | non | avertissement à l'écran |

Anciens constats tranchés par le porteur (D-530) : SEC-25 corrigé (motif lu par la personne et l'administrateur seulement, D-531) ; SEC-173 et SEC-198 acceptés.

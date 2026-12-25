# Installation et exploitation

Manuel d'installation de l'application en production (D-138, D-139). Deux voies : Docker (recommandée) ou installation directe avec systemd.

## 1. Prérequis

- Avec Docker : un serveur Linux, Docker et Docker Compose (commande `docker compose`), Git. L'utilisateur qui installe doit pouvoir lancer `docker` (groupe `docker`, ou `sudo`).
- Sans Docker : Node.js 22, PostgreSQL 18, Git (voir section 8).
- Un port libre sur le serveur (8080 par défaut).

## 2. Installation en 4 commandes (Docker)

```sh
git clone https://github.com/broly2929/planersource planersource && cd planersource
cp .env.production.example .env
nano .env
docker compose up -d --build
```

Dans `.env` (troisième commande), changer avant le premier démarrage :

- `POSTGRES_PASSWORD` : mot de passe de la base, tout caractère imprimable (par exemple celui d'un gestionnaire de mots de passe, D-372). L'écrire entre apostrophes simples, toujours pour un mot de passe généré (obligatoire s'il contient `$`, `#`, une espace, une apostrophe ou commence par `"`), chaque apostrophe interne précédée de `\` : `POSTGRES_PASSWORD='p@ss$w#rd l\'ami'` (entre apostrophes, le reste est pris tel quel : règle de Docker Compose, vérifiée par `docker compose config`). Limite : pas de `\` final ni de `\'` dans le mot de passe ; en générer un autre. Il n'est appliqué qu'à la création de la base : le changer ensuite ne change pas le mot de passe de la base (voir Dépannage).
- `SESSION_SECRET` : au moins 32 caractères aléatoires, par exemple le résultat de `openssl rand -hex 32`.
- `PORT` : port de l'application sur le serveur (8080 par défaut).
- Facultatif, recommandé : `TZ`, fuseau horaire de l'application au nom IANA (par exemple `TZ=Europe/Paris`). La date du jour du serveur (bornes des imputations, bilans, jour J du pilotage, date de calcul par défaut, noms des fichiers exportés) suit ce fuseau ; sans `TZ`, elle est en UTC, donc de minuit à 1 h (2 h en été) heure de Paris c'est encore la veille. Le navigateur utilise toujours le fuseau du poste. Sans Docker : la même ligne dans le `.env` de la section 8.
- Compte de base de l'application : rien à régler, un compte limité est créé tout seul (section 11, D-506).

La première construction prend quelques minutes. Vérifier ensuite :

```sh
docker compose ps
```

Les deux services `db` et `app` doivent être `Up`, `db` avec la mention `healthy` ; le service `role`, terminé, n'apparaît qu'avec `docker compose ps -a`, en `Exited (0)` (section 11). Les migrations de la base sont appliquées automatiquement au démarrage de `app`.

## 3. Premier accès

1. Ouvrir `http://<serveur>:<PORT>` dans un navigateur. Cet accès en HTTP simple (`COOKIE_SECURE=0`, valeur du modèle) est réservé au premier essai : passer ensuite par HTTPS (section 4).
2. Se connecter avec l'identifiant `admin` et le mot de passe `admin`. Ce compte est créé au premier démarrage, seulement si la base ne contient aucun utilisateur.
3. La page « Changez votre mot de passe » s'affiche aussitôt : rien d'autre n'est accessible avant d'avoir choisi un autre mot de passe que `admin` (SEC-1, D-272). Le bouton « Changer mon mot de passe » (pied de la barre latérale, menu « Préférences ») permet à chaque utilisateur de changer le sien ; le changement ferme les autres sessions du compte (D-254).

- `<serveur>` : `localhost` sur le serveur lui-même ; depuis un autre poste, son adresse IP ou son nom sur le réseau ; derrière Caddy (section 4), l'adresse HTTPS du domaine, sans port.
- `<PORT>` : la valeur de `PORT` dans `.env` (8080 par défaut).

Pour ne jamais créer ce compte, mettre `INITIAL_ADMIN=0` dans `.env` avant le premier démarrage, puis créer l'administrateur à la main :

```sh
docker compose exec -e ADMIN_PASSWORD='<mot de passe>' app \
  node --conditions=planersource-dist packages/api/dist/cli/create-admin.js --login <identifiant> --nom '<nom>'
```

## 4. HTTPS par reverse proxy (exemple Caddy)

L'application parle HTTP. La configuration normale, en intranet comme depuis Internet, la place derrière un reverse proxy qui gère HTTPS (SEC-4, D-371) : sans lui, sur un réseau local partagé (Wi-Fi, réseau de bureau), mots de passe et cookie de session circulent en clair, et une capture donne une session valable 12 h. En production (`NODE_ENV=production`, le cas de Docker), l'application écrit un avertissement au démarrage tant que `COOKIE_SECURE=0` (`docker compose logs app`).

Sur Internet, exemple avec Caddy installé sur le même serveur, qui obtient et renouvelle seul le certificat (le nom de domaine doit pointer vers le serveur, ports 80 et 443 ouverts) :

```
planning.example.com {
    reverse_proxy localhost:<PORT>
}
```

En intranet, sans nom de domaine public : certificat interne. Avec Caddy, `tls internal` (autorité de certification propre à Caddy, à installer sur les postes, ou certificat de l'autorité interne de l'entreprise par `tls <certificat> <clé>`) :

```
planning.intranet.local {
    tls internal
    reverse_proxy localhost:<PORT>
}
```

Puis, dans `.env`, la configuration normale :

- `COOKIE_SECURE=1` : le cookie de session n'est plus envoyé qu'en HTTPS.
- `TRUST_PROXY=1` (valeur par défaut de `docker-compose.yml`, de `.env.example` et de `.env.production.example`) : un saut de confiance. L'application prend pour adresse du client la dernière adresse de `X-Forwarded-For`, celle que le frontal (nginx, Caddy) y a ajoutée, pour limiter les tentatives de connexion (5 échecs par identifiant et par adresse en 15 minutes, 50 par adresse). Avec nginx et `proxy_add_x_forwarded_for`, c'est la bonne adresse : une adresse falsifiée par le client se trouve à gauche et n'est jamais lue. **Sans frontal, mettre `TRUST_PROXY=0`** : sinon un client qui joint l'application directement choisit lui-même son adresse et contourne la limitation. Deux frontaux en chaîne : `TRUST_PROXY=2` ; l'adresse (ou le réseau) du frontal est aussi acceptée (`TRUST_PROXY=172.18.0.1`).
- `IMPUTATION_AUTO_MINUTES` (facultatif, D-418) : minutes entre deux rattrapages des imputations automatiques, de 0 à 1440 ; défaut 60 ; 0 désactive la minuterie (le rattrapage du démarrage reste) ; valeur invalide ou supérieure à 1440 : 60 (SEC-127).
- Port publié (SEC-115, D-413) : `docker-compose.yml` publie le port de l'application sur `127.0.0.1` par défaut (variable `ADRESSE_PUBLICATION`, défaut `127.0.0.1`). `PORT` reste le seul numéro de port (`PORT=8080`, sans adresse).
  - Reverse proxy (nginx, Caddy) sur la même machine : rien à faire, l'application n'est joignable que par lui, jamais directement depuis le réseau.
  - Reverse proxy sur une autre machine (par exemple Docker dans une VM, proxy HTTPS en frontal) : l'application doit rester joignable par le seul proxy (SEC-95, D-372).
    1. Régler `ADRESSE_PUBLICATION=<IPv4 de la VM>` dans `.env` (ou `0.0.0.0` pour toutes les interfaces IPv4 ; pas d'écoute IPv6 `[::]`).
    2. Filtrer dans la chaîne `DOCKER-USER` : les règles `ufw` ordinaires ne voient pas les ports publiés par Docker. Règle persistante, à ajouter à la fin de `/etc/ufw/after.rules`, puis `sudo ufw reload` :

       ```
       *filter
       :DOCKER-USER - [0:0]
       -A DOCKER-USER -p tcp -m conntrack --ctorigdstport 8080 --ctdir ORIGINAL ! -s <IP du proxy> -j DROP
       COMMIT
       ```

    3. Contrôler, depuis un poste autre que le proxy, et de nouveau après un redémarrage de la VM : `curl -m 5 http://<VM>:8080/` doit échouer ; depuis le proxy, il répond.
    4. Le lien proxy → VM est en HTTP : il passe par un réseau de confiance (réseau privé de l'hyperviseur ou VLAN dédié).

    Sans ce filtrage, un poste du réseau joint l'application en HTTP sans le proxy et peut falsifier `X-Forwarded-For`.

  - Sans reverse proxy : mettre aussi `TRUST_PROXY=0` (rappel D-410), sinon un client qui joint l'application choisit lui-même son adresse.

Appliquer : `docker compose up -d`.

Avec `COOKIE_SECURE=1`, la connexion par `http://<serveur>:<PORT>` depuis un autre poste ne fonctionne plus : passer par l'adresse HTTPS.

### Exemple nginx (D-410)

Le frontal doit transmettre l'hôte et le protocole d'origine, et ajouter l'adresse du client. Trois en-têtes sont nécessaires, dans cette forme :

```
server {
    listen 443 ssl;
    server_name planning.example.com;
    # ssl_certificate et ssl_certificate_key : selon l'installation.

    location / {
        proxy_pass http://127.0.0.1:<PORT>;
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }
}
```

- `Host $http_host` (et non `$host`) : garde le port d'une adresse non standard (`https://planning.example.com:8443`). L'application refuse (403) une écriture dont l'en-tête `Origin` ne correspond pas à l'hôte reçu (SEC-9) ; sans `Host` fidèle, la connexion serait refusée.
- `X-Forwarded-Proto` : lu par l'application derrière le frontal.
- `X-Forwarded-For $proxy_add_x_forwarded_for` avec `TRUST_PROXY=1` : voir ci-dessus.
- Ne pas poser `proxy_hide_header` sur les en-têtes `Content-Security-Policy`, `X-Content-Type-Options` et `Referrer-Policy` : l'application les envoie elle-même (D-410).

## 5. Sauvegarde et restauration

Avec Docker, la base est dans le volume nommé `donnees` ; elle survit à `docker compose down`, mais pas à `docker compose down -v`.

### Sauvegarde (Docker)

Depuis le dossier `planersource` :

```sh
mkdir -p backups
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" --format=custom "$POSTGRES_DB"' \
  > backups/planersource-$(date +%Y%m%d-%H%M%S).dump
```

Le fichier produit est au même format que celui de `scripts/backup.sh`. Le copier hors du serveur.

Sauvegarde quotidienne automatique : ajouter cette ligne à la crontab de l'utilisateur qui a installé l'application (`crontab -e`). Elle sauvegarde à 2 h, depuis le dossier `planersource` (adapter le chemin) :

```
0 2 * * * cd /chemin/vers/planersource && mkdir -p backups && docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" --format=custom "$POSTGRES_DB"' > backups/planersource-$(date +\%Y\%m\%d-\%H\%M\%S).dump
```

Supprimer les anciennes sauvegardes et en copier une hors du serveur restent à la charge de l'exploitant.

### Restauration (Docker)

La restauration se fait dans une base vide, application arrêtée. Elle remplace toutes les données.

```sh
docker compose stop app
docker compose exec db sh -c 'dropdb -U "$POSTGRES_USER" "$POSTGRES_DB" && createdb -U "$POSTGRES_USER" "$POSTGRES_DB"'
docker compose cp scripts/restore.sh db:/tmp/restore.sh
docker compose cp backups/<fichier>.dump db:/tmp/sauvegarde.dump
docker compose exec db sh -c 'DATABASE_URL="postgresql://$POSTGRES_USER@/$POSTGRES_DB" bash /tmp/restore.sh /tmp/sauvegarde.dump'
docker compose up -d
```

Finir par `docker compose up -d`, et non `docker compose start app` : la restauration rend les objets au superutilisateur, et le service `role` les redonne au compte de l'application avant son démarrage (section 11).

`restore.sh` refuse un fichier qui ne vient pas de cet outil et une base non vide, puis demande de taper `oui`.

### Sans Docker

Avec `pg_dump`, `pg_restore` et `psql` installés (PostgreSQL 18) :

```sh
DATABASE_URL=postgres://<utilisateur>:<mot de passe>@localhost:5432/planersource scripts/backup.sh
DATABASE_URL=postgres://<utilisateur>:<mot de passe>@localhost:5432/<base vide> scripts/restore.sh backups/<fichier>.dump
```

`backup.sh` écrit dans `backups/` (ou dans `BACKUP_DIR`) et affiche le chemin du fichier.

Mot de passe avec des caractères spéciaux (`@`, `:`, `/`, `#`, `?`, `%`, espace…) : le retirer de l'URL et le passer par `PGPASSWORD`, lu par `pg_dump`, `pg_restore` et `psql` (D-372), saisi sans écho ni historique (SEC-97) :

```sh
read -rs PGPASSWORD && export PGPASSWORD
DATABASE_URL=postgres://<utilisateur>@localhost:5432/planersource scripts/backup.sh
```

## 6. Mise à jour

La mise à jour récupère la dernière version publiée sur GitHub (branche main) et garde la base : avec Docker, les données sont dans le volume `donnees`, que ni `git pull` ni la reconstruction de l'image ne touchent ; `.env` et `backups/` ne sont pas suivis par git et restent en place.

**Ne jamais lancer `docker compose down -v` : cette commande efface la base.**

1. Se placer dans le dossier de l'application :

   ```sh
   cd planersource
   ```

2. Sauvegarder la base :

   ```sh
   mkdir -p backups
   docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" --format=custom "$POSTGRES_DB"' \
     > backups/planersource-$(date +%Y%m%d-%H%M%S).dump
   ```

3. Récupérer la nouvelle version :

   ```sh
   git pull
   ```

4. Reconstruire et redémarrer :

   ```sh
   COMMIT=$(git rev-parse --short HEAD) docker compose up -d --build
   ```

   `COMMIT` est le numéro court du commit, affiché avec la version en bas de la barre latérale (SPEC §13). Sans lui, l'application affiche « inconnu ».

5. Vérifier :

   ```sh
   docker compose ps
   ```

   `db` et `app` doivent être `Up`, `db` avec la mention `healthy`. Les migrations de la nouvelle version sont appliquées au démarrage de `app`, sans effacer les données.

6. Les navigateurs chargent la nouvelle version au prochain affichage, sans vider le cache.

   Les navigateurs déjà ouverts affichent un bandeau « Nouvelle version disponible » avec un bouton « Recharger » (SPEC §13).

   Une seule fois, pour la mise à jour qui apporte ce réglage : forcer le rechargement de la page (Ctrl+F5, ou Cmd+Maj+R sur Mac), car le navigateur garde l'ancienne page jusqu'à ce rechargement.

En cas d'échec : restaurer la sauvegarde avec la version précédente (`git checkout <commit précédent>`, puis section 5, « Restauration »). Une version plus ancienne que la base refuse de démarrer : dans ce cas, restaurer la sauvegarde avec l'ancienne version. Les images des versions précédentes restent sur le disque : `docker image prune` les supprime.

### Notes de mise à jour 1.3.0 (D-282)

- Migrations appliquées au démarrage, sans perte de données (aucune colonne ni table supprimée, aucune donnée modifiée) : 018 rôle « Leader métier » ; 019 colonne `notes` des activités ; 020 table `absence` et son historique ; 021 colonne `charge_depuis_taux` des assignations (faux pour l'existant).
- Mot de passe de 12 caractères au moins à tout changement ; les mots de passe actuels restent valables. (annulé par D-322 : plus aucune longueur minimale, un mot de passe non vide suffit)
- Un chef de projet lit tous les projets ; nouveau rôle « Leader métier ».
- Imputations : nouvel onglet « Absences » (grille mensuelle pour l'administrateur, le chef et le leader ; limite de 366 jours par absence).
- Le compte initial dont le mot de passe doit être changé ne concerne qu'une base vide : une base existante n'est pas touchée.

### Notes de mise à jour 1.4.0 (D-284, D-286, D-288, D-290, D-291)

- Migration 022 appliquée au démarrage, sans perte de données : contrainte `absence_duree_max` (`CHECK (fin - debut <= 365) NOT VALID`) sur la table `absence`. Elle ne contrôle que les écritures ; aucune absence existante n'est modifiée ni supprimée, même de plus de 366 jours. Pour compter les absences existantes qui dépassent : `SELECT count(*) FROM absence WHERE fin - debut > 365;` (la contrainte ne se valide, par `VALIDATE CONSTRAINT`, que si ce compte est nul ; ce n'est pas nécessaire au fonctionnement).
- API : `GET /api/absences` exige les paramètres `du` et `au` (sinon 400 « Données invalides »). L'application les envoie toujours ; seuls des scripts externes seraient concernés.
- Migration 023 appliquée au démarrage, sans perte de données (D-287) : colonne `rang` du projet, remplie dans chaque fratrie (mêmes parent et nature, projet ou modèle) par priorité de projet croissante, puis code croissant ; aucune autre donnée modifiée. Le calcul suit désormais cet ordre manuel à la place de la priorité de projet, qui reste enregistrée mais n'a plus d'effet : la priorité d'activité passe désormais devant l'ordre des projets (avant : priorité de projet, puis priorité d'activité). Le calcul peut donc changer quand des activités de projets différents ont des priorités d'activité différentes ; à priorité d'activité égale, l'ordre de passage des projets est celui de leur priorité d'avant, puis de leur code. Pour relire l'ordre posé : `SELECT parent_id, est_modele, rang, code FROM projet ORDER BY parent_id NULLS FIRST, est_modele, rang;`. Changement d'ordre par l'administrateur : `PUT /api/projets/ordre` (l'écran de l'ordre est fourni par cette version : Accueil et Projets, administrateur).
- Autres changements visibles (D-286, D-290) : colonne « Code » retirée de l'Accueil (nom seul, code en infobulle) ; Plan de charge à 1 décimale ; champ « Priorité » du projet retiré des dialogues. Les calculs existants peuvent donner d'autres dates là où des activités ont une priorité d'activité différente de 500.
- Recommandation : sauvegarde (`backup.sh`) avant la mise à jour.

### Notes de mise à jour 1.5.0 (D-292 à D-318, D-319)

- Migrations appliquées au démarrage (024, 025, 026), aucune donnée détruite ni réécrite (SQL relu) :
  - 024 (D-297) : mode `ETAL` accepté par la contrainte de mode des activités (contrainte élargie) ; colonnes `borne_apres_id` et `borne_avant_id` (nulles pour l'existant), clés étrangères `ON DELETE RESTRICT`, deux index.
  - 025 (D-304) : la clé étrangère composite du prédécesseur d'une dépendance devient une clé simple sur `predecesseur_id` (toujours en cascade) ; toute ligne existante la respecte, aucune n'est touchée.
  - 026 (D-318) : table nouvelle `dernier_calcul` (une ligne au plus, vide à la mise à jour) ; la mention affiche « Aucun calcul » jusqu'au premier calcul.
- Calcul : tout calcul est global (tous les projets ouverts, sous-projets compris ; modèles et projets clos exclus), quel que soit le lanceur ; administrateur, leader métier et chef de projet le lancent ; le dialogue n'a plus de cases ; mention « Dernier calcul : date, heure, nom » ; case « Recalcul automatique » retirée (le bandeau « Planning à recalculer » reste).
- Accueil : plus de « Monter », « Descendre » ni de crayon « Modifier le projet » ; réordonnancement à la souris par la poignée, au clavier par l'écran Projets ; message « Ordre enregistré. » ; jours de surcharge dessinés en rouge dans le Gantt de l'Accueil.
- Lignes sans ressource grisées (Accueil, Gantt, Projets, Modèles, Priorités) ; les jalons ne le sont jamais.
- Plan de charge : liste « Vue » (Synthèse, Détail par activité), export CSV qui suit la vue (`plan-de-charge-detail-AAAA-MM.csv`).
- Projets : onglet « Priorités » (activités de priorité différente de 500) ; Mes tâches groupé par projet (groupes repliables, mémorisés par compte).
- Feuille de temps : imputation possible jusqu'à 52 semaines à l'avance (jours futurs « à venir », « Soumettre » possible à partir du lendemain du dernier jour imputé) ; « Choisir… » revient à l'état initial ; mise en page à 1024 px.
- Planning : mode « Étalé entre deux éléments » (bornes « Après » et « Avant ») ; dépendances entre projets (prédécesseur dans un autre projet, repère triangulaire dans le Gantt, flèche à l'Accueil) ; colonnes du Gantt propres à chaque compte du navigateur.
- Affichage réduit (équivalent d'un zoom à 80 %) : texte, lignes et barres plus petits.
- API : `POST /api/calcul` accepte `{ d0? }` seulement (`projets` refusé, 400) ; `GET /api/calcul/dernier`, `GET /api/charge` ajoutés ; l'imputation d'un jour futur n'est plus refusée (`jour_futur` supprimé), au-delà de 52 semaines : 422 `jour_trop_lointain`.
- Recommandation : sauvegarde (`backup.sh`) avant la mise à jour.

### Notes de mise à jour 1.5.1 (D-320, D-321)

- Migrations : aucune depuis 1.5.0 (`packages/api/migrations` identique entre 57895fb et HEAD).
- Comportement qui change : une ligne est grisée quand sa colonne Ressources est vide ; toutes les lignes de projet et toutes les activités parentes sont grisées ; seules les activités feuilles avec une assignation restent blanches ; les jalons ne sont jamais grisés.
- Recommandation : sauvegarde (`backup.sh`) avant la mise à jour.

### Notes de mise à jour 1.6.0 (D-322 à D-327, D-328)

- Sauvegarde obligatoire avant la mise à jour : lancer `backup.sh` et garder le fichier ; la migration 027 réécrit des données et n'est pas réversible.
- Migrations appliquées au démarrage :
  - 027 (D-324) : charge assignée := réel + reste à faire partout où ils diffèrent. L'ancienne charge assignée des assignations recalées est perdue, sans historique (accepté par le porteur, D-325 (0)).
  - 028 (D-325) : crée les tables `reference`, `reference_element` et `reference_assignation` (vides à la mise à jour) ; aucune donnée existante modifiée ni supprimée.
  - 029 (D-326) : ajoute la colonne `supprime_le` sur `utilisateur`, rend `login` et `mot_de_passe_hash` NULL-ables, ajoute une contrainte de cohérence et l'entité d'historique `utilisateur` ; aucune donnée existante modifiée ni supprimée.
- Comportements qui changent :
  - plus de longueur minimale de mot de passe : un mot de passe non vide suffit (D-322) ;
  - « Modifier l'activité » s'ouvre sur trois onglets (Général, Planification, Charge) avec un en-tête de synthèse (D-323) ;
  - le reste à faire se saisit par assignation (onglet Charge, administrateur, leader métier, chef de projet), en lecture seule dans la feuille de temps ; charge assignée = réel + reste ; bouton « Activité finie » (D-324) ;
  - planning de référence : versions nommées et datées par projet, onglet « Écarts » du Pilotage (D-325) ;
  - l'administrateur peut supprimer un utilisateur : suppression logique et irréversible, ses données passées restent sous « <nom> (supprimé) » (D-326) ;
  - une équipe ou un calendrier utilisé seulement par des utilisateurs supprimés peut être supprimé (D-327) ;
  - le chef d'un modèle est modifiable par l'administrateur (D-327).

### Notes de mise à jour 1.7.0 (D-329 à D-346, D-347)

- Sauvegarde recommandée avant la mise à jour : lancer `backup.sh` comme pour toute mise à jour.
- Migration appliquée au démarrage : 030 (D-341) crée les tables `arrete`, `arrete_projet`, `arrete_activite`, `arrete_ressource`, `arrete_disponible` et `arrete_ligne` (vides à la mise à jour) ; aucune donnée existante n'est lue, réécrite ni supprimée.
- Routes retirées (réponse 404) : `GET /api/plan-de-charge`, `GET /api/plan-de-charge/export`, `GET /api/couts`, `GET /api/couts/export`. À signaler pour tout script externe qui les appelait.
- Nouveautés :
  - Pilotage à tableau unique : bascule Charge | Coût, regroupements « Par ressource » et « Par projet », choix des colonnes ;
  - arrêtés : photos figées de la charge et des coûts à une date, consultables dans l'onglet « Arrêtés » du Pilotage ;
  - Feuille de temps : colonne « Planifié (semaine) » et chemin des activités parentes ;
  - absences : le rôle ressource gère les siennes dans la grille ;
  - chemin des parents affiché dans l'Accueil et le Pilotage ;
  - « Coût à terminaison » remplace « Coût réel » dans les libellés d'écran.

### Notes de mise à jour 1.7.1 (D-348, D-349)

- Aucune migration ; sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Correction : après « Abandonner » une saisie non enregistrée (Feuille de temps, planning manuel), la déconnexion et le retour à l'Accueil se font de nouveau.

### Notes de mise à jour 1.8.0 (D-350 à D-363, D-364)

- Sauvegarde recommandée avant la mise à jour : lancer `backup.sh` comme pour toute mise à jour.
- Migration appliquée au démarrage : 031 (D-354) crée la table `modele_vue` (vide à la mise à jour, création de table seulement) ; aucune donnée existante n'est lue, réécrite ni supprimée.
- Nouveaux scripts de développement (non utilisés en production) : `npm run demo:bl` recrée la base `planersource_demo_bl` (jeu BL1, BL2, BL3) ; `npm run dev:demo:bl` lance l'API et le web sur cette base (D-351, D-362 ; voir §10).
- API : paramètre facultatif `fin` (1 à 36 mois) sur `GET /api/charge`, `/api/charge/couts`, `/api/pilotage/export` et `GET /api/arretes/:id` ; sans `fin`, les réponses sont inchangées octet pour octet (D-357). Nouvelles routes `GET`, `POST`, `PATCH`, `DELETE /api/modeles-vue` (D-354).
- Nouveautés :
  - onglets du Pilotage renommés « Plan de charge », « Bilan à date », « Analyse des écarts » (D-350) ;
  - bouton « ? » et aide sur les trois onglets du Pilotage (D-352) ;
  - modèles de vue du tableau de Pilotage : liste « Vue » et gestes d'enregistrement dans l'onglet « Plan de charge » (D-354, D-355) ;
  - liste « Période » (12, 24, 36 mois ou personnalisée) dans le Pilotage et l'export (D-357, D-358) ;
  - motif « Autre » des absences : motif fixe, sans précision (D-359) ;
  - arrêté sans disponible figé : vide à l'export, « — » à l'écran (D-360).
- Interne : modules de lecture et d'export des anciennes routes retirés (D-361) ; tests révisés pour des intermittents (D-363) ; aucun changement pour l'exploitation.

### Notes de mise à jour 1.8.1 (D-365 à D-366, D-367)

- Aucune migration, aucun changement fonctionnel ; sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Correction de test (D-365) : E2E-261-r1, cause de la CI rouge de v1.8.0.
- Interne (D-366) : la CI relance les e2e une seule fois ; un test qui réussit à la relance est signalé en annotation « E2E flaky », et l'artefact est toujours envoyé ; aucun changement pour l'exploitation.

### Notes de mise à jour 1.9.0 (D-368 à D-372, D-373)

- Mise à jour d'une installation existante : rien à changer dans `.env`. Aucune migration ; sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Accueil (D-370) : le Gantt global affiche la date client des jalons.
- Reverse proxy : procédure en section 4.
- Développement (D-368) : nouveau message du CLI `demo:bl` (« Bilans »).
- Aucune migration, aucun défaut changé : une installation existante mise à jour sans rien faire, `.env` inchangé, démarre et se connecte exactement comme avant (même utilisateur, même base, même mot de passe) ; le conteneur `db` est recréé une fois (nouveaux montages), données gardées.
- Journal (section 7) : `docker compose logs app` montre les connexions réussies, échouées et bloquées (sans mot de passe) et les erreurs internes ; un client ne reçoit plus que `500 {"erreur":"Erreur interne"}`. Niveau réglable par `LOG_LEVEL` (`info` par défaut).
- Avertissement au démarrage tant que `COOKIE_SECURE=0` en production : passer par HTTPS (section 4).
- Rôle PostgreSQL de l'application, facultatif et recommandé : `scripts/role-application.sh`, procédure en section 11.
- Mot de passe de base libre (D-372) : `POSTGRES_PASSWORD` et `POSTGRES_APP_PASSWORD` admettent tout caractère imprimable. `docker-compose.yml` ne met plus le mot de passe dans `DATABASE_URL` (`postgres://<utilisateur>@db:5432/<base>`) : il le passe par `PGPASSWORD`, que le pilote PostgreSQL lit quand l'URL n'en a pas. Dans `.env`, le mot de passe s'écrit entre apostrophes simples, apostrophe interne précédée de `\` (section 2). Sans Docker, un `DATABASE_URL` qui contient un mot de passe garde la priorité : rien ne change.
- Journal : les en-têtes des requêtes ne sont plus journalisés (D-372) ; chaque ligne « incoming request » garde la méthode, l'URL et l'adresse IP.

### Notes de mise à jour 1.10.0 (D-374 à D-380, D-381)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`). Deux migrations, appliquées au démarrage, non destructives : 032 (table `parametres` à une ligne, colonne `monnaie` des arrêtés) et 033 (colonne `couleurs`, nullable). Les données existantes sont gardées ; une instance mise à jour sans rien régler garde l'apparence et la monnaie d'avant.
- Fuseau horaire (D-375) : nouvelle variable facultative `TZ` dans `.env` (nom IANA, par exemple `TZ=Europe/Paris`, ligne commentée dans `.env.production.example`). Elle fixe la date du jour du serveur ; sans elle, la date du jour est en UTC, comme avant. `docker-compose.yml` inchangé (`TZ` passe par `env_file`).
- Écran « Paramètres » (administrateur) : organisation (nom, logo), monnaie, bandeau d'information, couleurs par zone (refus si le contraste est insuffisant). Les paramètres sont lus une fois et gardés en mémoire côté serveur.
- Logo : `LOGO-NOTICE.md` (à la racine du dépôt) décrit l'usage du logo fourni ; le logo se change dans l'écran « Paramètres » (PNG, JPEG ou WebP, 500 Ko au plus).

### Notes de mise à jour 1.11.0 (D-382, D-383, D-384)

- Aucune migration. Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Mode d'affichage « Clair » / « Sombre » : commande en bas de la barre latérale et sur l'écran de connexion. Le choix est gardé par navigateur ; « Clair » par défaut, quel que soit le réglage du poste.
- Les couleurs choisies par l'administrateur (écran « Paramètres ») s'appliquent au mode clair seulement.

### Notes de mise à jour 1.12.0 (D-385 à D-396, D-397)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`). Une migration, appliquée au démarrage, non destructive : 034 (teinte du centre, colonne nullable) ; les données existantes sont gardées.
- Écran « Paramètres », rubrique « Couleurs » : teinte du centre de l'écran ; Ctrl+Z et Ctrl+Y défont et rétablissent les changements de couleurs.
- Affichage : trois choix en icônes, « Clair (couleurs PlanerSource) », « Sombre » et « Couleurs de l'organisation » (choix par défaut) ; le choix est gardé par navigateur. Cela remplace les deux choix de la 1.11.0.
- Bandeau d'information centré et plus lisible.
- Pilotage en Coût : plus de ligne à 0,00 € pour une ressource dont toute la charge est sur des projets hors de la portée du chef.
- Matrice des droits inscrite dans la SPEC (documentation).

### Notes de mise à jour 1.13.0 (D-398 à D-403, D-404)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`). Quatre migrations, appliquées au démarrage, non destructives : 035 à 038 ; les données existantes sont gardées. Aucun geste manuel requis.
- La migration 037 s'arrête sans rien réécrire si un libellé existant dépasse 40 caractères ou contient un retour à la ligne (erreur explicite, transaction annulée) : corriger la valeur dans `parametres.libelles`, puis relancer.
- Validation des recettes en attente (D-398).
- Pilotage, Bilan à date et exports : mode « Réalisé / Reste » (D-399).
- Écran « Paramètres », rubrique « Libellés » : l'administrateur renomme « Réalisé », « Reste », « Code d'imputation » et « Terminaison » ; « OTP » s'affiche « Code d'imputation » (D-400, D-402) ; contrôles des libellés renforcés (D-401).
- « Non validé » retiré des tableaux « Plan de charge » et « Bilan à date » et de leurs exports, y compris l'export du bilan (D-402, D-403) ; la donnée est gardée.

Notes de mise à jour de la version qui contient le lot securite-4 (D-407) :

- Migration 039 : une contrainte de base contrôle la teinte du centre (`couleurs.teinte_centre` vaut JSON null ou `#RRGGBB`). Elle vérifie d'abord les données ; si une valeur enregistrée est invalide (écriture SQL directe seulement : l'application ne peut pas la produire), le démarrage de `app` s'arrête avec le message « Migration 039 : … », sans rien réécrire. Corriger alors la valeur (par exemple retirer la clé `teinte_centre` de `parametres.couleurs`), puis relancer `docker compose up -d`.
- Rotation des journaux Docker (SEC-92) : `docker-compose.yml` limite maintenant le journal de chaque service (`db` et `app`) à 3 fichiers de 10 Mo (`json-file`, `max-size: 10m`, `max-file: "3"`). Sur une installation existante, la règle s'applique au prochain `docker compose up -d` (le conteneur est recréé, ses données ne le sont pas ; l'ancien journal du conteneur recréé est perdu).

Notes de mise à jour de la version qui contient le lot securite-5 (D-410) :

- Aucune migration. Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Variable `TRUST_PROXY` (SEC-10, SEC-95) : le défaut de `docker-compose.yml` est 1 (un saut : l'adresse ajoutée par le frontal). Installation **sans** frontal : ajouter `TRUST_PROXY=0` dans `.env` avant `docker compose up -d`, sinon un client peut choisir son adresse (section 4). Valeur lue : nombre de sauts, ou adresse ou réseau du frontal.
- Frontal nginx : transmettre `Host $http_host`, `X-Forwarded-Proto` et `X-Forwarded-For $proxy_add_x_forwarded_for` (section 4, « Exemple nginx »). L'application refuse une écriture (`POST`, `PATCH`, `PUT`, `DELETE`) dont `Sec-Fetch-Site` vaut `cross-site` ou `same-site`, ou dont `Origin` diffère de l'hôte reçu : 403 « Origine refusée ». Les outils sans ces en-têtes (scripts, `curl`) restent acceptés.
- En-têtes de sécurité (SEC-8) : `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin` sur toutes les réponses ; PlanerSource ne s'affiche plus dans le cadre d'un autre site (`frame-ancestors 'none'`). Un frontal qui ajoute ses propres en-têtes ne doit pas les remplacer.
- Version réservée aux personnes connectées (révise D-231) : `GET /api/version` sans session répond `{"ok":true}` (le contrôle de démarrage reste valable) et l'en-tête `X-PlanerSource-Version` n'est posé que sur les réponses à une requête authentifiée. Tout script qui lit le numéro sans session doit ouvrir une session.
- Bilans : attente du verrou bornée (503 « Service occupé » au-delà), caractères de contrôle refusés dans un nom, bilan sans aucune ligne refusé (422 « Aucun projet »), plafond de 100 bilans par auteur (422 « Trop de bilans »), `Cache-Control: no-store` sur les réponses qui portent des montants.

Notes de mise à jour de la version qui contient le lot securite-6 (D-413) :

- Aucune migration. Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Port publié (SEC-115) : après `docker compose up -d`, le port de l'application n'est plus joignable depuis le réseau, seulement depuis la machine (`127.0.0.1`). Reverse proxy sur la même machine : rien à faire. Reverse proxy sur une autre machine : ajouter `ADRESSE_PUBLICATION=0.0.0.0` (ou l'adresse IPv4 précise de la machine) dans `.env` et filtrer le port au pare-feu (section 4). `PORT` reste le numéro de port seul : une installation qui y avait mis une adresse (`PORT=127.0.0.1:8080`) remplace par `PORT=8080` (et, si besoin, `ADRESSE_PUBLICATION=127.0.0.1`), sinon `docker compose up -d` refuse la configuration. Sans reverse proxy : `TRUST_PROXY=0`.
- Contrôle d'origine (SEC-117) : l'hôte comparé à `Origin` est celui de l'en-tête `Host` reçu, jamais `X-Forwarded-Host`. Le frontal doit transmettre `Host $http_host` (exemple nginx, section 4) : sans cela, les écritures sont refusées (403 « Origine refusée »).
- Cache (SEC-118) : toute réponse sous `/api` porte `Cache-Control: no-store`, sauf le logo (adresse versionnée, gardé en cache) et les paramètres publics (`no-cache`, ETag).

### Notes de mise à jour 1.14.0 (D-405 à D-413, D-414)

**Si `.env` contient `PORT=127.0.0.1:8080` (ou toute adresse dans `PORT`), le remplacer par `PORT=8080` après `git pull` et avant `docker compose up -d`. Le port reste publié sur la machine seule (`127.0.0.1`, défaut de `ADRESSE_PUBLICATION`). Sans ce changement, `docker compose up -d` s'arrête sur une erreur de configuration et l'ancienne version continue de tourner.**

Commande qui fait le changement :

```sh
sed -i 's/^PORT=127\.0\.0\.1:8080$/PORT=8080/' .env
```

Contrôle (doit montrer `host_ip: 127.0.0.1`) :

```sh
docker compose config | grep -A3 'ports:'
```

- Sauvegarde recommandée avant la mise à jour (`backup.sh`). Une migration, appliquée au démarrage : 039.
- Migration 039 et rotation des journaux Docker (securite-4, D-407) : voir « Notes de mise à jour de la version qui contient le lot securite-4 » ci-dessus.
- `TRUST_PROXY`, en-têtes nginx, contrôle d'origine, version réservée aux personnes connectées, bilans (securite-5, D-410) : voir « Notes de mise à jour de la version qui contient le lot securite-5 » ci-dessus.
- Lot rapidite-1 (D-412) : calculs et requêtes plus rapides, sans geste manuel ; 503 « Calcul en cours, réessayez » si le verrou de planification reste occupé plus de 5 s.
- Port publié, `Host` seul, `no-store` (securite-6, D-413) : voir « Notes de mise à jour de la version qui contient le lot securite-6 » ci-dessus.

Notes de mise à jour de la version qui contient le lot exercice-fiscal (D-416) :

- Sauvegarde recommandée avant la mise à jour (`backup.sh`). Deux migrations, appliquées au démarrage, sans perte de données : 041 (début de l'exercice fiscal dans les paramètres, janvier par défaut) et 042 (période des vues enregistrées, vide pour les vues existantes).
- Après la mise à jour : si l'exercice fiscal de l'organisation ne commence pas en janvier, l'administrateur règle « Début de l'exercice » dans Paramètres, rubrique « Exercice fiscal », puis « Enregistrer ». Les bilans enregistrés et les vues existantes ne changent pas ; les autres personnes connectées voient le nouveau début au prochain chargement de l'application.

### Notes de mise à jour 1.15.0 (D-415, D-416, D-417)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Trois migrations, appliquées au démarrage, non destructives, aucun geste manuel avant la mise à jour : 040 (regroupement « Par équipe » des vues enregistrées), 041 (début de l'exercice fiscal), 042 (période des vues enregistrées).
- Après la mise à jour : régler « Début de l'exercice » dans Paramètres, rubrique « Exercice fiscal » (janvier par défaut ; aucun changement d'affichage tant qu'il n'est pas réglé).
- Nouveautés : regroupement « Par équipe » dans Pilotage ; période « Exercice » dans Pilotage et dans le Bilan à date ; vues enregistrées en « Exercice ».
- Rappel : le passage de `PORT` décrit dans les notes 1.14.0 (`PORT=8080`) s'applique encore à qui met à jour depuis une version antérieure à 1.14.0.

Notes de mise à jour de la version qui contient le lot actions-simultanees (D-420) :

- Sauvegarde recommandée avant la mise à jour (`backup.sh`). Une migration, appliquée au démarrage, sans réécriture de données : 044 (deux projets d'une même fratrie ne peuvent plus avoir le même rang).
- Contrôle à lancer avant la mise à jour (doit ne renvoyer aucune ligne) :

```sh
docker compose exec db psql -U "${POSTGRES_USER:-planersource}" -d "${POSTGRES_DB:-planersource}" -c \
  "SELECT parent_id, est_modele, rang, array_agg(id ORDER BY id) FROM projet GROUP BY parent_id, est_modele, rang HAVING count(*) > 1;"
```

- Si une ligne sort, la migration 044 arrêtera le démarrage de `app` avec le message « Migration 044 : … » sans rien modifier, et l'ancienne base reste intacte. Remettre alors l'ordre de la fratrie concernée dans l'écran (glisser un projet de la fratrie suffit à renuméroter les rangs), ou demander l'aide du mainteneur, puis relancer `docker compose up -d`.

### Notes de mise à jour 1.16.0 (D-418 à D-421, D-422)

- À faire AVANT la mise à jour : lancer la requête de contrôle des rangs en double de la migration 044 (doit ne renvoyer aucune ligne) :

```sh
docker compose exec db psql -U "${POSTGRES_USER:-planersource}" -d "${POSTGRES_DB:-planersource}" -c \
  "SELECT parent_id, est_modele, rang, array_agg(id ORDER BY id) FROM projet GROUP BY parent_id, est_modele, rang HAVING count(*) > 1;"
```

- Résultat vide : continuer. Sinon : ne pas mettre à jour et suivre la procédure manuelle décrite dans les notes du lot actions-simultanees ci-dessus.
- Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Deux migrations, appliquées au démarrage, non destructives : 043 (imputation automatique) et 044 (rang unique dans une fratrie de projets).
- Nouvelle variable `IMPUTATION_AUTO_MINUTES` (facultative ; défaut 60, 0 désactive la minuterie, maximum 1440) : rien à faire pour garder le défaut.
- Rien d'autre à changer dans `.env`.

### Notes de mise à jour 1.17.0 (D-423, D-424, D-425)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Migration 045, appliquée au démarrage, non destructive : ajout de la colonne `assignation.imputation_auto_mode` (`'taux'` par défaut) ; les assignations déjà en imputation automatique passent en « Taux fixe », sans changement.
- Rien à changer dans `.env`.

### Notes de mise à jour 1.26.0 (D-516 à D-538, D-539)

- **Sauvegarde à faire avant la mise à jour** (`backup.sh`) : une base migrée n'est plus lue par une version plus ancienne (section 6, « En cas d'échec »).
- Migrations 056 à 063, appliquées au démarrage, non destructives : contrôles de l'enveloppe et de la vente par branche, mode d'affichage du compte, tables de la connexion entre PlanerSource. Seule la 057 réécrit une valeur, sans effet visible : le mode d'une assignation sans imputation automatique, que l'application ne lit pas. Rien à changer dans `.env`.
- **Motifs d'absence** (D-531) : les chefs de projet et les leaders ne lisent plus le motif des absences d'autrui, seulement « • ». Seuls la personne et l'administrateur le lisent.
- **Saisies désormais refusées** : une boucle de dépendances qui passe par une activité parente (D-521, seul le calcul la refusait avant) ; un délai de dépendance hors de -3650 à 3650 jours (D-537) ; du reste à faire sur une activité close (D-532). Ce qui est déjà en base n'est pas modifié ; un délai hors bornes est à corriger à la prochaine saisie.
- **Charge globale et détail** (D-516 à D-518) : une activité parente en « Charge d'équipe » porte une charge globale ; le détail est planifié d'abord, le « Reste à détailler » ensuite ; un dépassement est signalé, jamais bloqué.
- **Connexion entre PlanerSource** (D-533 à D-537), dans « Paramètres », administrateur : lire les projets, jalons, dates et charges d'une autre installation, chaque nuit ou par « Actualiser ». Inactive tant que rien n'y est déclaré. L'installation lue doit être en HTTPS avec un certificat valide, et dans cette version. Le jeton est chiffré avec `SESSION_SECRET` : si ce secret change, le ressaisir. Pas encore essayée entre deux installations réelles (docs/recette.md).
- Pilotage : onglet « Occupation », projets de niveau 1 et 2 dans « Sur mesure » (D-527) ; bilan comparé à la situation en direct (D-522).
- Une activité vendue peut être détaillée (D-523) ; code de projet facultatif, mode d'affichage suivi d'un poste à l'autre (D-524) ; code d'imputation dans la feuille de temps, et en dernière colonne de l'export des imputations (D-526).

### Notes de mise à jour 1.25.0, compte de base limité (D-506)

- Mise à jour par la commande habituelle ; rien à changer dans `.env`. Le conteneur `db` n'est pas recréé, aucune donnée n'est modifiée. Sauvegarde recommandée avant (`backup.sh`).
- Docker : l'application passe seule à un compte de base limité, préparé par le nouveau service `role`, et ne reçoit plus le mot de passe de `POSTGRES_USER` (section 11). Une installation qui a déjà `POSTGRES_APP_USER` garde son compte.
- À vérifier après la mise à jour : `docker compose logs role` finit par `Compte de base de l'application : … (droits limités).`
- Restauration : la dernière commande est maintenant `docker compose up -d` (section 5).
- Sans Docker : aucun changement.

### Notes de mise à jour 1.25.0 (D-499 à D-514, D-515)

- **Sauvegarde à faire avant la mise à jour** (`backup.sh`) : une base migrée n'est plus lue par une version plus ancienne (section 6, « En cas d'échec »).
- Migrations 053 à 055, appliquées au démarrage, non destructives : clés étrangères du déplacement entre projets, vues « Sur mesure », site d'origine dans la situation d'une personne. Rien à changer dans `.env`.
- **Compte de base limité par défaut** (D-506, section 11) : un service ponctuel `role` le prépare avant l'application. Après la mise à jour, `docker compose logs role` doit finir par « (droits limités) ». Sinon l'application tourne avec l'ancien compte et ce journal dit pourquoi.
- **Restauration** : finir par `docker compose up -d`, et non plus par `docker compose start app`.
- **Contrôleur de gestion** (D-512, D-513) : un compte qui a déjà ce rôle lit désormais tous les projets, les coûts, les taux individuels et l'export des imputations ; il ne modifie rien, et ne lit plus le motif des absences d'autrui. Le périmètre par projet n'existe plus ; la case « Peut enregistrer des bilans » reste. Vérifier qui a ce rôle avant la mise à jour.
- Pilotage, onglet « Sur mesure » (D-508 à D-511) : lignes, découpage et filtres au choix, par mois, jalon ou maturité ; nombre de personnes ; graphiques empilés ; vues enregistrées ; export CSV.
- Déplacer une activité ou un jalon vers un autre projet, avec ses imputations (D-503).
- Gantt : sous-activités repliées à l'ouverture (D-504), vue par mois et initiales par défaut (D-502). Langue, mode et mot de passe dans le menu « Préférences » (D-500).

### Notes de mise à jour 1.24.0 (D-458 à D-497, D-498)

- **Sauvegarde à faire avant la mise à jour** (`backup.sh`) : le premier calcul remplace, sans historique, les dates planifiées des activités closes des projets clos (D-458, D-491), et une base migrée n'est plus lue par une version plus ancienne (section 6, « En cas d'échec »).
- Migrations 049 à 052, appliquées au démarrage, non destructives : langue de l'instance et des comptes, situation datée d'une personne, profil de congés d'un calendrier, champs libres ; aucune ligne existante réécrite. Rien à changer dans `.env`.
- **Après la mise à jour, relancer « Calculer le planning »** : les corrections du calcul ne s'appliquent aux plannings existants qu'au prochain calcul.
- Calcul : une activité close d'un projet clos prend les dates de son réel, et un jalon flottant placé après elle suit (D-458, D-491) ; en « Étalé entre deux éléments » et « Durée fixe », la charge est répartie dans les seules dates d'affectation de la ressource au projet (D-459, D-492). Des dates de fin peuvent changer.
- Français et anglais (D-470 à D-472) : commande « FR / EN » dans la barre latérale et à la connexion, langue par défaut dans Paramètres. L'application reste en français tant que rien n'est changé.
- Dates en AAAA/MM/JJ dans les écrans, les champs de saisie et les exports CSV (D-473) ; jours de la feuille de temps en « lun. 11 janv. » (D-474). Un outil qui relit les exports CSV doit accepter ce format.
- « Efficacité » s'appelle maintenant « Montée en compétence » (D-493) : même réglage, mêmes valeurs. Liste des utilisateurs allégée ; identifiant, initiales, email, ressource et capacité restent dans les dialogues.
- Assigner une équipe entière à une activité (D-494), dans la liste « Ressource » du dialogue d'assignation ; la charge saisie vaut pour chaque personne.
- Pour l'administrateur : situation datée d'une personne, interne ou externe, poste, équipe (D-495) ; champs libres par personne (D-497).
- Périodes de congés récurrentes par calendrier, prises sur le forfait annuel (D-496). Sans période saisie : aucun changement.
- Projet créé depuis un modèle : champ « Projet parent » (D-490).
- Affectation en masse limitée à 500 ressources, équipe comprise (D-460).
- Plan de charge, Coûts, Pilotage, bilans et Mes tâches plus rapides, mêmes résultats (D-480).

### Notes de mise à jour 1.23.0 (D-449 à D-456, D-457)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Aucune migration, rien à changer dans `.env`.
- **Après la mise à jour, relancer « Calculer le planning »** : les corrections du calcul ne s'appliquent aux plannings existants qu'au prochain calcul.
- Congés prévisionnels dans le calcul (D-455) : après la date de bascule du calendrier, le calcul déduit le forfait annuel de congés. Les dates de fin situées après cette date reculent ; les mois futurs ne passent plus en surcharge à cause du seul forfait. Forfait à 0 : aucun changement.
- Projets clos (D-456) : le planifié périmé d'un projet clos, compté en plus du réalisé au Plan de charge, est supprimé au prochain calcul.
- Assignation « Taux fixe » ou « Régulier entre 2 dates » (D-449) : la charge est calculée sur les seules dates d'affectation de la ressource au projet, affichées dans « Assigner une ressource ». Les mois hors affectation restent vides.
- Affectation en masse (D-450) : bouton « Affecter plusieurs ressources » dans l'onglet Affectations, par cases à cocher ou par équipe.
- « Mon efficacité » (D-451) : la personne lit ses périodes d'efficacité dans « Mes tâches ».
- Export du Pilotage plus rapide (D-453).

### Notes de mise à jour 1.22.0 (D-443 à D-447, D-448)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Migration 048, appliquée au démarrage, non destructive : mode `EQUIPE` accepté pour une activité, colonne `activite.charge_commune` (vide par défaut), table `efficacite` ; aucune ligne existante modifiée. Rien à changer dans `.env`.
- Jours fériés pré-remplis par pays (D-444) : bouton « Pré-remplir les jours fériés » sur la page d'un calendrier (France, Suède, Inde-Bangalore, Thaïlande-Bangkok) ; dates copiées comme une saisie manuelle. Inde et Thaïlande : liste complète pour 2027 seulement, autres années à date fixe et signalées à l'écran.
- Mode « Charge d'équipe » (D-445 à D-447) : une activité porte une charge commune que les ressources assignées vident en parallèle, selon leur taux et leur efficacité (section « Efficacité » de « Modifier <nom> », ou dialogue « Efficacité de <nom> » depuis l'onglet Affectations). Reste commun automatique. Aucun changement pour les activités des autres modes.

### Notes de mise à jour 1.21.0 (D-439 à D-441, D-442)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Migration 047, appliquée au démarrage, non destructive : deux colonnes ajoutées au calendrier (`conges_annuels`, 0 par défaut ; `conges_connus_jusqu_au`, vide par défaut), aucune ligne réécrite. Rien à changer dans `.env`.
- Horizon du calcul porté à la date du jour + 10 ans (avant : 3 ans) : le reste n'est plus signalé « non posé » au-delà de trois ans (D-440).
- Congés prévisionnels (D-441) : forfait annuel de congés et date de bascule par calendrier (page du calendrier, dialogue « Modifier le calendrier ») ; après la date de bascule, le forfait de l'année, diminué des congés posés, est déduit du disponible du Plan de charge, des exports et des arrêtés. Moteur inchangé. Forfait à 0 par défaut : aucun changement.
- Aucun changement visible de la révision de test E2E-1000-r1 (D-439).

### Notes de mise à jour 1.20.0 (D-432 à D-437, D-438)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Migration 046, appliquée au démarrage, non destructive : rôle « Contrôleur de gestion » ajouté à la contrainte des rôles, deux tables vides (périmètre du contrôleur). Rien à changer dans `.env`.
- Nouveau rôle « Contrôleur de gestion » (D-433 à D-435) : lecture seule de tous les projets, montants sur le périmètre choisi par l'administrateur dans « Modifier l'utilisateur », enregistrement des bilans si sa case est cochée. Aucun utilisateur existant ne change de rôle.
- Contrôles de rôle en liste blanche (D-432) : aucun droit changé pour les quatre rôles existants.
- Fiche d'un projet : le nom du titre ouvre un menu pour passer à un autre projet, onglet conservé (D-437).
- Développement seulement : `npm run demo` crée aussi le compte `controle` (contrôleur de gestion, D-436).

### Notes de mise à jour 1.19.0 (D-430, D-431)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Aucune migration ; rien à changer dans `.env`.
- Accueil, planning d'une ressource : plus de colonne « Projet » (le projet reste sur la ligne grise) ; le nom de l'activité ouvre le Gantt de son projet sur le dialogue de l'activité (D-430). Un choix de colonnes déjà enregistré dans le navigateur est relu sans erreur.

### Notes de mise à jour 1.18.0 (D-426, D-427, D-428, D-429)

- Sauvegarde recommandée avant la mise à jour (`backup.sh`).
- Aucune migration ; rien à changer dans `.env`.
- Nouveautés : onglet Priorités d'un projet, chemin des activités parentes, colonne « Ressources » et lien vers le dialogue de l'activité dans le Gantt (D-426).
- Développement seulement (non utilisé en production) : `npm run demo:programme` recrée la base `planersource_demo_programme` (jeu de démonstration grand projet, D-427) ; mêmes précautions que les autres jeux de démonstration (§10).

## 7. Commandes utiles (Docker)

- Journal de l'application : `docker compose logs -f app`. Une ligne JSON par événement (Pino) : requêtes, connexions réussies et échouées (`"evenement":"connexion"`, identifiant d'un compte connu tronqué à 64 caractères, ou « identifiant inconnu » quand aucun compte ne correspond, adresse IP, résultat `succes`, `echec` ou `bloque`, jamais le mot de passe), changements de mot de passe (`"evenement":"changement_mot_de_passe"` : utilisateur, adresse IP, résultat `succes` ou `echec` ; réinitialisation par un administrateur : auteur et compte visé, résultat `reinitialisation` ; jamais la valeur), erreurs internes avec leur pile ; en-têtes des requêtes non journalisés, cookie et `Authorization` compris (SEC-6, D-371, D-372). Un client reçoit seulement `500 { "erreur": "Erreur interne" }`. Niveau : `LOG_LEVEL` dans `.env` (`info` par défaut ; `warn` ne garde que les échecs, blocages et erreurs ; aussi `error`, `debug`, `silent`).
- Connexions échouées : `docker compose logs app | grep '"resultat":"echec"'`
- Volume du journal : au niveau `info`, deux lignes par requête ; Docker garde au plus 3 fichiers de 10 Mo par service (rotation `json-file` posée par `docker-compose.yml`, SEC-92, D-407 : sur une installation existante, la règle s'applique au prochain `docker compose up -d`). Pour réduire encore le volume : `LOG_LEVEL=warn` dans `.env`.
- Arrêt : `docker compose down` (les données sont gardées)
- Redémarrage : `docker compose up -d`
- Tout supprimer, données comprises : `docker compose down -v`

## 8. Installation sans Docker (systemd)

Prérequis : Node.js 22, PostgreSQL 18, Git. Les commandes `sudo` supposent un compte administrateur du serveur.

1. Base de données :

   ```sh
   sudo -u postgres psql -c "CREATE ROLE planersource LOGIN"
   sudo -u postgres psql -c '\password planersource'
   sudo -u postgres psql -c "CREATE DATABASE planersource OWNER planersource"
   ```

2. Utilisateur système et code :

   ```sh
   sudo useradd --system --create-home --home-dir /opt/planersource planersource
   sudo -u planersource git clone https://github.com/broly2929/planersource /opt/planersource/app
   cd /opt/planersource/app
   sudo -u planersource npm ci
   sudo -u planersource npm run build
   ```

3. Configuration : créer `/opt/planersource/app/.env` (lu au démarrage) :

   ```
   DATABASE_URL=postgres://planersource:<mot de passe>@localhost:5432/planersource
   SESSION_SECRET=<au moins 32 caractères aléatoires>
   PORT=8080
   NODE_ENV=production
   COOKIE_SECURE=0
   ```

   Puis `sudo chown planersource /opt/planersource/app/.env && sudo chmod 600 /opt/planersource/app/.env`. Mettre `COOKIE_SECURE=1` derrière HTTPS (section 4).

   Mot de passe avec des caractères spéciaux (D-372) : dans `DATABASE_URL`, les encoder (`%40` pour `@`, `%23` pour `#`, `%25` pour `%`…), sans écho ni historique (SEC-97) : `read -rs MDP && MDP="$MDP" node -p 'encodeURIComponent(process.env.MDP)'`. À l'étape 1, `\password` demande le mot de passe sans le passer par le shell.

4. Service : créer `/etc/systemd/system/planersource.service` :

   ```
   [Unit]
   Description=Planersource
   After=network.target postgresql.service

   [Service]
   Type=simple
   User=planersource
   WorkingDirectory=/opt/planersource/app
   ExecStart=/usr/bin/node --conditions=planersource-dist packages/api/dist/server.js
   Restart=on-failure

   [Install]
   WantedBy=multi-user.target
   ```

   Vérifier le chemin de `node` avec `command -v node` et l'adapter dans `ExecStart`.

5. Démarrage :

   ```sh
   sudo systemctl daemon-reload
   sudo systemctl enable --now planersource
   sudo systemctl status planersource
   ```

   Premier accès : section 3. Journal : `journalctl -u planersource -f`.

Mise à jour sans Docker : sauvegarde préalable (section 6 pour le principe, `scripts/backup.sh` pour la commande, section 5), puis dans `/opt/planersource/app` : `sudo -u planersource git pull && sudo -u planersource npm ci && sudo -u planersource npm run build && sudo systemctl restart planersource`.

## 9. Dépannage

- **Base injoignable** (`app` redémarre en boucle ou ne démarre pas, journal avec `ECONNREFUSED`, `password authentication failed` ou `permission denied`) : `docker compose ps -a`, `docker compose logs db` et `docker compose logs role`, puis `docker compose up -d`, qui prépare de nouveau le compte de base de l'application (section 11). C'est le remède après une restauration terminée par `docker compose start app`. `role` en `Exited (126)` ou `Exited (127)` : ses scripts sont illisibles, vérifier les droits de lecture de `scripts/acces-base.sh` et `scripts/role-application.sh`. Sans Docker : vérifier `DATABASE_URL` et que PostgreSQL tourne (`systemctl status postgresql`).
- **Port déjà pris** (`port is already allocated` ou `EADDRINUSE`) : choisir un autre `PORT` dans `.env` (par exemple 8081), puis `docker compose up -d`. Voir qui l'occupe : `ss -ltnp | grep 8080`.
- **admin / admin refusé** : le compte initial n'est créé que si la base ne contient aucun utilisateur (et si `INITIAL_ADMIN` ne vaut pas 0). Si la base a déjà des utilisateurs (restauration, mot de passe déjà changé), se connecter avec un compte existant ou créer un administrateur par la commande de la section 3.
- **Connexion acceptée puis retour à l'écran de connexion** : `COOKIE_SECURE=1` alors que l'accès se fait en HTTP. Passer par l'adresse HTTPS, ou mettre `COOKIE_SECURE=0`.
- **Page blanche ou ancienne version après mise à jour** : recharger la page sans cache (Ctrl+Maj+R).
- **Connexion refusée après plusieurs échecs (429)** : attendre la fin de la fenêtre indiquée. Les compteurs de tentatives de connexion sont gardés en mémoire et remis à zéro au redémarrage de l'application.
- **Autre PlanerSource « injoignable »** : le serveur doit pouvoir sortir en HTTPS vers elle. Certificat d'une autorité interne : donner le fichier de cette autorité à Node par `NODE_EXTRA_CA_CERTS` (chemin lisible par l'application, puis redémarrage). Derrière un reverse proxy, l'en-tête `Authorization` doit être transmis.
- **« Jeton à ressaisir »** : `SESSION_SECRET` a changé ; il chiffre les jetons des autres instances. Les saisir de nouveau dans Paramètres.

## 10. Jeux de démonstration (développement seulement)

`npm run demo` (base `planersource_demo`) et `npm run demo:bl` (base `planersource_demo_bl`, jeu nominal de trois projets, D-351) servent au développement et aux démonstrations locales. Leurs comptes ont des mots de passe prévisibles (`<identifiant>-demonstration`, `admin` / `admin`) : ne jamais les lancer ni les proposer en production (SEC-18). Ces bases ne doivent jamais être exposées sur un réseau : les lancer sur un poste personnel, API et web écoutant en local seulement, jamais derrière un reverse proxy, un pare-feu ouvert ou un partage de port ; toute personne qui atteint l'écran de connexion peut entrer avec ces mots de passe publics. Pour changer un mot de passe d'un compte de démonstration : bouton « Changer mon mot de passe » (pied de la barre latérale, menu « Préférences ») pour son propre compte, ou, pour l'administrateur, « Modifier <nom> » dans l'écran des utilisateurs (guide utilisateur, section 11). Recréer la base (`npm run demo`) rétablit les mots de passe d'origine (D-406). Chacune recrée sa base (DROP, CREATE) et refuse tout nom de base qui ne finit pas par `_demo` ou `_demo_bl`.

## 11. Compte de base de l'application (SEC-5, D-371, D-506)

Avec Docker, l'application se connecte à la base avec un compte limité, non superutilisateur (ni `CREATEDB` ni `CREATEROLE`), propriétaire de la base et de ses objets. Une faille future ne donnerait ni les données des autres bases, ni l'exécution de commandes sur le serveur de la base (`COPY … TO PROGRAM`). Le mot de passe de `POSTGRES_USER` doit rester fort : ne pas garder celui du modèle. `POSTGRES_USER` (superutilisateur) ne sert plus qu'aux sauvegardes, aux restaurations et à la préparation de ce compte ; l'application ne reçoit plus son mot de passe.

**Rien à régler**, ni sur une installation neuve ni à la mise à jour : avant chaque démarrage de `app`, le service `role` prépare le compte, écrit son accès dans le volume `acces`, puis se termine. Relancé, il ne change rien ; il ne supprime ni ne modifie aucune donnée. Une `DATABASE_URL` qui contient déjà un compte (serveur externe, posée par `docker-compose.override.yml`) garde la priorité.

- `docker compose ps -a` montre `role` en `Exited (0)` : c'est l'état normal. Son compte rendu : `docker compose logs role`, qui finit par `Compte de base de l'application : planersource_app (droits limités).`
- Compte utilisé par l'application :

  ```sh
  docker compose exec db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "SELECT DISTINCT usename FROM pg_stat_activity WHERE datname = current_database() AND client_addr IS NOT NULL"'
  ```

- Mot de passe : généré au premier démarrage, gardé dans le volume `acces`. Volume perdu : un nouveau est posé au démarrage suivant (`docker compose up -d`). Il n'est pas à sauvegarder.

### Choisir le compte (facultatif)

`POSTGRES_APP_USER` et `POSTGRES_APP_PASSWORD` dans `.env` (même règle d'écriture que `POSTGRES_PASSWORD`, section 2), puis `docker compose up -d`. Le nom doit différer de `POSTGRES_USER`. Une installation qui les a déjà garde son compte et son mot de passe. Le mot de passe d'un compte qui existe déjà n'est jamais modifié quand il est fourni : choisir un autre nom que `planersource_app`, ou mettre dans `.env` le mot de passe que le compte a dans la base. Un mot de passe refusé par la base est signalé, et l'application garde l'accès en service.

### Avertissement « compte de base limité non préparé »

Si le compte ne peut pas être préparé (par exemple, un rôle du même nom existe avec des droits étendus), l'application démarre avec la connexion d'avant et `docker compose logs role` donne la cause. La connexion d'avant est le compte limité s'il était déjà en service, sinon celle du `.env`. Corriger la cause, ou choisir un autre nom (`POSTGRES_APP_USER` et `POSTGRES_APP_PASSWORD`), puis :

```sh
docker compose up -d --force-recreate app
```

### Sans Docker

Section 8 : la base est créée avec un rôle propriétaire non superutilisateur, rien à faire. `scripts/role-application.sh` s'y applique aussi, avec `PGHOST`, `PGUSER`, `PGPASSWORD` (superutilisateur), `PGDATABASE`, `POSTGRES_APP_USER` et `POSTGRES_APP_PASSWORD`. Il refuse, sans rien changer, un rôle existant superutilisateur ou avec `CREATEDB` ou `CREATEROLE`.

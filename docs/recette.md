# Recette du porteur — 2026-11-23

Parcours ordonné pour la recette différée (lots 3, 4b, 4c, 5d, 6, REX-5, D-172). Les verdicts et les remarques se remplissent dans le tableau ; rien d'autre n'est à modifier.

## Lancement

- Depuis la racine du dépôt : `npm run demo` (recrée la base `planersource_demo`, D-117), puis `npm run dev:demo` (API 3000 + web 5173).
- Adresse du web : http://localhost:5173 dans la VM.
- Les lignes qui valident, enregistrent, créent ou modifient changent la base de démonstration. `npm run demo` la remet à zéro.

## Comptes (mot de passe : `admin` pour admin, `<identifiant>-demonstration` pour les autres, `remplir.ts`, D-274)

| Identifiant | Mot de passe | Rôle | Particularités |
|---|---|---|---|
| admin | admin | administrateur | non ressource ; créé par `demo.ts` |
| chefa | chefa-demonstration | chef de projet | non ressource ; chef de DEMO-R, DEMO-Q, DEMO-C ; équipe Pilotage |
| chefb | chefb-demonstration | chef de projet et ressource | chef de DEMO-S ; affecté à DEMO-R en lecture seule ; équipe Pilotage ; aucune assignation |
| alice | alice-demonstration | ressource | affectée à DEMO-R et DEMO-S ; équipe Développement |
| bob | bob-demonstration | ressource | affecté à DEMO-R et DEMO-Q ; équipe Développement |

Projets : DEMO-R (fiche `/projets/1`) avec sous-projet DEMO-S (`/projets/2`), DEMO-Q, DEMO-C (clos), DEMO-M (modèle). Les numéros de projet valent pour une base fraîchement recréée.

## Largeurs

- Deux largeurs : 1440 px et 1024 px.
- Mode adaptatif des outils de développement du navigateur (F12, puis Ctrl+Maj+M) : choisir « Responsive », saisir la largeur, recharger la page si besoin. Sans précision dans la colonne Écran, la ligne se juge à 1440 px.

## Dates

- `lundi` = 2026-11-23 (`npm run demo` prend le lundi de la semaine du jour ; semaine du 2026-11-23).
- lundi − 7 = 2026-11-16 ; lundi − 14 = 2026-11-09. Exemples : `/imputations?onglet=validation&semaine=2026-11-16`, `/imputations?semaine=2026-11-09`.
- Si `npm run demo` est relancé une autre semaine, les dates se décalent : les adresses, les jours de la semaine et les dates citées dans le tableau sont alors à recalculer.

## Parcours

Ordre : admin, chefa, chefb, alice, bob ; puis un retour d'admin en fin de parcours (lignes qui dépendent des manipulations des ressources). Une ligne = une action ; une ligne marquée « Constat … à juger » demande un jugement, pas une conformité.

| N° | Compte | Écran (adresse) | Action | Attendu | Source | Verdict | Remarque |
|---|---|---|---|---|---|---|---|
| 1 | admin | / (après connexion) | Lire le menu latéral | Accueil, Projets, Pilotage, Imputations, Utilisateurs ; ni « Équipes » ni « Calendriers » ; pas de « Mes tâches » (administrateur non ressource ; « Imputations » présente pour tout administrateur, D-181 (5), D-184) | RX5-5 ; D-165 (3) ; AUT-RD-1 | | |
| 2 | admin | /utilisateurs, 1440 px | Ouvrir l'écran sans paramètre | Trois onglets « Utilisateurs », « Équipes », « Calendriers » ; « Utilisateurs » actif | RX5-1 ; D-165 (2) | | |
| 3 | admin | /utilisateurs, 1440 px | Cliquer « Équipes », puis « Calendriers » | L'adresse devient `?onglet=equipes` puis `?onglet=calendriers` ; l'onglet actif suit | RX5-2 ; D-165 (2) | | |
| 4 | admin | /utilisateurs?onglet=xyz | Saisir l'adresse | Onglet « Utilisateurs » actif | RX5-1 ; D-165 (2) | | |
| 5 | admin | /utilisateurs, 1024 px | Parcourir les trois onglets | Constat à juger (aucun critère propre à 1024 px dans la source) | RX5-1 | | |
| 6 | admin | /equipes puis /calendriers | Saisir chaque adresse | Redirection sans entrée d'historique vers `/utilisateurs?onglet=equipes` puis `/utilisateurs?onglet=calendriers` | RX5-2 ; D-165 (3) | | |
| 7 | admin | /utilisateurs, onglet Utilisateurs, 1440 px | Lire le tableau | Colonnes Identifiant, Initiales, Ressource, Calendrier, Équipe ; Alice : équipe « Développement ». Constat 6a (2), à juger : Nom, Identifiant et Email passent sur deux lignes, lignes plus hautes | 6a (2) ; L6-6a2 | | |
| 8 | admin | /utilisateurs, onglet Utilisateurs, 1024 px | Lire le tableau ; chercher le bouton « Modifier Alice » | Constat 6a (1), à juger : Capacité (coupée), Calendrier, Équipe, Statut et Actions hors écran, aucun indice de défilement, bouton de modification inaccessible sans défiler | 6a (1) | | |
| 9 | admin | /utilisateurs, onglet Utilisateurs | Lire la ligne « Admin » : colonnes Équipe et Initiales | Équipe : « — » ; Initiales : « — » (SPEC). Constat 6a (5), à juger : « sans équipe » et « non renseigné » se confondent | 6a (5) ; L6-6a2 | | |
| 10 | admin | /utilisateurs, onglet Utilisateurs, 1440 px | Ouvrir « Nouvel utilisateur » ; atteindre le champ « Équipe » et les boutons Annuler / Créer | Liste « Équipe » : premier choix « Aucune », équipes triées par nom. Constat 6a (3), à juger : la boîte touche le haut et le bas de la fenêtre, défilement interne non signalé | 6a (3) ; L6-6a2 | | |
| 11 | admin | /utilisateurs, onglet Utilisateurs, 1024 px | Ouvrir « Nouvel utilisateur » ; atteindre le champ « Équipe » et les boutons Annuler / Créer | Même attendu qu'à 1440 px ; constat 6a (3), à juger | 6a (3) | | |
| 12 | admin | /utilisateurs?onglet=equipes, 1440 px | Lire le tableau « Liste des équipes » | Colonnes Nom, Membres, Actions ; Développement : 2 membres, Pilotage : 2 membres. Constat 6a (4), à juger : Membres et Actions très à droite, sans lien visuel avec Nom | 6a (4) ; L6-6a1 | | |
| 13 | admin | /utilisateurs?onglet=equipes, 1024 px | Lire le tableau « Liste des équipes » | Même contenu qu'à 1440 px, sans débordement | 6a (4) ; L6-6a1 | | |
| 14 | admin | /utilisateurs?onglet=equipes | « Nouvelle équipe » : saisir « Pilotage », Créer | « Cette équipe existe déjà. » ; rien de modifié (toujours 2 équipes). Constat 6a (7), à juger : message en haut, éloigné du champ Nom, champ sans état invalide visible | 6a (7) ; L6-6a1 | | |
| 15 | admin | /utilisateurs?onglet=equipes | « Supprimer Développement », confirmer | « Cette équipe a des membres : retirez-les d'abord. » ; dialogue ouvert, rien de modifié. Constat 6a (6), à juger : le bouton Supprimer est actif alors que l'équipe a des membres ; message sur deux lignes | 6a (6) ; L6-6a1 | | |
| 16 | admin | /utilisateurs?onglet=equipes | « Nouvelle équipe » : saisir « Recette », Créer | L'équipe « Recette » apparaît dans le tableau avec 0 membre | RX5-2 ; L6-6a1 | | |
| 17 | admin | /utilisateurs, onglet Utilisateurs | Sans recharger la page, revenir à l'onglet Utilisateurs, ouvrir « Nouvel utilisateur », ouvrir la liste « Équipe » | « Recette » figure dans la liste (équipes triées par nom) | RX5-2 ; D-165 (2) | | |
| 18 | admin | /utilisateurs, onglet Utilisateurs | « Modifier Alice » : Équipe = Pilotage, Enregistrer | Colonne Équipe d'Alice : « Pilotage » | L6-6a2 | | |
| 19 | admin | /utilisateurs?onglet=equipes | Revenir à l'onglet Équipes sans recharger | Développement : 1 membre, Pilotage : 3 membres (nombre de membres à jour) | RX5-2 ; D-165 (2) | | |
| 20 | admin | /utilisateurs, onglet Utilisateurs | « Modifier Alice » : Équipe = Développement, Enregistrer | Colonne Équipe d'Alice : « Développement » | L6-6a2 | | |
| 21 | admin | /utilisateurs?onglet=equipes | « Supprimer Recette », confirmer | L'équipe « Recette » disparaît du tableau | L6-6a1 | | |
| 22 | admin | /utilisateurs?onglet=equipes | Observer les états chargement, vide et erreur de l'écran Équipes | Constat 6a (8) : aucune capture de ces états ; à juger (états « Aucune équipe pour le moment. » pour le vide) | 6a (8) | | |
| 23 | admin | /utilisateurs?onglet=calendriers | Lire le tableau | « Calendrier par défaut » avec 0 jour férié ; lien vers le détail | RX5-2 ; D-165 (2) | | |
| 24 | admin | /utilisateurs?onglet=calendriers | Créer un calendrier « Recette » | Le calendrier apparaît dans le tableau | RX5-2 | | |
| 25 | admin | /utilisateurs, onglet Utilisateurs | Sans recharger, ouvrir « Nouvel utilisateur », ouvrir la liste « Calendrier » | « Recette » figure dans la liste | RX5-2 ; D-165 (2) | | |
| 26 | admin | /utilisateurs?onglet=calendriers | Ouvrir « Calendrier par défaut » par son lien | Page à part `/calendriers/1` | RX5-3 ; D-165 (3 bis) | | |
| 27 | admin | /calendriers/1 | Lire l'entrée « Utilisateurs » du menu | « Utilisateurs » marquée active comme sur `/utilisateurs` | RX5-3 ; D-165 (3 bis) | | |
| 28 | admin | /calendriers/1 | « Ajouter un jour férié » : 25/12/2026, libellé « Noël » | Le jour férié figure dans le calendrier (prépare les lignes « Mon calendrier ») | RX5-4 ; D-165 (4) | | |
| 29 | admin | /calendriers/1 | Cliquer « Retour aux calendriers » | Retour à `/utilisateurs?onglet=calendriers` | RX5-3 ; D-165 (3 bis) | | |
| 30 | admin | /pilotage, 1440 px | Ouvrir l’écran par le menu | Entrée « Pilotage » après « Projets » ; tableau « Plan de charge » : 12 colonnes « MM/AAAA » à partir du mois courant (11/2026) ; ressources Alice, Bob, Chef B, tout replié | L6-6d1 ; SPEC 6d (6, 7) | | |
| 31 | admin | /plan-de-charge, 1440 px | Survoler la cellule 11/2026 d'Alice | `title` « Charge 10 j, disponible 21 j, écart 11 j » (valeurs de la base de démonstration) | L6-6d1 ; SPEC 6d (7) | | |
| 32 | admin | /plan-de-charge, 1440 px | « Déplier Alice » | Lignes de projet « DEMO-R · Projet de démonstration » et « DEMO-S · Sous-projet de démonstration », charge seule | L6-6d1 ; SPEC 6d (7) | | |
| 33 | admin | /plan-de-charge, 1440 px | Liste « Équipe » : « Développement » | Alice et Bob seulement ; adresse `?debut=2026-11&equipe=<id>` | L6-6d2 ; SPEC 6d (6) | | |
| 34 | admin | /plan-de-charge, 1440 px | Liste « Équipe » : « Sans équipe » | « Aucune ressource. » | L6-6d2 ; SPEC 6d (4, 7) | | |
| 35 | admin | /plan-de-charge, 1440 px | « Mois suivant » puis « Mois précédent » | Le mois de départ passe à 12/2026 puis revient à 11/2026 ; adresse `?debut=` mise à jour | L6-6d2 ; SPEC 6d (6) | | |
| 36 | admin | /plan-de-charge, 1440 px | Lire le champ « Mois de départ » (type month, Chromium) | Constat de la recette différée du lot 6, à juger : le champ Mois s'affiche en anglais dans Chromium | L6-6d4 | | |
| 37 | admin | /plan-de-charge, 1440 px | Lire une cellule dont l'écart est négatif | Couleur flag ; texte « , surcharge » pour lecteurs d'écran ; `title` avec écart négatif | L6-6d3 ; SPEC 6d (7) | | |
| 38 | admin | /plan-de-charge, 1024 px | Lire l'écran, défiler le tableau | La page ne défile pas en horizontal ; zone « Plan de charge » focalisable, défilement horizontal interne | L6-6d1 ; SPEC 6d (8) | | |
| 39 | admin | /plan-de-charge, 1024 px | Lire le lien « Pilotage » du menu | Constat de la recette différée du lot 6, à juger : le lien passe sur deux lignes à 1024 px | L6-6f3 | | |
| 40 | admin | /plan-de-charge, 1440 px | Cliquer « Exporter CSV » | Téléchargement de `plan-de-charge-2026-11.csv` ; aucun état modifié | L6-6f1 ; SPEC 6f (3, 5) | | |
| 41 | admin | Fichier `plan-de-charge-2026-11.csv`, tableur français | Ouvrir le fichier | UTF-8 avec BOM, séparateur « ; », virgule décimale : colonnes Ressource, Équipe, Projet, Mois, Disponible, Réel, Planifié, Charge, Écart, accents corrects | L6-6f2 ; SPEC 6f (2, 3) | | |
| 42 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | Lire le tableau | Alice « Soumise » : « DEMO-R · À valider », « DEMO-S · Validé » ; Bob « Soumise » : « DEMO-R · À valider » | 4c-RD-3 ; D-136 (2) | | |
| 43 | admin | /imputations?onglet=validation&semaine=2026-11-09, 1440 px | Lire le tableau | Bob « Validée » : « DEMO-R · Validé » ; Alice « Rejetée » : « DEMO-R » et « DEMO-S » sans suffixe | 4c-RD-4 ; D-136 (2) ; SPEC 4c (10b) | | |
| 44 | admin | /imputations?onglet=validation&semaine=2026-11-23, 1440 px | Lire le tableau | Alice « Brouillon », listée sans « Valider » ni « Rejeter », « Voir » présent | 4c-RD-6 ; SPEC 4c (7) | | |
| 45 | admin | /imputations?onglet=validation&semaine=2026-11-09 | « Voir la feuille de Alice » | Dialogue en lecture seule ; commentaire de rejet « Imputations du jeudi à revoir » | 4c-RD-5 ; SPEC 4c (4) | | |
| 46 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | « Voir la feuille de Alice » : lire Assigné et Réel cumulé | Constat 4c (1), à juger : « Assigné » presque contre « Réel cumulé » | 4c (1) | | |
| 47 | admin | /imputations?onglet=validation&semaine=2026-11-16 | « Voir la feuille de Alice » : repérer la lecture seule | Tableau de 4b en lecture seule. Constat 4c (4), à juger : rien n'indique la lecture seule hors fond gris des cases | 4c (4) ; SPEC 4c (4) | | |
| 48 | admin | /imputations?onglet=validation&semaine=2026-11-16 | « Voir la feuille de Alice » : lire le badge de statut | Badge de statut non étiré sur toute la largeur (correction de la relecture 4c) | 4c (6) | | |
| 49 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1024 px | Lire l'en-tête | Constat 4c (3), à juger : le libellé de semaine passe sous les boutons de navigation | 4c (3) ; 5d (2) | | |
| 50 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1024 px | Lire la colonne Projets d'Alice | Constat 5d (2), à juger : badges sur plusieurs lignes, ligne plus haute | 5d (2) | | |
| 51 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | « Valider la feuille de Bob » ; lire la confirmation puis Annuler | Confirmation « Valider la feuille de Bob pour DEMO-R ? ». Constat 4c (5), à juger : titre long, 2 lignes. Annuler : rien modifié | 4c (5) ; SPEC 4c (5) | | |
| 52 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | Cliquer « Exporter CSV » | Dialogue « Exporter les imputations » : Du 16/11/2026 et Au 22/11/2026 préremplis, liste « Équipe », bouton « Exporter » | L6-6f1 ; SPEC 6f (6) | | |
| 53 | admin | Dialogue « Exporter les imputations » | Saisir Au avant Du | « Période invalide. », `aria-invalid`, bouton « Exporter » désactivé | L6-6f1 ; SPEC 6f (6) | | |
| 54 | admin | Dialogue « Exporter les imputations » | Période valide, « Exporter » | Téléchargement de `imputations-2026-11-16-2026-11-22.csv` ; dialogue fermé ; focus au bouton d'ouverture | L6-6f1 ; SPEC 6f (4, 6) | | |
| 55 | admin | Fichier `imputations-2026-11-16-2026-11-22.csv`, tableur français | Ouvrir le fichier | UTF-8 avec BOM, « ; », virgule décimale : colonnes Ressource, Équipe, Semaine, Statut, Projet, Activité, Jour, Charge | L6-6f2 ; SPEC 6f (2, 4) | | |
| 56 | admin | /imputations?onglet=validation&semaine=2026-11-02 | Lire le tableau | « Aucune feuille de temps pour cette semaine. » | 4c-RD-3 ; SPEC 4c (3) | | |
| 57 | chefa | / (après connexion) | Lire le menu latéral | Accueil, Projets, Pilotage, Imputations ; ni Utilisateurs, ni « Mes tâches », ni « Validation » ni « Modèles » (chefa non ressource) | RX5-5 ; D-165 (5) | | |
| 58 | chefa | /calendriers/1 | Saisir l'adresse | Redirection vers « / » sans entrée d'historique | RX5-3 ; D-165 (3 bis) | | |
| 59 | chefa | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | Lire le tableau | Alice « Soumise » : « DEMO-R · À valider », « DEMO-S · Validé » ; Bob « Soumise » : « DEMO-R · À valider ». Boutons « Valider » et « Rejeter » présents | 4c-RD-1 ; D-136 (2) | | |
| 60 | chefa | /imputations?onglet=validation&semaine=2026-11-09, 1440 px | Lire le tableau | Bob « Validée » ; Alice « Rejetée », sans « Valider » ni « Rejeter », « Voir » présent | 4c-RD-4 ; SPEC 4c (7) | | |
| 61 | chefa | /, 1440 px | Lire la barre d'outils | Liste « Planning de » avant les boutons de zoom ; premier choix « Tous les projets » | L6-6e1 ; SPEC 6e (6) | | |
| 62 | chefa | / | « Planning de » : Alice | Adresse `/?ressource=<id>` ; tableau Projet, Activité, Début, Fin, Assigné, Réel, Reste, Drapeaux ; lignes DEMO-R et DEMO-S ; « Calculer », « Tout déplier » et case « Initiales » masqués | L6-6e1 ; SPEC 6e (6, 7, 8) | | |
| 63 | chefa | /?ressource=<id> | « Planning de » : « Tous les projets » | Retour au Gantt global, zoom conservé | L6-6e1 ; SPEC 6e (6) | | |
| 64 | chefa | /, 1440 px, Tous les projets | « Tout déplier », lire la colonne Drapeaux | Badge « Retard » sur Livraison et Intégration ; cellule vide sur les lignes de projet (décision D-132 (b) : pas un défaut) | DO-b ; D-132 | | |
| 65 | chefa | /, 1024 px | Lire le tableau et les en-têtes | Tableau entier visible à 1024 px sur l'Accueil, sans ombre (relecture REX-3b-r4) | DO-a | | |
| 66 | chefa | /, 1440 px | Tab jusqu'à un bouton-nom d'activité, puis jusqu'au crayon voisin | Anneau de focus visible, 2 px, accent (D-132 (c) : clos). Réserve, à juger : le contour du bouton-nom touche presque le crayon voisin | DO-c | | |
| 67 | chefa | /projets/1?onglet=gantt, 1440 px | Lire les en-têtes du tableau | En-têtes entiers de WBS à Drapeaux, « Charge » et « Avancement » complets | DO-d ; DO-e ; D-132 (d) | | |
| 68 | chefa | /projets/1?onglet=gantt, 1440 px | Lire le diagramme à droite du tableau | Constat à juger : diagramme plus étroit, 387 px visibles | L3-1 ; DO-i | | |
| 69 | chefa | /projets/1?onglet=gantt, 1024 px | Lire le diagramme à droite du tableau | Constat à juger : diagramme plus étroit, 150 px visibles | L3-2 ; DO-i | | |
| 70 | chefa | /projets/1?onglet=gantt, 1024 px | Lire l'en-tête « Charge » et le bord gauche de la colonne Drapeaux | Constat à juger : « Charge » tronqué en « Cl » sous la colonne Drapeaux collante ; filet d'ombre discret à gauche de Drapeaux | DO-g ; DO-h ; L3-7 | | |
| 71 | chefa | /projets/1?onglet=gantt, 1024 px | Tab sur la zone « Tableau du Gantt », puis flèche droite | La zone défile ; Début, Fin et Charge deviennent atteignables (SPEC 6 Affichage 12) | DO-a ; L3-7 | | |
| 72 | chefa | /projets/1?onglet=gantt, 1440 px | Lire le badge « Retard » de Livraison | Badge lisible, rouge sur fond rose, contraste correct | DO-f | | |
| 73 | chefa | /projets/1?onglet=gantt, 1440 px | Lire les colonnes Vendu et Marge | Cadrage : vendu 4, marge +1 ; Conception : vendu 2, marge −1 en couleur flag ; Phase 1 (parent) : vendu 6 ; jalons : cellules vides | L6-6c1 ; SPEC 6c | | |
| 74 | chefa | /projets/1?onglet=gantt, 1440 px | Lire la région « Totaux du projet » | « Vendu 6 j · Assigné Y j · Marge Z j · Réel W j », virgule décimale, marge < 0 en couleur flag | L6-6c2 ; SPEC 6c | | |
| 75 | chefa | /projets/1?onglet=gantt, 1440 px | Lire la colonne Nom d'« Étude préalable (close) » et de « Planning manuel bis » | Troncature par ellipsis avec `title` si besoin. Constat à juger : noms tronqués à 144 px à 1440 px | L6-6c5 ; L3-7 ; SPEC 6 Affichage 15 | | |
| 76 | chefa | /projets/1?onglet=gantt, 1440 px | Lire le jalon « Fin de phase 1 » dans le SVG | Losange en contour à la date client (23/11/2026) ; texte d'écart « +14 j » à droite du losange le plus à droite ; couleur flag (engagement dépassé) | L6-6c3 ; SPEC 6c | | |
| 77 | chefa | /projets/1?onglet=gantt, 1440 px | Lire la colonne Drapeaux du jalon « Fin de phase 1 » ; survoler le badge | Badge « Client » (couleur flag), `title` « Engagement client dépassé » | L6-6c4 ; SPEC 6c | | |
| 78 | chefa | /projets/1?onglet=gantt, zoom jour | Lire la case « Recalcul automatique », puis glisser la barre « Maquette » d'un jour | Case décochée par défaut ; après le geste, contour pointillé à la position relâchée et bandeau « Planning à recalculer » | L3-3 ; SPEC 3d (7), 3d-3 | | |
| 79 | chefa | /projets/1?onglet=gantt | Cocher « Recalcul automatique » alors que le bandeau est affiché | Calcul lancé tout de suite : « Recalcul en cours… » puis bandeau et contour effacés | L3-3 ; SPEC 3d-4 (10) | | |
| 80 | chefa | /projets/1?onglet=gantt | Tab jusqu'à la zone « Calendrier du Gantt », puis flèches haut et bas | Un seul arrêt de tabulation ; ↑ et ↓ choisissent la barre, anneau de focus, annonce de la barre active | L3-4 ; SPEC 3d (5) | | |
| 81 | chefa | /projets/1?onglet=gantt | Barre active choisie : Entrée, puis Annuler ; Échap | Entrée ouvre « Modifier l'activité » ; à la fermeture le focus revient à la zone, sur la même barre ; Échap désélectionne | L3-4 ; SPEC 3d (5, 9) | | |
| 82 | chefa | /projets/1?onglet=gantt | Clic droit sur la ligne « Cadrage » ; puis Échap | Entrées « Nouvelle activité », « Nouveau jalon », « Nouvelle sous-activité », dans cet ordre ; Échap ferme le menu, focus rendu à la zone d'origine | L3-5 ; SPEC 3f-2 (13) | | |
| 83 | chefa | /projets/1?onglet=gantt | Cliquer « Copier » (après la case « Initiales »), puis Annuler | Dialogue de copie, sans la case « Enregistrer comme modèle » (administrateur seul) | L3-5 ; SPEC 3f-2 (13) | | |
| 84 | chefa | /projets/1 (onglet Planning), 1024 px | Lire la colonne Nom | Constat à juger : nom sur deux lignes, lignes plus hautes | L3-8 ; REX-3a | | |
| 85 | chefa | /projets/1 (onglet Planning), 1024 px | Lire les boutons d'action d'une ligne, dont « Assigner » | Constat à juger : bouton d'affectation renvoyé à la ligne | L3-9 | | |
| 86 | chefa | Planning manuel de « Planning manuel », mois courant, 1024 px | Lire la grille | Constat à juger : jours 17 à 31 hors vue sans défilement | L3-10 | | |
| 87 | chefa | Planning manuel de « Planning manuel », 1440 px | Cocher une case d'un jour ouvré ; cliquer « Mois suivant » | Confirmation « Abandonner les modifications ? », texte « Les modifications non enregistrées seront perdues. », bouton « Abandonner » | D172-2 ; D-172 (2, 6) | | |
| 88 | chefa | Confirmation ouverte | Cliquer « Annuler » | On reste sur le mois, même adresse, case toujours cochée | D172-2 ; D-172 (2) | | |
| 89 | chefa | Confirmation ouverte | « Mois suivant » puis « Abandonner » | Mois suivant affiché ; retour au mois courant : la case n'est pas cochée, rien enregistré | D172-2 ; D-172 (2) | | |
| 90 | chefa | Planning manuel, case cochée | Cliquer « Mois précédent » | Une seule confirmation « Abandonner les modifications ? » | D172-2 ; D-172 (2, 6) | | |
| 91 | chefa | Planning manuel, case cochée | Cliquer « Retour au projet » | Une seule confirmation ; « Annuler » garde l'écran | D172-2 ; D-172 (2) | | |
| 92 | chefa | Planning manuel, case cochée | Cliquer l'entrée de menu « Accueil » | Une seule confirmation ; « Abandonner » mène à « / » | D172-2 ; D-172 (2) | | |
| 93 | chefa | Planning manuel, aucune modification | Cliquer « Mois suivant » | Aucune confirmation | D172-3 ; D-172 (2) | | |
| 94 | chefa | Planning manuel, case cochée | « Enregistrer », puis « Mois suivant » | Aucune confirmation après l'enregistrement | D172-3 ; D-172 (2) | | |
| 95 | chefa | Planning manuel, case cochée | Recharger la page (F5) | Message du navigateur (non personnalisable) | D172-4 ; D-172 (4) | | |
| 96 | chefa | Planning manuel, case cochée | Fermer l'onglet | Message du navigateur | D172-4 ; D-172 (4) | | |
| 97 | chefb | / (après connexion) | Lire le menu latéral | Mes tâches (en tête), Accueil, Projets, Pilotage, Imputations ; arrivée sur « / » | RX5-5 ; D-148 (11) | | |
| 98 | chefb | /projets/2?onglet=gantt, 1440 px | Ouvrir « Calculer » | Le dialogue propose DEMO-S (case) ; un chef de sous-projet calcule seul | L3-6 ; SPEC 3 Édition 13 | | |
| 99 | chefb | /projets/2?onglet=gantt | Calculer DEMO-S | Calcul réussi, sans refus 403 | L3-6 ; SPEC 3 Édition 13 | | |
| 100 | chefb | /projets/2?onglet=gantt | Cocher « Recalcul automatique », modifier une activité par le dialogue | Recalcul automatique du sous-projet, pas de 403 | L3-6 ; SPEC 3d-4 | | |
| 101 | chefb | /projets/1?onglet=gantt, 1440 px | Lire le Gantt de DEMO-R (lecture seule) | Ni colonnes Vendu et Marge, ni région « Totaux du projet », ni jalon avec date client ni badge « Client » (visibles seulement si `peut_ecrire`) | L6-6c1 ; SPEC 6c | | |
| 102 | chefb | /, 1440 px | « Planning de » : Bob | Une ligne « Autre projet » (activité « — », barre grise) avec DEMO-Q illisible ; lignes DEMO-R visibles | L6-6e2 ; SPEC 6e (5, 8, 9) | | |
| 103 | chefb | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | Lire le tableau | Seule Alice, « Soumise » : « DEMO-R · Non autorisé », « DEMO-S · Validé » ; Bob absent | 4c-RD-2 ; D-136 (2) | | |
| 104 | chefb | /imputations?onglet=validation&semaine=2026-11-09, 1440 px | Lire le tableau | Seule Alice, « Rejetée » ; Bob absent | 4c-RD-5 ; SPEC 4c (7) | | |
| 105 | chefb | /mes-taches, 1440 px | Lire l'écran | « Aucune tâche en cours. ». Constat 6b (8), à juger : message centré sans icône ni indication de la suite à donner | 6b (8) ; L6-6b1 | | |
| 106 | chefb | /mes-taches, 1440 px | Lire la section « Mon calendrier » | Section (h2) sous le tableau : « Calendrier par défaut » ; « Jours travaillés : lundi, mardi, mercredi, jeudi, vendredi » ; « Aucun jour férié à venir. » (tant qu'aucun férié n'est ajouté) | RX5-4 ; D-165 (4) | | |
| 107 | chefb | /imputations, 1440 px | Lire l'écran | « Aucune activité à imputer cette semaine. » | 4b-RD ; SPEC 4b (3) | | |
| 108 | alice | / (après connexion) | Lire le menu latéral | Arrivée sur /mes-taches ; menu réduit à « Mes tâches » et « Imputations » | RX5-5 ; L6-6b2 ; D-165 (5) | | |
| 109 | alice | /projets, /validation, /plan-de-charge | Saisir chaque adresse | Redirection vers /mes-taches | L6-6b2 ; SPEC 6b | | |
| 110 | alice | /mes-taches, 1440 px | Lire le tableau « Mes tâches » | Colonnes Projet (code, `title` = nom), Activité, Début, Fin, Assigné, Réel, Reste ; tri par début planifié puis code puis WBS ; lecture seule | L6-6b1 ; SPEC 6b | | |
| 111 | alice | /mes-taches, 1440 px | Lire les colonnes Assigné, Réel, Reste | Constat 6b (1), à juger : colonnes numériques alignées à gauche, comparaison verticale peu aisée | 6b (1) | | |
| 112 | alice | /mes-taches, 1440 px | Lire les en-têtes Assigné, Réel, Reste | Constat 6b (3), à juger : aucune unité (jours ou heures) | 6b (3) | | |
| 113 | alice | /mes-taches, 1440 px | Chercher un repère pour les tâches à traiter en premier | Constat 6b (4), à juger : aucune mise en évidence du reste, aucun tri | 6b (4) | | |
| 114 | alice | /mes-taches, 1440 px | Cliquer une ligne | Constat 6b (5), à juger : lignes non cliquables, aucun lien vers la Feuille de temps ou les Imputations | 6b (5) | | |
| 115 | alice | /mes-taches, 1440 px | Survoler le code « DEMO-R » | `title` = nom du projet. Constat 6b (6), à juger : seul le code est affiché | 6b (6) ; SPEC 6b | | |
| 116 | alice | /mes-taches, 1440 px | Lire la répartition des colonnes | Constat 6b (7), à juger : colonne Activité très large, colonnes Début à Reste très espacées | 6b (7) | | |
| 117 | alice | /mes-taches, 1024 px | Lire la répartition des colonnes | Constat 6b (7) : meilleure répartition qu'à 1440 px ; pas de débordement | 6b (7) ; L6-6b1 | | |
| 118 | alice | /mes-taches | Lire le pied du menu | Nom de la ressource en petit texte gris. Constat 6b (9), à juger : pas de libellé de rôle, contraste faible | 6b (9) ; L6-6b2 | | |
| 119 | alice | /mes-taches | Lire le titre de page | Constat 6b (10), à juger : titre seul, sans sous-titre ni compte de tâches | 6b (10) | | |
| 120 | alice | /mes-taches | Observer les états chargement et erreur | « Impossible de charger vos tâches. » en cas d'échec (SPEC 6b). Constat 6b (11), à juger : aucune capture de ces états | 6b (11) ; L6-6b1 | | |
| 121 | alice | /mes-taches, 1440 px | Lire la section « Mon calendrier » | « Calendrier par défaut » ; « Jours travaillés : lundi, mardi, mercredi, jeudi, vendredi » ; tableau « Jours fériés à venir » ou « Aucun jour férié à venir. » | RX5-4 ; D-165 (4) | | |
| 122 | alice | /mes-taches | Après l'ajout du férié du 25/12/2026, lire « Jours fériés à venir » | Colonnes Date (25/12/2026) et Libellé (« Noël »), fériés ≥ date du jour, triés par date | RX5-4 ; D-165 (4) | | |
| 123 | alice | /mes-taches | Après l'ajout d'un férié sans libellé, lire « Jours fériés à venir » | Libellé : « — » | RX5-4 ; D-165 (4) | | |
| 124 | alice | /mes-taches | Observer l'échec de chargement du calendrier | « Impossible de charger votre calendrier. » ; le tableau des tâches n'est pas affecté, et inversement | RX5-4 ; D-165 (4) | | |
| 125 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire l'écran | Titre « Feuille de temps » ; « Semaine du 23/11/2026 au 29/11/2026 » ; statut « Brouillon » ; lundi 23/11 : 0,5 sur Cadrage ; jours postérieurs au jour du navigateur : cases désactivées | 4b-RD ; SPEC 4b (2, 3) | | |
| 126 | alice | /imputations, 1440 px | Lire le tableau | Sans débordement ; Reste à faire et week-end visibles ; sept colonnes de jour de largeur égale | 4b (1) ; 4b (4) ; 4b-corr (1) | | |
| 127 | alice | /imputations, 1024 px | Lire le tableau | Sans débordement horizontal ; Reste à faire et week-end visibles ; colonnes de jour égales | 4b (1) ; 4b (4) ; 4b-corr (1) | | |
| 128 | alice | /imputations, 1440 px | Lire la barre d'outils | Une seule ligne ; statut et actions groupés à droite | 4b (2) ; 4b-corr (1) | | |
| 129 | alice | /imputations, 1024 px | Lire la barre d'outils | Deux lignes (navigation, puis libellé de semaine à gauche et groupe statut + actions à droite), groupe lié ; jugé acceptable, non bloquant | 4b (2) ; 4b-corr (2) | | |
| 130 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire le badge « Brouillon » | Badge `warning`, lisible face aux autres statuts | 4b (5) ; 4b-corr (1) | | |
| 131 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire les boutons « Enregistrer » et « Soumettre » sans modification | Désactivés, contraste faible : volontaire (D-134 (5)) ; à juger | 4b (5) ; 4b-corr (3) | | |
| 132 | alice | /imputations, 1024 px | Lire les en-têtes « Assigné » et « Réel cumulé » | Constat 4b-corr (4), à juger : en-têtes serrés, sans chevauchement | 4b-corr (4) | | |
| 133 | alice | /imputations, 1024 px | Lire la colonne Activité | Constat 5d (1) corrigé par D-186 (3) : « 1 Tâche A » entier, sans chevauchement avec « Assigné » ; contrôle : ligne 169 | 5d (1) | | |
| 134 | alice | /imputations?semaine=2026-11-23, 1440 px | Saisir « abc » dans la case de lundi | Case `aria-invalid` ; message sur une seule ligne sous le tableau « <jour> · <activité> : <message> », sans décaler les colonnes ; « Enregistrer » désactivé | 4b (3) ; 4b-corr (1) ; SPEC 4b (4) ; D-134 (4) | | |
| 135 | alice | /imputations, 1440 px | Garder le focus dans la case invalide | Constat 4b-corr (5), à juger : bordure rouge sous l'anneau de focus bleu, rouge peu visible | 4b-corr (5) | | |
| 136 | alice | /imputations?semaine=2026-11-16, 1440 px | Lire l'écran | Statut « Soumise » ; lecture seule | 4b-RD ; SPEC 4b (3, 7) | | |
| 137 | alice | /imputations?semaine=2026-11-16 | Cliquer « Rappeler » | Refus « La feuille est déjà validée en partie. » (validation de DEMO-S par chefb) ; statut inchangé | 4b-RD ; SPEC 4b (7, 10) | | |
| 138 | alice | /imputations?semaine=2026-11-09, 1440 px | Lire l'écran | Statut « Rejetée » ; alerte « Feuille rejetée : Imputations du jeudi à revoir » ; saisie possible | 4b-RD ; 4c-RD-5 ; SPEC 4b (2) | | |
| 139 | alice | /imputations?semaine=2026-11-23, 1440 px | Modifier une case (lundi : 0,5 → 1), cliquer l'entrée de menu « Mes tâches » | Une seule confirmation « Abandonner les modifications ? », texte « Les modifications non enregistrées seront perdues. », bouton « Abandonner » | D172-1 ; D-172 (2) | | |
| 140 | alice | Confirmation ouverte | Cliquer « Annuler » | On reste sur l'écran, même adresse, saisie intacte (1) | D172-1 ; D-172 (2) | | |
| 141 | alice | Confirmation ouverte | Cliquer « Abandonner » | Navigation vers « Mes tâches » ; retour sur la feuille : lundi à 0,5, rien enregistré | D172-1 ; D-172 (2) | | |
| 142 | alice | /imputations, case modifiée | Cliquer le logo « PlanerSource » | Sans objet : le logo n'est pas un lien (Layout.tsx:69) ; D-172 (2) le cite à tort | D172-1 | | |
| 143 | alice | /imputations, case modifiée | Retour du navigateur | Adresse de l'écran rétablie tant que la confirmation est ouverte ; « Abandonner » mène à la destination | D172-1 ; D-172 (3) | | |
| 144 | alice | /imputations, case modifiée | Cliquer « Se déconnecter » | Une seule confirmation ; « Annuler » garde la session et la saisie | D172-1 ; D-172 (5) | | |
| 145 | alice | /imputations?semaine=2026-11-23, case modifiée | Cliquer « Semaine précédente » | Une seule confirmation (pas de doublon) ; « Annuler » garde la semaine, l'adresse et la saisie | D172-1 ; D-172 (2) ; SPEC 4b (8) | | |
| 146 | alice | /imputations, aucune modification | Cliquer « Semaine précédente » | Aucune confirmation | D172-3 ; D-172 (2) | | |
| 147 | alice | /imputations?semaine=2026-11-23, case modifiée | « Enregistrer » (« Feuille enregistrée. »), puis « Semaine précédente » | Aucune confirmation après l'enregistrement | D172-3 ; D-172 (2) | | |
| 148 | alice | /imputations, case modifiée | Recharger la page (F5) | Message du navigateur (non personnalisable) | D172-4 ; D-172 (4) | | |
| 149 | alice | /imputations, case modifiée | Fermer l'onglet | Message du navigateur | D172-4 ; D-172 (4) | | |
| 150 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire la colonne Projet d'une ligne à code de 30 caractères | Colonne Projet `w-28` : code coupé par une ellipse sans débordement (relecture 5d). Constat 5d (4), à juger : le code complet n'est lisible nulle part sur capture ; vérifier l'infobulle `title` | 5d (4) ; 5d (8) | | |
| 151 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire la colonne Projet d'une ligne à code de 11 caractères | Code `PRJ-1234567` entier dans la colonne Projet | 5d (7) | | |
| 152 | bob | / (après connexion) | Lire le menu latéral | Arrivée sur /mes-taches ; « Mes tâches » et « Imputations » seulement | RX5-5 ; D-165 (5) | | |
| 153 | bob | /mes-taches, 1440 px | Lire la ligne « Accueil des clients » (DEMO-Q) | Début et Fin « — » (projet non calculé). Constat 6b (2), à juger : « — » sans indication que la tâche n'est pas planifiée ; ligne placée en dernier (début null) | 6b (2) ; SPEC 6b | | |
| 154 | bob | /imputations?semaine=2026-11-09, 1440 px | Lire l'écran | Statut « Validée » ; lecture seule | 4c-RD-4 ; SPEC 4b (3) | | |
| 155 | bob | /imputations?semaine=2026-11-16, 1440 px | Lire l'écran | Statut « Soumise » ; lecture seule | 4c-RD-1 ; SPEC 4b (3) | | |
| 156 | chefa | /imputations?onglet=validation&semaine=2026-11-09, 1440 px | Lire la ligne de Bob | Statut « Validée » ; badge « DEMO-R · Validé » ; boutons « Voir la feuille de Bob » et « Dévalider la feuille de Bob » ; ni « Valider » ni « Rejeter » | DEV-RD-1 ; SPEC Dévalidation (D-176) (2) | | |
| 157 | chefa | /imputations?onglet=validation&semaine=2026-11-09 | Cliquer « Dévalider la feuille de Bob » | Dialogue « Dévalider la feuille de Bob pour DEMO-R ? », texte « La feuille repassera au statut Soumise. », boutons « Annuler » et « Dévalider » | DEV-RD-2 ; SPEC Dévalidation (D-176) (2) | | |
| 158 | chefa | Confirmation ouverte | Cliquer « Annuler » | Dialogue fermé ; statut de Bob toujours « Validée » | DEV-RD-2 ; SPEC Dévalidation (D-176) (2) | | |
| 159 | chefa | /imputations?onglet=validation&semaine=2026-11-09 | « Dévalider la feuille de Bob », puis « Dévalider » | `role="status"` « Feuille dévalidée. » ; statut « Soumise » ; badge « DEMO-R · À valider » ; focus sur « Voir la feuille de Bob » | DEV-RD-3 ; SPEC Dévalidation (D-176) (2) ; D-145 (2) | | |
| 160 | chefa | /imputations?onglet=validation&semaine=2026-11-09 | Revalider : « Valider la feuille de Bob », puis « Valider » (rétablit l'état des lignes suivantes) | « Feuille validée. » ; statut « Validée » ; badge « DEMO-R · Validé » | DEV-RD-4 ; SPEC 4c (5) | | |
| 161 | admin | / puis /imputations?semaine=2026-11-23, 1440 px | Cliquer « Imputations » ; lire la barre d'outils ; choisir « Alice » dans la liste « Ressource » | À l'ouverture : message « Choisissez une ressource. » et aucune feuille (administrateur non ressource). Après le choix : titre « Feuille de temps de Alice », adresse `/imputations?semaine=2026-11-23&ressource=<id d'Alice>`, feuille d'Alice affichée ; la liste ne propose que des ressources actives, triées par nom | AUT-RD-1 ; SPEC Saisie pour autrui (D-181) (5) | | |
| 162 | admin | /imputations?semaine=2026-11-23&ressource=<id d'Alice> | Relever la valeur v de la case « Cadrage, lun. 23/11 », saisir 1, « Enregistrer » ; puis remettre v, « Enregistrer » de nouveau (les lignes suivantes restent vraies) | « Feuille enregistrée. » aux deux enregistrements ; la case garde la valeur saisie ; la feuille reste « Brouillon » ; valeur v rétablie à la fin | AUT-RD-2 ; SPEC Saisie pour autrui (D-181) (5), D-120 (9) | | |
| 163 | admin | /imputations?semaine=2026-11-23&ressource=<id d'Alice> | Modifier une case, puis choisir « Bob » dans la liste « Ressource » | Une seule confirmation « Abandonner les modifications ? » (texte « Les modifications non enregistrées seront perdues. ») ; « Annuler » : liste sur Alice, même adresse, saisie intacte ; second essai puis « Abandonner » : feuille de Bob, rien enregistré ; sans modification : aucune confirmation | AUT-RD-3 ; SPEC Saisie pour autrui (D-181) (5) ; D-172 (2) | | |
| 164 | alice | /imputations?semaine=2026-11-23&ressource=<id de Bob> | Saisir l'adresse (id de Bob : le relever dans la liste de l'administrateur, valeur de l'option) | Paramètre `ressource` retiré de l'adresse sans rechargement ; titre « Feuille de temps » ; ses propres lignes ; aucune liste « Ressource » | AUT-RD-4 ; SPEC Saisie pour autrui (D-181) (5), D-184 (3) | | |
| 165 | admin | /imputations?onglet=validation&semaine=2026-11-23, 1440 px | Lire le badge Projets de la feuille d'Alice portant le projet à code de 30 caractères | Constat 5d (5), à juger : le badge de 30 caractères reste long, près d'un tiers de la colonne Projets | 5d (5) | | |
| 166 | admin | /imputations?onglet=validation&semaine=2026-11-23 | « Voir la feuille de Alice » : lire le pied de tableau | Ligne « Total » ; total > capacité du jour : icône et texte « Dépassement ». Constat 4c (2), à juger : « Dépassement » sans lien visible avec une ligne | 4c (2) ; SPEC 4b (5) | | |
| 167 | admin | /imputations?onglet=validation&semaine=2026-11-16 | Deux onglets du navigateur sur cette page. Onglet 1 : valider Bob. Onglet 2 (page non rechargée) : « Valider la feuille de Bob », confirmer | Notification d'erreur `role="alert"` « La feuille a changé de statut. » au-dessus du tableau, dialogue fermé, liste relue. Constat 5d (6) : alerte pleine largeur, rouge sur rose, icône. Constat 5d (3), à juger : pas de bouton de fermeture | 5d (3) ; 5d (6) ; SPEC 4c (8) | | |
| 168 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1024 px | Même manœuvre, alerte affichée | L'alerte reste lisible, sans chevauchement entre la navigation et le tableau | 5d (6) | | |
| 169 | admin | /imputations?semaine=2026-11-23&ressource=<id d'Alice>, 1024 px | Lire le tableau | Colonne Activité lisible (« Cadrage » entier, sans « … »), en-têtes en petits caractères sans débordement ni chevauchement, Assigné et Réel cumulé distincts ; aucun défilement horizontal ; mêmes constats à 1280 px | RET-RD-1 ; D-186 (3) | | |
| 170 | admin | /imputations, rechargée (F5), 1440 px | Observer la liste « Ressource » pendant le chargement, puis ouvrir la liste | Liste présente dès l'affichage (désactivée, « Chargement… »), l'en-tête ne bouge pas quand elle se remplit ; « Choisir… » grisée, non sélectionnable, en tête de liste | RET-RD-2 ; D-186 (1), (2) | | |
| 171 | admin | /imputations?semaine=2026-11-23&ressource=<id d'Alice> | Ouvrir la liste « Ressource » après le choix d'Alice | « Choisir… » toujours présente, grisée ; aucun retour possible à « Choisissez une ressource. » | RET-RD-2 ; D-186 (2) | | |
| 172 | admin | /utilisateurs, 1440 px | « Nouvel utilisateur », saisir un nom, appuyer sur Échap | Confirmation « Abandonner les modifications ? » (texte « Les modifications non enregistrées seront perdues. », boutons « Annuler » et « Abandonner » en rouge) au-dessus du dialogue ; « Annuler » : dialogue conservé, saisie et focus gardés ; second Échap puis « Abandonner » : fermeture, aucun utilisateur créé | GDL-RD-1 ; D-188 (1), (2) | | |
| 173 | admin | /utilisateurs | Même dialogue : le fermer sans saisie (Échap, croix, clic hors du dialogue, « Annuler »), puis saisir un nom et l'effacer avant de fermer | Aucune confirmation dans tous les cas | GDL-RD-2 ; D-188 (1) | | |
| 174 | admin | /utilisateurs | « Nouvel utilisateur » : identifiant déjà utilisé (« bob »), « Créer » (refus), puis « Annuler » | Confirmation (la saisie existe encore) ; « Abandonner » ferme sans création | GDL-RD-3 ; D-188 (5) | | |
| 175 | admin | /utilisateurs?onglet=equipes | « Nouvelle équipe », nom saisi, « Créer » | Le dialogue se ferme, l'équipe apparaît, aucune confirmation | GDL-RD-3 ; D-188 (5) | | |
| 176 | admin | /projets/1, onglet Gantt ou Planning | « Modifier le projet », ouvrir puis fermer sans toucher ; puis changer le nom et fermer | Sans toucher : aucune confirmation ; nom changé : confirmation | GDL-RD-4 ; D-188 (4), (10) b | | |
| 177 | admin | /imputations?onglet=validation&semaine=2026-11-16 | « Rejeter la feuille de Alice », saisir un commentaire, Échap ; puis « Exporter CSV », changer la date « Du », Échap | Rejeter : confirmation ; Exporter : fermeture directe, aucune confirmation | GDL-RD-5 ; D-188 (7), (10) a | | |
| 178 | admin | /utilisateurs?onglet=calendriers puis /calendriers/<id> | « Nouveau calendrier » puis « Ajouter un jour férié » : saisir un nom ou un libellé, cliquer le bouton « Annuler » du formulaire (pas Échap) | Confirmation « Abandonner les modifications ? » ; « Annuler » garde la saisie, « Abandonner » ferme sans rien créer ; sans saisie : fermeture directe | GDL-RD-6 ; D-188 (6), D-190 (7) | | |
| 179 | admin | /projets puis /imputations?onglet=validation&semaine=2026-11-16 | « Nouveau projet » (code saisi) puis « Rejeter la feuille de Alice » (commentaire saisi) : bouton « Annuler » du formulaire | Même confirmation dans les deux cas ; fermeture directe sans saisie | GDL-RD-6 ; D-188 (6), D-190 (7) | | |
| 180 | admin | /utilisateurs?onglet=equipes | Provoquer une confirmation de suppression (« Supprimer <équipe> »), lire le focus initial, appuyer sur Entrée | Le focus est sur « Annuler » (non sur la croix) ; Entrée ferme sans supprimer ; même constat pour la confirmation d'abandon (ligne 172) | GDL-RD-7 ; D-190 (4) | | |
| 181 | porteur | Sans objet | Installation sous Windows abandonnée (D-203) | Sans objet : l’installation sous Windows n’est plus proposée (D-203) | D-203 | Sans objet (D-203) | |

Verdicts admis : OK, KO, Non bloquant, Non vérifiable, Sans objet.

- OK : le comportement attendu est observé.
- KO : le comportement attendu n'est pas observé, ou le défaut est à corriger.
- Non bloquant : le défaut est réel, mais accepté tel quel.
- Non vérifiable : la ligne ne peut pas être jugée (donnée absente, voir la section suivante).

## Recette réduite (D-202)

Décision D-202 (2026-11-24) : une ligne déjà couverte par un e2e sort de la recette manuelle. Le tableau « Parcours » (D-174) est conservé tel quel ; les verdicts se reportent dans sa colonne Verdict, au numéro d’origine. Classement par lecture seule, aucun test exécuté. Les lignes couvertes sont dans la section « Lignes couvertes par les e2e (D-202) ».

D-204 (2026-11-24) : chaque ligne reçoit un Statut, « porteur » (70 lignes, dont 5 de préparation) ou « à automatiser (D-204) » (44 lignes). Les lignes à jouer sont reprises dans la section « Recette du porteur (D-204) », qui suit. Les comptes et durées du tableau ci-dessous sont ceux de D-202, avant D-204.

Le Parcours compte 181 lignes. Couvertes : 73 (dont 7 reprises en préparation). Au porteur : 107 (la ligne 181, installation sous Windows, est sans objet, D-203). À jouer : 114 lignes (107 au porteur + 7 de préparation).

| Bloc du Parcours | Lignes d’origine | À jouer | dont préparation | Durée estimée |
|---|---|---|---|---|
| admin | 1 à 56 (56) | 34 | 3 | 56 min |
| chefa | 57 à 96 (40) | 31 | 2 | 52 min |
| chefb | 97 à 107 (11) | 5 | 0 | 8 min |
| alice | 108 à 151 (44) | 28 | 1 | 45 min |
| bob | 152 à 155 (4) | 1 | 0 | 2 min |
| chefa (retour) | 156 à 160 (5) | 5 | 1 | 8 min |
| admin (retour) | 161 à 180 (20) | 10 | 0 | 18 min |
| Total | 180 (la ligne 181 est sans objet) | 114 | 7 | 189 min |

Estimation : 1,5 min par ligne, plus les manipulations (admin 5 min : ligne 22 ; chefa 6 min : projet à code de 30 caractères ; alice 3 min : ligne 166 ; retour d’admin 3 min). Hors pauses et hors reprises. Les comptes se jouent dans l’ordre du Parcours ; « chefa (retour) » et « admin (retour) » sont les blocs 156 à 160 et 161 à 180.

Dépendances (lignes couvertes reprises, marquées « préparation ») :

- 40 : préparation de 41 (fichier à ouvrir).
- 52 : préparation de 55 (ouvre le dialogue d’export).
- 54 : préparation de 55 (fichier à ouvrir).
- 79 : préparation : rétablit l’état après 78.
- 88 : préparation de 89 (ferme la confirmation de 87).
- 134 : préparation de 135 (case invalide).
- 159 : préparation de 160 (Bob dévalidé, à revalider).
- 90, 92, 94 et 96 : cocher d’abord une case d’un jour ouvré du Planning manuel (comme à la ligne 87) ; 145 et 149 : modifier d’abord une case de la Feuille de temps (comme à la ligne 139).
- 169 : l’identifiant d’Alice se relève dans la liste « Ressource » de l’administrateur (valeur de l’option, comme à la ligne 164).
- 168 : reprend l’alerte affichée à la ligne 167, à 1024 px.
- 22 : la manipulation détruit le jeu de démonstration ; la faire en toute fin de recette, puis relancer `npm run demo`.

Manipulations préalables retenues (section « Non vérifiables avec le jeu de démonstration » ; les lignes 37, 122, 123, 124 et 151 sont couvertes : leurs manipulations ne sont plus nécessaires) :

- Ligne 22 : voir la ligne 22 de la section « Non vérifiables… » (vide : détruit le jeu ; chargement et erreur : aucune).
- Lignes 150 et 165 : avec chefa, avant les lignes d’Alice, créer le seul projet de code `ABCDEFGHIJKLMNOPQRSTUVWXYZ0123` (30 caractères), affecter Alice, créer une activité et l’assigner à Alice ; Alice saisit 0,5 le lundi 23/11 sur cette ligne et enregistre. Le projet `PRJ-1234567` n’est plus nécessaire (ligne 151 couverte).
- Ligne 166 : Alice, Imputations, semaine 2026-11-23 : Cadrage lundi = 1,5, « Enregistrer », à faire en fin des lignes d’Alice.
- Lignes 120 et 105 : aucune manipulation.

### admin — 34 lignes, 56 min

| N° | Compte | Écran | Action | Attendu | Raison | Statut |
|---|---|---|---|---|---|---|
| 1 | admin | / (après connexion) | Lire le menu latéral | Accueil, Projets, Plan de charge, Imputations, Utilisateurs ; ni « Équipes » ni « Calendriers » ; pas de « Mes tâches » (administrateur non ressource ; « Imputations » présente pour tout administrateur, D-181 (5), D-184) | liste complète du menu non assertionnée | à automatiser (D-204) |
| 5 | admin | /utilisateurs, 1024 px | Parcourir les trois onglets | Constat à juger (aucun critère propre à 1024 px dans la source) | 1024 px, constat à juger | porteur |
| 7 | admin | /utilisateurs, onglet Utilisateurs, 1440 px | Lire le tableau | Colonnes Identifiant, Initiales, Ressource, Calendrier, Équipe ; Alice : équipe « Développement ». Constat 6a (2), à juger : Nom, Identifiant et Email passent sur deux lignes, lignes plus hautes | constat à juger | porteur |
| 8 | admin | /utilisateurs, onglet Utilisateurs, 1024 px | Lire le tableau ; chercher le bouton « Modifier Alice » | Constat 6a (1), à juger : Capacité (coupée), Calendrier, Équipe, Statut et Actions hors écran, aucun indice de défilement, bouton de modification inaccessible sans défiler | 1024 px, constat à juger | porteur |
| 9 | admin | /utilisateurs, onglet Utilisateurs | Lire la ligne « Admin » : colonnes Équipe et Initiales | Équipe : « — » ; Initiales : « — » (SPEC). Constat 6a (5), à juger : « sans équipe » et « non renseigné » se confondent | constat à juger | porteur |
| 10 | admin | /utilisateurs, onglet Utilisateurs, 1440 px | Ouvrir « Nouvel utilisateur » ; atteindre le champ « Équipe » et les boutons Annuler / Créer | Liste « Équipe » : premier choix « Aucune », équipes triées par nom. Constat 6a (3), à juger : la boîte touche le haut et le bas de la fenêtre, défilement interne non signalé | constat à juger | porteur |
| 11 | admin | /utilisateurs, onglet Utilisateurs, 1024 px | Ouvrir « Nouvel utilisateur » ; atteindre le champ « Équipe » et les boutons Annuler / Créer | Même attendu qu'à 1440 px ; constat 6a (3), à juger | 1024 px, constat à juger | porteur |
| 12 | admin | /utilisateurs?onglet=equipes, 1440 px | Lire le tableau « Liste des équipes » | Colonnes Nom, Membres, Actions ; Développement : 2 membres, Pilotage : 2 membres. Constat 6a (4), à juger : Membres et Actions très à droite, sans lien visuel avec Nom | constat à juger | porteur |
| 13 | admin | /utilisateurs?onglet=equipes, 1024 px | Lire le tableau « Liste des équipes » | Même contenu qu'à 1440 px, sans débordement | 1024 px, mise en page | porteur |
| 14 | admin | /utilisateurs?onglet=equipes | « Nouvelle équipe » : saisir « Pilotage », Créer | « Cette équipe existe déjà. » ; rien de modifié (toujours 2 équipes). Constat 6a (7), à juger : message en haut, éloigné du champ Nom, champ sans état invalide visible | constat à juger | porteur |
| 15 | admin | /utilisateurs?onglet=equipes | « Supprimer Développement », confirmer | « Cette équipe a des membres : retirez-les d'abord. » ; dialogue ouvert, rien de modifié. Constat 6a (6), à juger : le bouton Supprimer est actif alors que l'équipe a des membres ; message sur deux lignes | constat à juger | porteur |
| 22 | admin | /utilisateurs?onglet=equipes | Observer les états chargement, vide et erreur de l'écran Équipes | Constat 6a (8) : aucune capture de ces états ; à juger (états « Aucune équipe pour le moment. » pour le vide) | constat à juger | porteur |
| 23 | admin | /utilisateurs?onglet=calendriers | Lire le tableau | « Calendrier par défaut » avec 0 jour férié ; lien vers le détail | jeu de démonstration, aucun e2e équivalent | à automatiser (D-204) |
| 30 | admin | /plan-de-charge, 1440 px | Ouvrir l'écran par le menu | Entrée « Plan de charge » après « Projets » ; tableau « Plan de charge » : 12 colonnes « MM/AAAA » à partir du mois courant (11/2026) ; ressources Alice, Bob, Chef B, tout replié | données de démonstration, mois courant | à automatiser (D-204) |
| 31 | admin | /plan-de-charge, 1440 px | Survoler la cellule 11/2026 d'Alice | `title` « Charge 10 j, disponible 21 j, écart 11 j » (valeurs de la base de démonstration) | valeurs de démonstration non assertionnées | à automatiser (D-204) |
| 34 | admin | /plan-de-charge, 1440 px | Liste « Équipe » : « Sans équipe » | « Aucune ressource. » | cas « Sans équipe » vide non couvert | à automatiser (D-204) |
| 36 | admin | /plan-de-charge, 1440 px | Lire le champ « Mois de départ » (type month, Chromium) | Constat de la recette différée du lot 6, à juger : le champ Mois s'affiche en anglais dans Chromium | constat à juger | porteur |
| 38 | admin | /plan-de-charge, 1024 px | Lire l'écran, défiler le tableau | La page ne défile pas en horizontal ; zone « Plan de charge » focalisable, défilement horizontal interne | 1024 px, mise en page | porteur |
| 39 | admin | /plan-de-charge, 1024 px | Lire le lien « Plan de charge » du menu | Constat de la recette différée du lot 6, à juger : le lien passe sur deux lignes à 1024 px | 1024 px, constat à juger | porteur |
| 40 | admin | /plan-de-charge, 1440 px | Cliquer « Exporter CSV » | Téléchargement de `plan-de-charge-2026-11.csv` ; aucun état modifié | préparation — préparation de 41 (fichier à ouvrir) | porteur |
| 41 | admin | Fichier `plan-de-charge-2026-11.csv`, tableur français | Ouvrir le fichier | UTF-8 avec BOM, séparateur « ; », virgule décimale : colonnes Ressource, Équipe, Projet, Mois, Disponible, Réel, Planifié, Charge, Écart, accents corrects | ouverture dans un tableur français | porteur |
| 42 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | Lire le tableau | Alice « Soumise » : « DEMO-R · À valider », « DEMO-S · Validé » ; Bob « Soumise » : « DEMO-R · À valider » | cas de démonstration mixte, administrateur | à automatiser (D-204) |
| 43 | admin | /imputations?onglet=validation&semaine=2026-11-09, 1440 px | Lire le tableau | Bob « Validée » : « DEMO-R · Validé » ; Alice « Rejetée » : « DEMO-R » et « DEMO-S » sans suffixe | suffixe des feuilles rejetées non assertionné | à automatiser (D-204) |
| 45 | admin | /imputations?onglet=validation&semaine=2026-11-09 | « Voir la feuille de Alice » | Dialogue en lecture seule ; commentaire de rejet « Imputations du jeudi à revoir » | e2e sous le rôle chef de projet | à automatiser (D-204) |
| 46 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | « Voir la feuille de Alice » : lire Assigné et Réel cumulé | Constat 4c (1), à juger : « Assigné » presque contre « Réel cumulé » | constat à juger | porteur |
| 47 | admin | /imputations?onglet=validation&semaine=2026-11-16 | « Voir la feuille de Alice » : repérer la lecture seule | Tableau de 4b en lecture seule. Constat 4c (4), à juger : rien n'indique la lecture seule hors fond gris des cases | constat à juger | porteur |
| 48 | admin | /imputations?onglet=validation&semaine=2026-11-16 | « Voir la feuille de Alice » : lire le badge de statut | Badge de statut non étiré sur toute la largeur (correction de la relecture 4c) | apparence du badge | porteur |
| 49 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1024 px | Lire l'en-tête | Constat 4c (3), à juger : le libellé de semaine passe sous les boutons de navigation | 1024 px, constat à juger | porteur |
| 50 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1024 px | Lire la colonne Projets d'Alice | Constat 5d (2), à juger : badges sur plusieurs lignes, ligne plus haute | 1024 px, constat à juger | porteur |
| 51 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | « Valider la feuille de Bob » ; lire la confirmation puis Annuler | Confirmation « Valider la feuille de Bob pour DEMO-R ? ». Constat 4c (5), à juger : titre long, 2 lignes. Annuler : rien modifié | constat à juger | porteur |
| 52 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | Cliquer « Exporter CSV » | Dialogue « Exporter les imputations » : Du 16/11/2026 et Au 22/11/2026 préremplis, liste « Équipe », bouton « Exporter » | préparation — préparation de 55 (ouvre le dialogue d’export) | porteur |
| 54 | admin | Dialogue « Exporter les imputations » | Période valide, « Exporter » | Téléchargement de `imputations-2026-11-16-2026-11-22.csv` ; dialogue fermé ; focus au bouton d'ouverture | préparation — préparation de 55 (fichier à ouvrir) | porteur |
| 55 | admin | Fichier `imputations-2026-11-16-2026-11-22.csv`, tableur français | Ouvrir le fichier | UTF-8 avec BOM, « ; », virgule décimale : colonnes Ressource, Équipe, Semaine, Statut, Projet, Activité, Jour, Charge | ouverture dans un tableur français | porteur |
| 56 | admin | /imputations?onglet=validation&semaine=2026-11-02 | Lire le tableau | « Aucune feuille de temps pour cette semaine. » | e2e sous le rôle chef de projet | à automatiser (D-204) |

### chefa — 31 lignes, 52 min

| N° | Compte | Écran | Action | Attendu | Raison | Statut |
|---|---|---|---|---|---|---|
| 57 | chefa | / (après connexion) | Lire le menu latéral | Accueil, Projets, Plan de charge, Imputations ; ni Utilisateurs, ni « Mes tâches », ni « Validation » ni « Modèles » (chefa non ressource) | liste complète du menu non assertionnée | à automatiser (D-204) |
| 59 | chefa | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | Lire le tableau | Alice « Soumise » : « DEMO-R · À valider », « DEMO-S · Validé » ; Bob « Soumise » : « DEMO-R · À valider ». Boutons « Valider » et « Rejeter » présents | cas de démonstration mixte, boutons | à automatiser (D-204) |
| 60 | chefa | /imputations?onglet=validation&semaine=2026-11-09, 1440 px | Lire le tableau | Bob « Validée » ; Alice « Rejetée », sans « Valider » ni « Rejeter », « Voir » présent | e2e administrateur seulement | à automatiser (D-204) |
| 62 | chefa | / | « Planning de » : Alice | Adresse `/?ressource=<id>` ; tableau Projet, Activité, Début, Fin, Assigné, Réel, Reste, Drapeaux ; lignes DEMO-R et DEMO-S ; « Calculer », « Tout déplier » et case « Initiales » masqués | e2e sous le rôle administrateur | à automatiser (D-204) |
| 63 | chefa | /?ressource=<id> | « Planning de » : « Tous les projets » | Retour au Gantt global, zoom conservé | e2e sous le rôle administrateur | à automatiser (D-204) |
| 64 | chefa | /, 1440 px, Tous les projets | « Tout déplier », lire la colonne Drapeaux | Badge « Retard » sur Livraison et Intégration ; cellule vide sur les lignes de projet (décision D-132 (b) : pas un défaut) | colonne Drapeaux de l’Accueil, sans e2e | à automatiser (D-204) |
| 65 | chefa | /, 1024 px | Lire le tableau et les en-têtes | Tableau entier visible à 1024 px sur l'Accueil, sans ombre (relecture REX-3b-r4) | 1024 px, mise en page | porteur |
| 66 | chefa | /, 1440 px | Tab jusqu'à un bouton-nom d'activité, puis jusqu'au crayon voisin | Anneau de focus visible, 2 px, accent (D-132 (c) : clos). Réserve, à juger : le contour du bouton-nom touche presque le crayon voisin | réserve à juger | porteur |
| 67 | chefa | /projets/1?onglet=gantt, 1440 px | Lire les en-têtes du tableau | En-têtes entiers de WBS à Drapeaux, « Charge » et « Avancement » complets | mise en page des en-têtes | porteur |
| 68 | chefa | /projets/1?onglet=gantt, 1440 px | Lire le diagramme à droite du tableau | Constat à juger : diagramme plus étroit, 387 px visibles | constat à juger | porteur |
| 69 | chefa | /projets/1?onglet=gantt, 1024 px | Lire le diagramme à droite du tableau | Constat à juger : diagramme plus étroit, 150 px visibles | 1024 px, constat à juger | porteur |
| 70 | chefa | /projets/1?onglet=gantt, 1024 px | Lire l'en-tête « Charge » et le bord gauche de la colonne Drapeaux | Constat à juger : « Charge » tronqué en « Cl » sous la colonne Drapeaux collante ; filet d'ombre discret à gauche de Drapeaux | 1024 px, constat à juger | porteur |
| 71 | chefa | /projets/1?onglet=gantt, 1024 px | Tab sur la zone « Tableau du Gantt », puis flèche droite | La zone défile ; Début, Fin et Charge deviennent atteignables (SPEC 6 Affichage 12) | 1024 px, zone défilante | porteur |
| 72 | chefa | /projets/1?onglet=gantt, 1440 px | Lire le badge « Retard » de Livraison | Badge lisible, rouge sur fond rose, contraste correct | apparence du badge | porteur |
| 73 | chefa | /projets/1?onglet=gantt, 1440 px | Lire les colonnes Vendu et Marge | Cadrage : vendu 4, marge +1 ; Conception : vendu 2, marge −1 en couleur flag ; Phase 1 (parent) : vendu 6 ; jalons : cellules vides | e2e sous le rôle administrateur | à automatiser (D-204) |
| 74 | chefa | /projets/1?onglet=gantt, 1440 px | Lire la région « Totaux du projet » | « Vendu 6 j · Assigné Y j · Marge Z j · Réel W j », virgule décimale, marge < 0 en couleur flag | marge négative des totaux non assertionnée | à automatiser (D-204) |
| 75 | chefa | /projets/1?onglet=gantt, 1440 px | Lire la colonne Nom d'« Étude préalable (close) » et de « Planning manuel bis » | Troncature par ellipsis avec `title` si besoin. Constat à juger : noms tronqués à 144 px à 1440 px | constat à juger | porteur |
| 76 | chefa | /projets/1?onglet=gantt, 1440 px | Lire le jalon « Fin de phase 1 » dans le SVG | Losange en contour à la date client (23/11/2026) ; texte d'écart « +14 j » à droite du losange le plus à droite ; couleur flag (engagement dépassé) | position du texte d’écart | porteur |
| 77 | chefa | /projets/1?onglet=gantt, 1440 px | Lire la colonne Drapeaux du jalon « Fin de phase 1 » ; survoler le badge | Badge « Client » (couleur flag), `title` « Engagement client dépassé » | e2e sous le rôle administrateur | à automatiser (D-204) |
| 78 | chefa | /projets/1?onglet=gantt, zoom jour | Lire la case « Recalcul automatique », puis glisser la barre « Maquette » d'un jour | Case décochée par défaut ; après le geste, contour pointillé à la position relâchée et bandeau « Planning à recalculer » | geste glisser, contour pointillé | porteur |
| 79 | chefa | /projets/1?onglet=gantt | Cocher « Recalcul automatique » alors que le bandeau est affiché | Calcul lancé tout de suite : « Recalcul en cours… » puis bandeau et contour effacés | préparation — préparation : rétablit l’état après 78 | porteur |
| 84 | chefa | /projets/1 (onglet Planning), 1024 px | Lire la colonne Nom | Constat à juger : nom sur deux lignes, lignes plus hautes | 1024 px, constat à juger | porteur |
| 85 | chefa | /projets/1 (onglet Planning), 1024 px | Lire les boutons d'action d'une ligne, dont « Assigner » | Constat à juger : bouton d'affectation renvoyé à la ligne | 1024 px, constat à juger | porteur |
| 86 | chefa | Planning manuel de « Planning manuel », mois courant, 1024 px | Lire la grille | Constat à juger : jours 17 à 31 hors vue sans défilement | 1024 px, constat à juger | porteur |
| 87 | chefa | Planning manuel de « Planning manuel », 1440 px | Cocher une case d'un jour ouvré ; cliquer « Mois suivant » | Confirmation « Abandonner les modifications ? », texte « Les modifications non enregistrées seront perdues. », bouton « Abandonner » | texte de la confirmation non assertionné | à automatiser (D-204) |
| 88 | chefa | Confirmation ouverte | Cliquer « Annuler » | On reste sur le mois, même adresse, case toujours cochée | préparation — préparation de 89 (ferme la confirmation de 87) | à automatiser (D-204) |
| 89 | chefa | Confirmation ouverte | « Mois suivant » puis « Abandonner » | Mois suivant affiché ; retour au mois courant : la case n'est pas cochée, rien enregistré | retour au mois non assertionné | à automatiser (D-204) |
| 90 | chefa | Planning manuel, case cochée | Cliquer « Mois précédent » | Une seule confirmation « Abandonner les modifications ? » | « Mois précédent » sans e2e équivalent | à automatiser (D-204) |
| 92 | chefa | Planning manuel, case cochée | Cliquer l'entrée de menu « Accueil » | Une seule confirmation ; « Abandonner » mène à « / » | entrée de menu « Accueil » sans e2e | à automatiser (D-204) |
| 94 | chefa | Planning manuel, case cochée | « Enregistrer », puis « Mois suivant » | Aucune confirmation après l'enregistrement | enregistrer puis « Mois suivant » sans e2e | à automatiser (D-204) |
| 96 | chefa | Planning manuel, case cochée | Fermer l'onglet | Message du navigateur | fermeture de l’onglet non testée | à automatiser (D-204) |

### chefb — 5 lignes, 8 min

| N° | Compte | Écran | Action | Attendu | Raison | Statut |
|---|---|---|---|---|---|---|
| 97 | chefb | / (après connexion) | Lire le menu latéral | Mes tâches (en tête), Accueil, Projets, Plan de charge, Imputations ; arrivée sur « / » | liste complète du menu non assertionnée | à automatiser (D-204) |
| 103 | chefb | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | Lire le tableau | Seule Alice, « Soumise » : « DEMO-R · Non autorisé », « DEMO-S · Validé » ; Bob absent | cas de démonstration, compte chefb | à automatiser (D-204) |
| 104 | chefb | /imputations?onglet=validation&semaine=2026-11-09, 1440 px | Lire le tableau | Seule Alice, « Rejetée » ; Bob absent | cas de démonstration, compte chefb | à automatiser (D-204) |
| 105 | chefb | /mes-taches, 1440 px | Lire l'écran | « Aucune tâche en cours. ». Constat 6b (8), à juger : message centré sans icône ni indication de la suite à donner | constat à juger | porteur |
| 107 | chefb | /imputations, 1440 px | Lire l'écran | « Aucune activité à imputer cette semaine. » | chef ressource sans assignation, sans e2e | à automatiser (D-204) |

### alice — 28 lignes, 45 min

| N° | Compte | Écran | Action | Attendu | Raison | Statut |
|---|---|---|---|---|---|---|
| 111 | alice | /mes-taches, 1440 px | Lire les colonnes Assigné, Réel, Reste | Constat 6b (1), à juger : colonnes numériques alignées à gauche, comparaison verticale peu aisée | constat à juger | porteur |
| 112 | alice | /mes-taches, 1440 px | Lire les en-têtes Assigné, Réel, Reste | Constat 6b (3), à juger : aucune unité (jours ou heures) | constat à juger | porteur |
| 113 | alice | /mes-taches, 1440 px | Chercher un repère pour les tâches à traiter en premier | Constat 6b (4), à juger : aucune mise en évidence du reste, aucun tri | constat à juger | porteur |
| 114 | alice | /mes-taches, 1440 px | Cliquer une ligne | Constat 6b (5), à juger : lignes non cliquables, aucun lien vers la Feuille de temps ou les Imputations | constat à juger | porteur |
| 115 | alice | /mes-taches, 1440 px | Survoler le code « DEMO-R » | `title` = nom du projet. Constat 6b (6), à juger : seul le code est affiché | constat à juger | porteur |
| 116 | alice | /mes-taches, 1440 px | Lire la répartition des colonnes | Constat 6b (7), à juger : colonne Activité très large, colonnes Début à Reste très espacées | constat à juger | porteur |
| 117 | alice | /mes-taches, 1024 px | Lire la répartition des colonnes | Constat 6b (7) : meilleure répartition qu'à 1440 px ; pas de débordement | 1024 px, constat à juger | porteur |
| 118 | alice | /mes-taches | Lire le pied du menu | Nom de la ressource en petit texte gris. Constat 6b (9), à juger : pas de libellé de rôle, contraste faible | constat à juger | porteur |
| 119 | alice | /mes-taches | Lire le titre de page | Constat 6b (10), à juger : titre seul, sans sous-titre ni compte de tâches | constat à juger | porteur |
| 120 | alice | /mes-taches | Observer les états chargement et erreur | « Impossible de charger vos tâches. » en cas d'échec (SPEC 6b). Constat 6b (11), à juger : aucune capture de ces états | constat à juger | porteur |
| 125 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire l'écran | Titre « Feuille de temps » ; « Semaine du 23/11/2026 au 29/11/2026 » ; statut « Brouillon » ; lundi 23/11 : 0,5 sur Cadrage ; jours postérieurs au jour du navigateur : cases désactivées | valeurs de démonstration, plusieurs éléments | à automatiser (D-204) |
| 126 | alice | /imputations, 1440 px | Lire le tableau | Sans débordement ; Reste à faire et week-end visibles ; sept colonnes de jour de largeur égale | mise en page à vérifier | porteur |
| 127 | alice | /imputations, 1024 px | Lire le tableau | Sans débordement horizontal ; Reste à faire et week-end visibles ; colonnes de jour égales | 1024 px, mise en page | porteur |
| 128 | alice | /imputations, 1440 px | Lire la barre d'outils | Une seule ligne ; statut et actions groupés à droite | mise en page à vérifier | porteur |
| 129 | alice | /imputations, 1024 px | Lire la barre d'outils | Deux lignes (navigation, puis libellé de semaine à gauche et groupe statut + actions à droite), groupe lié ; jugé acceptable, non bloquant | 1024 px, jugé acceptable | porteur |
| 130 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire le badge « Brouillon » | Badge `warning`, lisible face aux autres statuts | apparence du badge | porteur |
| 131 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire les boutons « Enregistrer » et « Soumettre » sans modification | Désactivés, contraste faible : volontaire (D-134 (5)) ; à juger | constat à juger | porteur |
| 132 | alice | /imputations, 1024 px | Lire les en-têtes « Assigné » et « Réel cumulé » | Constat 4b-corr (4), à juger : en-têtes serrés, sans chevauchement | 1024 px, constat à juger | porteur |
| 133 | alice | /imputations, 1024 px | Lire la colonne Activité | Constat 5d (1) corrigé par D-186 (3) : « 1 Tâche A » entier, sans chevauchement avec « Assigné » ; contrôle : ligne 169 | 1024 px, constat à juger | porteur |
| 134 | alice | /imputations?semaine=2026-11-23, 1440 px | Saisir « abc » dans la case de lundi | Case `aria-invalid` ; message sur une seule ligne sous le tableau « <jour> · <activité> : <message> », sans décaler les colonnes ; « Enregistrer » désactivé | préparation — préparation de 135 (case invalide) | porteur |
| 135 | alice | /imputations, 1440 px | Garder le focus dans la case invalide | Constat 4b-corr (5), à juger : bordure rouge sous l'anneau de focus bleu, rouge peu visible | constat à juger | porteur |
| 139 | alice | /imputations?semaine=2026-11-23, 1440 px | Modifier une case (lundi : 0,5 → 1), cliquer l'entrée de menu « Mes tâches » | Une seule confirmation « Abandonner les modifications ? », texte « Les modifications non enregistrées seront perdues. », bouton « Abandonner » | texte de la confirmation non assertionné | à automatiser (D-204) |
| 142 | alice | /imputations, case modifiée | Cliquer le logo « PlanerSource » | Sans objet : le logo n'est pas un lien (Layout.tsx:69) ; D-172 (2) le cite à tort | ligne sans objet (logo non cliquable) | porteur |
| 145 | alice | /imputations?semaine=2026-11-23, case modifiée | Cliquer « Semaine précédente » | Une seule confirmation (pas de doublon) ; « Annuler » garde la semaine, l'adresse et la saisie | « Semaine précédente » sans e2e équivalent | à automatiser (D-204) |
| 146 | alice | /imputations, aucune modification | Cliquer « Semaine précédente » | Aucune confirmation | « Semaine précédente » sans e2e équivalent | à automatiser (D-204) |
| 147 | alice | /imputations?semaine=2026-11-23, case modifiée | « Enregistrer » (« Feuille enregistrée. »), puis « Semaine précédente » | Aucune confirmation après l'enregistrement | « Semaine précédente » sans e2e équivalent | à automatiser (D-204) |
| 149 | alice | /imputations, case modifiée | Fermer l'onglet | Message du navigateur | fermeture de l’onglet non testée | à automatiser (D-204) |
| 150 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire la colonne Projet d'une ligne à code de 30 caractères | Colonne Projet `w-28` : code coupé par une ellipse sans débordement (relecture 5d). Constat 5d (4), à juger : le code complet n'est lisible nulle part sur capture ; vérifier l'infobulle `title` | constat à juger | porteur |

### bob — 1 lignes, 2 min

| N° | Compte | Écran | Action | Attendu | Raison | Statut |
|---|---|---|---|---|---|---|
| 153 | bob | /mes-taches, 1440 px | Lire la ligne « Accueil des clients » (DEMO-Q) | Début et Fin « — » (projet non calculé). Constat 6b (2), à juger : « — » sans indication que la tâche n'est pas planifiée ; ligne placée en dernier (début null) | constat à juger | porteur |

### chefa (retour) — 5 lignes, 8 min

| N° | Compte | Écran | Action | Attendu | Raison | Statut |
|---|---|---|---|---|---|---|
| 156 | chefa | /imputations?onglet=validation&semaine=2026-11-09, 1440 px | Lire la ligne de Bob | Statut « Validée » ; badge « DEMO-R · Validé » ; boutons « Voir la feuille de Bob » et « Dévalider la feuille de Bob » ; ni « Valider » ni « Rejeter » | boutons du chef non assertionnés | à automatiser (D-204) |
| 157 | chefa | /imputations?onglet=validation&semaine=2026-11-09 | Cliquer « Dévalider la feuille de Bob » | Dialogue « Dévalider la feuille de Bob pour DEMO-R ? », texte « La feuille repassera au statut Soumise. », boutons « Annuler » et « Dévalider » | e2e sous le rôle administrateur | à automatiser (D-204) |
| 158 | chefa | Confirmation ouverte | Cliquer « Annuler » | Dialogue fermé ; statut de Bob toujours « Validée » | e2e sous le rôle administrateur | à automatiser (D-204) |
| 159 | chefa | /imputations?onglet=validation&semaine=2026-11-09 | « Dévalider la feuille de Bob », puis « Dévalider » | `role="status"` « Feuille dévalidée. » ; statut « Soumise » ; badge « DEMO-R · À valider » ; focus sur « Voir la feuille de Bob » | préparation — préparation de 160 (Bob dévalidé, à revalider) | à automatiser (D-204) |
| 160 | chefa | /imputations?onglet=validation&semaine=2026-11-09 | Revalider : « Valider la feuille de Bob », puis « Valider » (rétablit l'état des lignes suivantes) | « Feuille validée. » ; statut « Validée » ; badge « DEMO-R · Validé » | statut affiché après revalidation | à automatiser (D-204) |

### admin (retour) — 10 lignes, 18 min

| N° | Compte | Écran | Action | Attendu | Raison | Statut |
|---|---|---|---|---|---|---|
| 165 | admin | /imputations?onglet=validation&semaine=2026-11-23, 1440 px | Lire le badge Projets de la feuille d'Alice portant le projet à code de 30 caractères | Constat 5d (5), à juger : le badge de 30 caractères reste long, près d'un tiers de la colonne Projets | constat à juger | porteur |
| 166 | admin | /imputations?onglet=validation&semaine=2026-11-23 | « Voir la feuille de Alice » : lire le pied de tableau | Ligne « Total » ; total > capacité du jour : icône et texte « Dépassement ». Constat 4c (2), à juger : « Dépassement » sans lien visible avec une ligne | constat à juger | porteur |
| 167 | admin | /imputations?onglet=validation&semaine=2026-11-16 | Deux onglets du navigateur sur cette page. Onglet 1 : valider Bob. Onglet 2 (page non rechargée) : « Valider la feuille de Bob », confirmer | Notification d'erreur `role="alert"` « La feuille a changé de statut. » au-dessus du tableau, dialogue fermé, liste relue. Constat 5d (6) : alerte pleine largeur, rouge sur rose, icône. Constat 5d (3), à juger : pas de bouton de fermeture | constat à juger | porteur |
| 168 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1024 px | Même manœuvre, alerte affichée | L'alerte reste lisible, sans chevauchement entre la navigation et le tableau | 1024 px, constat à juger | porteur |
| 169 | admin | /imputations?semaine=2026-11-23&ressource=<id d'Alice>, 1024 px | Lire le tableau | Colonne Activité lisible (« Cadrage » entier, sans « … »), en-têtes en petits caractères sans débordement ni chevauchement, Assigné et Réel cumulé distincts ; aucun défilement horizontal ; mêmes constats à 1280 px | 1024 px, mise en page | porteur |
| 170 | admin | /imputations, rechargée (F5), 1440 px | Observer la liste « Ressource » pendant le chargement, puis ouvrir la liste | Liste présente dès l'affichage (désactivée, « Chargement… »), l'en-tête ne bouge pas quand elle se remplit ; « Choisir… » grisée, non sélectionnable, en tête de liste | libellé « Chargement… » non assertionné | à automatiser (D-204) |
| 172 | admin | /utilisateurs, 1440 px | « Nouvel utilisateur », saisir un nom, appuyer sur Échap | Confirmation « Abandonner les modifications ? » (texte « Les modifications non enregistrées seront perdues. », boutons « Annuler » et « Abandonner » en rouge) au-dessus du dialogue ; « Annuler » : dialogue conservé, saisie et focus gardés ; second Échap puis « Abandonner » : fermeture, aucun utilisateur créé | bouton Abandonner en rouge | porteur |
| 173 | admin | /utilisateurs | Même dialogue : le fermer sans saisie (Échap, croix, clic hors du dialogue, « Annuler »), puis saisir un nom et l'effacer avant de fermer | Aucune confirmation dans tous les cas | dialogue Nouvel utilisateur sans e2e | à automatiser (D-204) |
| 174 | admin | /utilisateurs | « Nouvel utilisateur » : identifiant déjà utilisé (« bob »), « Créer » (refus), puis « Annuler » | Confirmation (la saisie existe encore) ; « Abandonner » ferme sans création | bouton Annuler après refus, sans e2e | à automatiser (D-204) |
| 176 | admin | /projets/1, onglet Gantt ou Planning | « Modifier le projet », ouvrir puis fermer sans toucher ; puis changer le nom et fermer | Sans toucher : aucune confirmation ; nom changé : confirmation | modification du nom non assertionnée | à automatiser (D-204) |

## Recette du porteur (D-204)

Non jouée ligne à ligne : remplacée par un usage libre, retours REX-6 (docs/ux-session.md, D-211) ; verdicts laissés vides.

Décision D-204 (2026-11-24) : la recette manuelle est limitée aux lignes de jugement. Les lignes « à automatiser (D-204) » de la section précédente reçoivent un e2e (docs/tests.md, rubrique « Recette automatisée (D-204) ») et ne se jouent plus ici. Numéros d’origine conservés ; les verdicts se reportent dans la colonne Verdict du tableau « Parcours ». La ligne 181 est sans objet (D-203) et n’est pas jouée. La ligne 142 est « sans objet » (le logo n’est pas un lien) : à noter « Sans objet » sans manipulation.

Total : 70 lignes (dont 5 de préparation : 40, 52, 54, 79, 134), environ 124 min (1,5 min par ligne, plus les manipulations).

| Compte | Lignes | Durée estimée |
|---|---|---|
| admin | 24 | 36 min |
| chefa | 15 | 29 min |
| chefb | 1 | 2 min |
| alice | 22 | 36 min |
| bob | 1 | 2 min |
| admin (retour) | 6 | 12 min |
| admin (fin de recette, ligne 22) | 1 | 7 min |
| Total | 70 | 124 min |

Les comptes se jouent dans l’ordre ci-dessus. Manipulations préalables restantes :

- Ligne 22 : détruit le jeu de démonstration (vide : « Modifier » chefa, chefb, alice et bob avec Équipe « Aucune », puis supprimer les deux équipes ; détail à la ligne 22 de la section « Non vérifiables… »). À faire en toute fin de recette, puis relancer `npm run demo`.
- Lignes 150 et 165 : avec chefa, avant les lignes d’Alice, créer le seul projet de code `ABCDEFGHIJKLMNOPQRSTUVWXYZ0123` (30 caractères), affecter Alice, créer une activité et l’assigner à Alice ; Alice saisit 0,5 le lundi 23/11 sur cette ligne et enregistre.
- Ligne 166 : Alice, Imputations, semaine 2026-11-23 : Cadrage lundi = 1,5, « Enregistrer », à faire en fin des lignes d’Alice.
- Ligne 169 : l’identifiant d’Alice se relève dans la liste « Ressource » de l’administrateur (valeur de l’option).
- Ligne 168 : reprend l’alerte affichée à la ligne 167, à 1024 px.
- Lignes 105 et 120 : aucune manipulation.

### admin — 24 lignes, 36 min

| N° | Compte | Écran | Action | Attendu | Raison |
|---|---|---|---|---|---|
| 5 | admin | /utilisateurs, 1024 px | Parcourir les trois onglets | Constat à juger (aucun critère propre à 1024 px dans la source) | 1024 px, constat à juger |
| 7 | admin | /utilisateurs, onglet Utilisateurs, 1440 px | Lire le tableau | Colonnes Identifiant, Initiales, Ressource, Calendrier, Équipe ; Alice : équipe « Développement ». Constat 6a (2), à juger : Nom, Identifiant et Email passent sur deux lignes, lignes plus hautes | constat à juger |
| 8 | admin | /utilisateurs, onglet Utilisateurs, 1024 px | Lire le tableau ; chercher le bouton « Modifier Alice » | Constat 6a (1), à juger : Capacité (coupée), Calendrier, Équipe, Statut et Actions hors écran, aucun indice de défilement, bouton de modification inaccessible sans défiler | 1024 px, constat à juger |
| 9 | admin | /utilisateurs, onglet Utilisateurs | Lire la ligne « Admin » : colonnes Équipe et Initiales | Équipe : « — » ; Initiales : « — » (SPEC). Constat 6a (5), à juger : « sans équipe » et « non renseigné » se confondent | constat à juger |
| 10 | admin | /utilisateurs, onglet Utilisateurs, 1440 px | Ouvrir « Nouvel utilisateur » ; atteindre le champ « Équipe » et les boutons Annuler / Créer | Liste « Équipe » : premier choix « Aucune », équipes triées par nom. Constat 6a (3), à juger : la boîte touche le haut et le bas de la fenêtre, défilement interne non signalé | constat à juger |
| 11 | admin | /utilisateurs, onglet Utilisateurs, 1024 px | Ouvrir « Nouvel utilisateur » ; atteindre le champ « Équipe » et les boutons Annuler / Créer | Même attendu qu'à 1440 px ; constat 6a (3), à juger | 1024 px, constat à juger |
| 12 | admin | /utilisateurs?onglet=equipes, 1440 px | Lire le tableau « Liste des équipes » | Colonnes Nom, Membres, Actions ; Développement : 2 membres, Pilotage : 2 membres. Constat 6a (4), à juger : Membres et Actions très à droite, sans lien visuel avec Nom | constat à juger |
| 13 | admin | /utilisateurs?onglet=equipes, 1024 px | Lire le tableau « Liste des équipes » | Même contenu qu'à 1440 px, sans débordement | 1024 px, mise en page |
| 14 | admin | /utilisateurs?onglet=equipes | « Nouvelle équipe » : saisir « Pilotage », Créer | « Cette équipe existe déjà. » ; rien de modifié (toujours 2 équipes). Constat 6a (7), à juger : message en haut, éloigné du champ Nom, champ sans état invalide visible | constat à juger |
| 15 | admin | /utilisateurs?onglet=equipes | « Supprimer Développement », confirmer | « Cette équipe a des membres : retirez-les d'abord. » ; dialogue ouvert, rien de modifié. Constat 6a (6), à juger : le bouton Supprimer est actif alors que l'équipe a des membres ; message sur deux lignes | constat à juger |
| 36 | admin | /plan-de-charge, 1440 px | Lire le champ « Mois de départ » (type month, Chromium) | Constat de la recette différée du lot 6, à juger : le champ Mois s'affiche en anglais dans Chromium | constat à juger |
| 38 | admin | /plan-de-charge, 1024 px | Lire l'écran, défiler le tableau | La page ne défile pas en horizontal ; zone « Plan de charge » focalisable, défilement horizontal interne | 1024 px, mise en page |
| 39 | admin | /plan-de-charge, 1024 px | Lire le lien « Plan de charge » du menu | Constat de la recette différée du lot 6, à juger : le lien passe sur deux lignes à 1024 px | 1024 px, constat à juger |
| 40 | admin | /plan-de-charge, 1440 px | Cliquer « Exporter CSV » | Téléchargement de `plan-de-charge-2026-11.csv` ; aucun état modifié | préparation — préparation de 41 (fichier à ouvrir) |
| 41 | admin | Fichier `plan-de-charge-2026-11.csv`, tableur français | Ouvrir le fichier | UTF-8 avec BOM, séparateur « ; », virgule décimale : colonnes Ressource, Équipe, Projet, Mois, Disponible, Réel, Planifié, Charge, Écart, accents corrects | ouverture dans un tableur français |
| 46 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | « Voir la feuille de Alice » : lire Assigné et Réel cumulé | Constat 4c (1), à juger : « Assigné » presque contre « Réel cumulé » | constat à juger |
| 47 | admin | /imputations?onglet=validation&semaine=2026-11-16 | « Voir la feuille de Alice » : repérer la lecture seule | Tableau de 4b en lecture seule. Constat 4c (4), à juger : rien n'indique la lecture seule hors fond gris des cases | constat à juger |
| 48 | admin | /imputations?onglet=validation&semaine=2026-11-16 | « Voir la feuille de Alice » : lire le badge de statut | Badge de statut non étiré sur toute la largeur (correction de la relecture 4c) | apparence du badge |
| 49 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1024 px | Lire l'en-tête | Constat 4c (3), à juger : le libellé de semaine passe sous les boutons de navigation | 1024 px, constat à juger |
| 50 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1024 px | Lire la colonne Projets d'Alice | Constat 5d (2), à juger : badges sur plusieurs lignes, ligne plus haute | 1024 px, constat à juger |
| 51 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | « Valider la feuille de Bob » ; lire la confirmation puis Annuler | Confirmation « Valider la feuille de Bob pour DEMO-R ? ». Constat 4c (5), à juger : titre long, 2 lignes. Annuler : rien modifié | constat à juger |
| 52 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1440 px | Cliquer « Exporter CSV » | Dialogue « Exporter les imputations » : Du 16/11/2026 et Au 22/11/2026 préremplis, liste « Équipe », bouton « Exporter » | préparation — préparation de 55 (ouvre le dialogue d’export) |
| 54 | admin | Dialogue « Exporter les imputations » | Période valide, « Exporter » | Téléchargement de `imputations-2026-11-16-2026-11-22.csv` ; dialogue fermé ; focus au bouton d'ouverture | préparation — préparation de 55 (fichier à ouvrir) |
| 55 | admin | Fichier `imputations-2026-11-16-2026-11-22.csv`, tableur français | Ouvrir le fichier | UTF-8 avec BOM, « ; », virgule décimale : colonnes Ressource, Équipe, Semaine, Statut, Projet, Activité, Jour, Charge | ouverture dans un tableur français |

### chefa — 15 lignes, 29 min

| N° | Compte | Écran | Action | Attendu | Raison |
|---|---|---|---|---|---|
| 65 | chefa | /, 1024 px | Lire le tableau et les en-têtes | Tableau entier visible à 1024 px sur l'Accueil, sans ombre (relecture REX-3b-r4) | 1024 px, mise en page |
| 66 | chefa | /, 1440 px | Tab jusqu'à un bouton-nom d'activité, puis jusqu'au crayon voisin | Anneau de focus visible, 2 px, accent (D-132 (c) : clos). Réserve, à juger : le contour du bouton-nom touche presque le crayon voisin | réserve à juger |
| 67 | chefa | /projets/1?onglet=gantt, 1440 px | Lire les en-têtes du tableau | En-têtes entiers de WBS à Drapeaux, « Charge » et « Avancement » complets | mise en page des en-têtes |
| 68 | chefa | /projets/1?onglet=gantt, 1440 px | Lire le diagramme à droite du tableau | Constat à juger : diagramme plus étroit, 387 px visibles | constat à juger |
| 69 | chefa | /projets/1?onglet=gantt, 1024 px | Lire le diagramme à droite du tableau | Constat à juger : diagramme plus étroit, 150 px visibles | 1024 px, constat à juger |
| 70 | chefa | /projets/1?onglet=gantt, 1024 px | Lire l'en-tête « Charge » et le bord gauche de la colonne Drapeaux | Constat à juger : « Charge » tronqué en « Cl » sous la colonne Drapeaux collante ; filet d'ombre discret à gauche de Drapeaux | 1024 px, constat à juger |
| 71 | chefa | /projets/1?onglet=gantt, 1024 px | Tab sur la zone « Tableau du Gantt », puis flèche droite | La zone défile ; Début, Fin et Charge deviennent atteignables (SPEC 6 Affichage 12) | 1024 px, zone défilante |
| 72 | chefa | /projets/1?onglet=gantt, 1440 px | Lire le badge « Retard » de Livraison | Badge lisible, rouge sur fond rose, contraste correct | apparence du badge |
| 75 | chefa | /projets/1?onglet=gantt, 1440 px | Lire la colonne Nom d'« Étude préalable (close) » et de « Planning manuel bis » | Troncature par ellipsis avec `title` si besoin. Constat à juger : noms tronqués à 144 px à 1440 px | constat à juger |
| 76 | chefa | /projets/1?onglet=gantt, 1440 px | Lire le jalon « Fin de phase 1 » dans le SVG | Losange en contour à la date client (23/11/2026) ; texte d'écart « +14 j » à droite du losange le plus à droite ; couleur flag (engagement dépassé) | position du texte d’écart |
| 78 | chefa | /projets/1?onglet=gantt, zoom jour | Lire la case « Recalcul automatique », puis glisser la barre « Maquette » d'un jour | Case décochée par défaut ; après le geste, contour pointillé à la position relâchée et bandeau « Planning à recalculer » | geste glisser, contour pointillé |
| 79 | chefa | /projets/1?onglet=gantt | Cocher « Recalcul automatique » alors que le bandeau est affiché | Calcul lancé tout de suite : « Recalcul en cours… » puis bandeau et contour effacés | préparation — préparation : rétablit l’état après 78 |
| 84 | chefa | /projets/1 (onglet Planning), 1024 px | Lire la colonne Nom | Constat à juger : nom sur deux lignes, lignes plus hautes | 1024 px, constat à juger |
| 85 | chefa | /projets/1 (onglet Planning), 1024 px | Lire les boutons d'action d'une ligne, dont « Assigner » | Constat à juger : bouton d'affectation renvoyé à la ligne | 1024 px, constat à juger |
| 86 | chefa | Planning manuel de « Planning manuel », mois courant, 1024 px | Lire la grille | Constat à juger : jours 17 à 31 hors vue sans défilement | 1024 px, constat à juger |

### chefb — 1 lignes, 2 min

| N° | Compte | Écran | Action | Attendu | Raison |
|---|---|---|---|---|---|
| 105 | chefb | /mes-taches, 1440 px | Lire l'écran | « Aucune tâche en cours. ». Constat 6b (8), à juger : message centré sans icône ni indication de la suite à donner | constat à juger |

### alice — 22 lignes, 36 min

| N° | Compte | Écran | Action | Attendu | Raison |
|---|---|---|---|---|---|
| 111 | alice | /mes-taches, 1440 px | Lire les colonnes Assigné, Réel, Reste | Constat 6b (1), à juger : colonnes numériques alignées à gauche, comparaison verticale peu aisée | constat à juger |
| 112 | alice | /mes-taches, 1440 px | Lire les en-têtes Assigné, Réel, Reste | Constat 6b (3), à juger : aucune unité (jours ou heures) | constat à juger |
| 113 | alice | /mes-taches, 1440 px | Chercher un repère pour les tâches à traiter en premier | Constat 6b (4), à juger : aucune mise en évidence du reste, aucun tri | constat à juger |
| 114 | alice | /mes-taches, 1440 px | Cliquer une ligne | Constat 6b (5), à juger : lignes non cliquables, aucun lien vers la Feuille de temps ou les Imputations | constat à juger |
| 115 | alice | /mes-taches, 1440 px | Survoler le code « DEMO-R » | `title` = nom du projet. Constat 6b (6), à juger : seul le code est affiché | constat à juger |
| 116 | alice | /mes-taches, 1440 px | Lire la répartition des colonnes | Constat 6b (7), à juger : colonne Activité très large, colonnes Début à Reste très espacées | constat à juger |
| 117 | alice | /mes-taches, 1024 px | Lire la répartition des colonnes | Constat 6b (7) : meilleure répartition qu'à 1440 px ; pas de débordement | 1024 px, constat à juger |
| 118 | alice | /mes-taches | Lire le pied du menu | Nom de la ressource en petit texte gris. Constat 6b (9), à juger : pas de libellé de rôle, contraste faible | constat à juger |
| 119 | alice | /mes-taches | Lire le titre de page | Constat 6b (10), à juger : titre seul, sans sous-titre ni compte de tâches | constat à juger |
| 120 | alice | /mes-taches | Observer les états chargement et erreur | « Impossible de charger vos tâches. » en cas d'échec (SPEC 6b). Constat 6b (11), à juger : aucune capture de ces états | constat à juger |
| 126 | alice | /imputations, 1440 px | Lire le tableau | Sans débordement ; Reste à faire et week-end visibles ; sept colonnes de jour de largeur égale | mise en page à vérifier |
| 127 | alice | /imputations, 1024 px | Lire le tableau | Sans débordement horizontal ; Reste à faire et week-end visibles ; colonnes de jour égales | 1024 px, mise en page |
| 128 | alice | /imputations, 1440 px | Lire la barre d'outils | Une seule ligne ; statut et actions groupés à droite | mise en page à vérifier |
| 129 | alice | /imputations, 1024 px | Lire la barre d'outils | Deux lignes (navigation, puis libellé de semaine à gauche et groupe statut + actions à droite), groupe lié ; jugé acceptable, non bloquant | 1024 px, jugé acceptable |
| 130 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire le badge « Brouillon » | Badge `warning`, lisible face aux autres statuts | apparence du badge |
| 131 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire les boutons « Enregistrer » et « Soumettre » sans modification | Désactivés, contraste faible : volontaire (D-134 (5)) ; à juger | constat à juger |
| 132 | alice | /imputations, 1024 px | Lire les en-têtes « Assigné » et « Réel cumulé » | Constat 4b-corr (4), à juger : en-têtes serrés, sans chevauchement | 1024 px, constat à juger |
| 133 | alice | /imputations, 1024 px | Lire la colonne Activité | Constat 5d (1) corrigé par D-186 (3) : « 1 Tâche A » entier, sans chevauchement avec « Assigné » ; contrôle : ligne 169 | 1024 px, constat à juger |
| 134 | alice | /imputations?semaine=2026-11-23, 1440 px | Saisir « abc » dans la case de lundi | Case `aria-invalid` ; message sur une seule ligne sous le tableau « <jour> · <activité> : <message> », sans décaler les colonnes ; « Enregistrer » désactivé | préparation — préparation de 135 (case invalide) |
| 135 | alice | /imputations, 1440 px | Garder le focus dans la case invalide | Constat 4b-corr (5), à juger : bordure rouge sous l'anneau de focus bleu, rouge peu visible | constat à juger |
| 142 | alice | /imputations, case modifiée | Cliquer le logo « PlanerSource » | Sans objet : le logo n'est pas un lien (Layout.tsx:69) ; D-172 (2) le cite à tort | ligne sans objet (logo non cliquable) |
| 150 | alice | /imputations?semaine=2026-11-23, 1440 px | Lire la colonne Projet d'une ligne à code de 30 caractères | Colonne Projet `w-28` : code coupé par une ellipse sans débordement (relecture 5d). Constat 5d (4), à juger : le code complet n'est lisible nulle part sur capture ; vérifier l'infobulle `title` | constat à juger |

### bob — 1 lignes, 2 min

| N° | Compte | Écran | Action | Attendu | Raison |
|---|---|---|---|---|---|
| 153 | bob | /mes-taches, 1440 px | Lire la ligne « Accueil des clients » (DEMO-Q) | Début et Fin « — » (projet non calculé). Constat 6b (2), à juger : « — » sans indication que la tâche n'est pas planifiée ; ligne placée en dernier (début null) | constat à juger |

### admin (retour) — 6 lignes, 12 min

| N° | Compte | Écran | Action | Attendu | Raison |
|---|---|---|---|---|---|
| 165 | admin | /imputations?onglet=validation&semaine=2026-11-23, 1440 px | Lire le badge Projets de la feuille d'Alice portant le projet à code de 30 caractères | Constat 5d (5), à juger : le badge de 30 caractères reste long, près d'un tiers de la colonne Projets | constat à juger |
| 166 | admin | /imputations?onglet=validation&semaine=2026-11-23 | « Voir la feuille de Alice » : lire le pied de tableau | Ligne « Total » ; total > capacité du jour : icône et texte « Dépassement ». Constat 4c (2), à juger : « Dépassement » sans lien visible avec une ligne | constat à juger |
| 167 | admin | /imputations?onglet=validation&semaine=2026-11-16 | Deux onglets du navigateur sur cette page. Onglet 1 : valider Bob. Onglet 2 (page non rechargée) : « Valider la feuille de Bob », confirmer | Notification d'erreur `role="alert"` « La feuille a changé de statut. » au-dessus du tableau, dialogue fermé, liste relue. Constat 5d (6) : alerte pleine largeur, rouge sur rose, icône. Constat 5d (3), à juger : pas de bouton de fermeture | constat à juger |
| 168 | admin | /imputations?onglet=validation&semaine=2026-11-16, 1024 px | Même manœuvre, alerte affichée | L'alerte reste lisible, sans chevauchement entre la navigation et le tableau | 1024 px, constat à juger |
| 169 | admin | /imputations?semaine=2026-11-23&ressource=<id d'Alice>, 1024 px | Lire le tableau | Colonne Activité lisible (« Cadrage » entier, sans « … »), en-têtes en petits caractères sans débordement ni chevauchement, Assigné et Réel cumulé distincts ; aucun défilement horizontal ; mêmes constats à 1280 px | 1024 px, mise en page |
| 172 | admin | /utilisateurs, 1440 px | « Nouvel utilisateur », saisir un nom, appuyer sur Échap | Confirmation « Abandonner les modifications ? » (texte « Les modifications non enregistrées seront perdues. », boutons « Annuler » et « Abandonner » en rouge) au-dessus du dialogue ; « Annuler » : dialogue conservé, saisie et focus gardés ; second Échap puis « Abandonner » : fermeture, aucun utilisateur créé | bouton Abandonner en rouge |

### Fin de recette — admin, ligne 22 — 1 ligne, 7 min

| N° | Compte | Écran | Action | Attendu | Raison |
|---|---|---|---|---|---|
| 22 | admin | /utilisateurs?onglet=equipes | Observer les états chargement, vide et erreur de l'écran Équipes | Constat 6a (8) : aucune capture de ces états ; à juger (états « Aucune équipe pour le moment. » pour le vide) | constat à juger |

Après la ligne 22 : relancer `npm run demo` (recrée la base de démonstration).

## Lignes couvertes par les e2e (D-202)

Lot recette-auto (D-204) : les 44 dernières lignes du tableau (note « automatisée (D-204) », E2E-468 à E2E-511) sortent de la recette manuelle.

Lignes sorties de la recette manuelle (73). Critère : l’Attendu est vérifié par une assertion d’un e2e existant, même écran, même compte ou même rôle, même donnée ou même cas, même attendu. Les verdicts ne sont pas remplis. Les lignes marquées « reprise » sont rejouées en préparation (section « Recette réduite »).

| N° | ID de l’e2e | Fichier:ligne | Note |
|---|---|---|---|
| 2 | E2E-388 | e2e/tests/rex5.spec.ts:56 |  |
| 3 | E2E-388 | e2e/tests/rex5.spec.ts:61 ; e2e/tests/rex5.spec.ts:64 |  |
| 4 | E2E-389 | e2e/tests/rex5.spec.ts:80 |  |
| 6 | E2E-392 | e2e/tests/rex5.spec.ts:137 ; e2e/tests/rex5.spec.ts:142 |  |
| 16 | E2E-337-r1 | e2e/tests/lot6a.spec.ts:82 |  |
| 17 | E2E-390 | e2e/tests/rex5.spec.ts:98 |  |
| 18 | E2E-343-r2 | e2e/tests/lot6a.spec.ts:240 |  |
| 19 | E2E-343-r2 | e2e/tests/lot6a.spec.ts:244 |  |
| 20 | E2E-343-r2 | e2e/tests/lot6a.spec.ts:240 |  |
| 21 | E2E-339-r1 | e2e/tests/lot6a.spec.ts:116 |  |
| 24 | E2E-391 | e2e/tests/rex5.spec.ts:124 |  |
| 25 | E2E-391 | e2e/tests/rex5.spec.ts:127 |  |
| 26 | E2E-395-r1 | e2e/tests/rex5.spec.ts:222 |  |
| 27 | E2E-395-r1 | e2e/tests/rex5.spec.ts:225 |  |
| 28 | E2E-5-r1 | e2e/tests/lot1.spec.ts:75 |  |
| 29 | E2E-395-r1 | e2e/tests/rex5.spec.ts:229 |  |
| 32 | E2E-370 | e2e/tests/lot6d.spec.ts:160 ; e2e/tests/lot6d.spec.ts:163 |  |
| 33 | E2E-372 | e2e/tests/lot6d.spec.ts:244 |  |
| 35 | E2E-372 | e2e/tests/lot6d.spec.ts:265 ; e2e/tests/lot6d.spec.ts:269 |  |
| 37 | E2E-371 | e2e/tests/lot6d.spec.ts:204 ; e2e/tests/lot6d.spec.ts:206 |  |
| 40 | E2E-383 | e2e/tests/lot6f.spec.ts:93 ; e2e/tests/lot6f.spec.ts:110 | reprise (préparation) |
| 44 | E2E-304 | e2e/tests/lot4c.spec.ts:230 |  |
| 52 | E2E-384 | e2e/tests/lot6f.spec.ts:129 ; e2e/tests/lot6f.spec.ts:130 | reprise (préparation) |
| 53 | E2E-385 | e2e/tests/lot6f.spec.ts:170 ; e2e/tests/lot6f.spec.ts:173 |  |
| 54 | E2E-384 | e2e/tests/lot6f.spec.ts:139 ; e2e/tests/lot6f.spec.ts:148 | reprise (préparation) |
| 58 | E2E-393-r1 | e2e/tests/rex5.spec.ts:165 |  |
| 61 | E2E-377-r1 | e2e/tests/lot6e.spec.ts:96 |  |
| 79 | E2E-163 | e2e/tests/lot3d4.spec.ts:321 ; e2e/tests/lot3d4.spec.ts:324 | reprise (préparation) |
| 80 | E2E-143 | e2e/tests/lot3d3b.spec.ts:165 |  |
| 81 | E2E-148 ; E2E-143 | e2e/tests/lot3d3b.spec.ts:309 ; e2e/tests/lot3d3b.spec.ts:180 |  |
| 82 | E2E-196 ; E2E-198-r1 | e2e/tests/lot3f2.spec.ts:360 ; e2e/tests/lot3f2.spec.ts:426 |  |
| 83 | E2E-205 | e2e/tests/lot3f2.spec.ts:766 |  |
| 88 | E2E-406-r1 | e2e/tests/sortie.spec.ts:207 | reprise (préparation) |
| 91 | E2E-405-r1 | e2e/tests/sortie.spec.ts:184 |  |
| 93 | E2E-407 | e2e/tests/sortie.spec.ts:231 |  |
| 95 | E2E-408 | e2e/tests/sortie.spec.ts:275 |  |
| 98 | E2E-219 | e2e/tests/lot3g.spec.ts:512 |  |
| 99 | E2E-219 | e2e/tests/lot3g.spec.ts:521 |  |
| 100 | E2E-220 | e2e/tests/lot3g.spec.ts:553 |  |
| 101 | E2E-365 | e2e/tests/lot6c.spec.ts:457 ; e2e/tests/lot6c.spec.ts:459 |  |
| 102 | E2E-379 | e2e/tests/lot6e.spec.ts:195 |  |
| 106 | E2E-399 ; E2E-397 | e2e/tests/rex5.spec.ts:341 ; e2e/tests/rex5.spec.ts:281 |  |
| 108 | E2E-394 ; E2E-357 | e2e/tests/rex5.spec.ts:210 ; e2e/tests/lot6b.spec.ts:320 |  |
| 109 | E2E-348 | e2e/tests/lot6b.spec.ts:85 |  |
| 110 | E2E-349 | e2e/tests/lot6b.spec.ts:114 ; e2e/tests/lot6b.spec.ts:117 |  |
| 121 | E2E-396 | e2e/tests/rex5.spec.ts:258 ; e2e/tests/rex5.spec.ts:260 |  |
| 122 | E2E-396 | e2e/tests/rex5.spec.ts:267 |  |
| 123 | E2E-396 | e2e/tests/rex5.spec.ts:267 |  |
| 124 | E2E-398 | e2e/tests/rex5.spec.ts:300 |  |
| 134 | E2E-295 ; E2E-226-r1 | e2e/tests/lot4b-corr.spec.ts:148 ; e2e/tests/lot4b.spec.ts:271 | reprise (préparation) |
| 136 | E2E-234 | e2e/tests/lot4b.spec.ts:457 |  |
| 137 | E2E-237 | e2e/tests/lot4b.spec.ts:526 |  |
| 138 | E2E-233 | e2e/tests/lot4b.spec.ts:437 |  |
| 140 | E2E-400-r1 | e2e/tests/sortie.spec.ts:71 |  |
| 141 | E2E-400-r1 | e2e/tests/sortie.spec.ts:75 |  |
| 143 | E2E-401 | e2e/tests/sortie.spec.ts:89 |  |
| 144 | E2E-402-r1 | e2e/tests/sortie.spec.ts:112 |  |
| 148 | E2E-408 | e2e/tests/sortie.spec.ts:263 |  |
| 151 | E2E-323 (a) | e2e/tests/lot5d.spec.ts:106 |  |
| 152 | E2E-394 | e2e/tests/rex5.spec.ts:210 |  |
| 154 | E2E-231 | e2e/tests/lot4b.spec.ts:401 |  |
| 155 | E2E-231 | e2e/tests/lot4b.spec.ts:390 |  |
| 159 | E2E-412 | e2e/tests/devalidation-e.spec.ts:184 | reprise (préparation) |
| 161 | E2E-419 ; E2E-421 ; E2E-417 | e2e/tests/autrui-e.spec.ts:108 ; e2e/tests/autrui-e.spec.ts:139 ; e2e/tests/autrui-e.spec.ts:80 |  |
| 162 | E2E-424 | e2e/tests/autrui-e.spec.ts:190 |  |
| 163 | E2E-427 ; E2E-428 | e2e/tests/autrui-e.spec.ts:249 ; e2e/tests/autrui-e.spec.ts:283 |  |
| 164 | E2E-430 ; E2E-418 | e2e/tests/autrui-e.spec.ts:330 ; e2e/tests/autrui-e.spec.ts:97 |  |
| 171 | E2E-435 | e2e/tests/retouche-feuille.spec.ts:137 |  |
| 175 | E2E-452 | e2e/tests/garde-dialogue.spec.ts:304 |  |
| 177 | E2E-448-r2 ; E2E-451 | e2e/tests/garde-dialogue.spec.ts:210 ; e2e/tests/garde-dialogue.spec.ts:293 |  |
| 178 | E2E-459-r1 | e2e/tests/garde-dialogue-focus.spec.ts:158 ; e2e/tests/garde-dialogue-focus.spec.ts:169 |  |
| 179 | E2E-459-r1 | e2e/tests/garde-dialogue-focus.spec.ts:185 ; e2e/tests/garde-dialogue-focus.spec.ts:195 |  |
| 180 | E2E-458 ; E2E-457-r2 | e2e/tests/garde-dialogue-focus.spec.ts:126 ; e2e/tests/garde-dialogue-focus.spec.ts:42 |  |
| 1 | E2E-468 | e2e/tests/recette-auto-admin.spec.ts | automatisée (D-204) |
| 23 | E2E-469 | e2e/tests/recette-auto-admin.spec.ts | automatisée (D-204) |
| 30 | E2E-470 | e2e/tests/recette-auto-admin.spec.ts | automatisée (D-204) |
| 31 | E2E-471 | e2e/tests/recette-auto-admin.spec.ts | automatisée (D-204) |
| 34 | E2E-472 | e2e/tests/recette-auto-admin.spec.ts | automatisée (D-204) |
| 42 | E2E-473 | e2e/tests/recette-auto-admin.spec.ts | automatisée (D-204) |
| 43 | E2E-474 | e2e/tests/recette-auto-admin.spec.ts | automatisée (D-204) |
| 45 | E2E-475 | e2e/tests/recette-auto-admin.spec.ts | automatisée (D-204) |
| 56 | E2E-476 | e2e/tests/recette-auto-admin.spec.ts | automatisée (D-204) |
| 57 | E2E-477 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 59 | E2E-478 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 60 | E2E-479 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 62 | E2E-480 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 63 | E2E-481 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 64 | E2E-482 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 73 | E2E-483 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 74 | E2E-484 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 77 | E2E-485 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 87 | E2E-486 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 88 | E2E-487 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 89 | E2E-488 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 90 | E2E-489 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 92 | E2E-490 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 94 | E2E-491 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 96 | E2E-492 | e2e/tests/recette-auto-chefa.spec.ts | automatisée (D-204) |
| 97 | E2E-493 | e2e/tests/recette-auto-chefb.spec.ts | automatisée (D-204) |
| 103 | E2E-494 | e2e/tests/recette-auto-chefb.spec.ts | automatisée (D-204) |
| 104 | E2E-495 | e2e/tests/recette-auto-chefb.spec.ts | automatisée (D-204) |
| 107 | E2E-496 | e2e/tests/recette-auto-chefb.spec.ts | automatisée (D-204) |
| 125 | E2E-497 | e2e/tests/recette-auto-alice.spec.ts | automatisée (D-204) |
| 139 | E2E-498 | e2e/tests/recette-auto-alice.spec.ts | automatisée (D-204) |
| 145 | E2E-499 | e2e/tests/recette-auto-alice.spec.ts | automatisée (D-204) |
| 146 | E2E-500 | e2e/tests/recette-auto-alice.spec.ts | automatisée (D-204) |
| 147 | E2E-501 | e2e/tests/recette-auto-alice.spec.ts | automatisée (D-204) |
| 149 | E2E-502 | e2e/tests/recette-auto-alice.spec.ts | automatisée (D-204) |
| 156 | E2E-503 | e2e/tests/recette-auto-chefa-retour.spec.ts | automatisée (D-204) |
| 157 | E2E-504 | e2e/tests/recette-auto-chefa-retour.spec.ts | automatisée (D-204) |
| 158 | E2E-505 | e2e/tests/recette-auto-chefa-retour.spec.ts | automatisée (D-204) |
| 159 | E2E-506 | e2e/tests/recette-auto-chefa-retour.spec.ts | automatisée (D-204) |
| 160 | E2E-507 | e2e/tests/recette-auto-chefa-retour.spec.ts | automatisée (D-204) |
| 170 | E2E-508 | e2e/tests/recette-auto-admin-retour.spec.ts | automatisée (D-204) |
| 173 | E2E-509-r1 | e2e/tests/recette-auto-admin-retour.spec.ts | automatisée (D-204) |
| 174 | E2E-510 | e2e/tests/recette-auto-admin-retour.spec.ts | automatisée (D-204) |
| 176 | E2E-511 | e2e/tests/recette-auto-admin-retour.spec.ts | automatisée (D-204) |

## Sigles de la colonne Source

| Sigle | Sens |
|---|---|
| `L3-n` | Recette différée (lot 3), point n dans l'ordre de la section |
| `DO-x` | Défauts ouverts après REX-3b-r3 : (a) à (d) ; e à i pour la relecture REX-3b-r4 |
| `4b-RD` | Recette différée (4b) |
| `4b (n), 4b-corr (n), 4c (n), 5d (n), 6a (n), 6b (n)` | Défaut n des sections « Captures de … » correspondantes |
| `4c-RD-n` | Recette différée (4c), point n dans l'ordre de la section |
| `L6-6xn` | Recette différée du lot 6, sous-lot 6x, point n |
| `RX5-n` | Recette différée (REX-5), point n |
| `D172-n` | Recette différée (D-172), point n |
| `AUT-RD-n` | Recette différée (saisie pour autrui, D-184), point n |
| `RET-RD-n` | Recette différée (retouche de la Feuille de temps, D-186), point n |
| `GDL-RD-n` | Recette différée (garde des dialogues, D-188, D-190), point n |
| `D-xxx, SPEC …` | Décision ou section de SPEC.md d'où vient l'attendu |

## Non vérifiables avec le jeu de démonstration

Fichiers cités : `packages/api/src/demo/remplir.ts` (`remplir.ts`) et `packages/api/src/cli/demo.ts`. Les manipulations marquées sont à faire avant la ligne concernée ; elles modifient la base de démonstration.

| N° des lignes | Donnée manquante | Manipulation à l'écran |
|---|---|---|
| 22 | États vide, chargement et erreur de l'écran Équipes. Le vide demande zéro équipe : `remplir.ts:76-77` crée deux équipes et `:78-93` les affecte à quatre comptes. Chargement et erreur ne dépendent pas des données. | Vide : onglet Utilisateurs, « Modifier » chefa, chefb, alice et bob avec Équipe = « Aucune », puis supprimer les deux équipes (détruit le jeu : relancer `npm run demo` ensuite). Chargement et erreur : aucune. |
| 37 | Cellule du Plan de charge à écart négatif. `remplir.ts:84-93` ne donne aucune capacité (défaut 1 j/jour) ; `:144-147` et `:189-207` ne créent de surcharge qu'au niveau du jour. Lu en base : Alice, 11/2026, charge 10 j pour 21 j disponibles, écart +11 j ; aucun écart négatif. | Onglet Utilisateurs, « Modifier Alice », Capacité = 0,25 : disponible 5,25 j, écart négatif sur 11/2026. Si la valeur est refusée : à signaler (Non vérifiable). Remettre la capacité à 1 ensuite. |
| 120 | États chargement et erreur de Mes tâches : ne dépendent pas des données (l'état vide, lui, est vérifiable avec chefb, sans assignation : `remplir.ts:79-83`). | aucune |
| 122 | Jours fériés à venir. `remplir.ts` ne crée ni calendrier ni jour férié (aucun appel à `/api/calendriers`). Lu en base : « Calendrier par défaut » seul, 0 férié. | Admin, onglet Calendriers, détail « Calendrier par défaut », « Ajouter un jour férié » : 25/12/2026 « Noël » (ligne 28). |
| 123 | Même donnée absente (aucun férié). | Même écran : « Ajouter un jour férié », date 25/12/2026 ou postérieure, libellé laissé vide (le champ n'est pas `required`, `Calendriers.tsx` ; l'API met `libelle` à `''` par défaut, `calendriers.ts:27`). |
| 124 | Échec du chargement du calendrier : ne dépend pas des données. | aucune |
| 150, 151, 165 | Projet à code de 30 caractères et projet à code de 11 caractères. Les codes de `remplir.ts` sont DEMO-R, DEMO-S, DEMO-Q, DEMO-C, DEMO-M (`:99-103`, `:210-216`, `:230-234`, `:244-248`, `:254-258`), 6 caractères au plus. | chefa, Projets, « Nouveau projet » : code `ABCDEFGHIJKLMNOPQRSTUVWXYZ0123` (30 caractères) puis un second projet de code `PRJ-1234567` ; pour chacun, onglet Affectations : affecter Alice ; onglet Planning : créer une activité et « Assigner » à Alice. À faire avec chefa, avant les lignes d'Alice. Alice : saisir 0,5 le lundi 23/11 sur chaque nouvelle ligne, « Enregistrer » (nécessaire pour le badge de la ligne 156). |
| 166 | Total d'un jour supérieur à la capacité (Dépassement). `remplir.ts:299-328` impute 1 j au plus par jour et `:330` une seule imputation de 0,5 j : aucun total > 1 j. | Alice, Imputations, semaine 2026-11-23 : Cadrage lundi = 1,5, « Enregistrer » (non bloquant, SPEC 4b (5)), en fin des lignes d'Alice ; la ligne 166 (retour d'admin) la lit ensuite. |

## Couverture

Chaque point source, avec les lignes qui le couvrent. Aucun point sans ligne (contrôle fait par script lors de la rédaction).

### Recette différée (lot 3)
- `L3-1` : diagramme plus étroit à 1440 px (387 px visibles) → lignes 68
- `L3-2` : diagramme plus étroit à 1024 px (150 px visibles) → lignes 69
- `L3-3` : recalcul automatique → lignes 78, 79
- `L3-4` : clavier du Gantt → lignes 80, 81
- `L3-5` : menu contextuel et « Copier » → lignes 82, 83
- `L3-6` : chefb sur DEMO-S → lignes 98, 99, 100
- `L3-7` : colonnes tronquées et défauts ouverts listés → lignes 70, 71, 75
- `L3-8` : Planning : nom sur deux lignes à 1024 px → lignes 84
- `L3-9` : Planning : bouton d'affectation renvoyé à la ligne → lignes 85
- `L3-10` : Planning manuel : jours 17 à 31 hors vue à 1024 px → lignes 86

### Défauts ouverts après REX-3b-r3 (et relecture REX-3b-r4)
- `DO-a` : (a) Début, Fin, Charge hors vue à 1024 px → lignes 65, 71
- `DO-b` : (b) colonne Drapeaux vide à l'Accueil → lignes 64
- `DO-c` : (c) focus clavier des boutons-noms et des crayons (réserve visuelle) → lignes 66
- `DO-d` : (d) en-tête « Charge » coupé à 1440 px → lignes 67
- `DO-e` : r4 : en-têtes entiers à 1440 px → lignes 67
- `DO-f` : r4 : badge « Retard » lisible → lignes 72
- `DO-g` : r4 : ombre à gauche de Drapeaux à 1024 px (Gantt) → lignes 70
- `DO-h` : r4 : « Charge » tronqué en « Cl » à 1024 px (Gantt) → lignes 70
- `DO-i` : r4 : largeur du diagramme mesurée (387 px, 150 px) → lignes 68, 69

### Recette différée (4b)
- `4b-RD` : REX du porteur sur l'écran Feuille de temps → lignes 107, 125, 136, 137, 138

### Captures de 4b
- `4b (1)` : tableau qui déborde à 1024 px → lignes 126, 127
- `4b (2)` : barre d'outils sur deux lignes → lignes 128, 129
- `4b (3)` : message d'erreur de case sur 4 lignes → lignes 134
- `4b (4)` : colonnes de jour de largeur inégale → lignes 126, 127
- `4b (5)` : badge « Brouillon » et boutons désactivés → lignes 130, 131

### Captures de 4b-corr
- `4b-corr (1)` : points corrigés à vérifier à l'écran → lignes 126, 127, 128, 130, 134
- `4b-corr (2)` : barre d'outils à 1024 px (deux lignes) → lignes 129
- `4b-corr (3)` : boutons Enregistrer et Soumettre désactivés → lignes 131
- `4b-corr (4)` : « Assigné » et « Réel cumulé » serrés à 1024 px → lignes 132
- `4b-corr (5)` : case invalide : rouge sous l'anneau de focus → lignes 135

### Captures de 4c
- `4c (1)` : Voir : Assigné contre Réel cumulé → lignes 46
- `4c (2)` : Voir : « Dépassement » sans lien avec une ligne → lignes 166
- `4c (3)` : 1024 px : libellé de semaine sous les boutons → lignes 49
- `4c (4)` : Voir : lecture seule non indiquée → lignes 47
- `4c (5)` : titre de la confirmation Valider long → lignes 51
- `4c (6)` : badge de statut du dialogue Voir (corrigé : non étiré) → lignes 48

### Recette différée (4c, écran Validation, D-136)
- `4c-RD-1` : lundi − 7, chefa → lignes 59, 155
- `4c-RD-2` : lundi − 7, chefb → lignes 103
- `4c-RD-3` : lundi − 7, admin → lignes 42, 56
- `4c-RD-4` : lundi − 14, Bob « Validée » → lignes 43, 60, 154
- `4c-RD-5` : lundi − 14, Alice « Rejetée » et commentaire → lignes 45, 104, 138
- `4c-RD-6` : lundi, Alice brouillon → lignes 44

### Captures de 5d
- `5d (1)` : Feuille de temps 1024 px : colonne Activité réduite → lignes 133
- `5d (2)` : Validation 1024 px : badges Projets sur plusieurs lignes → lignes 49, 50
- `5d (3)` : alerte sans bouton de fermeture → lignes 167
- `5d (4)` : code tronqué non lisible (infobulle) → lignes 150
- `5d (5)` : badge de 30 caractères long à 1440 px → lignes 165
- `5d (6)` : alerte de refus conforme → lignes 167, 168
- `5d (7)` : code de 11 caractères entier → lignes 151
- `5d (8)` : code de 30 caractères coupé par une ellipse → lignes 150

### Captures de 6a
- `6a (1)` : Utilisateurs 1024 px : tableau qui déborde → lignes 8
- `6a (2)` : Utilisateurs 1440 px : Nom, Identifiant, Email sur deux lignes → lignes 7
- `6a (3)` : dialogue Nouvel utilisateur : boîte touchant haut et bas → lignes 10, 11
- `6a (4)` : liste Équipes : colonnes sans lien visuel → lignes 12, 13
- `6a (5)` : équipe vide affichée « — » comme Initiales → lignes 9
- `6a (6)` : Supprimer actif alors que l'équipe a des membres → lignes 15
- `6a (7)` : erreur de doublon éloignée du champ Nom → lignes 14
- `6a (8)` : états chargement, vide et erreur de Équipes → lignes 22

### Captures de 6b
- `6b (1)` : colonnes numériques alignées à gauche → lignes 111
- `6b (2)` : Début et Fin « — » sans indication → lignes 153
- `6b (3)` : aucune unité → lignes 112
- `6b (4)` : aucune mise en évidence du reste ni tri → lignes 113
- `6b (5)` : lignes non cliquables → lignes 114
- `6b (6)` : nom de projet absent (code seul) → lignes 115
- `6b (7)` : répartition des colonnes 1440 px / 1024 px → lignes 116, 117
- `6b (8)` : état vide sans icône ni suite à donner → lignes 105
- `6b (9)` : pied de menu : nom sans libellé de rôle → lignes 118
- `6b (10)` : titre de page seul → lignes 119
- `6b (11)` : états chargement et erreur → lignes 120

### Recette différée du lot 6 (D-164)
- `L6-6a1` : 6a : écran Équipes → lignes 12, 13, 14, 15, 16, 21
- `L6-6a2` : 6a : champ Équipe des utilisateurs → lignes 7, 9, 10, 18, 20
- `L6-6b1` : 6b : Mes tâches → lignes 105, 110, 117, 120
- `L6-6b2` : 6b : menu de la ressource → lignes 108, 109, 118
- `L6-6c1` : 6c : colonnes Vendu et Marge → lignes 73, 101
- `L6-6c2` : 6c : région Totaux → lignes 74
- `L6-6c3` : 6c : losange et écart de la date client → lignes 76
- `L6-6c4` : 6c : badge Client → lignes 77
- `L6-6c5` : 6c : noms tronqués à 144 px à 1440 px → lignes 75
- `L6-6d1` : 6d : Plan de charge → lignes 30, 31, 32, 38
- `L6-6d2` : 6d : filtres → lignes 33, 34, 35
- `L6-6d3` : 6d : surcharge → lignes 37
- `L6-6d4` : 6d : champ Mois en anglais dans Chromium → lignes 36
- `L6-6e1` : 6e : liste « Planning de » → lignes 61, 62, 63
- `L6-6e2` : 6e : lignes « Autre projet » → lignes 102
- `L6-6f1` : 6f : boutons « Exporter CSV » → lignes 40, 52, 53, 54
- `L6-6f2` : 6f : ouverture des fichiers dans un tableur français → lignes 41, 55
- `L6-6f3` : 6f : lien du Plan de charge sur deux lignes à 1024 px → lignes 39

### Recette différée (REX-5)
- `RX5-1` : onglets de l'écran Utilisateurs à 1440 px et à 1024 px → lignes 2, 4, 5
- `RX5-2` : passage d'un onglet à l'autre et relecture des données → lignes 3, 6, 16, 17, 19, 23, 24, 25
- `RX5-3` : page de détail d'un calendrier, « Retour aux calendriers », entrée « Utilisateurs » active → lignes 26, 27, 29, 58
- `RX5-4` : section « Mon calendrier » de Mes tâches (ressource et chef ressource ; jours travaillés, fériés à venir, états vide et erreur) → lignes 28, 106, 121, 122, 123, 124
- `RX5-5` : menus des trois rôles → lignes 1, 57, 97, 108, 152

### Recette différée (onglets, D-247)
- `ONG-1` : menu sans « Modèles » ni « Validation » (lignes 1, 57, 97) ; onglet « Modèles » de l'écran Projets (`/projets?onglet=modeles`), lecture seule pour le chef de projet ; onglets « Feuille de temps » et « Validation » de l'écran Imputations (`/imputations?onglet=validation&semaine=…`, semaine gardée au changement d'onglet), chef non ressource : validation seule, sans liste d'onglets ; anciennes adresses `/modeles` et `/validation` redirigées sans entrée d'historique ; à 1440 px et 1024 px → lignes 1, 42, 57, 59, 97, 103, 109

### Recette différée (D-172)
- `D172-1` : Feuille de temps avec une case modifiée : menu, logo, retour du navigateur, déconnexion, changement de semaine → lignes 139, 140, 141, 142, 143, 144, 145
- `D172-2` : Planning manuel avec une case cochée : Mois précédent, Mois suivant, Retour au projet, menu → lignes 87, 88, 89, 90, 91, 92
- `D172-3` : sans modification, ou après « Enregistrer » : aucune confirmation → lignes 93, 94, 146, 147
- `D172-4` : rechargement et fermeture de l'onglet → lignes 95, 96, 148, 149

### Recette différée (dévalidation, D-180)
- `DEV-RD-1` : boutons de la feuille validée de Bob (Voir, Dévalider) → lignes 156
- `DEV-RD-2` : confirmation, texte et « Annuler » → lignes 157, 158
- `DEV-RD-3` : succès de la dévalidation, statut et badge → lignes 159
- `DEV-RD-4` : revalidation, état rétabli → lignes 160

### Recette différée (saisie pour autrui, D-184)
- `AUT-RD-1` : menu et liste « Ressource » de l'administrateur : entrée « Imputations », message, titre, adresse → lignes 1, 161
- `AUT-RD-2` : saisie et enregistrement pour Alice par l'administrateur, valeur remise → lignes 162
- `AUT-RD-3` : garde de D-172 au changement de ressource → lignes 163
- `AUT-RD-4` : `ressource=` d'autrui ouvert par une ressource, ignoré → lignes 164

### Recette différée (retouche de la Feuille de temps, D-186)
- `RET-RD-1` : Activité lisible, en-têtes, aucun défilement à 1024 et 1280 px → lignes 133, 169
- `RET-RD-2` : liste « Ressource » stable au chargement, option « Choisir… » désactivée → lignes 170, 171

### Recette différée (garde des dialogues, D-188)
- `GDL-RD-1` : confirmation, « Annuler » (rester), « Abandonner » (quitter) → lignes 172
- `GDL-RD-2` : aucune confirmation sans modification → lignes 173
- `GDL-RD-3` : refus puis fermeture, envoi réussi → lignes 174, 175
- `GDL-RD-4` : dialogue à chargement asynchrone (Modifier le projet) → lignes 176
- `GDL-RD-5` : Rejeter gardé, Exporter sans garde → lignes 177
- `GDL-RD-6` : « Annuler » propre au formulaire : calendrier, jour férié, projet, Rejeter → lignes 178, 179
- `GDL-RD-7` : focus initial des confirmations sur « Annuler » → lignes 180


### Recette différée (mot-de-passe, D-254)

Non ajoutée au parcours ordonné ci-dessus : le lot est couvert par E2E-678 à E2E-681 et MDP-1 à MDP-5. À juger à la prochaine recette : lisibilité du bouton « Changer mon mot de passe » dans le pied de la barre latérale (1024 px et 1440 px) et de la page « Changez votre mot de passe ». Les mots de passe de démonstration (mot de passe = identifiant) restent valables ; aucun compte de démonstration n'a la case cochée.

### Recette différée (taux-2, D-260)

Non ajoutée au parcours ordonné ci-dessus : le lot est couvert par E2E-684 à E2E-695. À juger à la prochaine recette : lisibilité de la colonne « Taux du jour » et de la mention « (équipe) » ; la liste Utilisateurs à 1024 px défile horizontalement (la colonne est hors de la zone visible sans défilement) ; la croix « Fermer » des dialogues « Taux de l'équipe <nom> » et « Taux de <nom> » tient lieu de bouton « Fermer » (pas de bouton en pied).

## Recette droits (D-265, D-268)

Base : `npm run demo`, puis `npm run dev:demo` ; 1440 px. Couvert par LCH-1 à LCH-8, LDM-1 à LDM-15 et E2E-696 à E2E-706. Deux comptes sont créés à l'écran par l'administrateur au geste 1 (mot de passe au choix, case « Doit changer son mot de passe » décochée).

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| D1 | admin | Utilisateurs, « Nouvel utilisateur » : « Chef Z » (identifiant `chefz`, rôle « Chef de projet »), puis « Léa Leader » (identifiant `lea`, rôle « Leader métier », ressource planifiable) | La liste « Rôle » propose Administrateur, Chef de projet, Leader métier, Ressource ; la colonne Rôle affiche « Leader métier » pour Léa | OK | 2026-11-27 |
| D2 | chefz | Se connecter, ouvrir Projets | Message « Vous n'êtes chef d'aucun projet. L'administrateur désigne le chef dans Modifier le projet. » au-dessus de la liste ; chaque projet porte « Lecture seule » | OK | 2026-11-27 |
| D3 | chefb | Projets, ouvrir DEMO-Q (projet de chefa) | « Lecture seule » sur la ligne de DEMO-Q et en tête du projet ouvert ; aucun bouton d'écriture ; DEMO-S (son projet) sans mention | OK | 2026-11-27 |
| D4 | lea | Se connecter ; lire le menu ; ouvrir Pilotage | Menu sans « Utilisateurs » ; Pilotage avec l'onglet « Plan de charge » seul, sans « Coûts » | OK | 2026-11-27 |
| D5 | lea | Projets, ouvrir DEMO-Q, onglet Planning, « Modifier » une activité, changer le nom, « Enregistrer » ; puis onglet Gantt, menu « Colonnes » | Le nouveau nom s'affiche ; pas de « Lecture seule » ; le dialogue n'a ni « Charge vendue (j) » ni « Marge » ; le menu « Colonnes » n'a ni Vendu, ni Marge, ni Coût planifié, ni Coût réel ; pas de « Totaux du projet » | OK | 2026-11-27 |
| D6 | lea | Imputations, onglet « Validation », semaine du lundi − 7 (flèche « Semaine précédente » une fois depuis la semaine courante), « Valider la feuille de Bob », puis « Valider » | Message « Feuille validée. » ; Bob « Validée » | OK | 2026-11-27 |

## Recette notes (D-270, D-271)

Base : `npm run demo`, puis `npm run dev:demo` ; 1440 px. Couvert par NOT-1 à NOT-10 et E2E-707 à E2E-711. Les gestes 1 à 4 se jouent sur DEMO-R (chefa) ; la ressource du geste 5 est Alice.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| N1 | chefa | Projets, ouvrir DEMO-R, onglet Planning, « Modifier » une activité feuille ; champ « Notes » : saisir deux lignes (Entrée entre elles) ; « Enregistrer » | Le champ « Notes » est sous « Nom » ; le compteur « N / 500 » suit la saisie ; le dialogue se ferme sans erreur | | |
| N2 | chefa | Même dialogue : coller un texte de plus de 500 caractères | La saisie s'arrête à « 500 / 500 » | | |
| N3 | chefa | Onglet Gantt, menu « Colonnes » : cocher « Notes » | La colonne « Notes » (avant « Drapeaux ») est décochée tant qu'on ne la coche pas ; ensuite la note de l'activité tient sur une ligne, l'infobulle de la cellule montre le texte complet sur deux lignes ; les autres lignes sont vides | | |
| N4 | chefa | Accueil, menu « Colonnes » : cocher « Notes » ; cliquer le nom de l'activité, effacer le champ « Notes », « Enregistrer » | La colonne « Notes » de l'Accueil montre la note, puis la cellule devient vide après l'effacement | | |
| N5 | alice | Se connecter, ouvrir Mes tâches | Aucune note ni colonne « Notes », même pour une tâche dont l'activité en avait une | | |
| N6 | chefb | Projets, ouvrir DEMO-R (projet de chefa, lecture seule), Gantt, cocher « Notes » | La note est lue dans la colonne ; aucun dialogue de modification n'est proposé | | |

## Recette securite (D-272, D-273)

Couvert par SBOM-11 à SBOM-13, SECT-1 à SECT-5. Pas de jeu de démonstration, sauf S4.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| S1 | — | Lire la synthèse et le tableau de docs/securite.md, puis la section « Suites données » | 15 constats SEC-1 à SEC-15, un seul haut (SEC-1, corrigé) ; SEC-2 à SEC-15 en tête de docs/backlog.md ; SEC-2, SEC-3 et SEC-7 attendent une décision du porteur | OK | 2026-11-28 |
| S2 | — | `npm run sbom`, puis `git status` et chercher `@planersource/api`, `@planersource/engine`, `@planersource/web` dans sbom.cdx.json | Fichier inchangé ; les trois composants en version 1.2.0 (celle de package.json), `supplier` « planersource », référence `vcs` vers le dépôt public, propriété `planersource:interne` = `true` ; aucun `@planersource/…@0.0.0` | OK | 2026-11-28 |
| S3 | — | `npm run audit-securite`, puis `npm run lint:securite` | Audit : « found 0 vulnerabilities » pour l'exécution, code 0 ; l'audit complet liste seulement les failles modérées d'outillage (SEC-14). Lint : 0 erreur, avertissements seulement | OK | 2026-11-28 |
| S4 | admin | Installation Docker de test sur un volume de base neuf (docs/installation.md, sections 2 et 3) ; se connecter admin / admin | Page « Changez votre mot de passe », sans menu ; « admin » comme nouveau mot de passe refusé ; un autre de 12 caractères au moins accepté (D-274), puis l'Accueil s'affiche | OK | 2026-11-28 ; attendu périmé par D-322 (plus de longueur minimale) |
| S5 | admin | `npm run demo` puis `npm run dev:demo` (développement) ; se connecter admin / admin si la base de développement est vide, sinon un compte du jeu | En développement, aucun changement imposé au compte admin / admin (D-071 inchangé) | OK | 2026-11-28 |

## Recette securite-2 (D-274, D-275)

Couvert par SC2T-1 à SC2T-16 et E2E-712 à E2E-716. Base de démonstration (`npm run demo`, mots de passe de la section « Comptes »). À jouer par le porteur ; verdicts vides.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| S2-1 | alice | « Changer mon mot de passe » (barre latérale) : actuel `alice-demonstration`, nouveau `abcdefghijk` (11 caractères), confirmation identique ; puis `abcdefghijkl` (12) | Sous « Nouveau mot de passe », l'aide « 12 caractères au moins » ; 11 caractères : « Le mot de passe doit contenir au moins 12 caractères. », rien d'enregistré ; 12 : « Mot de passe changé. » | OK | 2026-11-28 ; attendu périmé par D-322 (plus de longueur minimale) |
| S2-2 | admin, puis chefb | Admin : projet DEMO-S, onglet Affectations, affecter Chef B, puis onglet Planning, assigner Chef B (2 j) à une activité. Chefb : Imputations, saisir 1 j sur cette activité, enregistrer, soumettre ; onglet Validation | Sur la ligne de Chef B : « Voir la feuille de Chef B » seul et la phrase « Votre feuille est validée par un autre valideur. » ; ni « Valider », ni « Rejeter », ni « Dévalider » ; la feuille d'une autre ressource garde ses boutons | OK | 2026-11-28 |
| S2-3 | chefb | Projet DEMO-S, onglet Affectations | Ligne de Chef B : colonne « Taux du jour » présente, mais pas de bouton « Modifier les taux de Chef B » ; la ligne d'une autre ressource affectée (par exemple Alice) a son bouton « Modifier les taux de Alice » | OK | 2026-11-28 |
| S2-4 | admin, puis un leader | Admin : créer un utilisateur « Léa Leader », rôle Leader métier, mot de passe de 12 caractères ; modifier « Charge vendue » d'une activité de DEMO-R ; lire l'onglet Historique de DEMO-R. Se connecter en leader, même onglet | Admin : une ligne `charge_vendue` (ancienne et nouvelle valeur) ; leader : les autres lignes de l'historique, aucune ligne `charge_vendue` | OK | 2026-11-28 |
| S2-5 | admin | Utilisateurs, « Nouvel utilisateur », mot de passe de 11 caractères, puis de 12 | Aide « 12 caractères au moins » ; 11 caractères : « Le mot de passe doit contenir au moins 12 caractères. », rien de créé ; 12 : l'utilisateur apparaît dans la liste | OK | 2026-11-28 ; attendu périmé par D-322 (plus de longueur minimale) |

## Recette absences (D-276, D-277)

Couvert par ABM-1 à ABM-12, CT-1 à CT-9, ABT-1 à ABT-13, CTT-1 à CTT-7, E2E-717 à E2E-725. Base de démonstration (`npm run demo`, mots de passe de la section « Comptes »). À jouer par le porteur ; verdicts vides.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| AB-R1 | alice | Imputations, onglet « Absences » ; « Nouvelle absence » : un mardi passé de la semaine courante ou précédente, Journée, Congé ; puis onglet « Feuille de temps » sur cette semaine | La ligne apparaît (Du, Au, « Journée », « Congé ») ; dans la feuille, la case de ce mardi est grisée et désactivée, infobulle « Absence (Congé) » | OK | 2026-11-28 |
| AB-R2 | alice | Nouvelle absence chevauchant la précédente (même jour, Matin) ; puis Matin et Après-midi d'un autre jour | Premier envoi : « Cette absence chevauche une autre absence. », dialogue ouvert ; matin puis après-midi du même jour acceptés | OK | 2026-11-28 |
| AB-R3 | chefa | Imputations, onglet « Absences » : liste « Ressource », choisir Bob, poser une Formation d’une journée sur un jour ouvré à venir où Bob a du travail planifié ; projet DEMO-R, Gantt, « Calculer » ; Accueil, « Planning de » Bob | La liste ne propose que les ressources des projets de chefa ; après le calcul, le jour est grisé sur le planning de Bob (infobulle « Absence (Formation) ») et aucune barre n'y porte de travail nouveau | OK | 2026-11-28 |
| AB-R4 | chefa | Projet DEMO-R, Planning : « Modifier l'assignation de Alice à Recette » (activité REGUL du jeu, en charge depuis le taux), puis « Assigner une ressource à » une activité non REGUL (ex. « Cadrage ») | Recette : case « Charge depuis le taux » cochée, « Charge assignée (j) » en lecture seule avec l'aide « Recalculée à chaque calcul : taux × capacité × jours ouvrés restants, absences déduites. » ; activité non REGUL : pas de case | OK | 2026-11-28 |
| AB-R5 | chefa, puis alice | Gantt de DEMO-R, colonne Ressources : infobulle d'Alice sur « Recette » ; alice pose un congé d'une journée sur un jour ouvré à venir de la fenêtre de Recette ; chefa « Calculer » de nouveau ; Mes tâches d'alice | La charge d'Alice sur Recette baisse de 0,4 j (taux 40 %, capacité 1) ; Mes tâches montre la même valeur | OK | 2026-11-28 |
| AB-R6 | admin | `GET /api/historique?entite=absence` (ou écran d'historique s'il existe), après AB-R1 à AB-R3 | Une entrée de création par absence posée, sans projet | OK | 2026-11-28 |

## Recette absences-suite (D-278, D-279)

Couvert par ASU-1 à ASU-6, CT-16, E2E-727 à E2E-730, E2E-725-r1. Base de démonstration (`npm run demo`, mots de passe de la section « Comptes »). À jouer par le porteur ; verdicts vides.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| AS-R1 | alice | Imputations, onglet « Absences » ; « Nouvelle absence » : Du 01/01/2027, Au 02/01/2028, Journée, Congé ; « Créer » | « Une absence dure au plus 366 jours. » dans le dialogue, resté ouvert ; aucune ligne ajoutée. Avec Au 01/01/2028 : absence créée | OK | 2026-11-28 |
| AS-R2 | chefa | Projet DEMO-R, onglet Gantt, colonne Ressources : clic sur Alice dans la ligne « Recette » (REGUL, charge depuis le taux) | Dialogue « Modifier l'assignation » : case « Charge depuis le taux » cochée, « Charge assignée (j) » en lecture seule avec l'aide ; modifier le taux et enregistrer : accepté, sans message « La charge est calculée depuis le taux. » | OK | 2026-11-28 |
| AS-R3 | chefa | Accueil, Gantt global, même clic sur « Recette » | Même dialogue, case cochée ; une activité non REGUL n'a pas la case | OK | 2026-11-28 |
| AS-R4 | alice, puis chefa | alice pose un congé d'une journée sur un jour ouvré du mois prochain ; chefa ouvre Pilotage, onglet « Plan de charge », sur ce mois, infobulle de la cellule d'Alice | Disponible réduit d'un jour (capacité 1) par rapport à avant le congé ; écart réduit d'autant ; même valeur dans la ligne « Disponible » de « Exporter CSV » | OK | 2026-11-28 |
| AS-R5 | alice, puis chefa | alice pose une demi-journée (Matin) sur un autre jour ouvré du même mois ; chefa relit la cellule | Disponible réduit de 0,5 j de plus | OK | 2026-11-28 |

## Recette absences-grille (D-280, D-281)

Couvert par AGT-1 à AGT-5, AGL-1 à AGL-6, E2E-731 à E2E-736, E2E-719-r1, E2E-720-r1, E2E-723-r1. Base de démonstration (`npm run demo`, mots de passe de la section « Comptes »). À jouer par le porteur ; verdicts vides.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| AG-R1 | chefa | Imputations, onglet « Absences » | Grille du mois courant, toutes les ressources actives triées par nom, sans sélection ; week-ends teintés ; légende sous la grille ; les absences d'Alice de la démonstration apparaissent (« F » le matin, « C » en journée) si elles tombent dans le mois | OK | 2026-11-28 |
| AG-R2 | chefa | Clic sur une case vide d'un jour ouvré d'Alice ; motif « Formation », « Créer » | Dialogue « Nouvelle absence » prérempli (Alice, la date, Journée) ; la case affiche « F », infobulle « Alice…, JJ/MM/AAAA, Formation, journée » | OK | 2026-11-28 |
| AG-R3 | chefa | Liste « Équipe » : « Développement » ; puis liste « Ressource » : Alice | Lignes réduites à l'équipe, puis à Alice ; l'adresse porte `equipe=` et `ressource=` | OK | 2026-11-28 |
| AG-R4 | chefa | « Mois suivant », « Mois précédent », « Ce mois » | Le tableau et l'adresse (`mois=`) changent ; 28 à 31 colonnes de jours ; à 1024 px, seule la zone des jours défile, la colonne « Ressource » reste figée | OK | 2026-11-28 |
| AG-R5 | chefa, puis alice | chefa : clic sur la case d'absence de la ressource d'un autre chef ; alice : onglet « Absences » | chefa : aucun dialogue, infobulle seule ; alice : sa liste d'absences habituelle, sans grille | OK | 2026-11-28 |

## Recette corrections-1 (D-283, D-284)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Couvert par COR-1 à COR-9, E2E-737, E2E-723-r2 et les révisions du lot. Base de démonstration (`npm run demo`, mots de passe de la section « Comptes »). À jouer par le porteur ; verdicts vides.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| COR-R1 | chefa | Imputations, onglet « Absences » ; survoler ou lire (lecteur d'écran) la case d'absence d'une ressource d'un autre chef | Nom « <Nom>, JJ/MM/AAAA, <Motif>, <portion>, non modifiable » ; clic et tabulation sans effet | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| COR-R2 | chefa | Même onglet, case d'absence d'Alice (sa portée) | Nom sans « non modifiable » ; clic : dialogue « Modifier l'absence » | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| COR-R3 | alice | Onglet « Absences » (liste de ses absences) ; Accueil, « Planning de » Alice | Toutes ses absences s'affichent comme avant ; jours grisés du planning inchangés | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| COR-R4 | alice | Onglet « Absences » : créer une absence de 367 jours (du 01/01/2027 au 02/01/2028) | Message « Une absence dure au plus 366 jours. », rien enregistré | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| COR-R5 | alice | Feuille de temps : saisir 1 j sur un jour d'absence en journée | Case désactivée « Absence (Congé) » ; aucune imputation enregistrée | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |

## Recette lisibilite (D-285, D-286)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Couvert par LIS-1 à LIS-6, E2E-738 à E2E-743 et les révisions du lot. Base de démonstration (`npm run demo`, mots de passe de la section « Comptes »). À jouer par le porteur ; verdicts vides.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| LI-R1 | admin | Accueil : lire les en-têtes du tableau, survoler le nom d'un projet | Pas de colonne « Code » ; ordre Nom, Début, Fin… ; le code du projet apparaît en infobulle | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| LI-R2 | admin | Accueil, « Planning de » une ressource : colonne Projet | Nom du projet seul, code en infobulle ; « Autre projet » inchangé | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| LI-R3 | admin | Pilotage, onglet « Plan de charge » : déplier une ressource | Lignes de projet en nom seul (code en infobulle) ; charges à 1 décimale ; infobulle de cellule à 2 décimales | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| LI-R4 | admin | Pilotage, onglet « Coûts » | Colonne Projet en nom seul, code en infobulle ; « Déplier <code> » inchangé | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| LI-R5 | admin | Utilisateurs, onglet « Équipes » | Colonne « Taux du jour » après « Membres » : taux de l'équipe aujourd'hui, « — » sans taux | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |

## Recette ordre-projets-1 (D-287, D-288)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Couvert par ORD-1 à ORD-6, ORP-1 à ORP-11, TRI-1-r1 et PROJ-3-r1. Pas d'écran de glisser dans ce lot (ordre-projets-2) : l'ordre se change en ligne de commande. Base de démonstration (`npm run demo`, puis `npm run dev:demo` ; la migration 023 est appliquée au démarrage). Dans un second terminal, ouvrir une session : `curl -s -c /tmp/ps.txt -H 'content-type: application/json' -d '{"identifiant":"admin","mot_de_passe":"<mot de passe>"}' localhost:3000/api/auth/login`. À jouer par le porteur ; verdicts vides.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| OP-R1 | admin | `curl -s -b /tmp/ps.txt localhost:3000/api/projets` | Chaque projet porte `rang` ; les racines sont numérotées 1 à n par priorité croissante puis code ; un sous-projet a son propre rang dans son parent | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| OP-R2 | admin | Accueil : « Calculer », noter les dates de deux projets racines qui partagent une ressource (A avant B) | La ressource sert d'abord le projet de plus petit rang | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| OP-R3 | admin | `curl -s -b /tmp/ps.txt -X PUT -H 'content-type: application/json' -d '{"parent_id":null,"ids":[<ids des racines, B avant A>]}' localhost:3000/api/projets/ordre`, puis Accueil, « Calculer » | 200 et la liste `{ id, rang }` ; après calcul, B passe avant A ; l'historique de B et de A montre le champ `rang` | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| OP-R4 | admin | Même `PUT` en omettant un projet racine ; même `PUT` avec la session d'un chef de projet | 422 puis 403 ; `GET /api/projets` : rangs inchangés | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| OP-R5 | admin | Gantt de A : « Modifier » une activité, Priorité 400 ; Accueil, « Calculer » | L'activité de priorité 400 passe devant les activités de B malgré le rang de A ; la priorité du projet (dialogue du projet) n'a plus d'effet | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |

## Recette ordre-projets-2 (D-289, D-290)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Couvert par ORP-12, ORP-13, ORE-1 à ORE-6, E2E-744 à E2E-748, ORD-2-r1. Écran de l'ordre des projets (Accueil, Projets). Base de démonstration (`npm run demo`, puis `npm run dev:demo`), sauf OR2-R5 sur la base du porteur.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| OR2-R1 | admin | Écran Projets : repérer deux racines frères ; boutons « Monter <nom> » et « Descendre <nom> » ; vérifier les boutons du premier et du dernier | L'ordre change à chaque clic et reste après rechargement ; « Monter » est désactivé pour le premier, « Descendre » pour le dernier | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| OR2-R2 | admin | Accueil : glisser la poignée « Déplacer <nom> » d'un projet sur un frère | Le projet se place avant le frère s'il vient d'en dessous, après s'il vient d'au-dessus ; même ordre dans l'écran Projets | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| OR2-R3 | chef de projet | Accueil et Projets | Même ordre que l'administrateur ; ni poignée ni boutons « Monter » et « Descendre » | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| OR2-R4 | admin | Dialogues « Nouveau projet » et « Modifier le projet » | Aucun champ « Priorité » ; l'enregistrement reste possible | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |
| OR2-R5 | admin (base du porteur) | Noter les dates de deux projets qui partagent une ressource ; « Monter » le second, Accueil « Calculer » ; puis mettre une activité du premier projet à la priorité 400 et « Calculer » | Après le premier calcul, le projet monté passe avant ; après le second, l'activité à 400 passe devant celles de priorité 500 malgré l'ordre des projets | | non jouée à la publication de 1.4.0 (D-291), ni à celle de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) |


## Recette imputation-future-1 (D-292, D-293)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Couvert par CT-17 à CT-20, IFU-1 à IFU-8, IFW-1, E2E-242-r1. API seulement : les cases des jours futurs restent désactivées à l'écran (lot imputation-future-2). Gestes d'API par un client HTTP connecté (ou la console du navigateur) sur la base du porteur ; date du jour = date réelle.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| IF1-R1 | ressource | `PUT /api/feuilles?semaine=<lundi de la semaine suivante>` avec 1 j sur le vendredi de cette semaine, sur une assignation à reste 5 j | 200, imputation écrite, reste à faire 4 j | | |
| IF1-R2 | ressource | Même appel avec 1 j le lundi qui suit le dimanche de la semaine courante + 52 semaines ; puis avec charge 0 ce jour-là | 422 `jour_trop_lointain`, rien d'écrit ; puis 200 sans écriture | | |
| IF1-R3 | ressource | Feuille de la semaine courante portant 1 j sur un jour postérieur à aujourd'hui : « Soumettre » (`POST /api/feuilles/<id>/soumettre`) ; remettre la charge future à 0 et soumettre à nouveau | 422 `imputation_future`, statut inchangé ; puis 200, statut « Soumise » | | |
| IF1-R4 | admin | Gantt d'un projet (assignation REGUL « Charge depuis le taux », taux 50 %, fenêtre de deux semaines), imputer 1 j à l'avance dans la fenêtre, « Calculer » | Charge = réel total + reste ; le réel futur est déduit du reste et le jour imputé n'a pas de travail planifié en plus | | |
| IF1-R5 | ressource | Créer par l'écran une absence en journée entière sur un jour futur déjà imputé | Message « Un de ces jours porte déjà des imputations. », absence non créée | | |

## Recette imputation-future-2 (D-294, D-295)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Couvert par CT-21, CT-22, IFW-2 à IFW-7, E2E-749 à E2E-755. Écran Feuille de temps (Imputations) ; compte ressource sauf mention ; date du jour = date réelle.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| IF2-R1 | ressource | Feuille de temps, semaine courante : regarder les en-têtes de jour après aujourd'hui | Chaque jour futur affiche « à venir » en gris sous son libellé, sur un fond teinté ; le jour d'aujourd'hui et les jours passés n'ont pas la mention ; les cases des jours futurs sont saisissables | | |
| IF2-R2 | ressource | Saisir 1 sur un jour de la semaine suivante, « Enregistrer » | « Feuille enregistrée. », reste à faire diminué de 1 | | |
| IF2-R3 | ressource | Après IF2-R2 : regarder « Soumettre » | Bouton désactivé ; texte « Soumission possible à partir du JJ/MM/AAAA. » (lendemain du jour imputé) à côté du bouton | | |
| IF2-R4 | ressource | Naviguer par « Semaine suivante » jusqu'à la borne (dimanche de la semaine courante + 52 semaines), puis ouvrir par l'adresse la semaine d'après (`?semaine=<lundi>`) | « Semaine suivante » désactivé sur la dernière semaine saisissable ; la semaine d'après s'affiche, toutes cases désactivées, infobulle « Au-delà de 52 semaines » | | |
| IF2-R5 | admin | Feuille de temps d'une ressource (liste « Ressource ») : saisir un jour futur, enregistrer | Mêmes cases, même « Soumettre » désactivé et même texte | | |

## Recette etale-2 (D-297, D-298)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Couvert par ETAL-1 à ETAL-13 (moteur), ETA-1 à ETA-15 (API). Base `npm run demo` puis `npm run dev:demo` ; compte chefa (chef de DEMO-R) ; L = lundi de la semaine où le jeu a été créé. Jeu : « Accompagnement » (mode ETAL, alice 1 j à 20 %) entre les jalons fixes « Mise en service » (vendredi L+4) et « Revue finale » (vendredi L+25). Écran inchangé au lot etale-2 : la colonne Mode affiche le code brut « ETAL », le dialogue d'activité ne connaît pas ce mode (constats pour etale-3, D-298) ; ne pas enregistrer le dialogue « Modifier l'activité » d'« Accompagnement ».

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| ET2-R1 | chefa | Gantt de DEMO-R, « Calculer », regarder la barre « Accompagnement » | Barre après « Mise en service » et avant « Revue finale », sans rouge ; mode affiché « ETAL » | | (D-301) De nouveau vrai : « Mise en service » au jeudi L+17 ; barre du vendredi L+18 au jeudi L+24, sans rouge (ETA-15-r2) |
| ET2-R2 | chefa | Gantt de DEMO-R : ouvrir le jalon « Mise en service », date validée au vendredi L+18, enregistrer, « Calculer » | « Accompagnement » commence le lundi L+21 (jour ouvré qui suit le jalon) ; barre rouge (« Retard ») : 4 jours à 20 % ne suffisent pas pour 1 j, le reste passe le vendredi L+25 | | (D-301) Avec la charge depuis le taux (D-299), la charge est recalculée à 0,8 j (4 jours à 20 %) : barre du lundi L+21 au jeudi L+24, sans rouge |
| ET2-R3 | chefa | Planning (ou Gantt) de DEMO-R : supprimer le jalon « Revue finale », confirmer | Refus dans le dialogue de confirmation, « Suppression refusée : elle enfreint une règle du planning. » ; le jalon reste. L'API renvoie « Borne de l'activité étalée « Accompagnement » » (code `borne_etalee`) ; affichage du nom à l'écran au lot etale-3 | | |
| ET2-R4 | chefa | Supprimer « Accompagnement », puis le jalon « Revue finale » | Les deux suppressions réussissent | | |

## Recette etale-3 (D-299, D-300)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Couvert par ETW-1 à ETW-11, E2E-756 à E2E-763. Base `npm run demo` puis `npm run dev:demo` ; compte chefa (chef de DEMO-R). Jeu : « Accompagnement » (mode ETAL, alice à 20 %, charge depuis le taux) entre les jalons fixes « Mise en service » et « Revue finale ».

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| ET3-R1 | chefa | Planning d'un projet : « Nouveau jalon » deux fois (type Fixe, deux dates), « Nouvelle activité », mode « Étalé entre deux éléments », choisir « Après » et « Avant », Créer ; assigner une ressource ; Gantt, « Calculer » | « Créer » inactif tant qu'une liste est vide ; l'activité est créée ; la barre est entre les deux jalons | | |
| ET3-R2 | chefa | Gantt : colonne « Planification » (menu « Colonnes »), barre de l'activité étalée, glisser la barre | Libellé « Étalé entre deux éléments » ; deux traits gris en pointillés (borne → barre, barre → borne) ; infobulle « Dates fixées par les bornes » ; la barre ne bouge pas et n'a pas de poignées | | |
| ET3-R3 | chefa | « Modifier l'activité » de l'activité étalée : bornes pré-remplies ; choisir « Dès que possible » ; revenir à « Étalé entre deux éléments » ; choisir « Dès que possible », Annuler | En quittant : listes disparues et texte « Les bornes (après …, avant …) seront retirées à l'enregistrement. » ; au retour : bornes rétablies ; Annuler : rien n'est modifié | | |
| ET3-R4 | chefa | Planning : supprimer le jalon « Après » d'une activité étalée, confirmer | Refus dans la confirmation avec le texte « Borne de l'activité étalée « <nom> » » ; le jalon reste | | |
| ET3-R5 | chefa | Démo, Gantt de DEMO-R, « Calculer » ; Planning : « Modifier l'assignation » d'alice sur « Accompagnement » | Case « Charge depuis le taux » cochée, « Charge assignée » en lecture seule ; la barre peut dépasser « Revue finale » (drapeau Retard, alice saturée) | | (D-301) La barre finit désormais avant « Revue finale », sans rouge (ET4-R1) |

## Recette etale-4 (D-301)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Couvert par ETA-15-r2, ETW-12 à ETW-14, E2E-764, E2E-765. Base `npm run demo` puis `npm run dev:demo` ; compte chefa (chef de DEMO-R) ; L = lundi de la semaine où le jeu a été créé. Jeu : « Mise en service » au jeudi L+17, « Revue finale » au vendredi L+25.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| ET4-R1 | chefa | Gantt de DEMO-R, « Calculer », barre « Accompagnement » ; Planning : « Modifier l'assignation » d'alice sur « Accompagnement » | Barre du vendredi L+18 au jeudi L+24, avant « Revue finale », sans rouge ; case « Charge depuis le taux » cochée, charge 1 j | | |
| ET4-R2 | chefa | Planning de DEMO-R : nouvelle activité « Prépa » en mode « Planning manuel », sans saisie ; « Modifier l'activité » d'« Accompagnement » : « Après » = « Prépa », Enregistrer ; Gantt, « Calculer » ; barre « Accompagnement » au clavier (zone du calendrier, flèches) ou inspecteur du navigateur | Nom annoncé (ou `aria-label`) commençant par « Accompagnement, du … au …, après Prépa, avant Revue finale » (puis les drapeaux, dont « retard ») ; aucun trait vers « Prépa » (sans barre), trait vers « Revue finale » présent. Aucun écran ne replie ni ne filtre une branche du Gantt d'un projet : cas le plus proche (D-301 (7) (iii)) | | |
| ET4-R3 | chefa | Planning de DEMO-R : « Nouvelle activité », « Activité parente » = « 2 Phase 1 », mode « Étalé entre deux éléments », ouvrir « Après » et « Avant » | « Phase 1 » absente des deux listes ; « Cadrage » et « Conception » présentes | | |
| ET4-R4 | chefa | Suite d'ET4-R3 : « Après » = « Cadrage », « Avant » = « Revue finale » ; puis « Activité parente » = « 2.1 Cadrage » | « Après » vidée, « Avant » garde « Revue finale », « Créer » inactif ; « Après » = « Mise en service » : « Créer » actif ; Annuler | | |

## Recette dep-projets-2 (D-304)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Non-régression des dépendances internes après le passage aux dépendances entre projets (moteur, API, migration 025) ; aucun écran nouveau (les liens entre projets se testent à l'écran au lot dep-projets-3). Couvert par DEPX-1 à DEPX-9, DEPX-E1 à DEPX-E6, DPA-1 à DPA-24, LIEN-13-r1, GANTT-1-r7. Base `npm run demo` puis `npm run dev:demo` (la migration 025 s'applique sans perte) ; comptes chefa (chef de DEMO-R) et admin.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| DP2-R1 | chefa | Gantt de DEMO-R, « Calculer » | Calcul sans erreur ; liens tracés comme avant : « Cadrage » → « Conception » (FD), « Cadrage » → « Maquette » (DD), « Conception » → « Intégration » (FF), « Cadrage » → « Recette », « Conception » → jalon, « Livraison » → jalon fixe | | |
| DP2-R2 | chefa | Planning de DEMO-R : « Modifier l'activité » de « Recette » ; section « Prédécesseurs » : ajouter « Maquette » en FD, Enregistrer ; rouvrir, supprimer ce prédécesseur, Enregistrer | Ajout puis suppression acceptés ; le Gantt montre puis ne montre plus le lien « Maquette » → « Recette » ; l'historique de DEMO-R porte la création et la suppression | | |
| DP2-R3 | chefa | Planning de DEMO-R : « Modifier l'activité » de « Cadrage » ; section « Prédécesseurs » : ajouter « Recette » (successeur de « Cadrage ») | Refus « Règle de planning non respectée » dans le dialogue ; rien n'est créé | | |
| DP2-R4 | admin | Projets : « Copier » DEMO-R avec les sous-projets, nouveau code ; ouvrir le Gantt de la copie, « Calculer » | Copie créée ; les six liens de DP2-R1 présents dans la copie, mêmes types ; calcul sans erreur ; DEMO-R inchangé | | |

## Recette dep-projets-3 (D-305)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Écrans des dépendances entre projets : repères du Gantt, liste « Projet » de « Prédécesseurs », flèche de l'Accueil, notification de copie. Couvert par DEPX-E7, DPW-1, E2E-766 à E2E-778. Le jeu de démonstration ne change pas : créer d'abord deux projets avec une activité chacun (par exemple « Étude amont » dans PDP-A, « Réalisation aval » dans PDP-B), chacun avec une ressource assignée.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| DP3-R1 | admin | Planning de PDP-B : « Modifier l'activité » de « Réalisation aval » ; section « Prédécesseurs » : liste « Projet » = « PDP-A — Projet amont », élément « Étude amont », « Ajouter un prédécesseur » ; fermer ; « Calculer » PDP-A et PDP-B | La liste « Projet » propose le projet courant puis les autres projets (ni modèle, ni projet clos) ; le prédécesseur apparaît sous « Projet amont (PDP-A) » ; calcul sans erreur | | |
| DP3-R2 | admin | Gantt de PDP-B, puis Gantt de PDP-A ; survoler les repères | PDP-B : petit triangle au début de la barre « Réalisation aval », infobulle « Après Étude amont (PDP-A), fin le JJ/MM/AAAA » ; PDP-A : triangle à la fin de « Étude amont », infobulle « Avant Réalisation aval (PDP-B) » ; aucune ligne ni flèche ajoutée | | |
| DP3-R3 | admin | Gantt de PDP-B : cliquer le repère ; passer le type en « Début → début (DD) », délai 2, Enregistrer | Dialogue « Modifier la dépendance » ; le Gantt se recharge, l'infobulle indique « début le … » | | |
| DP3-R4 | admin | Accueil, PDP-A et PDP-B dépliés | Flèche entre « Étude amont » et « Réalisation aval » ; aucun repère ; un clic sur la flèche n'ouvre rien | | |
| DP3-R5 | chefa (chef de PDP-A seulement) | Gantt de PDP-B : cliquer le repère | Repère et infobulle visibles ; aucun dialogue ne s'ouvre | | |
| DP3-R6 | admin | Gantt de PDP-B : repère, « Supprimer » avec confirmation ; puis recréer le lien (DP3-R1) et copier PDP-A (Projets, « Copier ») | Le repère disparaît après la suppression ; la copie de PDP-A affiche « 1 lien(s) vers un autre projet non copié(s) » ; la copie d'un projet sans lien entre projets n'affiche rien | | |

## Recette taille-affichage (D-306)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Affichage réduit (équivalent d'un zoom navigateur à 80 %) : texte 11, 12 et 16 px, lignes du Gantt de 26 px, barre de 13 px. Couvert par TAF-1 à TAF-3, E2E-779 à E2E-785 ; captures `e2e/captures/taille-affichage-*`.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| TA-R1 | chef | Fiche d'un projet, onglet Gantt, zoom Jour | Texte plus petit et lisible ; lignes du tableau et du calendrier alignées (26 px) ; barres fines, jalon en losange, flèches et trait du jour nets ; aucun chevauchement | | |
| TA-R2 | admin | Accueil, tout déplier | Poignée, « Monter », « Descendre », chevron et crayon tiennent dans la ligne sans la grandir ; barres alignées sur les lignes | | |
| TA-R3 | chef | Planning d'une ressource (Accueil, liste « Planning de ») | Lignes alignées sur les barres, colonnes lisibles, badges Drapeaux entiers, page sans défilement horizontal | | |
| TA-R4 | ressource | Feuille de temps, fenêtre de 1024 px de large | Toutes les colonnes visibles, cases de saisie intactes, pas de défilement horizontal de la page | | |
| TA-R5 | chef | Planning, « Modifier l'activité » | Dialogue lisible (titre 16 px, champs et boutons de 32 px de haut), aucun texte coupé | | |

## Recette hygiene-tests (D-307)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Lot de tests et d'outillage : un seul changement visible, aucun écran modifié. Couvert par E2E-786, E2E-787 (écrans) ; les autres tests ne touchent pas l'application.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| HT-R1 | ressource (ou administrateur pour une ressource) | Imputations, onglet « Absences » : « Modifier l'absence », mettre une fin à plus de 366 jours après le début, Enregistrer | Refus « Une absence dure au plus 366 jours. » dans le dialogue, qui reste ouvert ; après « Annuler » puis « Abandonner », l'absence de la liste est inchangée | | |
| HT-R2 | admin | Utilisateurs, onglet « Équipes » : bouton « Taux de <équipe> », modifier le taux du jour, « Fermer » | La colonne « Taux du jour » de la ligne de l'équipe affiche le nouveau montant sans recharger la page | | |
| HT-R3 | admin | Se déconnecter, puis se connecter normalement (identifiant et mot de passe) | Connexion acceptée, arrivée sur l'Accueil | | |

## Recette couverture-ecrans (D-308)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Un seul changement visible : les colonnes affichées du Gantt sont propres à chaque compte du navigateur. Le reste du lot est du test.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| CE-R1 | admin | Gantt d'un projet, menu « Colonnes » : cocher « Notes », se déconnecter, se connecter avec un autre compte (même navigateur), ouvrir le même Gantt | Le second compte voit les colonnes par défaut, sans « Notes » | | |
| CE-R2 | le même compte qu'en CE-R1 | Se reconnecter avec le premier compte | « Notes » est toujours cochée | | |
| CE-R3 | chef de projet | Accueil, ouvrir « Modifier l'activité » d'une activité, changer le nom, Enregistrer | Le nouveau nom apparaît dans l'Accueil et dans le Gantt du projet | | |
| CE-R4 | admin | « Modifier le projet », liste « Chef de projet » | Ni utilisateur inactif ni simple ressource ; administrateurs, chefs et leaders actifs proposés | | |
| CE-R5 | admin | « Modifier le projet » avec un OTP vide : choisir un parent à OTP, puis « Aucun parent » | L'aide « Hérité de <code> : <OTP> » suit le parent choisi avant l'enregistrement, puis disparaît | | |

## Recette focus-dialogues (D-309)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| FD-R1 | admin | Accueil avec deux projets : parcourir la page avec Tab, puis « Monter » sur le second projet | Tab ne s'arrête jamais sur la poignée « Déplacer » ; après « Monter », le message « Ordre enregistré. » s'affiche et l'ordre change | | |
| FD-R2 | admin | Écran Projets : glisser un projet sur un autre par sa poignée | L'ordre change et le message « Ordre enregistré. » s'affiche | | |
| FD-R3 | admin | Utilisateurs, onglet Équipes : « Supprimer » une équipe au nom long | La confirmation montre le titre et la croix bien séparés, la description sur une ligne ; Annuler la ferme | | |
| FD-R4 | admin | Utilisateurs : changer d'onglet au clavier, puis Projets : changer d'onglet (Projets, Modèles) | Le focus reste sur l'onglet choisi, dans les deux écrans | | |


## Recette feuille-1024 (D-310)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| FT-R1 | ressource | Feuille de temps, fenêtre à 1024 px | Colonnes Activité, Assigné et Réel cumulé lisibles, valeurs entières, aucun en-tête ne chevauche son voisin ; « 1 Tâche A » entier | | |
| FT-R2 | ressource | Saisir « abc » dans une case de jour et y rester | Bordure rouge nette, visible avec le contour de focus bleu, message d'erreur sous le tableau | | |
| FT-R3 | admin | Imputations, onglet Feuille de temps, rechargement | L'en-tête, la liste « Ressource » et les onglets ne bougent pas à l'arrivée de la liste | | |
| FT-R4 | admin | Choisir une ressource, puis « Choisir… » | Retour à l'état initial : adresse sans `ressource`, « Choisissez une ressource. » (administrateur ressource : retour sur sa propre feuille) | | |
| FT-R5 | admin | Saisir une valeur sans enregistrer, puis « Choisir… » | Confirmation « Abandonner les modifications ? » ; « Annuler » garde la ressource et la saisie ; « Abandonner » rétablit l'état initial | | |

## Recette dep-robustesse (D-311)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Base de démonstration (`npm run dev:demo`), lundi de la démo L.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| DR-R1 | chefa | DEMO-R, onglet Planning, « Modifier » une activité sous « Phase 1 » (ex. « Cadrage ») ; changer « Activité parente » vers une autre activité, sans enregistrer ; ouvrir la liste de « Prédécesseurs » | La liste ne propose ni le nouveau parent ni ses ancêtres (ni l'activité, ni ses parents actuels) ; « Enregistrer » déplace l'activité sous le nouveau parent | | |
| DR-R2 | chefa | DEMO-R, « Modifier » « Accompagnement » (étalée) ; choisir dans « Après » une activité racine, puis la prendre comme « Activité parente » | « Après » est vidée, « Enregistrer » inactif ; les listes « Après » et « Avant » ne proposent ni le nouveau parent ni ses ancêtres ; choisir une autre borne puis « Enregistrer » : accepté, le Gantt nomme la barre « …, après <borne>, avant Revue finale » | | Démo modifiée : `npm run demo` pour la recréer |
| DR-R3 | admin | Accueil, « Planning de » alice | La barre d'« Accompagnement » a pour nom (lecteur d'écran) et pour infobulle « … Accompagnement, du … au …, après Mise en service, avant Revue finale » / « Dates fixées par les bornes » ; les autres barres sans « après » | | |
| DR-R4 | admin | Accueil, « Planning de » alice, semaine du 18/01 (L+14) | « Préparation » (DEMO-S) n'a que 0,13 j le vendredi 22/01 : plafond de projet de la semaine atteint (4 jours ouvrés, absence du 19/01, sous-projet compté dans DEMO-R, surcharge d'« Essais » le 18/01) ; elle reprend le lundi 25/01 (D-311 (1)) | | Conforme à SPEC §4 et §5.4 |
| DR-R5 | chefa | DEMO-R, onglet Gantt : cliquer plusieurs fois de suite « Calculer » ou changer de zoom rapidement | Le Gantt affiche toujours l'état du dernier chargement, jamais une barre revenue à une ancienne position | | |

## Recette surcharge-accueil (D-312)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Base de démonstration (`npm run dev:demo`), lundi de la démo L.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| SA-R1 | admin | Accueil, Gantt global, zoom « jour » ; repérer l'activité « Essais » (DEMO-R, signalée « Surcharge » dans la colonne Drapeaux) | Des cases rouges (même couleur que dans l'onglet Gantt de DEMO-R) sont dessinées sur les jours en surcharge de la barre, aux trois zooms ; le nom accessible des barres est inchangé | | |
| SA-R2 | admin | Accueil : repérer un projet sans drapeau « Surcharge » (ex. un projet d'une autre équipe) | Aucune case rouge sur ses barres | | |
| SA-R3 | admin | Accueil : projet dont une activité d'un sous-projet porte le drapeau « Surcharge » (ex. « Préparation » ou « Essais » sous DEMO-S, selon le jeu de démonstration) | Les cases rouges du sous-projet apparaissent sous la ligne du sous-projet, comme dans son propre Gantt | | |
| SA-R4 | chefa | DEMO-R, onglet Planning, « Modifier » une activité : choisir un « Prédécesseur à ajouter » (ex. une activité d'une autre branche), puis changer « Activité parente » vers cette activité (ou un de ses descendants) | « Prédécesseur à ajouter » revient à « Choisir un élément » ; « Ajouter un prédécesseur » affiche « Choisissez un élément. » et ne crée aucune dépendance | | |
| SA-R5 | admin | Accueil, « Planning de » alice, survoler la barre d'« Accompagnement » (étalée) | Infobulle « Dates fixées par les bornes » ; la barre d'une activité ordinaire n'a pas d'infobulle | | |

## Recette priorites (D-313)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Base de démonstration (`npm run dev:demo`). L'activité « Accompagnement » de DEMO-R est à la priorité 100, posée à la création ; toutes les autres sont à 500.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| PR-R1 | admin | Projets, onglet « Priorités » | Une ligne : DEMO-R, « Accompagnement », priorité 100, dernière modification « — » (valeur posée à la création). L'adresse est `/projets?onglet=priorites` | | |
| PR-R2 | admin | DEMO-R, onglet Planning, « Modifier » une autre activité, Priorité 300, Enregistrer ; revenir à Projets, onglet « Priorités » | Deux lignes triées : « Accompagnement » (100) puis l'activité modifiée (300), dont la dernière modification est « <date du jour> par <nom de l'administrateur> : 500 → 300 » | | |
| PR-R3 | admin | Remettre la priorité 500 sur l'activité modifiée, puis sur « Accompagnement » ; onglet « Priorités » | Les lignes disparaissent ; message « Toutes les activités sont à la priorité par défaut (500). » | | |
| PR-R4 | chefa, chefb | Avec une priorité 300 posée par l'administrateur sur une activité de DEMO-R (chefa) et une sur une activité d'un projet de chefb : chaque chef ouvre l'onglet « Priorités » | chefa ne voit que la ligne de son projet, chefb que la sienne ; aucune ligne du projet de l'autre chef | | |
| PR-R5 | admin | Onglet « Priorités », cliquer sur le nom d'une activité | Le Gantt du projet s'ouvre (`/projets/<id>?onglet=gantt`, onglet « Gantt » actif) | | |

## Recette mes-taches (D-314)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Base de démonstration (`npm run dev:demo`). Alice a des tâches dans « Projet de démonstration » (DEMO-R) et « Sous-projet de démonstration » (DEMO-S) ; Bob dans DEMO-R et « Second projet » (DEMO-Q).

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| MT-R1 | alice | Se connecter (arrivée sur Mes tâches) | Un groupe par projet, chacun ouvert par un en-tête « <nom du projet> (<nombre de tâches>) », puis ses lignes ; le premier groupe est celui du projet dont la première tâche commence le plus tôt ; tous les groupes dépliés | | |
| MT-R2 | alice | Cliquer sur l'en-tête du premier groupe, puis le recliquer ; ensuite, Tab jusqu'à un en-tête, Entrée, puis Espace | Le clic replie le groupe (lignes masquées, chevron vers la droite), le second clic le déplie ; Entrée replie, Espace déplie ; l'autre groupe ne bouge pas | | |
| MT-R3 | alice | Replier un groupe, recharger la page (F5) | Le groupe est toujours replié, l'autre déplié | | |
| MT-R4 | alice, bob | Alice replie un groupe et se déconnecte ; Bob se connecte sur le même navigateur ; puis Alice se reconnecte | Bob voit tous ses groupes dépliés ; Alice retrouve son groupe replié | | |
| MT-R5 | alice | Lire les en-têtes de colonnes de Mes tâches | Activité, Début, Fin, Assigné, Réel, Reste ; plus de colonne Projet (le projet est dans l'en-tête de groupe) | | |

## Recette intermittents (D-315)

Aucun geste dans l'application : corrections de tests (E2E-577-r2, E2E-361-r2) et de l'outillage des bases de test (`scripts/lib/bases-worker.mjs`) seulement ; aucun comportement visible changé.

## Recette rex-accueil (D-316)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| RA-R1 | administrateur | Ouvrir l'Accueil | Sur chaque ligne de projet : la poignée « Déplacer », le chevron et le nom ; plus de flèches « Monter » ni « Descendre », plus de crayon « Modifier le projet » | | |
| RA-R2 | administrateur | À la souris, glisser la poignée d'un projet sur un autre projet de la même fratrie, puis ouvrir l'écran Projets | « Ordre enregistré. » s'affiche ; l'ordre des projets est le même dans l'écran Projets | | |
| RA-R3 | administrateur | Écran Projets : cliquer « Descendre » puis « Monter » sur un projet, glisser une poignée, Tab jusqu'à « Monter », Entrée, puis « Modifier <nom> » | Tout fonctionne, souris et clavier ; « Ordre enregistré. » à chaque réussite ; la modification du nom est prise en compte | | |
| RA-R4 | administrateur | Créer un projet avec une activité sans ressource, le voir dans l'Accueil, le Gantt du projet, l'onglet Planning, l'écran Projets (déplié), l'onglet Modèles (modèle sans assignation) et l'onglet Priorités (priorité ≠ 500) ; assigner une ressource à l'activité par « Assigner une ressource », puis relire | Avant : la ligne du projet et celle de l'activité sont en gris clair (tableau et fond de ligne du calendrier) ; après : plus de gris sur l'activité et sur son projet ; barres, week-ends, jours rouges inchangés | Règle modifiée par D-320 (ligne grisée = colonne Ressources vide ; voir GD-R1 à GD-R4). |
| RA-R5 | administrateur | Ajouter un jalon à un projet sans aucune assignation ; regarder l'Accueil et le Gantt du projet | Le projet est gris, le jalon ne l'est jamais | | |


## Recette plan-de-charge-detail (D-317)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| PD-R1 | administrateur | Pilotage, onglet « Plan de charge », liste « Vue » sur « Synthèse » ; déplier une ressource ; comparer à la version 1.4.0 (ou à l'export Synthèse d'avant) | Mêmes lignes et mêmes valeurs qu'avant le lot ; lignes de projet sans chevron | | |
| PD-R2 | administrateur | Choisir « Détail par activité », déplier une ressource, puis « Déplier <projet> de <ressource> » | Les activités du projet apparaissent sous lui, « <wbs> <nom> », charge par mois ; infobulle = code du projet ; la somme des activités est la charge du projet | | |
| PD-R3 | administrateur | Laisser « Détail par activité », se déconnecter, se reconnecter, revenir sur Pilotage ; puis se connecter avec un chef de projet dans le même navigateur | L'administrateur retrouve « Détail par activité » (tout replié) ; le chef voit « Synthèse » ; l'adresse ne porte pas la vue | | |
| PD-R4 | administrateur | « Exporter CSV » en Synthèse, puis en Détail par activité | `plan-de-charge-AAAA-MM.csv` identique à avant ; `plan-de-charge-detail-AAAA-MM.csv` avec, après chaque projet, une ligne « <code> · <wbs> <nom> » par activité | | |
| PD-R5 | leader métier | Pilotage : choisir « Détail par activité », déplier jusqu'à l'activité, exporter | Pas d'onglet « Coûts » ; aucun montant (€) à l'écran ni dans le fichier | | |

## Recette calcul-global (D-318)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.5.0 (D-319), ni à celle de 1.5.1 (D-321), ni à celle de 1.6.0 (D-328), ni à celle de 1.7.0 (D-347) : à jouer après la mise en production, verdicts à reporter ci-dessous.

Jeu de démonstration (`npm run demo`, puis `npm run dev:demo`). Comptes : administrateur, chefa (chef de DEMO-R), chefb (chef de DEMO-S, sous-projet de DEMO-R).

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| CG-R1 | chefb | Ouvrir le Gantt d'un projet, cliquer « Calculer » | Dialogue « Calculer le planning » sans cases ni « Tout cocher » ; phrase « Tous les projets ouverts sont recalculés (N projets). », N = nombre de projets ouverts, sous-projets compris (ni modèle ni projet clos) ; champ « Date de début du calcul » prérempli à la date du jour | | |
| CG-R2 | administrateur | Écran Projets : placer un projet A au-dessus d'un projet B qui partage une ressource avec lui ; ajouter à A une activité assignée à cette ressource ; ouvrir le Gantt de B, « Calculer » | A prend la ressource d'abord : les dates de B reculent d'autant ; le Gantt de A montre ses nouvelles dates sans calcul lancé depuis A | | |
| CG-R3 | chefa | Lire la mention près des boutons de zoom, sur le Gantt d'un projet puis sur l'Accueil ; lancer « Calculer » | « Dernier calcul : JJ/MM/AAAA à HH:MM, par <nom> » (ou « Aucun calcul ») ; après le calcul, date, heure et nom de chefa, sur le Gantt et sur l'Accueil | | |
| CG-R4 | chefa | Ouvrir le Gantt d'un projet, glisser une barre « Pas avant le » | Plus de case « Recalcul automatique » ; le bandeau « Planning à recalculer » s'affiche avec « Calculer » ; aucun calcul ne part seul | | |
| CG-R5 | chefb | Ouvrir le Gantt de DEMO-R (chefb n'en est pas le chef : « Lecture seule ») ; « Calculer » | Bouton « Calculer » visible, « Copier » absent ; le calcul est accepté (« Planning calculé. »), la mention porte le nom de chefb | | |

## Recette gris-direct (D-320)

Verdict : validée par le porteur le 2026-12-06 (D-398).

À jouer sur le jeu de démonstration (`npm run demo`, `npm run dev:demo`).

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| GD-R1 | administrateur | Ouvrir l'Accueil sur le jeu de démonstration | « Projet de démonstration » et « Phase 1 » sont grisés ; « Cadrage », « Conception » et « Maquette » sont blancs | OK | jouée par le porteur (2026-11-30, D-321) |
| GD-R2 | administrateur | Regarder les jalons dans l'Accueil et le Gantt du projet | Les jalons sont blancs, même sous une ligne grisée | OK | jouée par le porteur (2026-11-30, D-321) |
| GD-R3 | administrateur | Créer une activité sans ressource dans un projet (onglet Planning), regarder l'Accueil, puis lui assigner une ressource | L'activité est grisée, puis blanche après l'assignation ; le projet reste grisé | OK | jouée par le porteur (2026-11-30, D-321) |
| GD-R4 | administrateur | Ouvrir le Gantt du projet et l'écran Projets (déplié) | Même rendu que sur l'Accueil ; toutes les lignes de projet sont grisées, les activités selon leur colonne Ressources | OK | jouée par le porteur (2026-11-30, D-321) |

## Recette mdp-libre (D-322)

À jouer sur le jeu de démonstration (`npm run demo`, `npm run dev:demo`).

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| ML-R1 | administrateur | Utilisateurs, « Nouvel utilisateur » : nom, email, mot de passe « a » ; se déconnecter puis se connecter avec cet email et « a » | Aucune aide « 12 caractères » sous « Mot de passe » ; l'utilisateur est créé ; la connexion avec « a » aboutit | OK (essai global du porteur, 2026-12-02, D-328) | |
| ML-R2 | l'utilisateur créé | « Changer mon mot de passe » : actuel « a », nouveau « b », confirmation « b » ; se reconnecter avec « b » | « Mot de passe changé. » ; la connexion avec « b » aboutit, « a » est refusé | OK (essai global du porteur, 2026-12-02, D-328) | |
| ML-R3 | administrateur | Ouvrir « Nouvel utilisateur », « Modifier <nom> » et « Changer mon mot de passe » ; cocher « Doit changer son mot de passe » pour un utilisateur et se connecter avec lui | Aucune mention de « 12 caractères » dans ces écrans ni dans la page « Changez votre mot de passe » ; un mot de passe d'un caractère y est accepté | OK (essai global du porteur, 2026-12-02, D-328) | |

## Recette dialogue-activite (D-323)

À jouer sur le jeu de démonstration (`npm run demo`, `npm run dev:demo`).

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| DA-R1 | chef de projet | Gantt d'un projet : double-clic sur une activité assignée | « Modifier l'activité » s'ouvre sur trois onglets « Général », « Planification », « Charge » (« Général » ouvert) ; l'en-tête montre début et fin planifiés, charge assignée, réel, reste à faire et « Ouverte », lisibles sans défiler | OK (essai global du porteur, 2026-12-02, D-328) | |
| DA-R2 | chef de projet | Changer le nom (« Général ») et la priorité (« Planification »), puis un seul « Enregistrer » ; vider la priorité, revenir sur « Général » et « Enregistrer » | Un seul enregistrement pour les deux champs, nom et priorité à jour dans le Gantt ; priorité vidée : l'onglet « Planification » s'ouvre et « Priorité » a le focus, rien n'est enregistré | OK (essai global du porteur, 2026-12-02, D-328) | |
| DA-R3 | chef de projet | Onglet « Charge » : « Assigner une ressource », choisir une ressource et une charge, « Assigner » ; puis « Modifier l'assignation » | La ressource apparaît dans la liste, l'en-tête met à jour la charge assignée, le Gantt et l'onglet Planning la montrent ; le dialogue d'activité reste ouvert | OK (essai global du porteur, 2026-12-02, D-328) | |
| DA-R4 | chef de projet | Ouvrir une activité parente : lire l'en-tête et l'onglet « Charge » | En-tête : sommes de ses activités filles ; onglet « Charge » : « Une activité parente ne porte pas d'assignation. », ni liste ni bouton ; pas de « Charge vendue » | OK (essai global du porteur, 2026-12-02, D-328) | |
| DA-R5 | leader métier ; fenêtre étroite | Avec le compte leader : onglet « Charge » d'une activité ; réduire la fenêtre à 1024 px de large et parcourir les trois onglets | Le leader ne voit ni « Charge vendue (j) » ni « Marge » ; à 1024 px, aucun défilement horizontal dans les trois onglets, le dialogue garde la même hauteur d'un onglet à l'autre | OK (essai global du porteur, 2026-12-02, D-328) | |

## Recette reste-activite (D-324)

À jouer sur le jeu de démonstration (`npm run demo`, `npm run dev:demo`). Avant : une ressource impute 2 j sur une activité de 5 j (feuille de temps).

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| RE-R1 | chef de projet | « Modifier l'activité », onglet « Charge », « Modifier l'assignation » de la ressource ; « Reste à faire (j) » de 3 à 1, puis « Enregistrer » | « Réel » 2 j affiché ; en saisissant le reste, « Charge assignée (j) » passe à 3 ; après l'enregistrement, la liste et l'en-tête montrent 3 j, 2 j, 1 j | OK (essai global du porteur, 2026-12-02, D-328) | |
| RE-R2 | ressource | Mes tâches, puis Feuille de temps de la semaine de l'imputation | Mes tâches : reste 1 ; Feuille de temps : colonne « Reste à faire » en texte (1), aucun champ à saisir | OK (essai global du porteur, 2026-12-02, D-328) | |
| RE-R3 | chef de projet | Onglet « Charge » : « Activité finie », « Annuler » ; puis « Activité finie » et confirmer | « Terminer l'activité ? » avec « Les restes à faire passent à 0 et l'activité est close. » ; « Annuler » ne change rien ; confirmé : en-tête « Reste à faire » 0 j, charge = réel, « Close » ; « Annuler » ferme le dialogue sans demander d'abandonner ; la tâche disparaît de Mes tâches de la ressource | OK (essai global du porteur, 2026-12-02, D-328) | |
| RE-R4 | chef de projet | « Modifier l'assignation » d'une activité MAN, puis d'une assignation « Charge depuis le taux » ; sur une autre activité, charge saisie sous le réel | Champ « Reste à faire (j) » grisé, avec une infobulle qui dit pourquoi ; charge sous le réel : « La charge assignée ne peut pas être inférieure au réel. », dialogue ouvert, rien n'est enregistré | OK (essai global du porteur, 2026-12-02, D-328) | |
| RE-R5 | ressource, chef de projet | La ressource impute plus que la charge restante (réel au-delà de la charge) ; le chef rouvre le dialogue de l'activité | Reste à faire 0 ; la charge assignée a augmenté jusqu'au réel (charge = réel + reste) | OK (essai global du porteur, 2026-12-02, D-328) | |

## Recette reference (D-325)

À jouer sur le jeu de démonstration (`npm run demo`, `npm run dev:demo`), Pilotage, onglet « Écarts ».

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| RF-R1 | chef de projet | Choisir un de ses projets ; « Enregistrer une référence », nom « Initiale », « Enregistrer » | « Aucune référence pour ce projet. » avant ; le dialogue affiche la date du jour ; après : « Comparer à » vaut « Initiale (<date du jour>) », le tableau montre le projet, ses sous-projets et leurs éléments, écarts à 0 | OK (essai global du porteur, 2026-12-02, D-328) | |
| RF-R2 | chef de projet | Modifier le reste d'une assignation (« Modifier l'activité », onglet « Charge »), lancer le calcul, revenir dans « Écarts » | La ligne de l'activité montre la charge actuelle, l'écart en jours et en %, la nouvelle fin et l'écart de fin en jours ouvrés ; la ligne du projet suit | OK (essai global du porteur, 2026-12-02, D-328) | |
| RF-R3 | chef de projet | Enregistrer une deuxième version « Révisée », puis choisir « Initiale » dans « Comparer à » | « Révisée » choisie d'abord (écarts à 0) ; avec « Initiale », les écarts de RF-R2 reviennent | OK (essai global du porteur, 2026-12-02, D-328) | |
| RF-R4 | chef de projet | « Exporter (CSV) » | Fichier `ecarts-<code>-<date>.csv` ; une ligne « Total » par projet puis une par élément ; mêmes valeurs qu'à l'écran (« — » : champ vide) | OK (essai global du porteur, 2026-12-02, D-328) | |
| RF-R5 | leader métier, administrateur | Leader : Pilotage ; administrateur : « Supprimer la référence Révisée », « Annuler », puis confirmer | Leader : onglets « Plan de charge » et « Écarts », aucun montant, pas de bouton de suppression ; administrateur : « La référence Révisée sera supprimée définitivement. », « Annuler » ne change rien, confirmé : « Initiale » seule reste | OK (essai global du porteur, 2026-12-02, D-328) | |

## Recette suppression-utilisateur (D-326)

À jouer sur le jeu de démonstration (`npm run demo`, `npm run dev:demo`), compte administrateur sauf indication.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| SU-R1 | administrateur | Utilisateurs, « Modifier <ressource sans travail en cours> », « Supprimer <nom> », lire la confirmation, « Supprimer » | Confirmation « Supprimer définitivement <nom> ? » avec le rappel « (supprimé) » ; après confirmation, dialogue fermé, la ligne disparaît de la liste | OK (essai global du porteur, 2026-12-02, D-328) | |
| SU-R2 | administrateur | Même geste sur un chef de projet qui a un projet et du reste à faire | Refus dans la confirmation, qui reste ouverte : « <nom> ne peut pas être supprimé. », projets dont il est chef, reste à faire (j, activités), feuilles soumises ; rien n'est supprimé | OK (essai global du porteur, 2026-12-02, D-328) | |
| SU-R3 | administrateur | Changer le chef du projet, terminer l'activité (« Activité finie »), recommencer la suppression ; ouvrir Pilotage (plan de charge, Coûts) | Suppression acceptée ; son réel apparaît sous « <nom> (supprimé) » dans le plan de charge et dans Coûts | OK (essai global du porteur, 2026-12-02, D-328) | |
| SU-R4 | utilisateur supprimé, administrateur | Se connecter avec son ancien identifiant ; créer un utilisateur avec son ancien email | Connexion refusée (identifiants invalides) ; création acceptée | OK (essai global du porteur, 2026-12-02, D-328) | |
| SU-R5 | chef de projet ; administrateur | Chef : l'écran Utilisateurs est inaccessible ; administrateur : « Modifier » sur son propre compte | Aucun bouton « Supprimer » (chef : écran fermé ; administrateur : absent pour lui-même) | OK (essai global du porteur, 2026-12-02, D-328) | |


## Recette correctif-suppression (D-327)

À jouer sur le jeu de démonstration (`npm run demo`, `npm run dev:demo`), compte administrateur.

| N° | Compte | Geste | Résultat attendu | Verdict | Remarque |
|---|---|---|---|---|---|
| CS-R1 | administrateur | Créer une équipe et un utilisateur dans cette équipe ; le supprimer (« Modifier » puis « Supprimer ») ; onglet Équipes : « Supprimer <équipe> » | L'équipe est supprimée sans message de refus | OK (essai global du porteur, 2026-12-02, D-328) | |
| CS-R2 | administrateur | Même geste avec deux membres dont un seul supprimé | Refus « Cette équipe a des membres : retirez-les d'abord. » ; l'équipe reste | OK (essai global du porteur, 2026-12-02, D-328) | |
| CS-R3 | administrateur | Créer un calendrier, un utilisateur sur ce calendrier, le supprimer, puis supprimer le calendrier | Calendrier supprimé ; le calendrier par défaut reste | OK (essai global du porteur, 2026-12-02, D-328) | |
| CS-R4 | administrateur | Créer un second administrateur A, le connecter, créer un modèle ; revenir en administrateur de base : « Supprimer A » ; puis Projets, Modèles, « Modifier <modèle> », champ « Chef de projet » = administrateur de base ; supprimer A | Suppression de A refusée (« Chef des projets : <code> ») ; le champ Chef liste des administrateurs seulement ; après le changement, suppression acceptée | OK (essai global du porteur, 2026-12-02, D-328) | |

## Recette intermittents-2 (D-330)

Sans objet, aucun changement visible : le lot ne modifie que l'outillage de test (`scripts/lib/diagnostic-base.mjs`, `scripts/test/savegarde.test.ts`).

## Recette abandon-chargement (D-331)

Non jouée à la publication de 1.7.0 (D-347) : à jouer après la mise en production.

1. Ouvrir le Gantt d'un projet, puis changer d'écran tout de suite (clic sur « Projets » ou l'Accueil) : aucun message d'erreur ne s'affiche.
2. Ouvrir le Gantt d'un projet calculé : il s'affiche (barres et tableau).
3. Recharger l'Accueil (F5) : il s'affiche avec ses projets.


## Recette e2e-build (D-333)

Sans objet, aucun changement visible : le lot ne modifie que l'outillage des e2e (`e2e/global-setup.ts`, `e2e/vite-pile.config.ts`) ; le build livré garde son comportement (`__CONTROLES__` faux).

## Recette dette-1 (D-334)

Non jouée à la publication de 1.7.0 (D-347) : à jouer après la mise en production.

Seul le changement de « Comparer à » (onglet « Écarts » du Pilotage) est visible ; le reste du lot est du code mort retiré et des tests.

1. Pilotage, onglet « Écarts » : choisir un projet qui a deux références, puis, sans attendre, un autre projet : la liste « Comparer à » ne propose que les références du second projet, le tableau est celui du second projet, aucun message « Impossible de charger les écarts. ».
2. Choisir un projet, enregistrer une référence (« Enregistrer une référence ») : la nouvelle référence est choisie dans « Comparer à », le tableau s'affiche.
3. Choisir un projet sans référence, puis un projet avec références : « Aucune référence pour ce projet. » disparaît, la référence la plus récente est choisie.
4. Plan de charge, vue « Détail par activité » : déplier une ressource et un projet ; relire la capture `e2e/captures/plan-de-charge-detail-1440.png` : la ligne d'activité (24 px) est plus basse que celles de la ressource et du projet (33 px) ; dire si cela convient.

## Recette arretes-1 (D-338)

Sans objet : aucune modification visible (deux lectures d'API, fonctions pures et tests ; l'écran les lira au lot arretes-2).

## Recette arretes-2 (D-339)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.7.0 (D-347) : à jouer après la mise en production.

1. Pilotage, onglet « Plan de charge » : la bascule « Afficher » (Charge | Coût, Coût réservé aux droits de coût) change les valeurs sans recharger ; l'adresse porte `affichage=cout`. Il n'y a plus d'onglet « Coûts » ni de liste « Vue ».
2. Liste « Regroupement » : « Par ressource » (ressource, projet, activité) puis « Par projet » (projet, activité, ressource, ligne « Total ») ; « Tout déplier » ouvre les trois niveaux, « Tout replier » les ferme.
3. Par projet, « Colonnes » : cocher « OTP » (il apparaît après « Total de la période »), puis « Monter OTP » (il passe avant) ; « Rétablir l'affichage par défaut » le retire.
4. Se déconnecter puis se reconnecter : les colonnes choisies sont conservées ; un autre compte du même navigateur garde l'affichage par défaut.
5. « Exporter CSV » : le fichier `pilotage-AAAA-MM.csv` contient les lignes, colonnes et mois affichés (Par ressource ou Par projet, Charge ou Coût).
6. Ouvrir `/pilotage?onglet=couts&debut=AAAA-MM` : l'écran s'affiche en Coût, sans erreur.
7. (D-340) Charge, « Par ressource », « Exporter CSV » : dans le fichier, une ligne « Écart » suit chaque ligne « Disponible » (disponible − charge du mois, négatif si surcharge) ; l'écran n'a pas cette ligne ; en Coût ou « Par projet », le fichier n'en a pas.

## Recette arretes-3 (D-341)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.7.0 (D-347) : à jouer après la mise en production.

1. Pilotage, onglet « Arrêtés » (administrateur) : « Enregistrer un arrêté », nom « Fin novembre », date d'arrêté dans le passé : le dialogue se ferme, l'arrêté est choisi dans la liste « Arrêté » (« Fin novembre (JJ/MM/AAAA) »), l'en-tête dit « Arrêté au JJ/MM/AAAA, enregistré le … par … ».
2. Même onglet : la bascule « Afficher » Charge puis Coût relit le même arrêté (charge en jours, puis montants figés à la date d'arrêté) ; le regroupement « Par projet » et le menu « Colonnes » fonctionnent comme dans « Plan de charge ». Modifier ensuite une imputation ou un planning : l'arrêté ne bouge pas.
3. Enregistrer de nouveau le même nom (casse ignorée) : le dialogue reste ouvert avec « Vous avez déjà un arrêté de ce nom. » ; une date postérieure à aujourd'hui rend « Enregistrer » inactif.
4. « Exporter l'arrêté (CSV) » : fichier `arrete-AAAA-MM-JJ-<id>.csv`, une ligne par ressource, activité et mois, avec Vendu (j) et Écart à terminaison (j) ; « Exporter CSV » (barre des filtres) : fichier `arrete-<id>-AAAA-MM.csv` avec les colonnes affichées, « Vendu (j) » proposé en Coût seulement.
5. Se connecter comme chef de projet : l'onglet « Arrêtés » liste l'arrêté de l'administrateur, mais le tableau ne montre que ses projets ; il enregistre le sien (« Les projets dont vous êtes chef. ») et n'a pas de bouton de suppression. Leader métier : pas d'onglet « Arrêtés ».
6. Administrateur : « Supprimer l'arrêté <nom> », confirmation « Supprimer l'arrêté ? », « Supprimer » : l'arrêté le plus récent restant est choisi ; après le dernier : « Aucun arrêté. ».
7. (réserve D-341 (4) (v)) Un arrêté dont le périmètre n'a que des activités à vendu (aucune imputation ni travail planifié) est listé mais l'onglet affiche « Impossible de charger l'arrêté. » ; il reste supprimable.

## Recette rex-imputations (D-342)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.7.0 (D-347) : à jouer après la mise en production.

1. Se connecter comme ressource, Imputations, Feuille de temps : l'en-tête est « Planifié (semaine) » (plus « Assigné ») ; la valeur est le travail que le dernier calcul a planifié cette semaine pour la ligne, « 0 » s'il n'y en a pas. Changer de semaine : la valeur suit.
2. Même écran : au-dessus de chaque activité, des lignes grises en lecture seule donnent le projet puis les activités parentes (indentées) ; les activités sœurs partagent leur parent, qui n'apparaît qu'une fois ; un sous-projet apparaît seul, sans son projet parent. Aucune case ni valeur sur ces lignes.
3. Connecté comme chef de projet, Imputations, Validation, « Voir la feuille de <ressource> » : le dialogue montre la même colonne et les mêmes lignes grises.
4. Connecté comme ressource, onglet « Absences » : la grille du mois n'a que votre ligne, sans listes « Équipe » ni « Ressource ». Cliquer sur une case vide d'un jour travaillé : « Nouvelle absence » prérempli ; « Créer » : la case se remplit (C, F ou A).
5. Cliquer sur la case d'absence : « Modifier l'absence », changer le motif, « Enregistrer » ; puis « Supprimer » avec confirmation : la case redevient vide.
6. Recréer une absence d'une journée, ouvrir la Feuille de temps de la semaine : la case de ce jour est désactivée, infobulle « Absence (<motif>) ».

## Recette rex-chemins (D-343)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Non jouée à la publication de 1.7.0 (D-347) : à jouer après la mise en production.

1. Accueil, liste « Planning de », choisir une ressource qui a des activités sous des activités parentes : avant chaque activité, des lignes grises (sans valeur, sans lien) donnent le projet puis les activités parentes, indentées ; les activités sœurs sont réunies sous leur parent, qui n'apparaît qu'une fois, même si leurs dates sont éloignées ; un sous-projet a sa propre ligne grise, sans son projet parent.
2. Même écran : les barres du calendrier restent alignées sur leurs activités (aucune barre en regard d'une ligne grise) ; revenir à « Tous les projets » : l'Accueil est inchangé.
3. Pilotage, « Par ressource », « Charge » : déplier une ressource puis un projet : les activités parentes apparaissent en lignes grises vides entre la ligne de projet et leurs activités, sans répéter le projet ; « Tout déplier » puis « Tout replier » : les lignes grises suivent leurs activités.
4. Pilotage, « Par projet » : mêmes lignes grises sous la ligne de projet ; ajouter des colonnes par le menu « Colonnes » : elles restent vides sur les lignes grises ; le « Total » et les valeurs des activités sont inchangés.
5. Basculer sur « Coût » : mêmes lignes grises, aucun montant dessus ; l'onglet « Arrêtés » affiche un arrêté sans lignes grises (la photo ne garde pas la hiérarchie).
6. « Exporter CSV » (tableau et arrêté) : les fichiers ne contiennent aucune ligne de chemin. Connecté comme leader métier : lignes grises en « Charge », aucun montant.

## Recette demo-bl (D-351)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Préparation : `npm run demo:bl`, puis `npm run dev:demo:bl` ; se connecter en `admin` / `admin` (autres comptes : `chef1`, `chef2`, `leader`, mot de passe `<identifiant>-demonstration`).

1. Projet BL1, onglet Gantt : trois activités Système, Logiciel, Validation de 5 sous-activités chacune (Validation de BL1 : 4, « Essais unitaires » supprimée) ; Système 90 %, Logiciel 69,2 %, Validation 10 % ; « Revue système » à 50 % ; les quatre premières sous-activités de Système sont closes ; fin du projet six mois après aujourd'hui ; aucun badge « Retard » ni « Surcharge », aucun lien rouge.
2. Pilotage, « Plan de charge », bascule « Coût », « Par projet » : BL1, BL2 et BL3 portent leur OTP (OTP-BL1 à OTP-BL3) ; les trois projets ont un vendu (564, 900, 1200 j) et un écart à terminaison positif (colonnes « Vendu (j) » et « Écart à terminaison (j) »).
3. Pilotage, « Bilan à date » : deux bilans nommés « Bilan AAAA-MM » (D-362), aux fins des deux derniers mois ; ouvrir le plus récent : réalisé de BL1 et de BL2, aucun badge « planning non recalculé ».
4. Pilotage, « Analyse des écarts », comparer BL1 à « Initiale » (D-362) : charge 540 → 517 (−23), « Essais unitaires » retirée, « Intégration » +10 j, aucune activité nouvelle, fin inchangée ; comparer BL2 à « Initiale » : aucun écart de charge ni de fin.
5. Imputations, « Validation » (connecté en `chef1`, puis `chef2`) : toutes les semaines jusqu'à la semaine dernière sont validées ; Feuille de temps d'une ressource (`sys1`) : la semaine en cours est en brouillon.
6. Connecté en `leader` : mêmes projets en lecture ; aucun montant ni colonne de coût.

## Recette aide-pilotage (D-352)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Préparation : `npm run demo:bl`, puis `npm run dev:demo:bl` ; se connecter en `admin` / `admin` (leader : `leader` / `leader-demonstration`).

1. Pilotage, « Plan de charge » : un bouton « ? » est le dernier de la barre des filtres, après « Exporter CSV » ; clic : un encadré « Plan de charge » s'ouvre sous le bouton avec le texte d'aide (charge ou coût sur 12 mois, renvoi vers Bilan à date).
2. Échap ferme l'encadré et le focus revient sur le bouton ; un nouveau clic sur le bouton le ferme ; un clic ailleurs sur la page le ferme aussi.
3. « Bilan à date » : le « ? » est en bout de la rangée de la liste « Bilan » ; l'encadré rappelle que les chiffres sont figés et que seul l'administrateur supprime un bilan. Changer d'onglet pendant qu'il est ouvert le ferme.
4. « Analyse des écarts » : le « ? » est en bout de la rangée « Projet », « Comparer à » ; l'encadré renvoie vers Bilan à date.
5. Réduire la fenêtre à 1024 px, ouvrir chaque encadré : il reste entièrement dans la fenêtre, la page ne défile pas en horizontal.
6. Connecté en `leader` : « ? » présent dans « Plan de charge » et « Analyse des écarts », pas d'onglet « Bilan à date ».

## Recette vues-1 (D-354)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Sans objet pour l'écran : le lot n'ajoute aucun écran (la liste « Vue » et les gestes arrivent avec vues-2). Gestes par l'API seulement (jeu `npm run demo:bl` puis `npm run dev:demo:bl`, connecté en `admin` ; `curl -b` avec le cookie de session, ou l'onglet Réseau du navigateur) :

1. `POST /api/modeles-vue` avec `{ "nom": "Ma vue", "affichage": "charge", "regroupement": "ressource", "colonnes": [] }` : 201, un objet de clés `id, nom, affichage, regroupement, colonnes, equipe, cree_le, modifie_le`, `equipe` null. Le même appel avec `"nom": "MA VUE"` : 422 « Nom déjà utilisé ».
2. `GET /api/modeles-vue` : la liste du compte, triée par nom sans tenir compte de la casse. Connecté en `leader`, la liste est vide (chacun ne voit que les siens).
3. `PATCH /api/modeles-vue/<id>` avec `{ "nom": "Ma vue 2" }` : 200, nom changé ; avec `{ "affichage": "cout", "regroupement": "projet", "colonnes": ["mesure.total"], "equipe": "aucune" }` : 200, contenu remplacé. Mélange des deux formes : 400.
4. `DELETE /api/modeles-vue/<id>` : 204 ; le relire : 404 « Modèle de vue introuvable ». Rôle ressource : 403 sur les quatre routes.
5. Supprimer un utilisateur (écran Utilisateurs) qui a un modèle : son modèle disparaît ; ceux des autres comptes restent.

## Recette vues-2 (D-355)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Jeu `npm run demo:bl` puis `npm run dev:demo:bl`, connecté en `admin`, écran Pilotage, onglet « Plan de charge » :

1. « Par projet », bascule « Coût », ajouter la colonne « OTP » au menu « Colonnes », choisir une équipe, puis « Enregistrer la vue », nom « Ma vue » : le dialogue se ferme, « Ma vue » est choisie dans la liste « Vue », les trois boutons « Renommer la vue Ma vue », « Mettre à jour la vue Ma vue » et « Supprimer la vue Ma vue » apparaissent, pas de « (modifiée) ».
2. Recharger la page : la liste « Vue » est sur « — Aucune — », les trois boutons ont disparu. Choisir « Ma vue » : l'adresse, la bascule, le regroupement, l'équipe et les colonnes reviennent comme enregistrés.
3. Changer le regroupement : « (modifiée) » apparaît juste après la liste. Changer seulement le mois : rien ne s'affiche. « Mettre à jour la vue Ma vue » : « (modifiée) » disparaît, le message « Vue Ma vue mise à jour. » s'affiche.
4. « Renommer la vue Ma vue » : le champ est prérempli ; un nom déjà pris donne « Vous avez déjà une vue de ce nom. » et le dialogue reste ouvert ; un autre nom renomme la vue, l'état « (modifiée) » est gardé.
5. « Supprimer la vue … » : confirmation « Supprimer la vue ? » ; après « Supprimer », la liste est sur « — Aucune — », les boutons disparaissent, le tableau ne change pas.
6. Connecté en `leader` avec une vue en Coût (le leader n'a pas la bascule Coût : la vue est créée par `POST /api/modeles-vue` avec `"affichage": "cout"` depuis sa session, comme à la recette vues-1) : la choisir affiche la Charge, sans message ni « (modifiée) ». À 1024 px, la page ne défile pas en horizontal, la barre des filtres passe à la ligne.

## Recette periode-1 (D-357)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Sans objet pour l'écran : le lot n'ajoute aucun écran (la liste « Période » arrive avec periode-2). Gestes par l'API seulement (jeu `npm run demo:bl` puis `npm run dev:demo:bl`, connecté en `admin` ; `curl -b` avec le cookie de session) :

1. `GET /api/charge?debut=2026-09&fin=2029-08` : 200, `mois` de 36 entrées de `2026-09` à `2029-08` ; sans `fin`, 12 entrées ; `fin=2029-09` (37 mois), `fin=2026-08` ou `fin=` : 400 « Données invalides ».
2. `GET /api/charge?debut=2026-09&fin=2026-09&mesures=oui` : un seul mois ; `mesures` inchangées (toute la vie du projet).
3. `GET /api/pilotage/export?debut=2026-09&fin=2028-08&affichage=charge&regroupement=ressource&colonnes=ressource.disponible,ressource.ecart` : fichier `pilotage-2026-09-2028-08.csv`, 24 colonnes de mois, en-têtes « Disponible (24 mois) » et « Écart (24 mois) » ; sans `fin`, `pilotage-2026-09.csv` et « (12 mois) ».
4. Le même export avec `&arrete=<id>` d'un arrêté de la liste : `arrete-<id>-2026-09-2028-08.csv` ; les mois sans disponible figé ont des champs vides, rien n'est recalculé.
5. `GET /api/arretes/<id>/export?fin=2028-08` : même fichier que sans `fin`.

## Recette periode-2 (D-358)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Jeu `npm run demo:bl` puis `npm run dev:demo:bl`, connecté en `admin`, Pilotage, onglet « Plan de charge » :

1. La liste « Période » propose « 12 mois » (choisie), « 24 mois », « 36 mois », « Personnalisée ». Choisir « 24 mois » : 24 colonnes de mois, l'adresse porte `fin=` (mois de départ + 23) ; « Total de la période » et, une fois cochés dans « Colonnes », « Disponible (24 mois) » et « Écart (24 mois) » portent sur les 24 mois ; « 12 mois » : `fin` disparaît de l'adresse, libellés « (12 mois) ».
2. « Mois suivant » et « Mois précédent » : le mois de départ et la fin avancent d'un mois, la durée est gardée ; changer le « Mois de départ » garde aussi la durée.
3. « Personnalisée » : « Mois de départ » devient « De », un champ « À » apparaît (prérempli du dernier mois affiché). Saisir un « À » valable (ex. 15 mois) : le tableau suit. Saisir un « À » avant « De », vide, ou 37 mois et plus : « Période invalide. » s'affiche, le tableau et l'adresse ne changent pas ; une saisie valable ensuite retire le message.
4. « Exporter CSV » avec 24 mois : fichier `pilotage-<debut>-<fin>.csv`, 24 colonnes de mois ; avec 12 mois : `pilotage-<debut>.csv`.
5. Onglet « Bilan à date » : pas de liste « Période », le tableau reste sur 12 mois ; revenir sur « Plan de charge » : la durée choisie est retrouvée (la fin a suivi les changements de mois).
6. Choisir un modèle de vue avec 24 mois : la période reste ; changer de période n'affiche pas « (modifiée) » ; changer le regroupement l'affiche. L'aide « ? » du Plan de charge parle de « la période choisie, 12 mois par défaut ».

## Recette dette-3a (D-360)

Verdict : validée par le porteur le 2026-12-06 (D-398).

1. Ouvrir le Pilotage, « Plan de charge », avec un réseau lent : la liste « Vue » et « Enregistrer la vue » sont grisées un court instant, puis actives ; un modèle de vue rattaché à une équipe, choisi ensuite, garde son équipe.
2. Onglet « Bilan à date », choisir un arrêté dont le premier mois de charge est postérieur au mois de départ (mois de départ un mois avant le premier mois) : dans la ligne « Disponible » de ce mois, « — » ; les mois suivants gardent leur valeur.
3. Même réglage, « Exporter CSV » avec les colonnes « Disponible » et « Écart » : champ vide pour ce mois dans les lignes « Disponible » et « Écart » et dans les deux colonnes ; les mois figés sont inchangés.

## Recette dette-3b (D-361)

Sans objet : aucun effet visible dans l'application (retrait de modules de lecture et d'export des anciennes routes, déjà en 404 depuis D-345 ; tests seulement).

## Recette accueil-client (D-370)

Verdict : validée par le porteur le 2026-12-06 (D-398).

1. Jeu de démonstration (`npm run demo`, `npm run dev:demo`), connecté en administrateur : Accueil, projet DEMO-R déplié. Le jalon à date client antérieure à sa date planifiée a un losange en contour de couleur d'alerte à gauche du jalon, un écart « +N j » à droite et le badge « Client » dans la colonne Drapeaux (colonne cochée dans « Colonnes »).
2. Survoler le badge : infobulle « Engagement client dépassé ». Le nom accessible du jalon (lecteur d'écran ou inspecteur) donne la date client et l'écart.
3. Ouvrir le jalon (clic sur son nom), choisir une date client postérieure à la date du jalon, enregistrer : sur l'Accueil, le losange passe à droite du jalon, devient neutre, l'écart est « −N j », le badge « Client » disparaît.
4. Cliquer le bouton de zoom « Jour », puis saisir une date client très lointaine : le calendrier s'étend jusqu'à elle, le losange reste visible.
5. Se connecter en `chefb` (affecté à DEMO-R en lecture seule) : sur l'Accueil, pour DEMO-R, aucun losange, aucun écart, aucun badge « Client ».
6. À 1440 et 1024 px : pas de défilement horizontal de la page, ligne à badge de même hauteur que les autres.

## Recette securite-3 (D-371)

Verdict : validée par le porteur le 2026-12-06 (D-398).

1. Installation Docker de test (`.env` du modèle, `NODE_ENV=production` par l'image) : `docker compose up -d --build`, puis `docker compose logs app` : l'avertissement « COOKIE_SECURE=0 en production : mots de passe et cookie de session circulent en clair… » figure avant le démarrage. Avec `COOKIE_SECURE=1` et `docker compose up -d` : plus d'avertissement.
2. Se connecter avec un mauvais mot de passe, puis avec le bon : `docker compose logs app | grep '"evenement":"connexion"'` montre deux lignes (identifiant saisi, adresse IP, `"resultat":"echec"` puis `"succes"`), sans le mot de passe ; aucun cookie de session en clair dans le journal (en-têtes absents depuis D-372). Six échecs de suite : une ligne `"resultat":"bloque"`.
3. Erreur 500 générique : sur une base de test, `docker compose exec db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "CREATE FUNCTION f() RETURNS trigger AS \$\$ BEGIN RAISE EXCEPTION 'essai'; END \$\$ LANGUAGE plpgsql; CREATE TRIGGER t BEFORE INSERT ON session FOR EACH ROW EXECUTE FUNCTION f()"`, puis se connecter : le navigateur reçoit `500 {"erreur":"Erreur interne"}` (outils de développement, onglet Réseau), sans « essai » ; le journal contient la ligne `"msg":"erreur interne"` avec « essai » et la pile. Retirer ensuite : `DROP TRIGGER t ON session; DROP FUNCTION f()`.
4. Rôle de l'application sur l'installation existante (docs/installation.md section 11) : sauvegarde, variables `POSTGRES_APP_USER` et `POSTGRES_APP_PASSWORD`, `docker compose up -d db`, script lancé deux fois : même fin de sortie, la 2e avec « 0 objet(s) transféré(s) » et « mot de passe inchangé ». `docker compose up -d` : l'application fonctionne, données présentes ; le contrôle de l'étape 6 affiche le rôle.
5. Sans les deux variables (retour arrière) : `docker compose up -d`, l'application se reconnecte avec `POSTGRES_USER`, rien d'autre ne change.

## Recette securite-3b (D-372)

Verdict : validée par le porteur le 2026-12-06 (D-398).

1. Installation neuve, mot de passe de gestionnaire : dans un dossier neuf, `.env` du modèle avec `POSTGRES_PASSWORD` généré par le gestionnaire de mots de passe (avec `@`, `:`, `/`, `#`, `$`, espace et une apostrophe), écrit entre apostrophes simples, apostrophe interne précédée de `\` (docs/installation.md section 2). `docker compose config | grep -A1 PGPASSWORD` montre la valeur exacte ; `docker compose up -d --build` : `db` `healthy`, `app` `Up`, connexion `admin` / `admin` dans le navigateur.
2. Même installation, `docker compose config | grep DATABASE_URL` : `postgres://planersource@db:5432/planersource`, sans mot de passe ; `docker compose logs app | grep -c '<un morceau du mot de passe>'` : 0.
3. Journal : une page chargée, `docker compose logs app | grep '"incoming request"' | tail -1` : méthode, URL, adresse IP, aucune clé `headers` ni cookie.
4. Mise à jour d'une installation existante sans toucher `.env` (mot de passe alphanumérique, données présentes) : `git pull`, `docker compose up -d --build` ; `app` `Up`, connexion avec un compte existant, projets et imputations présents.
5. Avec le rôle d'application, mot de passe aussi difficile (installation neuve, section 11) : le contrôle de l'étape 6 de la section 11 affiche `POSTGRES_APP_USER`.

## Recette fuseau (D-375)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Prérequis : `TZ=Europe/Paris` dans `.env` (ou `TZ=Europe/Paris npm run dev`), application lancée ; horloge système réglée à 0 h 30 heure de Paris (ou, pour le navigateur, l'outil de développement « Capteurs » : fuseau Europe/Paris).
1. Gantt d'un projet calculé : le trait « aujourd'hui » est à la date du jour de Paris, pas à la veille.
2. Feuille de temps : la semaine affichée par défaut est la semaine en cours de Paris (le dimanche à 0 h 30, c'est déjà la semaine suivante).
3. Pilotage, onglet « Bilan à date » : la date d'arrêté préremplie est celle de Paris, et celle du lendemain est refusée.
4. Gantt, bouton « Calculer » : « Date de début du calcul » est la date de Paris.
5. Export des coûts d'un projet : le nom du fichier porte la date de Paris.
6. Sans `TZ` (ligne retirée, application relancée), à 0 h 30 heure de Paris : le serveur retombe sur la date UTC de la veille (comportement d'avant).

## Recette param-1 (D-376)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Prérequis : application lancée (`npm run dev:demo`), connexion en administrateur ; un second navigateur (ou fenêtre privée) pour les autres rôles et l'écran de connexion.
1. Menu : l'entrée « Paramètres » suit « Utilisateurs » ; un chef de projet ou une ressource ne la voit pas, et `/parametres` le renvoie vers « / ». Rubrique « Organisation » : saisir un nom, « Enregistrer » : « Paramètres enregistrés. », l'onglet du navigateur devient « <nom> · PlanerSource », la barre latérale et l'écran de connexion (fenêtre privée) montrent le nom ; le vider rétablit « PlanerSource ».
2. Logo : envoyer un PNG, JPEG ou WebP (500 Ko au plus) dans « Logo (fond clair) » : l'aperçu, la barre latérale et l'écran de connexion l'affichent ; un SVG ou un fichier trop lourd est refusé avec le message de la rubrique, sans rien changer ; « Retirer la variante sombre », puis « Rétablir l'organisation par défaut » (confirmation ; D-405, remplace « Rétablir le logo PlanerSource ») : le logo PlanerSource revient et le nom est effacé.
3. Monnaie : choisir « USD », « Enregistrer » : l'avertissement « Changer la monnaie ne convertit pas les montants. » est affiché ; les taux (Utilisateurs, dialogue d'une ressource : « Montant ($US) »), les montants du Gantt et du Pilotage (mode Coût) portent « $US ». Un bilan enregistré avant le changement garde « € » (Pilotage, « Bilan à date », et son export CSV), un bilan enregistré après porte « $US ». Remettre « EUR » : écrans et exports comme avant.
4. Bandeau : saisir un texte (compteur « N / 150 ») et une date « Afficher jusqu'au » : l'aperçu apparaît ; un autre rôle voit le texte à droite du titre de chaque écran, sur une seule ligne (coupé avec « … » si long, texte complet au survol), sans que la hauteur du bandeau de titre change (essayer à 1440 et 1024 px) ; il est absent de l'écran de connexion. Date de fin passée : le bandeau disparaît chez l'autre rôle après rechargement ; vider le texte le retire.
5. Garde de sortie : modifier un champ sans enregistrer, cliquer « Utilisateurs » : « Abandonner les modifications ? » ; « Annuler » reste sur l'écran avec la saisie, « Abandonner » part sans rien enregistrer.
6. Favicon : l'onglet affiche le symbole PlanerSource (jamais le logo envoyé). `LOGO-NOTICE.md` est à la racine du dépôt, et le README y renvoie.

## Recette param-2 (D-378)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Prérequis : application lancée (`npm run dev:demo`), connexion en administrateur ; un second navigateur (ou fenêtre privée) pour un autre rôle et l'écran de connexion.
1. Rubrique « Couleurs » (Paramètres) : six champs (texte `#RRGGBB` et sélecteur liés) ; modifier « Barre latérale » : l'aperçu change aussitôt, l'application ne change pas ; cliquer le thème « Vert » : les six champs et l'aperçu passent au vert, rien n'est enregistré ; « Enregistrer » : « Paramètres enregistrés. », la barre latérale, le bandeau de titre, le bouton principal et le logo (variante sombre) passent au vert sans rechargement ; un autre rôle les voit après rechargement.
2. Gantt d'un projet calculé : barres de projet et d'activité parente pleines à la couleur « Barres du Gantt », activités à contour et part réalisée de cette couleur (fond clair), fond des lignes de projet et de parent à la couleur « Lignes de groupe » ; retards et surcharges restent rouges.
3. Contraste : saisir `#7B7B7B` dans « Barre latérale » : « Le texte de la barre latérale manque de contraste (4,2:1, 4,5:1 requis). », « Enregistrer » est désactivé ; accent clair (`#9CA3AF`) et barres claires (`#D1D5DB`) : un message par règle ; un format faux (`#ABC`) signale « Format attendu : #RRGGBB. ».
4. Thème « Bleu nuit », « Enregistrer » : texte blanc dans la barre latérale (liens, nom, version, « Changer mon mot de passe ») ; un élément survolé reprend la couleur de l'élément actif ; le bouton principal garde un texte lisible au survol.
5. « Rétablir les couleurs par défaut » (absent tant que les couleurs sont celles d'origine) : « Annuler » ne change rien ; « Rétablir » rend à l'application son apparence d'origine (barre latérale et bandeau blancs, logo clair) et remet les champs aux valeurs de « PlanerSource ».
6. Garde de sortie : choisir un thème sans enregistrer, cliquer « Utilisateurs » : « Abandonner les modifications ? ». Corrections du lot : un nom d'organisation contenant un retour à la ligne est refusé ; l'envoi d'un logo sans session ou en non-administrateur est refusé (401, 403) avant toute lecture du fichier.
7. (D-379) Survol d'un bouton principal avec le thème « Vert » : fond un peu plus foncé, texte blanc lisible. Forcer un refus de contraste (réponse simulée) affiche « Contraste insuffisant : le texte de la barre latérale. » dans la rubrique.
8. (D-380) Thème « Vert » enregistré : survoler un élément du menu « Colonnes » du Gantt, cliquer « Monter » sur une ligne du planning (ligne repérée 2 s) et glisser une ligne sur le milieu d'une autre : le fond est une teinte vert très pâle, texte lisible ; « Rétablir les couleurs par défaut » : bleu clair d'origine. Saisir l'accent #767676 : message « L'accent manque de contraste sur les fonds de survol », « Enregistrer » désactivé.

## Recette param-3 (D-382)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Prérequis : application lancée (`npm run dev:demo`), connexion en administrateur ; un second navigateur (ou fenêtre privée) pour un autre rôle et l'écran de connexion.
1. Barre latérale, en bas, au-dessus de la version : groupe « Mode d'affichage » avec « Clair » et « Sombre » (« Clair » enfoncé au premier lancement, quel que soit le réglage du poste ; modifié par D-383). Cliquer « Sombre » : toute l'application passe en fond foncé et texte clair (barre latérale, bandeau de titre, tableaux, boutons, dialogues) ; « Clair » rend l'apparence d'avant, à l'identique.
2. Recharger la page en « Sombre » : aucun éclair blanc au chargement ; le choix est gardé. Fermer et rouvrir le navigateur : même choix. Se déconnecter : l'écran de connexion est aussi en sombre et porte la même commande.
3. Le réglage clair ou sombre du système n'a aucun effet : poste en thème sombre, sans choix enregistré, l'application reste en « Clair » ; changer le thème du système pendant que l'application est ouverte ne change rien. « Clair » ou « Sombre » choisi : gardé tel quel (modifié par D-383).
4. Gantt d'un projet calculé, Pilotage, Imputations, Paramètres en sombre : textes lisibles, barres, week-ends, lignes de groupe, retards et surcharges (rouge-rose) distincts ; les champs, listes et cases restent lisibles.
5. Logo : en sombre, la variante sombre du logo (barre latérale et connexion) ; avec un logo personnalisé sans variante sombre, la claire sert. Paramètres, rubrique « Couleurs » : enregistrer le thème « Vert », passer en « Sombre » : la palette sombre reste, les couleurs choisies ne s'appliquent pas ; « Clair » : le vert revient.
6. Se connecter avec un compte de rôle ressource : la commande est dans sa barre latérale (Mes tâches) et le mode choisi s'applique.

## Recette param-4 (D-388)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Prérequis : application lancée (`npm run dev:demo`), connexion en administrateur, mode « Clair » ; Paramètres, rubrique « Couleurs ».
1. Champ « Teinte du centre » : saisir `#DBEAFE` (ou choisir au sélecteur) : l'aperçu montre aussitôt un fond de page, un cadre et un en-tête de tableau teintés ; rien n'est enregistré avant « Enregistrer ». Enregistrer : le fond de page, les cadres et les en-têtes de tableaux de l'Accueil, du Gantt d'un projet et du Pilotage prennent la teinte ; les textes et les états gardent leurs couleurs.
2. Thèmes « Bleu nuit » et « Vert » : chacun remplit aussi la teinte (#DBEAFE, #D5F5E0) ; « PlanerSource » la vide. « Aucune teinte » vide le champ ; « Rétablir les couleurs par défaut » remet la teinte à aucune et l'apparence d'origine.
3. Contraste : saisir `#D9D9D9` : message « La teinte du centre rend le texte discret peu lisible sur les en-têtes de tableaux (4,4:1, 4,5:1 requis). », « Enregistrer » désactivé ; `#DADADA` est accepté (limite avec les couleurs par défaut).
4. Mode « Sombre » avec une teinte enregistrée : la palette sombre reste inchangée ; « Clair » : la teinte revient.
5. Mode « Clair » sans teinte : le texte discret (poignées, initiales, en-têtes secondaires) et les alertes rouge-rose sont un peu plus foncés qu'avant (D-387, D-388), sans autre changement.
6. Avec « Bleu nuit » : déplacer une ligne de projet ou glisser une activité dans une autre, survoler la poignée de séparation du Gantt : un liseré d'accent de 1 px marque la ligne ou la poignée ; menus et survols de ligne restent distincts.

## Recette journal-nombres (D-391)

Verdict : validée par le porteur le 2026-12-06 (D-398).

1. `npm run suite-complete -- --lister journal-nombres` : sous la ligne `fin`, « nombres : vitest : réussis 2244, échoués 0, ignorés 0, total 2244 ; e2e : réussis 1020, échoués 0, ignorés 0, total 1020 ».
2. `npm run suite-complete -- --lister param-4` : sous chaque ligne `fin`, « nombres : vitest : inconnu ; e2e : inconnu » (ancienne entrée, inchangée).
3. `git diff 7119a0d -- docs/journal-suites.jsonl` : seules deux lignes ajoutées à la fin, aucune ligne existante modifiée.
4. CLAUDE.md, après la puce D-389 : puce « Chiffres cités (D-390 …) ».

## Recette param-5 (D-393)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Prérequis : application lancée (`npm run dev:demo`), connexion en administrateur ; Paramètres, rubrique « Couleurs » : enregistrer le thème « Vert ».
1. Bas de la barre latérale : trois boutons à icône (soleil, lune, palette) ; survoler chacun affiche son nom (« Clair (couleurs PlanerSource) », « Sombre », « Couleurs de l’organisation ») ; la palette est sélectionnée par défaut et la barre latérale est verte.
2. Cliquer le soleil : barre latérale, fond de page et boutons reprennent les couleurs d'origine PlanerSource (blanc, bleu) ; recharger la page : même choix, sans éclair de couleur. Cliquer la lune : palette sombre. Cliquer la palette : le vert revient. Au clavier : Tab jusqu'au groupe, Entrée ou Espace sur chaque bouton.
3. Se déconnecter : l'écran de connexion a les mêmes trois boutons avec le choix gardé ; se connecter avec un compte ressource : la commande est dans sa barre latérale. Avec le soleil choisi, ouvrir Paramètres, rubrique « Couleurs » : l'aperçu montre toujours les couleurs enregistrées (vertes).
4. Rubrique « Couleurs » : changer l'accent (saisie `#0F766E` ou sélecteur, un glissement compte pour une étape), appliquer le thème « Bleu nuit », puis Ctrl+Z (Cmd+Z sur Mac) : le thème est défait, puis Ctrl+Z encore : l'accent revient ; Ctrl+Y ou Ctrl+Maj+Z rétablit. L'aperçu et les messages de contraste suivent. Une modification après une annulation vide le rétablissement.
5. Ctrl+Z n'a aucun effet dans un autre champ de l'écran (ex. « Nom de l'organisation ») ni après « Enregistrer » ; « Rétablir les couleurs par défaut » enregistre, et Ctrl+Z remet ensuite dans les champs les couleurs d'avant (non enregistrées).
6. Bandeau d'information (Paramètres, rubrique « Bandeau d'information », texte de 40 à 100 caractères) : il apparaît centré dans l'en-tête, texte à la taille du reste de l'écran, icône « i » devant, fond bleu pâle et bordure ; un texte très long est coupé avec « … » et se lit entier en survol ; en réduisant la fenêtre à 1024 px, le titre de la page reste entier et la hauteur de l'en-tête ne change pas.

## Recette droits-matrice (D-395)

Verdict : validée par le porteur le 2026-12-06 (D-398).

Prérequis : application lancée sur la démonstration (`npm run demo` puis `npm run dev:demo`) ; la démo n'a aucun taux, tout montant vaut 0,00 € (BKL-D20, D-394). Comptes : `chefb` (mot de passe `chefb-demonstration`), chef du seul sous-projet DEMO-S ; `chefa` (`chefa-demonstration`), chef de DEMO-R (dont DEMO-S) et de DEMO-Q.
1. Se connecter en `chefb`, Pilotage, onglet « Plan de charge », « Afficher » : « Coût », « Regroupement » : « Par ressource », « Tout déplier » : seule Alice a une ligne (Sous-projet de démonstration) ; ni Bob ni Chef B (une ressource sans aucune charge sur la période garderait sa ligne, D-395 (5) (iv)), dont toute la charge est sur DEMO-R ou DEMO-Q. « Exporter CSV » : le fichier n'a pas non plus de ligne Bob ni Chef B. Passer « Afficher » sur « Charge » : Bob et Chef B reviennent, en jours, avec leurs projets (lecture élargie, D-265). En Coût « Par projet » : seul « Sous-projet de démonstration » et la ligne « Total ».
2. Se déconnecter, se connecter en `chefa` : Pilotage, Coût, « Par ressource », « Tout déplier » : les ressources des trois projets ont leur ligne, comme avant le lot (chefa voit les montants de DEMO-R, DEMO-S et DEMO-Q).
3. Se connecter en administrateur (`admin`) : Utilisateurs, « Nouvel utilisateur », rôle « Leader métier » (identifiant libre, mot de passe choisi). Se connecter avec ce compte : Pilotage sans bascule « Afficher » (mode Charge seul), aucun « € » dans le tableau ; `/pilotage?affichage=cout` reste en Charge ; pas d'onglet « Bilan à date ».
(modifié par D-400 : depuis D-399, le leader métier voit la bascule « Afficher » avec Charge et Réalisé / Reste, sans Coût)

## Recette realise-reste (D-399)

Prérequis : application lancée sur le jeu nominal BL (`npm run demo:bl` puis `npm run dev:demo:bl`) ; comptes `admin` (mot de passe `admin`) et `leader` (`leader-demonstration`) ; un tableur (LibreOffice Calc, Excel) pour le geste 4.
1. Administrateur, Pilotage, onglet « Plan de charge » : la bascule « Afficher » propose « Charge », « Réalisé / Reste », « Coût », dans cet ordre. Choisir « Réalisé / Reste », « Par ressource », période « 36 mois », « Tout déplier » : chaque mois a un en-tête « MM/AAAA » sur deux sous-colonnes « Réalisé » et « Reste » ; aucune ligne « Disponible » ; le tableau reste fluide, seule la zone du tableau défile en horizontal.
2. Même écran, une ressource dépliée : les mois passés n'ont que du « Réalisé », le mois en cours les deux, les mois à venir que du « Reste » ; une case nulle est vide ; le survol d'une case donne « Réalisé X j » ou « Reste Y j ». Repasser en « Charge » : la case d'un mois égale la somme de ses deux sous-colonnes.
3. Onglet « Bilan à date », choisir un des deux bilans du jeu BL, bascule « Réalisé / Reste » : les valeurs sont celles figées à la date du bilan (le « Reste » du bilan comprend ce qui a été consommé depuis, il peut donc différer du tableau en direct). Saisir une imputation dans la Feuille de temps pour une date postérieure à la date du bilan, revenir sur le bilan : aucune case n'a changé ; le tableau en direct, lui, la montre.
4. « Exporter CSV » en « Réalisé / Reste », puis ouvrir le fichier dans un tableur (séparateur point-virgule, UTF-8) : deux colonnes par mois « MM/AAAA Réalisé » et « MM/AAAA Reste », aucune ligne « Disponible » ni « Écart » ; l'addition des deux colonnes d'un mois redonne le mois du même export en « Charge ». Même geste sur le bilan (« Exporter CSV » de l'onglet « Bilan à date »).
5. Se connecter en `leader` : la bascule propose « Charge » et « Réalisé / Reste », pas « Coût » ; aucun « € » dans le tableau ; `?affichage=cout` dans l'adresse revient en « Charge ».
6. Administrateur : en « Réalisé / Reste », « Enregistrer la vue » (nom au choix), recharger la page, choisir cette vue dans la liste « Vue » : le mode « Réalisé / Reste » est rétabli.

## Recette libelles (D-400)

Prérequis : application lancée sur le jeu nominal BL (`npm run demo:bl` puis `npm run dev:demo:bl`) ; compte `admin` (mot de passe `admin`) ; un tableur (LibreOffice Calc, Excel) pour le geste 4.
1. Administrateur, « Paramètres », rubrique « Libellés » : trois champs « Réalisé », « Reste », « Code d'imputation », chacun avec « Défaut : … » et un bouton « Rétablir le défaut de … » ; « Enregistrer » est grisé tant que rien n'est modifié. Ouvrir « Modifier le projet » d'un projet : le champ s'appelle « Code d'imputation » (et non plus « OTP »).
2. Saisir « Actual » dans « Réalisé » et « ETC » dans « Reste », « Enregistrer » : « Paramètres enregistrés. ». Puis saisir « reste » (minuscules) dans « Réalisé » : message « Deux libellés identiques : choisissez des libellés distincts. », rien n'est enregistré ; vider un champ : « Un libellé ne peut pas être vide. ».
3. Pilotage, onglet « Plan de charge » : la bascule « Afficher » propose « Charge », « Actual / ETC », « Coût » ; choisir « Actual / ETC » : sous chaque mois, les deux colonnes « Actual » et « ETC » ; menu « Colonnes » : « Actual à date » et « ETC à faire » ; le survol d'une case garde « Réalisé X j » (texte d'aide inchangé).
4. Cocher « Code d'imputation » dans le menu « Colonnes », « Exporter CSV », ouvrir le fichier dans le tableur : les en-têtes de colonnes de la première ligne sont « Code d'imputation », « Actual à date », « ETC à faire », puis « MM/AAAA Actual » et « MM/AAAA ETC » pour chaque mois ; renommer « Code d'imputation » en « OTP » dans Paramètres, exporter de nouveau : l'en-tête devient « OTP ». Onglet « Bilan à date » : l'export d'un bilan existant porte aussi les libellés du moment (« Actual (j) », « ETC (j) »).
5. « Rétablir le défaut de Réalisé », « … de Reste », « … de Code d'imputation », « Enregistrer » : le Pilotage, le menu « Colonnes » et l'export reprennent « Réalisé », « Reste », « Code d'imputation ». Se connecter avec un autre compte (chef de projet) : les libellés en vigueur sont les mêmes ; la rubrique « Libellés » reste absente du menu.

## Recette libelles-2 (D-401)

Prérequis : application lancée (`npm run dev:demo:bl`), compte `admin` (mot de passe `admin`) ; migration 037 appliquée au démarrage.
1. Administrateur, « Paramètres », rubrique « Libellés » : dans « Réalisé », saisir « Act », insérer un espace de largeur nulle (sous Linux, `Ctrl+Maj+U`, `200b`, `Entrée` ; ou coller le résultat de `printf 'Act​ual' | xclip -selection clipboard`), puis « ual » (le champ affiche « Actual », sans rien de visible de plus), « Enregistrer » : un message d'erreur rouge s'affiche, rien n'est enregistré ; recharger la page : « Réalisé » vaut toujours son ancienne valeur. Même résultat avec une marque de direction (U+202E).
2. Saisir « Réalisé ’26 » (apostrophe typographique, accent) dans « Réalisé », « Enregistrer » : « Paramètres enregistrés. » ; le Pilotage en mode « Réalisé ’26 / Reste » et l'export CSV portent ce libellé tel quel.
3. « Rétablir le défaut de Réalisé », « Enregistrer » : retour à « Réalisé » partout.
Résultat attendu : un libellé avec caractère invisible est refusé avec un message ; un libellé accentué ou à apostrophe typographique est accepté.

## Recette bilan-libelles (D-402)

Prérequis : application lancée sur le jeu nominal BL (`npm run demo:bl` puis `npm run dev:demo:bl`) ; comptes `admin` (mot de passe `admin`) et `alice` (`alice-demonstration`) ; un tableur (LibreOffice Calc, Excel) pour le geste 4. Les recettes realise-reste, libelles et libelles-2 sont à jouer avant celle-ci.
1. `alice`, « Imputations », saisir une imputation sur un jour de la semaine, « Enregistrer », « Soumettre » (feuille soumise, pas encore validée par un administrateur). `admin`, Pilotage, onglet « Plan de charge », cocher « Réalisé à date » dans le menu « Colonnes » : la case de la ressource n'affiche que le nombre (par exemple « 1 »), jamais « (dont non validé : … ) ». Onglet « Bilan à date », enregistrer un bilan à la date du jour puis le choisir : même constat.
2. « Exporter CSV » du Plan de charge, puis de l'onglet « Bilan à date », et ouvrir les fichiers dans le tableur : après « Réalisé à date » vient directement « Reste à faire » (si coché) ou le premier mois, plus aucune colonne « Dont non validé ». (modifié par D-403 : l'export propre du bilan n'a plus non plus ces colonnes, geste 6.)
3. « Paramètres », rubrique « Libellés » : quatre champs, le quatrième « Terminaison » avec « Défaut : Terminaison » et « Rétablir le défaut de Terminaison ». Saisir « EAC », « Enregistrer » (« Paramètres enregistrés. ») ; saisir « reste » (minuscules) dans « Terminaison » : « Deux libellés identiques : choisissez des libellés distincts. », rien n'est enregistré.
4. Pilotage, menu « Colonnes » : « EAC » et « Écart à EAC (j) » remplacent « Terminaison » et « Écart à terminaison (j) » ; les cocher, « Exporter CSV », ouvrir le fichier dans le tableur : en-têtes « EAC » et « Écart à EAC (j) ». Onglet « Bilan à date » : l'export du bilan porte « EAC (j) », « EAC (€) » et « Écart à EAC (j) ».
5. « Rétablir le défaut de Terminaison », « Enregistrer » : le menu « Colonnes » et les exports reprennent « Terminaison » et « Écart à terminaison (j) ». Le Gantt du projet garde « Coût à terminaison » (phrase longue, inchangée).
6. (D-403) Onglet « Bilan à date », « Exporter le bilan (CSV) » (export propre du bilan, pas « Exporter CSV »), ouvrir le fichier dans le tableur : 15 colonnes, de « Projet » à « Planning non recalculé », plus aucune colonne « Dont non validé » (ni en jours ni en euros) ; « Réalisé », « Reste » et « Terminaison » ont les mêmes valeurs qu'avant.

## Recette securite-4 (D-407)

Prérequis : application lancée par Docker (`docker compose up -d --build`) ou `npm run dev:demo:bl` ; journal : `docker compose logs app` (ou la sortie du terminal en développement) ; compte `admin`.
1. Administrateur, « Projets » : renommer le code d'un projet en « Test€ » (le guillemet est facultatif), ouvrir ce projet, « Exporter les coûts » : le fichier se télécharge (plus d'erreur) ; son nom est `couts-Test_-AAAA-MM-JJ.csv`.
2. Connexion avec l'identifiant `personne-inconnue` et un mot de passe quelconque : « Identifiants invalides ». Dans le journal : une ligne `"evenement":"connexion"` avec `"identifiant":"identifiant inconnu"`, l'adresse IP, `"resultat":"echec"` ; ni `personne-inconnue` ni le mot de passe n'apparaissent.
3. Avec un utilisateur autre que `admin`, « Changer mon mot de passe » (bas de la barre latérale), changer son mot de passe (actuel correct) : dans le journal, une ligne `info` `"evenement":"changement_mot_de_passe"`, `"resultat":"succes"`. Refaire avec un mauvais mot de passe actuel : ligne `warn`, `"resultat":"echec"`. Jamais de mot de passe dans le journal.
4. Administrateur, « Utilisateurs », modifier un autre compte et saisir un nouveau « Mot de passe » : ligne `info` `"resultat":"reinitialisation"` avec `auteur` et `cible`.
5. Docker : `docker compose config | grep -A4 logging` : `json-file`, `max-size: 10m`, `max-file: "3"` pour `db` et `app` (installation existante : après `docker compose up -d`).
6. Migration : au démarrage, `schema_version` contient 39 ; `psql -c "UPDATE parametres SET couleurs = jsonb_set(couleurs, '{teinte_centre}', '\"rouge\"')"` est refusé (contrainte `parametres_teinte_centre`) sur une base dont les couleurs ont été enregistrées par la rubrique « Couleurs ».


## Recette demo-taux (D-408)

Prérequis : `npm run demo` (recrée `planersource_demo`) puis `npm run dev:demo` ; http://localhost:5173.
1. Connexion `admin` / `admin`, « Pilotage », mode « Coût » : des montants non nuls pour alice, bob et chefb (taux de 620, 580 et 700 €/j), plus aucune ligne à 0,00 €.
2. « Accueil » : menu « Colonnes », cocher « Vendu » et « Marge » : Cadrage 4 j / marge +1, Conception 2 j / −1 (DEMO-R), Préparation et Déploiement de DEMO-S en marge positive (+1 et +1), « Accueil des clients » de DEMO-Q en marge négative (−1). Dans le Gantt de DEMO-S, « Totaux du projet » : Vendu 7 j, Marge 2 j.
3. Déconnexion, connexion `chefb` / `chefb-demonstration`, « Pilotage », mode « Coût » : montants de DEMO-S seulement ; DEMO-R et DEMO-Q n'apparaissent qu'en jours.
4. Retour en `admin`, onglet « Bilan à date » : enregistrer un bilan ; ses montants (réalisé, reste, EAC en €) sont présents et non nuls.

## Recette selection-teinte (D-409)

Prérequis : `npm run dev:demo` (ou application lancée) ; compte administrateur ; dans la barre latérale, choix d'affichage « Couleurs de l'organisation » (icône Palette). Ligne sélectionnée : dans l'onglet « Planning » d'un projet, bouton « Monter » d'une activité (la ligne déplacée est surlignée) ; survol : passer la souris sur une ligne.
1. « Paramètres », rubrique « Couleurs », thème « Bleu nuit », « Enregistrer ». « Pilotage », onglet « Écarts » : une ligne survolée se distingue des autres ; dans un projet, « Monter » une activité : la ligne déplacée a un fond bleu nettement plus marqué que les autres lignes, liseré d'accent fin en haut et en bas ; le menu « Colonnes » du Gantt surligne l'élément survolé du même bleu.
2. Même chose avec le thème « Vert » : la ligne déplacée porte une bordure d'accent verte plus épaisse (2 px) en haut et en bas, son fond est légèrement plus soutenu ; la hauteur des lignes ne bouge pas ; la ligne survolée reste distincte.
3. « Rétablir les couleurs par défaut » (aucune teinte) : ligne déplacée bleu clair habituel avec liseré fin, survol gris très clair : rien n'a changé par rapport à avant.
4. Choix d'affichage « Sombre » (icône Lune), avec « Bleu nuit » ou « Vert » enregistré : ligne déplacée et survol comme avant en mode sombre (palette sombre fixe, liseré fin) : rien n'a changé.

## Recette securite-5 (D-410)

Prérequis : application servie par l'API (`docker compose up -d --build` : la CSP n'est posée que par l'API, jamais par `npm run dev` ni par `vite preview`) ; derrière nginx pour le geste 4 ; navigateur avec les outils de développement.
1. Outils du navigateur, onglet « Réseau », recharger la page de connexion puis cliquer sur la requête du document : en-têtes de réponse `Content-Security-Policy` (avec `default-src 'self'`, `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'` et un `sha256-…` dans `script-src`), `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`. Même trois en-têtes sur une requête `/api/…`.
2. Connecté en `admin`, onglet « Console » ouvert : parcourir l'Accueil, le Pilotage et le Gantt d'un projet, ouvrir un dialogue (« Nouvelle équipe ») : aucun message « Content Security Policy » ni « Refused to … ».
3. Écran de connexion : aucun numéro de version (ni dans la page, ni en-tête `X-PlanerSource-Version` dans l'onglet « Réseau »). Après connexion : « v<version> · <commit> » en bas de la barre latérale et l'en-tête `X-PlanerSource-Version` sur les requêtes `/api`. `curl http://<serveur>/api/version` sans session : `{"ok":true}`.
4. Derrière nginx (en-têtes `Host`, `X-Forwarded-Proto`, `X-Forwarded-For` de docs/installation.md §4) : connexion par l'adresse publique : acceptée, aucun 403 ; 6 mots de passe faux de suite : 429 pour ce poste seulement, un autre poste se connecte encore. `curl -X POST -H "Origin: http://autre.example" https://<adresse>/api/auth/logout` : 403 « Origine refusée ».
5. Journal (`docker compose logs app`) : après 6 échecs de connexion puis 10 tentatives de plus depuis le même poste : une seule ligne `"resultat":"bloque"` pour ce poste.
6. Administrateur, « Pilotage », onglet « Bilan à date » : « Enregistrer un bilan » avec un nom contenant un caractère de contrôle (collé depuis un fichier) : refus sans erreur 500 ; le bilan enregistré normalement apparaît ; onglet « Réseau » : `Cache-Control: no-store` sur `/api/arretes`.

## Recette rapidite-1 (D-412)

Prérequis : `npm run demo` puis `npm run dev:demo` (jeu de démonstration neuf) ; connexion `admin` / `admin`. Le lot ne change aucun résultat affiché : chaque geste montre la même chose qu'en version 1.13.0 sur la même démo.
1. « Projets », onglet « Priorités » : une seule ligne, « DEMO-R Projet de démonstration », activité « <numéro> Accompagnement », priorité 100, dernière modification « — » ; aucune note « Affichage limité … » sous le tableau.
2. Ouvrir le Gantt de DEMO-R : numéros des tâches dans l'ordre des lignes (1, 2, 2.1, 2.2, …), identiques à ceux de l'onglet « Planning » du projet ; le numéro d'« Accompagnement » est celui du geste 1.
3. Dans l'onglet « Planning » de DEMO-R, « Modifier » « Cadrage », onglet « Planification », section « Prédécesseurs » : choisir « Conception » (déjà successeur de Cadrage), « Ajouter un prédécesseur » : message « Cette opération enfreint une règle du planning. » dans la section, « Conception » reste choisi, aucune dépendance ajoutée.
4. « Pilotage », onglet « Bilan à date » : « Enregistrer un bilan » avec un nom nouveau et la date du jour : le bilan apparaît dans la liste avec ses montants, comme avant.

## Recette securite-6 (D-413)

Prérequis : une installation Docker (`docker compose up -d`) avec nginx sur la même machine ; connexion `admin` / `admin` (ou le compte de l'installation).
1. Après `docker compose up -d` (et `docker compose ps`, port « 127.0.0.1:8080->8080 »), ouvrir l'application par l'adresse HTTPS de nginx : la page de connexion s'affiche. Depuis un autre poste du réseau, `curl -m 5 http://<serveur>:8080/` échoue (délai ou refus).
2. Ouvrir les outils du navigateur (onglet Réseau), puis « Projets », un projet, « Coûts » (ou l'export des coûts) : la réponse `/api/projets/<id>/couts/export` porte `Cache-Control: no-store`.
3. Recharger la page (F5) : la requête du logo (`/api/parametres/logo/clair?v=…`, s'il y en a un dans « Paramètres ») s'affiche « (cache disque) » ou « (cache mémoire) » et son en-tête reste `public, max-age=31536000, immutable`.
4. Écrire normalement à l'écran (par exemple renommer un projet, « Enregistrer ») : l'enregistrement passe, aucune erreur « Origine refusée » (403) dans l'onglet Réseau.

## Recette regroupement-equipe (D-415)

Prérequis : `npm run demo` puis `npm run dev:demo` (jeu de démonstration neuf : équipes « Développement » (Alice, Bob) et « Pilotage » (Chef B), taux journaliers) ; connexion `admin` / `admin`. Pour voir « Sans équipe » : « Utilisateurs », modifier Bob, équipe « Aucune », enregistrer.
1. « Pilotage », onglet « Plan de charge », liste « Regroupement » → « Par équipe » : en-tête de colonne « Équipe » ; une ligne par équipe, par nom (« Développement », puis « Pilotage »), « Sans équipe » en dernier ; sous chaque équipe, une ligne « Disponible » ; l'adresse porte `regroupement=equipe` et reste après un rechargement (F5).
2. « Déplier Développement », puis « Déplier Alice » : la ligne d'Alice puis ses projets s'affichent ; pour chaque mois, la valeur de la ligne « Développement » est la somme de celles de ses ressources ; la même valeur d'Alice se lit en « Par ressource ».
3. « Afficher » → « Coût » : montants en euros ; la ligne de chaque équipe est la somme des montants de ses ressources (comparer à « Par ressource ») ; aucune ligne « Disponible ».
4. Liste « Équipe » → « Développement » : un seul groupe, « Développement » ; « Sans équipe » : le seul groupe « Sans équipe » ; « Toutes » : tous les groupes.
5. « Exporter CSV » en « Par équipe » : fichier `pilotage-AAAA-MM.csv` ; colonnes « Équipe;Ressource;Projet;Activité » puis les mois ; une ligne par ligne de l'écran tout déplié, dans le même ordre, avec les mêmes valeurs ; en Charge, lignes « Disponible » et « Écart » après chaque équipe et chaque ressource. Onglet « Bilan à date » : la liste « Regroupement » ne propose pas « Par équipe ».

## Recette exercice-fiscal (D-416)

Prérequis : `npm run demo` puis `npm run dev:demo` ; connexion `admin` / `admin`. Exemple pour le mois courant 12/2026 ; un autre mois donne d'autres années.
1. « Paramètres », rubrique « Exercice fiscal », liste « Début de l'exercice » → « avril » : « Fin : mars » s'affiche à côté, « Exercice en cours : Exercice 2026-2027 » dessous ; « Enregistrer » : « Paramètres enregistrés. ». « Rétablir l'organisation par défaut » (rubrique « Organisation ») ne change pas ce réglage.
2. « Pilotage », onglet « Plan de charge », liste « Période » → « Exercice » : une liste « Exercice » remplace « Mois de départ », sur « Exercice 2026-2027 » ; le tableau montre 12 mois, de 04/2026 à 03/2027 ; l'adresse porte `debut=2026-04&periode=exercice`.
3. « Exercice suivant » : « Exercice 2027-2028 », mois 04/2027 à 03/2028 ; « Exercice précédent » : retour ; dans la liste « Exercice », choisir « Exercice 2024-2025 » : mois 04/2024 à 03/2025. « Exporter CSV » : fichier `pilotage-2024-04.csv`, mêmes 12 mois.
4. Onglet « Bilan à date » (un bilan enregistré, sinon « Enregistrer un bilan ») : liste « Période » « 12 mois » et « Exercice » ; « Exercice » : mêmes liste et boutons, 12 mois de l'exercice ; le bilan enregistré n'a pas changé (mêmes valeurs qu'en « 12 mois » sur les mois communs).
5. Onglet « Plan de charge », en « Exercice » sur « Exercice 2027-2028 » : « Enregistrer la vue » (nom « Exercice ») ; « Période » → « 12 mois » ; recharger (F5) ; liste « Vue » → « Exercice » : la période revient à « Exercice », sur l'exercice en cours (« Exercice 2026-2027 »), pas sur 2027-2028.

## Recette imputation-auto (D-418)

Prérequis : `npm run demo` puis `npm run dev:demo` ; connexion `admin` / `admin`. M = mois courant ; dates données pour M = 12/2026.
1. « Projets », « Nouveau projet » : code QUAL, début 01/12/2026 (1er du mois courant) ; onglet « Affectations » : alice. Onglet « Planning » : « Nouvelle activité » « Qualité », mode REGUL, début validé 01/12/2026, fin validée 31/12/2026. « Assigner une ressource à Qualité » : alice, taux 30. La case « Imputation automatique » est visible mais grisée ; cocher « Charge depuis le taux » : elle devient cochable, avec l'aide « Le réalisé est imputé chaque jour : taux × capacité, absences déduites. » ; la cocher, « Assigner ».
2. « Pilotage », onglet « Plan de charge », bascule « Afficher » → « Coût », « Par ressource », dépliée sur alice puis QUAL : la ligne « Qualité » porte en 12/2026 le coût du réalisé, 0,3 j × taux journalier d'alice (620 €/j) par jour ouvré du 01/12 à aujourd'hui (par exemple 8 jours ouvrés au 10/12 : 2,4 j, 1 488 €) ; bascule « Charge » : 2,4.
3. Se déconnecter, se connecter en alice : « Imputations », « Feuille de temps » de la semaine courante : la ligne « Qualité » porte le badge « Automatique », 0,3 sur chaque jour ouvré passé et aujourd'hui ; ses cases ne se modifient pas (infobulle « Imputation automatique »).
4. Onglet « Absences » : « Nouvelle absence » sur un jour passé de la semaine courante (journée, Congé), « Créer » : accepté. Retour à la « Feuille de temps » : la case de ce jour est vide sur « Qualité » (réalisé du jour à 0) ; supprimer l'absence : le jour revient à 0,3.
5. Reconnecté en admin, « Modifier l'assignation de alice à Qualité » : décocher « Charge depuis le taux » : « Imputation automatique » se décoche et se grise ; « Enregistrer ». En alice, la ligne n'a plus le badge, ses valeurs passées restent et deviennent saisissables.

## Recette imputation-auto-2 (D-419)

Prérequis : la recette imputation-auto jouée (projet QUAL, activité « Qualité » en REGUL, alice à 30 %, case cochée) ; `npm run demo` puis `npm run dev:demo` ; connexion `admin` / `admin`. Ajouter une activité « Contrôle » en mode ETAL entre deux jalons.
1. « Modifier l'assignation de alice à Contrôle » (Gantt ou Accueil) : seule « Charge depuis le taux » est proposée, aucune case « Imputation automatique ». Même dialogue sur « Qualité » (REGUL) : la case est présente.
2. Nouveau projet SUIV (début 1er du mois courant), onglet « Affectations » : alice avec date de fin hier ; activité REGUL « Suivi » du 1er du mois à la fin du mois ; assigner alice avec « Charge depuis le taux » et « Imputation automatique » cochées. En alice, « Feuille de temps » : la ligne « Suivi » porte des imputations jusqu'à hier au plus, rien aujourd'hui. (Sur « Qualité », déjà imputée, les lignes écrites restent, aujourd'hui comprise.)
3. « Administration », « Utilisateurs » : désactiver alice (autre date de fin d'affectation, ouverte). Le lendemain ou après un rattrapage : aucune ligne nouvelle pour elle, les anciennes restent ; réactivée, les jours manquants sont remplis.

## Recette actions-simultanees (D-420)

Prérequis : `npm run demo` puis `npm run dev:demo` ; connexion `admin` / `admin`. Gestes de non-régression : le lot ne change aucun écran.
1. Accueil (liste des projets) : glisser un projet racine à une autre place, recharger la page : l'ordre est gardé. Faire de même dans la fratrie d'un sous-projet. Aucun message d'erreur.
2. Gantt de DEMO-Q : « Modifier l'activité » sur une activité, onglet des dépendances, section « Prédécesseurs » : choisir DEMO-S dans « Projet », une activité dans « Prédécesseur à ajouter », ajouter : le lien est créé et le repère entre projets s'affiche sur le Gantt. Clore DEMO-S (« Modifier le projet », case « Clos »), puis refaire le geste avec une autre activité : refus « Règle de planning non respectée » (ou DEMO-S absent de la liste).
3. Administration, Utilisateurs : créer un second administrateur actif « Admin 2 ». Projets, onglet « Modèles », DEMO-M : « Modifier », « Chef de projet » = Admin 2, enregistrer : Admin 2 s'affiche comme chef. Remettre `admin` comme chef de DEMO-M, désactiver Admin 2, puis rouvrir DEMO-M : Admin 2 n'est plus proposé dans « Chef de projet » (liste des administrateurs actifs) ; le refus serveur « Chef de projet invalide » est couvert par SIM-11.

## Recette imputation-auto-3 (D-421)

Prérequis : `npm run demo` puis `npm run dev:demo` ; connexion `admin` / `admin`. Nouveau projet RECUL (« Pas avant le » = aujourd'hui, un jour ouvré), activité REGUL « Suivi » commençant 6 jours ouvrés avant aujourd'hui, alice affectée ; assigner alice à 100 % avec « Charge depuis le taux » et « Imputation automatique » cochées.
1. « Modifier le projet » RECUL : « Pas avant le » reculée au début de « Suivi », enregistrer sans toucher à l'assignation. « Modifier » sur « Suivi » : le Réel de l'en-tête passe de 1 j à 7 j (jours ouvrés du début à aujourd'hui) ; la feuille de temps d'alice porte les lignes « Automatique » de ces jours.
2. Remettre « Pas avant le » à aujourd'hui, puis « Modifier » sur « Suivi », onglet « Planification » : sous « Début validé », l'avertissement « L'activité commence avant le projet (JJ/MM/AAAA) : rien n'est planifié ni imputé avant cette date. » avec la date du projet ; saisir un début égal à celle du projet : il disparaît. Le bouton « Enregistrer » reste actif.
3. Onglet « Charge » du même dialogue : « Modifier l'assignation » d'alice, taux 50 %, enregistrer : le Réel et le Reste à faire de l'en-tête changent sans fermer ni rouvrir le dialogue.

## Recette imputation-auto-4 (D-423)

Prérequis : `npm run demo` puis `npm run dev:demo` ; connexion `admin` / `admin`. Administration, Utilisateurs : nouvelle ressource « Zoé » (rôle ressource, capacité 1, calendrier par défaut), sans aucune imputation de la démo. Nouveaux projets PX, PY et PC (« Pas avant le » : lundi de la semaine dernière), Zoé affectée aux trois ; PX : activité ASAP « Développement X », Zoé assignée (5 j) ; PY : activité ASAP « Développement Y », Zoé assignée (5 j) ; PC : activité REGUL « Core Team » du lundi de la semaine dernière à dans quatre semaines.

1. Exemple du porteur sur une semaine passée : Imputations, feuille de Zoé (saisie pour autrui), semaine dernière : « Développement X » 1 ; 0,5 ; 0 ; 0,3 ; 0 et « Développement Y » 0 ; 0 ; 0,2 ; 0 ; 0 du lundi au vendredi, « Enregistrer » ; onglet « Absences » : congé de Zoé le vendredi de la semaine dernière. Puis PC, « Assigner une ressource à Core Team » : Zoé, « Charge depuis le taux », « Imputation automatique », radio « Temps restant » : « Charge depuis le taux » disparaît et « Charge assignée (j) » passe en lecture seule ; « Assigner ». Attendu : feuille de Zoé de la semaine dernière, ligne « Core Team » avec le badge « Automatique » : 0 ; 0,5 ; 0,8 ; 0,7 ; 0 ; total de chaque jour du lundi au jeudi : 1.
2. Saisie tardive : dans la même feuille, « Développement X » du mardi passé de 0,5 à 0,9, « Enregistrer ». Attendu : le Core Team du mardi passe à 0,1 sans autre geste ; survol d'une case du Core Team : « Imputation automatique (temps restant) ».
3. Unicité : dans PC, nouvelle activité REGUL « Support » sur les mêmes dates, « Assigner une ressource » : Zoé, « Imputation automatique » et « Temps restant ». Attendu : le dialogue reste ouvert avec « Cette ressource a déjà une activité au temps restant. » ; aucune assignation créée.
4. Planning futur : Accueil, « Calculer ». Attendu : « Développement X » et « Développement Y » planifiés à partir d'aujourd'hui comme si le Core Team n'existait pas (planning de Zoé) ; le Core Team n'occupe que les jours laissés libres ensuite dans sa fenêtre ; Pilotage, Plan de charge : réalisé de Zoé de 1 j par jour travaillé de la semaine dernière (0 le vendredi).

## Recette priorites-rex (D-426)

Prérequis : `npm run demo` puis `npm run dev:demo` ; connexion `admin` / `admin`. Dans un projet de la démo, une activité feuille assignée à deux ressources et rangée sous une activité parente : priorité passée à 300 (dialogue de l'activité, onglet « Planification »).

1. Projets, onglet « Priorités ». Attendu : la cellule « Activité » montre le chemin « <WBS> <parente> › <WBS> <activité> » ; seul le nom de l'activité est un lien ; survol : texte complet.
2. Même ligne. Attendu : colonne « Ressources » entre « Activité » et « Priorité », les deux noms en ordre alphabétique séparés par « , » ; une activité parente listée (priorité ≠ 500) affiche « — » et reste grisée.
3. Clic sur le nom de l'activité. Attendu : Gantt du projet, dialogue « Modifier l'activité » ouvert sur « Planification », curseur dans « Priorité » ; saisir 200, « Enregistrer » ; retour arrière du navigateur : la ligne affiche 200.
4. Rouvrir l'activité par le lien, fermer le dialogue, recharger la page. Attendu : aucun dialogue, adresse sans `activite=`.

## Recette demo-programme (D-427)

Prérequis : `npm run demo:programme` (environ 1 min 30) puis `npm run dev:demo:programme` ; le message de fin donne les identifiants (mot de passe `<identifiant>-demonstration`, `admin` / `admin`). Ne jamais lancer `demo:programme` avec la `DATABASE_URL` de la production.

1. Connexion `admin`, écran Projets, déplier « Programme Horizon ». Attendu : sous-projets Pilotage programme, Baseline 1 à 5 ; Baselines 1 et 2 closes.
2. Gantt de Baseline 4. Attendu : Système, Logiciel › Logiciel 1 à 3, Validation › Validation 1 à 3, 6 jalons ; tâches passées réalisées, tâches futures planifiées sans surcharge.
3. Pilotage, Plan de charge, regroupement « Par équipe », de J−24 à J. Attendu : 22 équipes, réalisé sur 24 mois, environ 1 à 2 s de chargement.
4. Imputations, Validation, connexion d'un chef de BL, semaine précédant J. Attendu : feuilles validées de son groupe ; semaine de J : feuilles en brouillon.
5. Pilotage, Écarts, Baseline 1, « Comparer à » Initiale. Attendu : fin plus tardive (replan de 14 jours).
6. Pilotage, Bilan à date. Attendu : 24 bilans mensuels « Bilan AAAA-MM ».

## Recette accueil-liens (D-430)

Prérequis : `npm run demo` puis `npm run dev:demo` ; connexion `admin` / `admin`.

1. Accueil, « Planning de » : choisir une ressource assignée (Alice). Attendu : colonnes « Activité », « Début », « Fin » ; plus de colonne « Projet » ; le nom du projet reste sur la ligne grise au-dessus de ses activités.
2. Même vue. Attendu : le nom de chaque activité (« <WBS> <nom> ») est un lien souligné, décollé du bord gauche du tableau.
3. Clic sur le nom d'une activité. Attendu : Gantt du projet, dialogue « Modifier l'activité » ouvert ; retour arrière du navigateur : planning de la ressource.
4. Menu « Colonnes » du planning d'une ressource. Attendu : pas de case « Projet » ; « Rétablir l'affichage par défaut » rend Activité, Début, Fin.

## Recette droits-liste-blanche (D-432)

Prérequis : `npm run demo` puis `npm run dev:demo`. Aucun écran nouveau : le lot ne change aucun droit des quatre rôles ; ces gestes le vérifient.

1. Connexion `chefa` / `chefa-demonstration`. Attendu : menu Accueil, Projets, Pilotage, Imputations ; Gantt d'un de ses projets avec colonnes « Vendu » et « Marge » proposées et région « Totaux du projet ».
2. Même compte, Pilotage, bascule Coût. Attendu : montants de ses seuls projets, comme avant.
3. Connexion `alice` / `alice-demonstration` (rôle ressource). Attendu : redirection vers « Mes tâches » ; `/projets` et `/pilotage` ramènent à « Mes tâches » ; Imputations, Absences : sa seule ligne.
4. Connexion `admin` / `admin`, Utilisateurs : passer un compte en « Leader métier », se connecter avec. Attendu : Gantt sans « Vendu », « Marge » ni « Totaux du projet » ; Pilotage sans affichage en Coût (aucun montant).

## Recette controleur-1 (D-433)

(modifié par D-513 : plus de périmètre, le contrôleur lit tout ; jouer la recette controleur-4 pour ces points)

Prérequis : `npm run demo` puis `npm run dev:demo`. API seule (écrans au lot controleur-2) : gestes par `curl` avec un cookie de session (`-c`/`-b`), ou par l'onglet Réseau du navigateur.

1. En `admin` : `POST /api/utilisateurs` { login: 'ctrl', nom: 'Contrôleur', role: 'controleur_gestion', mot_de_passe: 'ctrl' }, puis `PUT /api/utilisateurs/<id>/perimetre` { projets: [<un projet racine>], peut_enregistrer_arretes: false }. Attendu : 201 puis 200, `projets` trié sans doublon.
2. Connexion `ctrl` / `ctrl`, Accueil et Gantt d'un projet du périmètre. Attendu : tous les projets listés ; colonnes « Vendu » et « Marge » et région « Totaux du projet » sur ce projet seulement ; aucun bouton de modification ni « Calculer ».
3. Même compte, Gantt d'un projet hors périmètre. Attendu : aucun montant, pas de « Totaux du projet ».
4. Même compte, Pilotage, bascule Coût. Attendu : lignes de son périmètre seulement ; aucun taux affiché.
5. Même compte, enregistrer un arrêté. Attendu : refusé (403) ; après la case cochée par `admin` (étape 1 avec `peut_enregistrer_arretes: true`) : accepté.

## Recette controleur-2 (D-434)

(modifié par D-513 : plus de périmètre, le contrôleur lit tout ; jouer la recette controleur-4 pour ces points)

Prérequis : `npm run demo` puis `npm run dev:demo`.

1. Connexion `admin` / `admin`, Utilisateurs, « Nouvel utilisateur » : rôle « Contrôleur de gestion ». Attendu : la liste affiche « Contrôleur de gestion » dans la colonne Rôle.
2. Crayon de ce compte. Attendu : section « Périmètre » sous les autres champs, une case par projet racine « <code> — <nom> », case « Peut enregistrer des bilans » décochée. Cocher un projet, « Enregistrer le périmètre ». Attendu : « Périmètre enregistré. ».
3. Connexion avec ce compte. Attendu : menu « Accueil » et « Pilotage » seulement ; `/projets` ou `/imputations` ramène à l'Accueil.
4. Accueil, clic sur le projet coché. Attendu : fiche en « Lecture seule », onglets « Gantt » et « Historique », région « Totaux du projet » et « Exporter les coûts » ; un autre projet : onglet « Gantt » seul, sans montant.
5. Pilotage. Attendu : bascule avec « Coût » (lignes du périmètre seulement), onglet « Bilan à date » sans « Enregistrer un bilan » ; après la case cochée par `admin` : bouton présent.

## Recette controleur-3 (D-435)

(modifié par D-513 : plus de périmètre, le contrôleur lit tout ; jouer la recette controleur-4 pour ces points)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion `admin` / `admin`.

1. Utilisateurs : un contrôleur avec un projet coché et « Peut enregistrer des bilans » cochée. Passer son rôle à « Chef de projet », enregistrer, puis le remettre à « Contrôleur de gestion ». Attendu : section « Périmètre » sans aucune case cochée.
2. Supprimer un contrôleur. Attendu : suppression acceptée, comme pour un autre compte.

## Recette demo-controleur (D-436)

Prérequis : `npm run demo` puis `npm run dev:demo`.

1. Fin de `npm run demo`. Attendu : la liste des comptes affiche `controle  contrôleur de gestion (montants de DEMO-R et DEMO-S, bilans permis)`.
2. Connexion `controle` / `controle-demonstration`. Attendu : menu « Accueil » et « Pilotage » seulement.
3. Accueil, DEMO-R puis DEMO-Q. Attendu : « Totaux du projet » sur DEMO-R (et DEMO-S), aucun montant sur DEMO-Q.
4. Pilotage, « Bilan à date ». Attendu : bouton « Enregistrer un bilan » présent.


## Recette selecteur-projet (D-437)

Prérequis : `npm run demo` puis `npm run dev:demo`.

1. Chef ou administrateur : Projets, ouvrir un projet, onglet « Affectations ». Cliquer sur le nom en haut à gauche. Attendu : menu des projets dans l'ordre de l'écran Projets, sous-projets en retrait, projet ouvert coché.
2. Choisir un autre projet. Attendu : sa fiche s'ouvre sur « Affectations ».
3. Bouton retour du navigateur. Attendu : retour au projet précédent.
4. Ouvrir un modèle (onglet « Modèles »), puis le menu du titre. Attendu : les modèles seuls.
5. Connexion `controle` / `controle-demonstration`, Accueil, ouvrir DEMO-R, menu du titre, choisir DEMO-Q. Attendu : fiche de DEMO-Q, onglet « Gantt ».

## Recette horizon-calcul (D-440)

Prérequis : `npm run demo` puis `npm run dev:demo`.

1. Administrateur : un projet de démonstration, onglet « Planning », ajouter une activité « Longue » et l'assigner à une ressource affectée au projet, sans date de fin d'affectation, charge 900 j.
2. Gantt du projet, « Calculer », date de début du jour. Attendu : « Planning calculé. », aucune notification « … j non posé » pour « Longue ».
3. Survoler la barre de « Longue ». Attendu : fin planifiée environ trois ans et demi plus tard (au-delà de l'ancien horizon de 3 ans).
4. Fiche du projet, onglet « Affectations » : mettre une date de fin d'affectation à la fin du mois, puis recalculer. Attendu : avertissement « Longue — <ressource> : <reste> j non posé » (règle inchangée).

## Recette conges-previsionnels (D-441)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur.

1. Utilisateurs, onglet « Calendriers », ouvrir « Calendrier par défaut ». Attendu : section « Congés prévisionnels » avec « Aucun forfait de congés. ».
2. « Modifier le calendrier » : « Congés prévisionnels (jours par an) » 25, « Congés connus jusqu'au » à la fin du mois prochain, « Enregistrer ». Attendu : « Forfait : 25 jours par an » et « Congés connus jusqu'au JJ/MM/AAAA ».
3. Pilotage, onglet « Plan de charge », depuis le mois courant : survoler une cellule d'une ressource de ce calendrier. Attendu : disponible inchangé jusqu'au mois de la bascule, réduit d'environ 2 j par mois ensuite.
4. Imputations, onglet « Absences » : poser 3 semaines de congé à cette ressource dans un mois après la bascule. Attendu au Plan de charge : ce mois baisse de 15 j environ, les autres mois après la bascule remontent un peu (le forfait restant de l'année diminue).
5. Revenir au calendrier, vider la date, enregistrer. Attendu : « Aucune date de bascule : le forfait s'applique à toute la période. » ; au Plan de charge, tous les mois de l'année sont réduits.
6. Remettre le forfait à 0. Attendu : « Aucun forfait de congés. », disponibles revenus aux valeurs du début.

## Recette feries-pays (D-444)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur.

1. Utilisateurs, onglet « Calendriers », « Nouveau calendrier » « Paris », ouvrir « Paris », « Pré-remplir les jours fériés », France, 2027 à 2027, « Pré-remplir ». Attendu : « 10 jours fériés ajoutés, 0 déjà présents. », 2027-03-29 « Lundi de Pâques », pas de lundi de Pentecôte (2027-05-17).
2. Rejouer le même pré-remplissage. Attendu : « 0 jours fériés ajoutés, 10 déjà présents. », liste inchangée.
3. Supprimer le jour férié 2027-07-14, puis « Ajouter un jour férié » 2027-12-24 « Fermeture ». Attendu : comportement d'une saisie manuelle, 10 lignes.
4. Nouveau calendrier « Stockholm », Suède (Stockholm), 2027 à 2028. Attendu : 32 jours ajoutés, dont 2027-06-25 « Veille de la Saint-Jean », 2027-12-24 « Veille de Noël », 2027-12-31 « Saint-Sylvestre » (retirables une à une).
5. Nouveau calendrier « Bangkok », Thaïlande (Bangkok), 2027 à 2029. Attendu : liste complète pour 2027 (23 dates), avertissement « Liste partielle pour 2028, 2029 : seuls les jours fériés à date fixe ont été ajoutés. Complétez les autres à la main. ».
6. Même dialogue, 2027 à 2040. Attendu : « Données invalides : vérifiez le pays et les années (11 années au plus). », rien d'ajouté.

## Recette charge-equipe-1 (D-445)

Lot moteur seul : le mode « Charge d'équipe » n'est pas encore proposé à l'écran (lots charge-equipe-2 et -3). Gestes de non-régression.

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur.

1. Ouvrir un projet de démonstration, « Calculer ». Attendu : calcul sans erreur, Gantt identique à celui d'avant la mise à jour.
2. Liste « Mode de planification » du dialogue d'une activité. Attendu : mêmes modes qu'avant, pas de « Charge d'équipe ».
3. Pilotage, Plan de charge. Attendu : mêmes valeurs qu'avant le calcul du geste 1.

## Recette charge-equipe-2 (D-446)

Lot API et migration : le mode « Charge d'équipe » n'est pas encore proposé à l'écran (lot charge-equipe-3). Gestes de non-régression.

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur.

1. Ouvrir un projet de démonstration, « Calculer ». Attendu : calcul sans erreur, Gantt identique à celui d'avant la mise à jour (migration 048 appliquée au démarrage).
2. Dialogue d'une activité, « Mode de planification ». Attendu : mêmes modes qu'avant, pas de « Charge d'équipe ».
3. Copier un projet de démonstration. Attendu : copie sans erreur, activités et assignations identiques.
4. Pilotage, Plan de charge. Attendu : mêmes valeurs qu'avant le calcul du geste 1.

## Recette charge-equipe-3 (D-447)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur ; un projet avec deux ressources affectées à 100 %.

1. Onglet Planning, « Nouvelle activité », mode « Charge d'équipe », « Charge commune (j) » 6, « Créer ». Attendu : activité créée ; le champ « Charge commune (j) » n'apparaît qu'en « Charge d'équipe ».
2. « Modifier » l'activité, onglet « Charge », « Assigner une ressource » deux fois. Attendu : pas de champ « Charge assignée (j) », texte « Charge et reste calculés depuis la charge commune à chaque calcul. ».
3. Gantt, « Calculer », puis onglet « Charge » de l'activité. Attendu : 3 j par ressource.
4. Utilisateurs, « Modifier » la 2e ressource, section « Efficacité » : Du 01/01/2026, Valeur 0,5, « Ajouter l'efficacité » ; recalculer. Attendu : 4 j par ressource.
5. Onglet Affectations du projet : bouton « Modifier l'efficacité de <nom> » ; ajouter une période qui chevauche. Attendu : « Cette période chevauche une autre efficacité. ».
6. « Modifier l'assignation » d'une ressource de l'activité. Attendu : charge et reste en lecture seule, seul le taux se modifie.

## Recette bornes-affectation (D-449)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur ; un projet avec une ressource affectée.

1. Onglet Affectations : « Modifier l'affectation » de la ressource, date de début dans trois mois. Puis onglet Planning, « Assigner une ressource » à une activité, choisir cette ressource. Attendu : « Affectation au projet : à partir du JJ/MM/AAAA. Rien n'est planifié ni imputé hors de ces dates. » sous la liste.
2. Même dialogue, choisir une ressource sans dates d'affectation. Attendu : aucun texte.
3. Activité REGUL sur un an, assignation à 50 % avec « Charge depuis le taux », « Calculer ». Attendu : charge assignée égale à 50 % des seuls jours ouvrés à partir du début d'affectation ; aucun drapeau « retard ».
4. Pilotage, Plan de charge. Attendu : charge de cette ressource vide avant le début d'affectation, puis environ la moitié des jours ouvrés chaque mois jusqu'à la fin de l'activité ; « Disponible » = jours ouvrés moins absences (inchangé).
5. Modifier l'affectation : date de fin au milieu de la fenêtre, « Calculer ». Attendu : charge posée jusqu'à cette date seulement, aucun « reste non posé » dans la notification.

## Recette affectation-masse (D-450)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur ; une équipe avec au moins trois membres, dont un désactivé.

1. Fiche d'un projet, onglet Affectations, « Affecter plusieurs ressources ». Attendu : dialogue avec « Équipe », cases des ressources actives non affectées, « Filtrer », « Tout cocher », « Tout décocher », taux et dates.
2. Taper une partie d'un nom dans « Filtrer », puis un texte sans résultat. Attendu : seules les cases correspondantes, puis « Aucune ressource ne correspond au filtre. ».
3. Cocher deux ressources, taux 80, « Affecter ». Attendu : « 2 ressources affectées. » ; les deux lignes à 80 dans le tableau.
4. Rouvrir, choisir l'équipe, « Affecter ». Attendu : membres actifs non encore affectés ajoutés ; message avec « déjà affectée(s) » et « ignorée(s) (non ressource ou inactive) » selon le cas ; les affectations existantes gardent leur taux.
5. « Affecter » sans case ni équipe. Attendu : « Cochez au moins une ressource ou choisissez une équipe. », dialogue ouvert.
6. Onglet Planning, « Assigner une ressource » sur une activité. Attendu : les ressources ajoutées sont proposées.

## Recette efficacite-personne (D-451)

Prérequis : `npm run demo` puis `npm run dev:demo` ; une ressource avec une efficacité saisie par l'administrateur (« Modifier <nom> », section « Efficacité »), et une autre sans efficacité.

1. Se connecter avec la ressource qui a une efficacité, ouvrir « Mes tâches ». Attendu : section « Mon efficacité » sous le tableau, périodes (début, fin ou « — », valeur), aide sur l'usage de l'efficacité.
2. Se connecter avec la ressource sans efficacité, « Mes tâches ». Attendu : pas de section « Mon efficacité ».
3. Connecté en administrateur, modifier la valeur de la période, puis revenir sur la ressource. Attendu : la nouvelle valeur s'affiche.
4. Connecté en ressource, appeler `/api/utilisateurs/<id d'un autre>/efficacites` dans le navigateur. Attendu : 403 « Interdit ».
5. Connecté en chef de projet ayant une efficacité, « Mes tâches ». Attendu : sa section en lecture seule, aucun bouton pour la modifier.

## Recette dette-tests (D-452, D-453)

Prérequis : `npm run demo:programme` puis `npm run dev:demo:programme` (grand jeu), et `npm run demo` pour le contrôleur `controle`.

1. Pilotage du grand jeu, « Exporter CSV » en regroupement « Par projet ». Attendu : fichier obtenu plus vite qu'avant (1,45 s mesurées en D-427), mêmes lignes.
2. Même écran, tableau en « Par projet » puis « Par ressource ». Attendu : affichage sans attente sensible, lignes dépliables comme avant.
3. Démo, se connecter en `controle`. Attendu : menu « Accueil » et « Pilotage » seulement ; `/parametres` ou `/modeles` tapés dans l'adresse ramènent à l'Accueil.
4. Fiche d'un projet du périmètre du contrôleur, menu « Colonnes ». Attendu : « Vendu », « Marge », « Coût planifié », « Coût à terminaison » proposés ; sur un projet hors périmètre, absents (modifié par D-513 : proposés partout).
5. Connecté en ressource, appeler `/api/utilisateurs/abc/efficacites` dans le navigateur. Attendu : 403 « Interdit ».


## Recette conges-moteur (D-455) et planifie-clos (D-456)

Prérequis : un calendrier avec « Congés prévisionnels (jours par an) » non nul et « Congés connus jusqu'au » à la fin d'un mois proche.

1. Accueil, « Calculer », date du jour. Puis Pilotage, « Plan de charge », mois après la date de bascule, ressource dont toutes les activités sont « Dès que possible ». Attendu : plus de rouge ; la charge du mois est égale ou un peu inférieure au « Disponible ».
2. Gantt d'une de ces activités. Attendu : fin planifiée plus tardive qu'avant si elle dépasse la date de bascule, inchangée sinon.
3. Calendrier, forfait remis à 0, puis « Calculer ». Attendu : les dates d'avant la livraison reviennent. Remettre le forfait, recalculer.
4. Activité en « Durée imposée » après la bascule, 1 j par jour. Attendu : aucun badge « Surcharge » dû au seul forfait.
5. Clore les activités d'un projet qui a du planifié et du réalisé, puis clore le projet sans calculer, puis « Calculer ». Attendu : au Plan de charge, la charge de ce projet est son seul réalisé.

## Recette dates-closes, etale-affectation, plafond-equipe, tags-origine (D-458 à D-461)

Prérequis : deux projets A et B ouverts ; dans A une activité de 4 j d'une ressource, dans B une activité qui lui succède ; un premier « Calculer ».

1. Imputer 2 j sur l'activité de A, la clore, clore A, puis « Calculer ». Attendu : l'activité de A finit le dernier jour imputé ; celle de B avance et part le jour ouvré suivant.
2. Même geste sur un projet sans aucune imputation. Attendu : l'activité close n'a plus de dates ; celle de B part sans l'attendre.
3. Activité « Étalé entre deux éléments », ressource dont l'affectation au projet finit au milieu de la fenêtre, « Calculer ». Attendu : toute la charge est posée avant la fin de l'affectation, sans drapeau « retard ».
4. Onglet Affectations, « Affecter plusieurs ressources », une équipe ordinaire. Attendu : comme avant (le plafond ne joue qu'au-delà de 500 personnes).
## Recette langue (D-470 à D-472)

1. Connecté, bas de la barre latérale, « EN ». Attendu : la page se recharge, menus et écrans en anglais, « FR » ramène le français.
2. En anglais, Monitoring, onglet « Workload plan ». Attendu : « Available », nombres au point décimal (15.3), infobulle d'une case en anglais.
3. Même écran, « Export CSV », puis « Export costs » dans le Gantt d'un projet. Attendu : en-têtes en anglais, fichiers toujours séparés par « ; », avec la virgule décimale.
4. Se déconnecter, se reconnecter depuis un autre navigateur. Attendu : l'anglais est gardé pour ce compte ; un autre compte reste en français.
5. En administrateur, Paramètres, rubrique « Langue », « Langue par défaut » : English, enregistrer ; se connecter avec un compte qui n'a jamais choisi. Attendu : son application est en anglais.
6. Parcourir Gantt, dialogue d'une activité et feuille de temps en anglais. Attendu : aucun texte français, sauf les noms saisis ; signaler les traductions à changer.

## Recette dates (D-473)

1. Accueil, Gantt d'un projet, Imputations, Pilotage. Attendu : dates « 2027/01/04 », mois « 2027/01 », jours de la feuille de temps « lun. 4 janv. », sur deux lignes, « Mon 4 Jan » en anglais (D-474).
2. Calendriers, un calendrier, « Ajouter un jour férié », taper 20270501. Attendu : « 2027/05/01 » s'écrit seul ; la ligne ajoutée porte « 2027/05/01 ».
3. Même dialogue, taper 20270230 puis « Ajouter ». Attendu : « Date attendue au format AAAA/MM/JJ. », rien n'est ajouté.
4. Même dialogue, icône à droite de la case. Attendu : le calendrier du navigateur s'ouvre ; le jour choisi s'écrit en AAAA/MM/JJ.
5. Pilotage, « Exporter CSV », ouvrir dans le tableur habituel. Attendu : en-têtes de mois « 2027/01 » ; dans l'export des imputations, les dates sont reconnues comme des dates.
6. « EN », puis les mêmes écrans. Attendu : même format, rappel « YYYY/MM/DD » dans une case vide.

## Recette rapidite-2 (D-480)

Prérequis : `npm run demo:programme`, puis `npm run dev:demo:programme`.

1. En administrateur, Pilotage, « Plan de charge », période de 24 mois. Attendu : tableau affiché nettement plus vite qu'avant, mêmes chiffres.
2. Même écran, « Coûts », puis « Exporter CSV ». Attendu : même constat, fichier aux mêmes lignes.
3. Enregistrer un bilan, puis l'ouvrir. Attendu : enregistrement en moins d'une seconde, réalisé et reste égaux à ceux du tableau en direct à la même date.
4. « Mes tâches » d'une personne, puis son planning depuis l'Accueil. Attendu : mêmes lignes qu'avant ; aucune activité close ni projet clos.

## Recette dates-courtes (D-474)

1. Imputations, « Feuille de temps ». Attendu : en-têtes des jours sur deux lignes, « lun. » puis « 11 janv. », sans texte coupé.
2. Une case, taper « abc » puis « Enregistrer ». Attendu : le message commence par le jour, « mar. 12 janv. ».
3. Onglet « Validation », ouvrir une feuille soumise. Attendu : mêmes en-têtes.
4. « EN », même feuille. Attendu : « Mon » puis « 11 Jan ».

## Recette modele-parent (D-490)

Prérequis : `npm run demo`, puis `npm run dev:demo`.

1. Projets, onglet « Modèles », « Créer un projet » sur DEMO-M. Attendu : champ « Projet parent », « Aucun (projet racine) » choisi d'avance.
2. Donner un code, choisir un projet parent, « Créer ». Attendu : la fiche du nouveau projet s'ouvre avec le contenu du modèle.
3. Projets, déplier le parent choisi. Attendu : le nouveau projet est dessous, en dernier.
4. Recommencer sans choisir de parent, avec un autre code. Attendu : le projet est créé à la racine, comme avant.
5. Projets, « Copier » sur un projet ordinaire. Attendu : pas de champ « Projet parent ».

## Recette jalons-clos et duree-affectation (D-491, D-492)

1. Projet P1 : activité A de 4 j, jalon flottant J après A ; projet P2 : activité B après J. « Calculer ». Attendu : J à la fin de A, B ensuite.
2. Imputer 2 j sur A, clore A puis P1, « Calculer » depuis P2. Attendu : J au dernier jour imputé sur A, B avancée d'autant.
3. « Calculer » une deuxième fois. Attendu : mêmes dates.
4. Activité de 5 j en « Durée fixe » sur 10 jours, personne affectée au projet pour les 5 premiers jours seulement. « Calculer ». Attendu : 1 j par jour sur ces 5 jours, aucun reste non planifié.
5. Même activité en « Durée imposée ». Attendu : charge étalée sur les 10 jours, dates d'affectation ignorées, comme avant.

## Recette equipe-activite (D-494)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur ; une équipe d'au moins deux ressources, dont une absente du projet choisi.

1. Fiche du projet, onglet Planning, « Assigner une ressource » sur une activité sans sous-activité. Attendu : après les ressources, la liste propose « Équipe <nom> (tous ses membres) ».
2. Choisir l'équipe. Attendu : champ « Charge par personne (j) » et case « Affecter aussi au projet les membres qui n’y sont pas », cochée.
3. Saisir 4 j, « Assigner ». Attendu : « N ressources assignées. » suivi des membres affectés au projet ; chaque membre a 4 j sur l'activité.
4. Onglet Affectations. Attendu : la personne qui n'était pas dans le projet y est, à 100 %.
5. Recommencer avec la même équipe. Attendu : « 0 ressource assignée. » et le nombre de « déjà assignées ».

## Recette situation (D-495)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur ; deux équipes avec des taux différents, une ressource sans taux propre dans la première.

1. Utilisateurs, « Modifier <nom> », section « Situation », « Ajouter une situation » : dates passées, « Interne », un poste, la première équipe. Attendu : la ligne apparaît tout de suite.
2. Dans la même fiche, changer l'équipe pour la seconde, « Enregistrer ». Attendu : « Taux du jour » passe au taux de la seconde équipe ; les coûts des jours couverts par la période (Pilotage, Coûts) ne changent pas.
3. Ajouter une période qui commence avant la fin de la première. Attendu : « Cette période chevauche une autre situation. ».
4. Ajouter une période sans aucun autre champ que les dates. Attendu : « Renseignez au moins un champ : interne ou externe, poste ou équipe. ».
5. Onglet Équipes, supprimer une équipe sans membre ni taux, nommée par une situation. Attendu : refus, « Cette équipe figure dans la situation d'une personne : modifiez-la d'abord. ».

## Recette profil-conges (D-496)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur.

1. Utilisateurs, onglet Calendriers, ouvrir un calendrier, « Modifier le calendrier » : 25 jours par an, puis « Ajouter une période » trois fois : 15 au 21 février, 5 j ; 1 au 21 août, 15 j ; 24 au 31 décembre, 5 j ; « Enregistrer ». Attendu : la page du calendrier liste les trois périodes.
2. Pilotage, Plan de charge. Attendu : le disponible baisse de 5 j en février, 15 j en août, 5 j en décembre (personne à 1 j par jour, sans congé posé, sans date de bascule) ; les autres mois sont pleins.
3. Accueil, « Calculer ». Attendu : une activité « Dès que possible » qui traverse août s'arrête du 1 au 21 août et reprend ensuite.
4. Poser des congés à une personne sur ces trois semaines d'août. Attendu : son disponible d'août ne baisse pas une seconde fois.
5. Mettre 6 j à Noël sans toucher au forfait. Attendu : « Les périodes dépassent le forfait annuel. », rien n'est enregistré.

## Recette champs-libres (D-497)

Prérequis : connexion administrateur.

1. Utilisateurs, « Champs libres », « Nouveau champ » : « Site », puis « Badge ». Attendu : les deux champs, 0 personne renseignée.
2. Créer encore « site ». Attendu : « Ce champ existe déjà. ».
3. Modifier une personne, section « Champs libres », « Remplir les champs libres » : Site = Lyon, « Enregistrer ». Attendu : la section affiche Lyon, Badge reste « — ».
4. Se connecter en chef de projet. Attendu : ces champs n'apparaissent nulle part.
5. « Champs libres », supprimer « Site ». Attendu : la confirmation annonce qu'une valeur sera effacée ; ensuite la personne n'a plus que Badge.

## Recette menu-preferences (D-500)

1. Se déconnecter. Attendu : l'écran de connexion n'a que « Identifiant », « Mot de passe » et « Se connecter ».
2. Se connecter. Attendu : en bas à gauche, « Préférences » fermé, « Se déconnecter » visible.
3. Cliquer « Préférences ». Attendu : « Changer mon mot de passe », le mode d'affichage et la langue se déroulent ; un second clic les range.
4. Choisir le mode sombre, puis se déconnecter. Attendu : l'écran de connexion reste sombre.

## Recette actions-calendriers (D-501)

Prérequis : connexion administrateur, un calendrier créé pour l'essai.

1. Utilisateurs, onglet Calendriers. Attendu : colonne « Actions » à droite des jours fériés, un crayon et une corbeille par ligne.
2. Crayon du calendrier d'essai : changer le nom, décocher un jour, « Enregistrer ». Attendu : la ligne montre le nouveau nom et les nouveaux jours.
3. Corbeille du calendrier par défaut, confirmer. Attendu : refus expliqué dans la fenêtre, le calendrier est toujours là.
4. Corbeille du calendrier d'essai, confirmer. Attendu : la ligne disparaît.

## Recette gantt-defaut (D-502)

Prérequis : `npm run demo` puis `npm run dev:demo` ; sur un navigateur où les colonnes ont déjà été réglées, menu « Colonnes », « Rétablir l'affichage par défaut ».

1. Ouvrir l'Accueil. Attendu : vue « Mois », « Initiales » cochée, pas de colonne « Ressources », projets repliés.
2. « Tout déplier ». Attendu : activités affichées, initiales à droite des barres.
3. Ouvrir un projet, onglet Gantt. Attendu : vue « Mois », initiales affichées, pas de colonne « Ressources ».
4. Décocher « Initiales », recharger la page. Attendu : elles restent masquées.
5. Menu « Colonnes », cocher « Ressources », recharger. Attendu : la colonne reste affichée.

## Recette deplacer-projet (D-503)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur ; une activité avec une personne assignée et des jours imputés, dans un projet ouvert.

1. Projet de départ, onglet Planning, bouton « Déplacer » de l'activité. Attendu : une liste « Projet » avant « Activité parente », le projet courant choisi, « Déplacer » inactif.
2. Choisir un autre projet. Attendu : « Activité parente » propose les activités de ce projet ; un texte prévient que les jours imputés, le réalisé et les coûts suivent.
3. « Déplacer ». Attendu : l'activité disparaît du projet ; message vert avec le lien « Ouvrir ce projet ».
4. Suivre le lien. Attendu : l'activité, ses sous-activités et la personne sont là ; la personne est dans l'onglet Affectations.
5. Pilotage, Plan de charge, puis feuille de temps de la personne. Attendu : le réalisé, passé compris, est sous le nouveau projet.
6. Onglet Historique des deux projets. Attendu : le déplacement y figure.

## Recette repli-gantt (D-504)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur ; un projet avec des sous-activités.

1. Ouvrir le projet, onglet Gantt. Attendu : seules les activités de premier niveau, une flèche devant celles qui ont des sous-activités.
2. Cliquer une flèche. Attendu : ses sous-activités apparaissent, dans le tableau et dans le calendrier.
3. « Tout déplier », puis « Tout replier ». Attendu : toutes les lignes, puis de nouveau le premier niveau ; les dates du calendrier ne bougent pas.
4. Clic droit sur une activité repliée, « Nouvelle sous-activité ». Attendu : l'activité s'ouvre et montre la nouvelle ligne.
5. Aller sur l'onglet Planning, revenir sur Gantt. Attendu : tout est de nouveau replié.

## Recette compte-base-limite (D-506)

Prérequis : installation Docker existante, sauvegarde faite ; mise à jour habituelle (docs/installation.md section 6), `.env` inchangé.

1. `docker compose ps -a`. Attendu : `db` et `app` en `Up`, `role` en `Exited (0)`.
2. `docker compose logs role`. Attendu : dernière ligne « Compte de base de l'application : planersource_app (droits limités). ».
3. Se connecter à l'application, ouvrir un projet. Attendu : mêmes données qu'avant.
4. `docker compose exec app env | grep PASSWORD`. Attendu : `POSTGRES_PASSWORD=` et `POSTGRES_APP_PASSWORD=`, vides.

## Recette sur-mesure-1 (D-508)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur.

1. Pilotage, onglet « Sur mesure ». Attendu : un tableau Projet, Équipe, Activité, Sous-activité, « Charge imputée à date », avec « Total » en bas.
2. Liste « Vue », exemple « Temps imputé par équipe et par projet ». Attendu : une ligne par équipe, une colonne par projet.
3. « Ajouter une ligne » : Activité, puis la faire passer devant avec sa flèche de gauche. Attendu : le tableau suit aussitôt.
4. « Valeur » : Charge restante, « Découpage » : Par exercice. Attendu : une colonne par exercice, puis « Total ».
5. « Enregistrer la vue », lui donner un nom, changer d'onglet, revenir et la choisir. Attendu : les mêmes choix reviennent.
6. « Exporter CSV ». Attendu : le même tableau dans le fichier, avec les libellés répétés sur chaque ligne.

## Recette sur-mesure-2 (D-509)

Prérequis : comme la recette sur-mesure-1.

1. Utilisateurs, « Modifier » une personne qui a des jours imputés, section « Situation », « Ajouter une situation » : une date passée, « Externe », un site d'origine. Attendu : la ligne apparaît avec le site.
2. Pilotage, « Sur mesure », exemple « Temps imputé par équipe, interne ou externe, et par projet ». Attendu : la charge de cette personne passe sous « Externe » à partir de la date, « Non précisé » avant.
3. « Ajouter une ligne » : Site d'origine. Attendu : une colonne de plus, « Non précisé » pour les autres.
4. Même exemple avec un chef de projet. Attendu : les mêmes totaux, aucun nom.
5. Avec le compte contrôleur de gestion. Attendu : les mêmes lignes et les mêmes totaux, aucun nom (modifié par D-512).

## Recette sur-mesure-3 (D-510)

Prérequis : `npm run demo:programme` puis `npm run dev:demo:programme`, connexion administrateur.

1. Dans un projet, créer les jalons « Alpha 1 », « Alpha 2 » et « Beta », à des dates différentes. Pilotage, « Sur mesure », filtrer sur ce projet, « Découpage » : Par jalon. Attendu : une colonne par jalon dans l'ordre des dates, puis « Après le dernier jalon » s'il reste de la charge.
2. « Découpage » : Par maturité. Attendu : une seule colonne « Alpha » qui réunit les deux.
3. Menu « Jalons », ne garder que « Beta ». Attendu : la colonne « Beta » compte tout ce qui précède sa date.
4. « Exporter CSV ». Attendu : les mêmes colonnes.

## Recette sur-mesure-4 (D-511)

Prérequis : comme la recette sur-mesure-3.

1. Liste « Vue », exemple « Personnes par projet et par mois ». Attendu : des aires empilées, une couleur par projet, le tableau dessous.
2. Passer sur le graphique, ou le choisir puis flèches gauche et droite. Attendu : les valeurs du mois visé.
3. « Graphique » : Histogramme empilé. Attendu : une colonne par mois, sans nouveau chargement.
4. Mode sombre (« Préférences »). Attendu : des couleurs lisibles.
5. « Découpage » : Par projet. Attendu : le graphique disparaît ; le rechoisir remet « Par mois ».

## Recette controleur-4 (D-513)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion avec le compte `controle` (contrôleur de gestion).

1. Accueil, ouvrir un projet quelconque. Attendu : « Lecture seule », onglets Planning, Gantt, Affectations et Historique, « Totaux du projet » ; aucun bouton pour créer, modifier, supprimer ou calculer.
2. Onglet « Affectations ». Attendu : le taux du jour de chaque personne, aucune action.
3. Pilotage, Plan de charge, bascule Coût. Attendu : tous les projets.
4. « Exporter les imputations », choisir une période, « Exporter ». Attendu : un fichier CSV avec les imputations de tous les projets.
5. Accueil, planning d'une personne absente. Attendu : au survol d'un jour d'absence, « Absence » sans le motif.
6. Connexion administrateur, Utilisateurs, crayon du contrôleur. Attendu : section « Contrôle de gestion » avec la seule case « Peut enregistrer des bilans ».

## Recette imbrication (D-516 à D-518)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur, un projet ouvert avec au moins deux personnes affectées.

1. Planning, « Nouvelle activité » : nom « Refonte », mode « Charge d'équipe », charge commune 20 ; y assigner deux personnes. « Ajouter une sous-activité à Refonte ». Attendu : « Reste à détailler : 20 j ».
2. Créer la sous-activité « Écrans », y assigner une personne pour 5 j. Attendu : « Reste à détailler : 20 j → 15 j » avant de valider.
3. Gantt, « Calculer ». Attendu : une seule barre « Refonte » ; dépliée : « Écrans », puis « Part non détaillée » en pointillés.
4. Planning, « Modifier Refonte », onglet « Charge ». Attendu : « Enveloppe de 20 j », 5 j détaillés, 15 j à détailler.
5. Porter « Écrans » à 25 j. Attendu : « Dépasse l'enveloppe de 5 j », enregistrement possible ; après calcul, barre de « Refonte » en couleur d'alerte.
6. Feuille de temps d'une personne de l'équipe, avec « Écrans » ramenée à 5 j et recalculée. Attendu : une ligne « Refonte » avec la mention « Part non détaillée ».

## Recette nettoyage du backlog (D-519 à D-528)

Prérequis : `npm run demo` puis `npm run dev:demo`, connexion administrateur. Les lots demandes simultanées, bornes et moteur ne se voient pas à l'écran : ils sont couverts par les tests.

1. Projets, « Nouveau projet », nom « Été 2027 », code vide. Attendu : projet créé avec le code ETE-2027.
2. « Préférences », Sombre ; se connecter avec le même compte dans un autre navigateur. Attendu : l'écran y est sombre.
3. Planning, une activité avec une charge vendue, « Ajouter une sous-activité ». Attendu : acceptée ; la vente et la marge restent sur l'activité, « — » sur la sous-activité.
4. « Modifier » cette sous-activité : changer l'activité parente et le nom, « Enregistrer ». Attendu : les deux changent ensemble ; en cas de refus, aucun des deux.
5. Poser un code d'imputation sur une activité, puis ouvrir la feuille de temps d'une personne assignée. Attendu : le code sous le nom de l'activité ; dernière colonne de « Exporter les imputations ».
6. Pilotage, « Occupation ». Attendu : un taux par équipe et par mois, dépliable par personne, puis le nombre de personnes sans activité.
7. Pilotage, « Sur mesure », ajouter la ligne « Projet de niveau 1 ». Attendu : chaque projet racine cumule ses sous-projets.
8. Pilotage, « Bilan à date », ouvrir un bilan, le comparer au direct. Attendu : par projet, bilan, direct et écart ; une terminaison en hausse en rouge.

## Recette motifs, reste et connexion entre PlanerSource (D-531 à D-537)

Prérequis : `npm run demo` puis `npm run dev:demo`. Les gestes 4 à 6 demandent deux installations en HTTPS, A (la source) et B (le lecteur).

1. Connexion chef de projet, Imputations, « Absences ». Attendu : « • » dans les cases des autres, légende « Absence, motif masqué » ; l'administrateur voit toujours les motifs.
2. Clore une activité, puis remettre du reste à faire à une personne. Attendu : refus avec la raison, rien ne change.
3. A, administrateur, Paramètres, « Connexion entre PlanerSource », « Nouvel accès », choisir un projet. Attendu : un jeton montré une seule fois.
4. B, administrateur, « Nouvelle instance » : adresse de A et jeton, « Tester la connexion », « Enregistrer ». Attendu : « Connexion réussie », puis « Données du » avec la date et l'heure.
5. B, « Modifier » une activité, « Planification », « Jalons d'une autre instance », ajouter un jalon, puis « Calculer ». Attendu : l'activité part après le jalon ; un repère au début de sa barre donne le nom et la date.
6. B, une activité « Charge d'équipe », onglet « Charge », « Relier le projet », puis « Calculer ». Attendu : réalisé et reste du projet de A retirés de la charge à planifier.

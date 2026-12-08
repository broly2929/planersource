-- Mode « Réalisé / Reste » (lot realise-reste, D-399 ; SPEC §12.7 points 19 et 41 f). Migration non destructive : la
-- contrainte de `modele_vue.affichage` (031, `charge` ou `cout`) est élargie à une troisième valeur, `realise-reste`.
-- Aucune donnée n'est lue ni réécrite : les modèles existants restent valides tels quels.
ALTER TABLE modele_vue DROP CONSTRAINT modele_vue_affichage_check;
ALTER TABLE modele_vue ADD CONSTRAINT modele_vue_affichage_check CHECK (affichage IN ('charge', 'cout', 'realise-reste'));

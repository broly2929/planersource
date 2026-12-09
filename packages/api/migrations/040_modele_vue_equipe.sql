-- Regroupement « Par équipe » (lot regroupement-equipe, D-415 ; SPEC §12.7 points 19 et 42 i). Migration non
-- destructive : la contrainte de `modele_vue.regroupement` (031, `ressource` ou `projet`) est élargie à une troisième
-- valeur, `equipe`. Aucune donnée n'est lue ni réécrite : les modèles existants restent valides tels quels.
ALTER TABLE modele_vue DROP CONSTRAINT modele_vue_regroupement_check;
ALTER TABLE modele_vue ADD CONSTRAINT modele_vue_regroupement_check CHECK (regroupement IN ('ressource', 'projet', 'equipe'));

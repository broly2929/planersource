-- Imputation automatique (lot imputation-auto, D-418 ; SPEC §4 « Imputation automatique (imputation-auto, D-418) »,
-- point 31). Migration non destructive : ajout de deux colonnes, faux par défaut ; aucune donnée existante n'est lue ni
-- réécrite. Index partiel : le rattrapage ne lit que les assignations dont la case est cochée.
ALTER TABLE assignation ADD COLUMN imputation_auto boolean NOT NULL DEFAULT false;
ALTER TABLE imputation ADD COLUMN automatique boolean NOT NULL DEFAULT false;
CREATE INDEX assignation_imputation_auto ON assignation (id) WHERE imputation_auto;

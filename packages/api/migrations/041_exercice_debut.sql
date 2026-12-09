-- Début de l'exercice fiscal (lot exercice-fiscal, D-416 ; SPEC §8 « Paramètres (param, D-374) » point 11 a). Migration
-- non destructive : ajout d'une colonne ; la ligne existante prend la valeur par défaut 1 (janvier), aucune autre donnée
-- n'est lue ni réécrite. L'exercice compte toujours 12 mois ; son dernier mois est calculé, jamais stocké.
ALTER TABLE parametres ADD COLUMN exercice_debut smallint NOT NULL DEFAULT 1
  CONSTRAINT parametres_exercice_debut_mois CHECK (exercice_debut BETWEEN 1 AND 12);

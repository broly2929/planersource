-- Période des vues enregistrées (lot exercice-fiscal, D-416 ; SPEC §12.7 point 48). Migration non destructive : ajout
-- d'une colonne nullable ; null = aucune période gardée (comportement actuel), `exercice` = rouvrir sur l'exercice en
-- cours. Aucune donnée n'est lue ni réécrite : les modèles existants restent tels quels (null).
ALTER TABLE modele_vue ADD COLUMN periode text
  CONSTRAINT modele_vue_periode_check CHECK (periode IS NULL OR periode = 'exercice');

-- Imputation automatique au temps restant (lot imputation-auto-4, D-423 ; SPEC §4 « Imputation automatique au temps
-- restant (imputation-auto-4, D-423) », point 44). Migration non destructive : ajout d'une colonne, 'taux' par défaut ;
-- les assignations existantes, imputation automatique comprise, valent 'taux' (rien ne change pour elles).
ALTER TABLE assignation ADD COLUMN imputation_auto_mode text NOT NULL DEFAULT 'taux'
  CONSTRAINT assignation_imputation_auto_mode CHECK (imputation_auto_mode IN ('taux', 'reste'));

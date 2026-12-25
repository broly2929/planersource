-- Lot demandes-simultanees (D-519, SEC-139) : le temps restant suppose l'imputation automatique. L'application a toujours
-- écrit 'taux' sans imputation automatique, et ne lit pas le mode dans ce cas : une ligne contraire est remise à 'taux'.
UPDATE assignation SET imputation_auto_mode = 'taux' WHERE NOT imputation_auto AND imputation_auto_mode <> 'taux';

ALTER TABLE assignation ADD CONSTRAINT assignation_reste_automatique
  CHECK (imputation_auto OR imputation_auto_mode = 'taux');

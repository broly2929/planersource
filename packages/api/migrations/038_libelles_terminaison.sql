-- Quatrième libellé renommable `terminaison` (lot bilan-libelles, D-402 ; SPEC §8 « Paramètres (param, D-374) » point 10 b).
-- Ajout seulement : le contrôle de forme de `parametres.libelles` (036) accepte en plus la clé `terminaison` ; aucune
-- donnée réécrite ni détruite. Les contraintes de 037 (40 caractères au plus, ni CR ni LF) valent pour toute valeur,
-- donc pour la nouvelle. Les données existantes ne portent pas cette clé (refusée jusqu'ici par 036) : le nouveau contrôle
-- est vérifié avant l'ajout ; une donnée qui le violerait arrête la migration (transaction annulée, rien n'est modifié).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM parametres
    WHERE libelles IS NOT NULL
      AND (
        jsonb_typeof(libelles) <> 'object'
        OR libelles - ARRAY['realise', 'reste', 'code_imputation', 'terminaison'] <> '{}'::jsonb
        OR jsonb_path_exists(libelles, '$.* ? (@.type() != "string" || @ == "")')
      )
  ) THEN
    RAISE EXCEPTION 'Migration 038 : un libellé existant ne respecte pas la forme élargie ; rien n''est réécrit, corriger la valeur puis relancer';
  END IF;
END $$;
ALTER TABLE parametres DROP CONSTRAINT parametres_libelles_forme;
ALTER TABLE parametres ADD CONSTRAINT parametres_libelles_forme CHECK (
  libelles IS NULL OR (
    jsonb_typeof(libelles) = 'object'
    AND libelles - ARRAY['realise', 'reste', 'code_imputation', 'terminaison'] = '{}'::jsonb
    AND NOT jsonb_path_exists(libelles, '$.* ? (@.type() != "string" || @ == "")')
  )
);

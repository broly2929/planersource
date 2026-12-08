-- Libellés renommables, contrainte sur les valeurs (lot libelles-2, D-401 ; LIB-S1 de D-400 ; SPEC §8 « Paramètres
-- (param, D-374) » point 10 b). Ajout seulement : une contrainte, aucune donnée réécrite ni détruite. Chaque valeur de
-- `parametres.libelles` : 40 caractères au plus, ni CR ni LF. Les données existantes sont vérifiées avant l'ajout :
-- une valeur qui violerait la contrainte arrête la migration (transaction annulée, rien n'est modifié).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM parametres
    WHERE libelles IS NOT NULL
      AND jsonb_path_exists(libelles, '$.* ? (@ like_regex "^.{41,}$" flag "s" || @ like_regex "[\r\n]")')
  ) THEN
    RAISE EXCEPTION 'Migration 037 : un libellé existant dépasse 40 caractères ou contient CR ou LF ; rien n''est réécrit, corriger la valeur puis relancer';
  END IF;
END $$;
ALTER TABLE parametres ADD CONSTRAINT parametres_libelles_valeurs CHECK (
  libelles IS NULL
  OR NOT jsonb_path_exists(libelles, '$.* ? (@ like_regex "^.{41,}$" flag "s" || @ like_regex "[\r\n]")')
);

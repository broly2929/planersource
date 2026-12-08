-- Libellés renommables (lot libelles, D-400 ; SPEC §8 « Paramètres (param, D-374) » point 10). Migration non
-- destructive : ajout d'une colonne nullable ; aucune donnée existante lue ni réécrite. null = les trois libellés par
-- défaut. Renseignée : objet des seuls libellés propres (`realise`, `reste`, `code_imputation`), valeurs textes non
-- vides ; l'API range un libellé égal à son défaut comme absent.
ALTER TABLE parametres ADD COLUMN libelles jsonb;
ALTER TABLE parametres ADD CONSTRAINT parametres_libelles_forme CHECK (
  libelles IS NULL OR (
    jsonb_typeof(libelles) = 'object'
    AND libelles - ARRAY['realise', 'reste', 'code_imputation'] = '{}'::jsonb
    AND NOT jsonb_path_exists(libelles, '$.* ? (@.type() != "string" || @ == "")')
  )
);

-- Lot sur-mesure-2 (D-509 ; SPEC §3 « Situation datée d'une personne ») : site d'origine d'une période de situation.
-- Colonne facultative ; aucune ligne existante modifiée.
ALTER TABLE situation
  ADD COLUMN site text CONSTRAINT situation_site_longueur CHECK (char_length(site) BETWEEN 1 AND 100);
